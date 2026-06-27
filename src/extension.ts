import * as vscode from 'vscode';
import * as path from 'path';
import { SessionsTreeProvider, SessionNode } from './sessionTree';
import { showSessionDetail } from './detailView';
import { SessionMeta } from './sessionReader';

interface PendingResume {
  cwd: string;
  sessionId: string;
  createdAt: number;
}

const PENDING_KEY = 'claudeSessionsHub.pendingResume';
const PENDING_TTL_MS = 60_000;

export function activate(context: vscode.ExtensionContext): void {
  const provider = new SessionsTreeProvider();

  context.subscriptions.push(
    vscode.window.registerTreeDataProvider('claudeSessionsHub.sessions', provider),
    vscode.commands.registerCommand('claudeSessionsHub.refresh', () => provider.refresh()),
    vscode.commands.registerCommand('claudeSessionsHub.openDetail', (s: SessionMeta) =>
      showSessionDetail(s)
    ),
    vscode.commands.registerCommand('claudeSessionsHub.resumeNewWindow', async (arg: unknown) => {
      const target = normalizeResumeArg(arg);
      if (!target) {
        vscode.window.showErrorMessage('Claude Sessions: cannot resume — missing session info.');
        return;
      }
      await resumeInNewWindow(context, target.cwd, target.sessionId);
    }),
    vscode.workspace.onDidChangeConfiguration((e) => {
      if (
        e.affectsConfiguration('claudeSessionsHub.groupBy') ||
        e.affectsConfiguration('claudeSessionsHub.workspaceRoots')
      ) {
        provider.refresh();
      }
    })
  );

  // If this window was opened to resume a session, do it now.
  void maybeRunPendingResume(context);
}

function normalizeResumeArg(arg: unknown): { cwd: string; sessionId: string } | undefined {
  const a = arg as { cwd?: string; sessionId?: string; session?: SessionMeta } | undefined;
  if (a instanceof SessionNode) {
    return { cwd: a.session.cwd, sessionId: a.session.id };
  }
  const node = a as unknown as SessionNode;
  if (node && node.session && node.session.cwd && node.session.id) {
    return { cwd: node.session.cwd, sessionId: node.session.id };
  }
  if (a && a.cwd && a.sessionId) {
    return { cwd: a.cwd, sessionId: a.sessionId };
  }
  return undefined;
}

async function resumeInNewWindow(
  context: vscode.ExtensionContext,
  cwd: string,
  sessionId: string
): Promise<void> {
  const pending: PendingResume = { cwd, sessionId, createdAt: Date.now() };
  // Persist BEFORE opening so the new window can pick it up on activation.
  await context.globalState.update(PENDING_KEY, pending);
  await vscode.commands.executeCommand('vscode.openFolder', vscode.Uri.file(cwd), {
    forceNewWindow: true,
  });
}

async function maybeRunPendingResume(context: vscode.ExtensionContext): Promise<void> {
  const pending = context.globalState.get<PendingResume>(PENDING_KEY);
  if (!pending) {
    return;
  }

  // Stale entry (e.g. window opened manually long after) — discard.
  if (Date.now() - pending.createdAt > PENDING_TTL_MS) {
    await context.globalState.update(PENDING_KEY, undefined);
    return;
  }

  const folders = vscode.workspace.workspaceFolders;
  const current = folders && folders[0] ? folders[0].uri.fsPath : undefined;
  if (!current || path.resolve(current) !== path.resolve(pending.cwd)) {
    // Not the window this resume was meant for; leave it for the right one.
    return;
  }

  await context.globalState.update(PENDING_KEY, undefined);

  const terminal = vscode.window.createTerminal('Claude Resume');
  terminal.show();
  terminal.sendText(`claude --resume ${pending.sessionId}`);
}

export function deactivate(): void {
  /* nothing to clean up */
}
