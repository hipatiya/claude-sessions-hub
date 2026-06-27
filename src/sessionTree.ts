import * as vscode from 'vscode';
import {
  listWorkspaces,
  listSessions,
  WorkspaceGroup,
  SessionMeta,
  OTHER_GROUP,
} from './sessionReader';
import {
  TagSelection,
  getTagMap,
  distinctTags,
  tagsForCwd,
  matchesSelection,
} from './tags';

type Node = CompanyNode | WorkspaceNode | SessionNode;

/** Shared, in-memory "which tag is the Sessions pane filtered to" state. */
export class TagSelectionStore {
  private current: TagSelection = { kind: 'all' };
  private readonly _onDidChange = new vscode.EventEmitter<void>();
  readonly onDidChange = this._onDidChange.event;

  get(): TagSelection {
    return this.current;
  }

  set(selection: TagSelection): void {
    this.current = selection;
    this._onDidChange.fire();
  }
}

/** Human-readable label for the active filter, used as the Sessions pane message. */
export function selectionLabel(sel: TagSelection): string {
  switch (sel.kind) {
    case 'all':
      return '';
    case 'untagged':
      return 'Filtered: Untagged';
    case 'tag':
      return `Filtered: ${sel.tag}`;
  }
}

function sameSelection(a: TagSelection, b: TagSelection): boolean {
  if (a.kind !== b.kind) {
    return false;
  }
  return a.kind === 'tag' && b.kind === 'tag' ? a.tag === b.tag : true;
}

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
  constructor(public readonly group: WorkspaceGroup, public readonly tags: string[] = []) {
    super(group.label, vscode.TreeItemCollapsibleState.Collapsed);
    const plural = group.sessionCount === 1 ? '' : 's';
    const tagSuffix = tags.length > 0 ? ` · 🏷 ${tags.join(', ')}` : '';
    this.description = `${group.sessionCount} session${plural} · ${relativeTime(group.lastActivity)}${tagSuffix}`;
    this.tooltip = tags.length > 0 ? `${group.cwd}\nTags: ${tags.join(', ')}` : group.cwd;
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

  constructor(private readonly selection: TagSelectionStore) {}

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

      const tagMap = getTagMap();
      const groups = await listWorkspaces(roots);
      const sel = this.selection.get();

      // A specific tag/untagged filter overrides company grouping: show the
      // matching workspaces flat (workspace -> session).
      if (sel.kind !== 'all') {
        return groups
          .filter((g) => matchesSelection(tagMap, g.cwd, sel))
          .map((g) => new WorkspaceNode(g, tagsForCwd(tagMap, g.cwd)));
      }

      if (groupBy === 'none') {
        return groups.map((g) => new WorkspaceNode(g, tagsForCwd(tagMap, g.cwd)));
      }
      return groupByCompany_(groups);
    }
    if (element instanceof CompanyNode) {
      const tagMap = getTagMap();
      return element.workspaces.map((g) => new WorkspaceNode(g, tagsForCwd(tagMap, g.cwd)));
    }
    if (element instanceof WorkspaceNode) {
      const sessions = await listSessions(element.group.dirPath);
      return sessions.map((s) => new SessionNode(s));
    }
    return [];
  }
}

/** Top pane: tag filters — "All", each tag, and "Untagged". */
export class TagNode extends vscode.TreeItem {
  constructor(label: string, selection: TagSelection, count: number, active: boolean) {
    super(label, vscode.TreeItemCollapsibleState.None);
    this.description = count > 0 ? `${count}` : '';
    this.iconPath = new vscode.ThemeIcon(active ? 'check' : iconForSelection(selection));
    this.contextValue = 'tagFilter';
    this.command = {
      command: 'claudeSessionsHub.selectTag',
      title: 'Filter by Tag',
      arguments: [selection],
    };
  }
}

function iconForSelection(sel: TagSelection): string {
  switch (sel.kind) {
    case 'all':
      return 'list-flat';
    case 'untagged':
      return 'circle-slash';
    case 'tag':
      return 'tag';
  }
}

export class TagsTreeProvider implements vscode.TreeDataProvider<vscode.TreeItem> {
  private readonly _onDidChange = new vscode.EventEmitter<vscode.TreeItem | undefined | void>();
  readonly onDidChangeTreeData = this._onDidChange.event;

  constructor(private readonly selection: TagSelectionStore) {}

  refresh(): void {
    this._onDidChange.fire();
  }

  getTreeItem(element: vscode.TreeItem): vscode.TreeItem {
    return element;
  }

  async getChildren(element?: vscode.TreeItem): Promise<vscode.TreeItem[]> {
    if (element) {
      return [];
    }
    const cfg = vscode.workspace.getConfiguration('claudeSessionsHub');
    const roots = cfg.get<string[]>('workspaceRoots', ['~/Workspaces']);
    const tagMap = getTagMap();
    const groups = await listWorkspaces(roots);
    const current = this.selection.get();
    const tags = distinctTags(tagMap);

    const countFor = (sel: TagSelection) =>
      groups.filter((g) => matchesSelection(tagMap, g.cwd, sel)).length;

    const nodes: vscode.TreeItem[] = [];
    const all: TagSelection = { kind: 'all' };
    nodes.push(new TagNode('All', all, countFor(all), sameSelection(current, all)));

    for (const tag of tags) {
      const sel: TagSelection = { kind: 'tag', tag };
      nodes.push(new TagNode(tag, sel, countFor(sel), sameSelection(current, sel)));
    }

    if (tags.length === 0) {
      // Nothing tagged yet — "Untagged" would just duplicate "All", so show a
      // hint pointing at how to create tags instead.
      const hint = new vscode.TreeItem('Tag a workspace below to filter here');
      hint.iconPath = new vscode.ThemeIcon('lightbulb');
      hint.tooltip = 'Use the 🏷 action on a workspace in the Sessions view.';
      nodes.push(hint);
    } else {
      const untagged: TagSelection = { kind: 'untagged' };
      const untaggedCount = countFor(untagged);
      if (untaggedCount > 0) {
        nodes.push(
          new TagNode('Untagged', untagged, untaggedCount, sameSelection(current, untagged))
        );
      }
    }
    return nodes;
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
