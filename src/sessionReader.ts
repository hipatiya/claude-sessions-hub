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
  sessionCount: number;
  lastActivity: number; // epoch ms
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

/** List all workspace groups, newest activity first. Cheap: reads one line per group. */
export async function listWorkspaces(): Promise<WorkspaceGroup[]> {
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
      sessionCount: files.length,
      lastActivity,
    });
  }

  groups.sort((a, b) => b.lastActivity - a.lastActivity);
  return groups;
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
