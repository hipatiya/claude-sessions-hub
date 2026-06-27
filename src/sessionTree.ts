import * as vscode from 'vscode';
import {
  listWorkspaces,
  listSessions,
  WorkspaceGroup,
  SessionMeta,
  OTHER_GROUP,
} from './sessionReader';

type Node = CompanyNode | WorkspaceNode | SessionNode;

export class CompanyNode extends vscode.TreeItem {
  constructor(public readonly name: string, public readonly workspaces: WorkspaceGroup[]) {
    super(name, vscode.TreeItemCollapsibleState.Expanded);
    const projects = workspaces.length;
    const sessions = workspaces.reduce((n, w) => n + w.sessionCount, 0);
    const lastActivity = workspaces.reduce((m, w) => Math.max(m, w.lastActivity), 0);
    const projPlural = projects === 1 ? '' : 's';
    const sessPlural = sessions === 1 ? '' : 's';
    this.description = `${projects} project${projPlural} · ${sessions} session${sessPlural} · ${relativeTime(lastActivity)}`;
    this.iconPath = new vscode.ThemeIcon('organization');
    this.contextValue = 'company';
  }

  /** Most recent activity across this company's workspaces. */
  get lastActivity(): number {
    return this.workspaces.reduce((m, w) => Math.max(m, w.lastActivity), 0);
  }
}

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
      const cfg = vscode.workspace.getConfiguration('claudeSessionsHub');
      const groupBy = cfg.get<string>('groupBy', 'company');
      const roots = cfg.get<string[]>('workspaceRoots', ['~/Workspaces']);

      const groups = await listWorkspaces(roots);
      if (groupBy === 'none') {
        return groups.map((g) => new WorkspaceNode(g));
      }
      return groupByCompany_(groups);
    }
    if (element instanceof CompanyNode) {
      return element.workspaces.map((g) => new WorkspaceNode(g));
    }
    if (element instanceof WorkspaceNode) {
      const sessions = await listSessions(element.group.dirPath);
      return sessions.map((s) => new SessionNode(s));
    }
    return [];
  }
}

/** Bucket workspaces by company, newest-active company first, "Other" pinned last. */
function groupByCompany_(groups: WorkspaceGroup[]): CompanyNode[] {
  const byName = new Map<string, WorkspaceGroup[]>();
  for (const g of groups) {
    const arr = byName.get(g.group);
    if (arr) {
      arr.push(g);
    } else {
      byName.set(g.group, [g]);
    }
  }

  const companies = Array.from(byName.entries()).map(([name, ws]) => new CompanyNode(name, ws));
  companies.sort((a, b) => {
    if (a.name === OTHER_GROUP) {
      return 1;
    }
    if (b.name === OTHER_GROUP) {
      return -1;
    }
    return b.lastActivity - a.lastActivity;
  });
  return companies;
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
