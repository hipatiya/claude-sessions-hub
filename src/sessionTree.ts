import * as vscode from 'vscode';
import {
  listWorkspaces,
  listSessions,
  discoverClaudeProjectDirs,
  mergeDiscovered,
  projectsDirStatus,
  getProjectsDir,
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
import { matchesQuery } from './search';

type Node = CompanyNode | WorkspaceNode | SessionNode | MessageNode;

/** Non-clickable informational row shown when the tree would otherwise be empty. */
export class MessageNode extends vscode.TreeItem {
  constructor(label: string, icon = 'info', tooltip?: string) {
    super(label, vscode.TreeItemCollapsibleState.None);
    this.iconPath = new vscode.ThemeIcon(icon);
    this.tooltip = tooltip;
    this.contextValue = 'message';
  }
}

/** Shared, in-memory free-text search query for the Sessions pane. */
export class SearchStore {
  private query = '';
  private readonly _onDidChange = new vscode.EventEmitter<void>();
  readonly onDidChange = this._onDidChange.event;

  get(): string {
    return this.query;
  }

  set(query: string): void {
    this.query = query.trim();
    this._onDidChange.fire();
  }
}

/** Combined "what is the Sessions pane currently filtered to" message. */
export function statusMessage(sel: TagSelection, query: string): string | undefined {
  const parts: string[] = [];
  const tag = selectionLabel(sel);
  if (tag) {
    parts.push(tag);
  }
  if (query) {
    parts.push(`Search: "${query}"`);
  }
  return parts.length > 0 ? parts.join('  ·  ') : undefined;
}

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

export class CompanyNode extends vscode.TreeItem {
  constructor(
    public readonly name: string,
    public readonly workspaces: WorkspaceGroup[],
    /** Pre-built children (used by search so counts reflect matches only). */
    public readonly preloadedChildren?: WorkspaceNode[]
  ) {
    super(name, vscode.TreeItemCollapsibleState.Expanded);
    const lastActivity = workspaces.reduce((m, w) => Math.max(m, w.lastActivity), 0);
    const projects = preloadedChildren ? preloadedChildren.length : workspaces.length;
    const projPlural = projects === 1 ? '' : 's';
    const count = preloadedChildren
      ? preloadedChildren.reduce((n, w) => n + (w.matchCount ?? 0), 0)
      : workspaces.reduce((n, w) => n + w.sessionCount, 0);
    const noun = preloadedChildren
      ? `${count} match${count === 1 ? '' : 'es'}`
      : `${count} session${count === 1 ? '' : 's'}`;
    this.description = `${projects} project${projPlural} · ${noun} · ${relativeTime(lastActivity)}`;
    this.iconPath = new vscode.ThemeIcon('organization');
    this.contextValue = 'company';
  }

  /** Most recent activity across this company's workspaces. */
  get lastActivity(): number {
    return this.workspaces.reduce((m, w) => Math.max(m, w.lastActivity), 0);
  }
}

export class WorkspaceNode extends vscode.TreeItem {
  constructor(
    public readonly group: WorkspaceGroup,
    public readonly tags: string[] = [],
    /** When set (search mode), these matching sessions are shown directly. */
    public readonly preloadedSessions?: SessionMeta[]
  ) {
    const hasSessions = group.sessionCount > 0 || (preloadedSessions?.length ?? 0) > 0;
    super(
      group.label,
      !hasSessions
        ? vscode.TreeItemCollapsibleState.None
        : preloadedSessions
          ? vscode.TreeItemCollapsibleState.Expanded
          : vscode.TreeItemCollapsibleState.Collapsed
    );
    const tagSuffix = tags.length > 0 ? ` · 🏷 ${tags.join(', ')}` : '';
    let count: string;
    if (!hasSessions) {
      count = 'no sessions yet';
    } else if (preloadedSessions) {
      count = `${preloadedSessions.length} match${preloadedSessions.length === 1 ? '' : 'es'} · ${relativeTime(group.lastActivity)}`;
    } else {
      count = `${group.sessionCount} session${group.sessionCount === 1 ? '' : 's'} · ${relativeTime(group.lastActivity)}`;
    }
    this.description = `${count}${tagSuffix}`;
    const note = hasSessions ? '' : '\nHas CLAUDE.md, no recorded sessions yet';
    this.tooltip =
      (tags.length > 0 ? `${group.cwd}\nTags: ${tags.join(', ')}` : group.cwd) + note;
    this.iconPath = new vscode.ThemeIcon(hasSessions ? 'folder' : 'folder-opened');
    this.contextValue = hasSessions ? 'workspace' : 'workspaceEmpty';
  }

  /** Number of matching sessions in search mode (undefined otherwise). */
  get matchCount(): number | undefined {
    return this.preloadedSessions?.length;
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

  /** Cached merged workspace list (sessions + discovery), cleared by reload(). */
  private groupsCache?: WorkspaceGroup[];
  /** Per-directory session cache so live search keystrokes stay cheap. */
  private readonly sessionCache = new Map<string, SessionMeta[]>();

  constructor(
    private readonly selection: TagSelectionStore,
    private readonly search: SearchStore
  ) {}

  /** Re-render without touching caches — for selection/search/tag changes. */
  refreshView(): void {
    this._onDidChange.fire();
  }

  /** Drop caches and re-render — for manual refresh and config changes. */
  reload(): void {
    this.groupsCache = undefined;
    this.sessionCache.clear();
    this._onDidChange.fire();
  }

  /** Backwards-compatible alias. */
  refresh(): void {
    this.reload();
  }

  getTreeItem(element: Node): vscode.TreeItem {
    return element;
  }

  /** Merged workspace list (cached): session groups + discovered CLAUDE.md projects. */
  private async loadGroups(): Promise<WorkspaceGroup[]> {
    if (this.groupsCache) {
      return this.groupsCache;
    }
    const cfg = vscode.workspace.getConfiguration('claudeSessionsHub');
    const roots = cfg.get<string[]>('workspaceRoots', ['~/Workspaces']);
    let groups = await listWorkspaces(roots);
    if (cfg.get<boolean>('discoverProjects', true)) {
      const depth = cfg.get<number>('discoverDepth', 4);
      groups = mergeDiscovered(groups, discoverClaudeProjectDirs(roots, depth), roots);
    }
    groups.sort((a, b) => b.lastActivity - a.lastActivity);
    this.groupsCache = groups;
    return groups;
  }

  private async loadSessions(dirPath: string): Promise<SessionMeta[]> {
    if (!dirPath) {
      return [];
    }
    let sessions = this.sessionCache.get(dirPath);
    if (!sessions) {
      sessions = await listSessions(dirPath);
      this.sessionCache.set(dirPath, sessions);
    }
    return sessions;
  }

  async getChildren(element?: Node): Promise<Node[]> {
    if (!element) {
      const cfg = vscode.workspace.getConfiguration('claudeSessionsHub');
      const groupBy = cfg.get<string>('groupBy', 'company');

      const tagMap = getTagMap();
      const sel = this.selection.get();
      const query = this.search.get();
      const allGroups = await this.loadGroups();

      // Apply the tag filter first (it narrows the workspace set in any mode).
      let groups = allGroups;
      if (sel.kind !== 'all') {
        groups = groups.filter((g) => matchesSelection(tagMap, g.cwd, sel));
      }

      let nodes: Node[];
      if (query) {
        nodes = await this.buildSearchResults(groups, tagMap, query, groupBy, sel);
      } else if (sel.kind !== 'all') {
        // A specific tag/untagged filter overrides company grouping.
        nodes = groups.map((g) => new WorkspaceNode(g, tagsForCwd(tagMap, g.cwd)));
      } else if (groupBy === 'none') {
        nodes = groups.map((g) => new WorkspaceNode(g, tagsForCwd(tagMap, g.cwd)));
      } else {
        nodes = groupByCompany_(groups);
      }

      return nodes.length > 0 ? nodes : [emptyStateNode(allGroups.length, query, sel)];
    }
    if (element instanceof CompanyNode) {
      if (element.preloadedChildren) {
        return element.preloadedChildren;
      }
      const tagMap = getTagMap();
      return element.workspaces.map((g) => new WorkspaceNode(g, tagsForCwd(tagMap, g.cwd)));
    }
    if (element instanceof WorkspaceNode) {
      const sessions = element.preloadedSessions ?? (await this.loadSessions(element.group.dirPath));
      return sessions.map((s) => new SessionNode(s));
    }
    return [];
  }

  /**
   * Search across title, project, company and tags. A workspace whose label/
   * company/tag matches contributes all its sessions; otherwise only the
   * sessions whose title matches are kept. Empty workspaces are dropped.
   */
  private async buildSearchResults(
    groups: WorkspaceGroup[],
    tagMap: Record<string, string[]>,
    query: string,
    groupBy: string,
    sel: TagSelection
  ): Promise<Node[]> {
    const matched: WorkspaceNode[] = [];
    for (const g of groups) {
      const tags = tagsForCwd(tagMap, g.cwd);
      const workspaceHit = matchesQuery(query, [g.label, g.group, ...tags]);
      const sessions = await this.loadSessions(g.dirPath);

      if (workspaceHit) {
        // Name/company/tag match: show the whole workspace — even with no sessions.
        matched.push(sessions.length ? new WorkspaceNode(g, tags, sessions) : new WorkspaceNode(g, tags));
        continue;
      }
      // Otherwise keep only the sessions whose title matches.
      const kept = sessions.filter((s) => matchesQuery(query, [s.title]));
      if (kept.length > 0) {
        matched.push(new WorkspaceNode(g, tags, kept));
      }
    }

    if (sel.kind === 'all' && groupBy === 'company') {
      return companyNodesFrom(matched);
    }
    return matched;
  }

  /** Tag chip data for the filter webview, computed from the cached groups. */
  async tagData(): Promise<{ all: number; tags: Array<{ tag: string; count: number }>; untagged: number }> {
    const groups = await this.loadGroups();
    const tagMap = getTagMap();
    const tags = distinctTags(tagMap).map((tag) => ({
      tag,
      count: groups.filter((g) => matchesSelection(tagMap, g.cwd, { kind: 'tag', tag })).length,
    }));
    const untagged = groups.filter((g) => tagsForCwd(tagMap, g.cwd).length === 0).length;
    return { all: groups.length, tags, untagged };
  }
}

/** Group already-built (search) workspace nodes into companies, "Other" last. */
function companyNodesFrom(nodes: WorkspaceNode[]): CompanyNode[] {
  const byName = new Map<string, WorkspaceNode[]>();
  for (const n of nodes) {
    const arr = byName.get(n.group.group);
    if (arr) {
      arr.push(n);
    } else {
      byName.set(n.group.group, [n]);
    }
  }
  const companies = Array.from(byName.entries()).map(
    ([name, children]) => new CompanyNode(name, children.map((c) => c.group), children)
  );
  companies.sort(compareCompanies);
  return companies;
}

/** Pick a clear message for an empty tree: active filter vs. why nothing was found. */
function emptyStateNode(totalGroups: number, query: string, sel: TagSelection): MessageNode {
  // Something exists, but the current filter/search hid it.
  if (totalGroups > 0 && (query || sel.kind !== 'all')) {
    return new MessageNode('No matching sessions — adjust the filter or search.', 'search-stop');
  }
  switch (projectsDirStatus()) {
    case 'missing':
      return new MessageNode(
        'No Claude sessions found yet.',
        'info',
        `Looked in ${getProjectsDir()} (not found). Start a Claude Code session, or set CLAUDE_CONFIG_DIR / workspaceRoots.`
      );
    case 'unreadable':
      return new MessageNode(
        "Can't read the Claude projects folder.",
        'warning',
        `Permission denied reading ${getProjectsDir()}.`
      );
    default:
      return new MessageNode(
        'No sessions or CLAUDE.md projects found.',
        'info',
        'No recorded sessions, and no CLAUDE.md projects under your configured workspaceRoots.'
      );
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
  companies.sort(compareCompanies);
  return companies;
}

/** Newest-active company first, with "Other" always pinned to the end. */
function compareCompanies(a: CompanyNode, b: CompanyNode): number {
  if (a.name === OTHER_GROUP) {
    return 1;
  }
  if (b.name === OTHER_GROUP) {
    return -1;
  }
  return b.lastActivity - a.lastActivity;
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
