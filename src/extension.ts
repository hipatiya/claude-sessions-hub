import * as vscode from 'vscode';
import * as path from 'path';
import {
  SessionsTreeProvider,
  TagSelectionStore,
  SearchStore,
  WorkspaceNode,
  SessionNode,
  statusMessage,
} from './sessionTree';
import { FilterViewProvider, SessionSearchViewProvider } from './filterView';
import { showSessionDetail } from './detailView';
import { SessionMeta } from './sessionReader';
import { getTagMap, distinctTags, tagsForCwd, addTag, removeTag } from './tags';

interface PendingResume {
  cwd: string;
  sessionId: string;
  createdAt: number;
}

const PENDING_KEY = 'claudeSessionsHub.pendingResume';
const PENDING_TTL_MS = 60_000;

export function activate(context: vscode.ExtensionContext): void {
  const selection = new TagSelectionStore();
  const searchStore = new SearchStore();
  const sessions = new SessionsTreeProvider(selection, searchStore);
  const filter = new FilterViewProvider(selection, sessions);
  const sessionSearch = new SessionSearchViewProvider(searchStore);

  const sessionsView = vscode.window.createTreeView('claudeSessionsHub.sessions', {
    treeDataProvider: sessions,
  });

  const syncMessage = () => {
    sessionsView.message = statusMessage(selection.get(), searchStore.get());
  };

  // Manual refresh / config changes: drop caches and re-render everything.
  const reloadAll = () => {
    sessions.reload();
    void filter.update();
    sessionSearch.update();
  };
  // Tag add/remove: structure is unchanged, just re-render with fresh tags.
  const rerenderAll = () => {
    sessions.refreshView();
    void filter.update();
  };

  selection.onDidChange(() => {
    syncMessage();
    sessions.refreshView();
    void filter.update();
  });

  // Live search: re-render only (caches keep keystrokes cheap); the webview owns
  // the input, so don't push state back into it here.
  searchStore.onDidChange(() => {
    syncMessage();
    sessions.refreshView();
  });

  context.subscriptions.push(
    sessionsView,
    vscode.window.registerWebviewViewProvider('claudeSessionsHub.tags', filter),
    vscode.window.registerWebviewViewProvider('claudeSessionsHub.search', sessionSearch),
    vscode.commands.registerCommand('claudeSessionsHub.refresh', reloadAll),
    vscode.commands.registerCommand('claudeSessionsHub.openDetail', (s: SessionMeta) =>
      showSessionDetail(s)
    ),
    vscode.commands.registerCommand('claudeSessionsHub.addTag', (node: unknown) =>
      addTagToWorkspace(node, rerenderAll)
    ),
    vscode.commands.registerCommand('claudeSessionsHub.removeTag', (node: unknown) =>
      removeTagFromWorkspace(node, rerenderAll)
    ),
    vscode.commands.registerCommand('claudeSessionsHub.openWorkspace', (node: unknown) => {
      const cwd = node instanceof WorkspaceNode ? node.group.cwd : undefined;
      if (cwd) {
        void vscode.commands.executeCommand('vscode.openFolder', vscode.Uri.file(cwd), {
          forceNewWindow: true,
        });
      }
    }),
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
        e.affectsConfiguration('claudeSessionsHub.workspaceRoots') ||
        e.affectsConfiguration('claudeSessionsHub.discoverProjects') ||
        e.affectsConfiguration('claudeSessionsHub.discoverDepth')
      ) {
        reloadAll();
      } else if (e.affectsConfiguration('claudeSessionsHub.tags')) {
        rerenderAll();
      }
    })
  );

  // If this window was opened to resume a session, do it now.
  void maybeRunPendingResume(context);
}

/** Resolve the cwd of a workspace node passed from a context menu. */
function workspaceCwd(node: unknown): string | undefined {
  return node instanceof WorkspaceNode ? node.group.cwd : undefined;
}

async function addTagToWorkspace(node: unknown, onDone: () => void): Promise<void> {
  const cwd = workspaceCwd(node);
  if (!cwd) {
    return;
  }
  const existing = distinctTags(getTagMap()).filter((t) => !tagsForCwd(getTagMap(), cwd).includes(t));
  const NEW = '$(add) New tag…';
  const picked = await vscode.window.showQuickPick([NEW, ...existing], {
    placeHolder: 'Add a tag to this workspace',
  });
  if (!picked) {
    return;
  }
  let tag = picked;
  if (picked === NEW) {
    const input = await vscode.window.showInputBox({
      prompt: 'New tag name',
      validateInput: (v) => (v.trim() ? undefined : 'Tag cannot be empty'),
    });
    if (!input) {
      return;
    }
    tag = input.trim();
  }
  await addTag(cwd, tag);
  onDone();
}

async function removeTagFromWorkspace(node: unknown, onDone: () => void): Promise<void> {
  const cwd = workspaceCwd(node);
  if (!cwd) {
    return;
  }
  const current = tagsForCwd(getTagMap(), cwd);
  if (current.length === 0) {
    vscode.window.showInformationMessage('Claude Sessions: this workspace has no tags.');
    return;
  }
  const tag = await vscode.window.showQuickPick(current, { placeHolder: 'Remove a tag' });
  if (!tag) {
    return;
  }
  await removeTag(cwd, tag);
  onDone();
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
