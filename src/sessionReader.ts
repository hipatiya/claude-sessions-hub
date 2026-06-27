import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import * as readline from 'readline';

/** A workspace/project group: one directory under ~/.claude/projects. */
export interface WorkspaceGroup {
  dirName: string;
  dirPath: string;
  cwd: string; // real working directory (read from session content)
  label: string; // display label (basename of cwd)
  group: string; // company/group name derived from workspaceRoots (or OTHER_GROUP)
  sessionCount: number;
  lastActivity: number; // epoch ms
}

/** Bucket for workspaces whose cwd falls outside every configured root. */
export const OTHER_GROUP = 'Other';

/** Expand a leading `~` to the user's home directory. */
export function expandHome(p: string): string {
  if (p === '~') {
    return os.homedir();
  }
  if (p.startsWith('~/') || p.startsWith('~\\')) {
    return path.join(os.homedir(), p.slice(2));
  }
  return p;
}

/**
 * Derive the company/group name for a working directory: the first path segment
 * directly beneath one of the configured roots (e.g. with root `~/Workspaces`,
 * `~/Workspaces/hipatiya/juripano` → `hipatiya`). When several roots match, the
 * deepest (longest) one wins. Returns {@link OTHER_GROUP} when nothing matches.
 */
export function groupNameForCwd(cwd: string, roots: string[]): string {
  if (!cwd) {
    return OTHER_GROUP;
  }
  const target = path.resolve(cwd);
  const expanded = roots
    .map(expandHome)
    .map((r) => path.resolve(r))
    .sort((a, b) => b.length - a.length); // deepest root first

  for (const root of expanded) {
    if (target === root) {
      continue; // cwd is the root itself — no segment to name a group with
    }
    const rel = path.relative(root, target);
    if (rel && !rel.startsWith('..') && !path.isAbsolute(rel)) {
      const seg = rel.split(path.sep)[0];
      if (seg) {
        return seg;
      }
    }
  }
  return OTHER_GROUP;
}

/** Lightweight metadata for a single session (cheap to compute). */
export interface SessionMeta {
  id: string;
  filePath: string;
  cwd: string;
  title: string;
  lastActivity: number;
  messageCount: number;
}

/** Full detail for a single session (requires reading the whole file). */
export interface SessionDetail extends SessionMeta {
  filesTouched: string[];
  firstPrompt: string;
}

/** Root directory that holds per-workspace session folders. */
export function getProjectsDir(): string {
  const base = process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude');
  return path.join(base, 'projects');
}

export type ProjectsDirStatus = 'ok' | 'missing' | 'unreadable' | 'empty';

/** Why the projects dir yielded nothing, so the UI can show a clear message. */
export function projectsDirStatus(): ProjectsDirStatus {
  const dir = getProjectsDir();
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch (e) {
    return (e as NodeJS.ErrnoException)?.code === 'ENOENT' ? 'missing' : 'unreadable';
  }
  return entries.some((d) => d.isDirectory()) ? 'ok' : 'empty';
}

function jsonlFiles(dirPath: string): string[] {
  try {
    return fs
      .readdirSync(dirPath)
      .filter((f) => f.endsWith('.jsonl'))
      .map((f) => path.join(dirPath, f));
  } catch {
    return [];
  }
}

/**
 * Stream a JSONL file line by line, parsing each line as JSON.
 * Return `true` from `onLine` to stop reading early.
 */
function readLines(filePath: string, onLine: (obj: any) => boolean | void): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    const stream = fs.createReadStream(filePath, { encoding: 'utf8' });
    const rl = readline.createInterface({ input: stream, crlfDelay: Infinity });
    let stopped = false;
    rl.on('line', (line) => {
      if (stopped) {
        return;
      }
      const trimmed = line.trim();
      if (!trimmed) {
        return;
      }
      let obj: any;
      try {
        obj = JSON.parse(trimmed);
      } catch {
        return;
      }
      if (onLine(obj) === true) {
        stopped = true;
        rl.close();
        stream.destroy();
      }
    });
    rl.on('close', () => resolve());
    rl.on('error', reject);
  });
}

function extractText(content: any): string | undefined {
  if (typeof content === 'string') {
    return content;
  }
  if (Array.isArray(content)) {
    for (const part of content) {
      if (part && part.type === 'text' && typeof part.text === 'string') {
        return part.text;
      }
    }
  }
  return undefined;
}

/** Lossy fallback when no session content carries a real cwd. */
function decodeDirName(dirName: string): string {
  return dirName.replace(/^-/, '/').replace(/-/g, '/');
}

/**
 * List all workspace groups, newest activity first. Cheap: reads one line per group.
 * `roots` are the directories used to derive each workspace's company/group name.
 */
