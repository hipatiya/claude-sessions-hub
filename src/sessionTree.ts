import * as vscode from 'vscode';
import { listWorkspaces, listSessions, WorkspaceGroup, SessionMeta } from './sessionReader';

type Node = WorkspaceNode | SessionNode;

export class WorkspaceNode extends vscode.TreeItem {
  constructor(public readonly group: WorkspaceGroup) {
    super(group.label, vscode.TreeItemCollapsibleState.Collapsed);
    const plural = group.sessionCount === 1 ? '' : 's';
    this.description = `${group.sessionCount} session${plural} · ${relativeTime(group.lastActivity)}`;
    this.tooltip = group.cwd;
    this.iconPath = new vscode.ThemeIcon('folder');
    this.contextValue = 'workspace';
  }
}

export class SessionNode extends vscode.TreeItem {
  constructor(public readonly session: SessionMeta) {
    super(session.title, vscode.TreeItemCollapsibleState.None);
    this.description = `${session.messageCount} msg · ${relativeTime(session.lastActivity)}`;
    this.tooltip = `${session.title}\n${session.id}\n${session.cwd}`;
    this.iconPath = new vscode.ThemeIcon('comment-discussion');
    this.contextValue = 'session';
    this.command = {
      command: 'claudeSessionsHub.openDetail',
      title: 'Open Session Detail',
      arguments: [session],
    };
  }
}

export class SessionsTreeProvider implements vscode.TreeDataProvider<Node> {
  private readonly _onDidChange = new vscode.EventEmitter<Node | undefined | void>();
  readonly onDidChangeTreeData = this._onDidChange.event;

  refresh(): void {
    this._onDidChange.fire();
  }

  getTreeItem(element: Node): vscode.TreeItem {
    return element;
  }

  async getChildren(element?: Node): Promise<Node[]> {
    if (!element) {
      const groups = await listWorkspaces();
      return groups.map((g) => new WorkspaceNode(g));
    }
    if (element instanceof WorkspaceNode) {
      const sessions = await listSessions(element.group.dirPath);
      return sessions.map((s) => new SessionNode(s));
    }
    return [];
  }
}

export function relativeTime(ms: number): string {
  if (!ms) {
    return 'unknown';
  }
  const diff = Date.now() - ms;
  const sec = Math.floor(diff / 1000);
  if (sec < 60) {
    return 'just now';
  }
  const min = Math.floor(sec / 60);
  if (min < 60) {
    return `${min}m ago`;
  }
  const hr = Math.floor(min / 60);
  if (hr < 24) {
    return `${hr}h ago`;
  }
  const day = Math.floor(hr / 24);
  if (day < 30) {
    return `${day}d ago`;
  }
  const mo = Math.floor(day / 30);
  return `${mo}mo ago`;
}