export async function listWorkspaces(roots: string[] = []): Promise<WorkspaceGroup[]> {
  const projectsDir = getProjectsDir();
  let dirs: string[];
  try {
    dirs = fs
      .readdirSync(projectsDir, { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .map((d) => d.name);
  } catch {
    return [];
  }

  const groups: WorkspaceGroup[] = [];
  for (const dirName of dirs) {
    const dirPath = path.join(projectsDir, dirName);
    const files = jsonlFiles(dirPath);
    if (files.length === 0) {
      continue;
    }

    let lastActivity = 0;
    let newest = files[0];
    for (const f of files) {
      try {
        const m = fs.statSync(f).mtimeMs;
        if (m > lastActivity) {
          lastActivity = m;
          newest = f;
        }
      } catch {
        /* ignore unreadable file */
      }
    }

    let cwd = decodeDirName(dirName);
    await readLines(newest, (obj) => {
      if (typeof obj.cwd === 'string' && obj.cwd) {
        cwd = obj.cwd;
        return true;
      }
    });

    groups.push({
      dirName,
      dirPath,
      cwd,
      label: path.basename(cwd) || cwd,
      group: groupNameForCwd(cwd, roots),
      sessionCount: files.length,
      lastActivity,
    });
  }

  groups.sort((a, b) => b.lastActivity - a.lastActivity);
  return groups;
}

/** Directory names never worth descending into while hunting for CLAUDE.md. */
const SCAN_IGNORE = new Set([
  'node_modules',
  'dist',
  'out',
  'build',
  'target',
  'vendor',
  'coverage',
  '__pycache__',
  'venv',
  '.vscode-test',
]);

/**
 * Walk the configured roots looking for project directories that contain a
 * `CLAUDE.md`. Bounded by `maxDepth` and skips hidden / heavy folders. Returns
 * absolute directory paths.
 */
export function discoverClaudeProjectDirs(roots: string[], maxDepth = 4): string[] {
  const found = new Set<string>();

  const walk = (dir: string, depth: number): void => {
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    if (entries.some((e) => e.isFile() && e.name === 'CLAUDE.md')) {
      found.add(dir);
    }
    if (depth >= maxDepth) {
      return;
    }
    for (const e of entries) {
      if (e.isDirectory() && !e.name.startsWith('.') && !SCAN_IGNORE.has(e.name)) {
        walk(path.join(dir, e.name), depth + 1);
      }
    }
  };

  for (const root of roots.map(expandHome).map((r) => path.resolve(r))) {
    walk(root, 0);
  }
  return Array.from(found);
}

/**
 * Merge filesystem-discovered project dirs into the session-derived groups.
 * Dirs that already have sessions are left as-is; the rest are appended as
 * zero-session placeholders so CLAUDE.md projects show up before they're used.
 */
export function mergeDiscovered(
  groups: WorkspaceGroup[],
  discoveredDirs: string[],
  roots: string[]
): WorkspaceGroup[] {
  const have = new Set(groups.map((g) => path.resolve(g.cwd)));
  const extra: WorkspaceGroup[] = [];
  for (const dir of discoveredDirs) {
    const cwd = path.resolve(dir);
    if (have.has(cwd)) {
      continue;
    }
    have.add(cwd); // guard against duplicate discovered entries
    extra.push({
      dirName: cwd,
      dirPath: '', // no session directory yet
      cwd,
      label: path.basename(cwd) || cwd,
      group: groupNameForCwd(cwd, roots),
      sessionCount: 0,
      lastActivity: 0,
    });
  }
  return [...groups, ...extra];
}

/** List sessions inside one workspace group, newest first. */
export async function listSessions(dirPath: string): Promise<SessionMeta[]> {
  const files = jsonlFiles(dirPath);
  const sessions: SessionMeta[] = [];

  for (const filePath of files) {
    const id = path.basename(filePath, '.jsonl');
    let title = '';
    let summary = '';
    let cwd = '';
    let messageCount = 0;

    await readLines(filePath, (obj) => {
      if (obj.type === 'summary' && typeof obj.summary === 'string' && !summary) {
        summary = obj.summary;
      }
      if (typeof obj.cwd === 'string' && !cwd) {
        cwd = obj.cwd;
      }
      if (obj.type === 'user' || obj.type === 'assistant') {
        messageCount++;
        if (!title && obj.type === 'user' && obj.message) {
          const txt = extractText(obj.message.content);
          if (txt && !txt.startsWith('<')) {
            title = txt.replace(/\s+/g, ' ').trim().slice(0, 80);
          }
        }
      }
    });

    let lastActivity = 0;
    try {
      lastActivity = fs.statSync(filePath).mtimeMs;
    } catch {
      /* ignore */
    }

    sessions.push({
      id,
      filePath,
      cwd,
      title: summary || title || '(untitled session)',
      lastActivity,
      messageCount,
    });
  }

  sessions.sort((a, b) => b.lastActivity - a.lastActivity);
  return sessions;
}

const FILE_TOOLS = new Set(['Edit', 'Write', 'MultiEdit', 'NotebookEdit', 'Read']);

/** Read full detail for one session, including the files it touched. */
export async function readSessionDetail(filePath: string): Promise<SessionDetail> {
  const id = path.basename(filePath, '.jsonl');
  let summary = '';
  let cwd = '';
  let firstPrompt = '';
  let messageCount = 0;
  const filesTouched = new Set<string>();

  await readLines(filePath, (obj) => {
    if (obj.type === 'summary' && typeof obj.summary === 'string' && !summary) {
      summary = obj.summary;
    }
    if (typeof obj.cwd === 'string' && !cwd) {
      cwd = obj.cwd;
    }
    if (obj.type === 'user' || obj.type === 'assistant') {
      messageCount++;
      if (obj.type === 'user' && obj.message && !firstPrompt) {
        const txt = extractText(obj.message.content);
        if (txt && !txt.startsWith('<')) {
          firstPrompt = txt.trim();
        }
      }
      if (obj.type === 'assistant' && obj.message && Array.isArray(obj.message.content)) {
        for (const part of obj.message.content) {
          if (part && part.type === 'tool_use' && FILE_TOOLS.has(part.name)) {
            const fp = part.input && part.input.file_path;
            if (typeof fp === 'string') {
              filesTouched.add(fp);
            }
          }
        }
      }
    }
  });

  let lastActivity = 0;
  try {
    lastActivity = fs.statSync(filePath).mtimeMs;
  } catch {
    /* ignore */
  }

  return {
    id,
    filePath,
    cwd,
    title: summary || (firstPrompt ? firstPrompt.slice(0, 80) : '(untitled session)'),
    lastActivity,
    messageCount,
    filesTouched: Array.from(filesTouched),
    firstPrompt,
  };
}
