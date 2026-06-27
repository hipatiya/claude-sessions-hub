import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

/**
 * Fixture JSONL contents. Each constant mimics the shape Claude Code writes to
 * ~/.claude/projects/<dir>/<session>.jsonl, exercising one parsing edge case.
 */

/** Well-formed session: summary, cwd, prompt, file-editing tool calls. */
export const VALID_SESSION = [
  '{"type":"summary","summary":"Refactor auth module"}',
  '{"type":"user","cwd":"/Users/me/proj","message":{"role":"user","content":"Please refactor the auth code"}}',
  '{"type":"assistant","message":{"role":"assistant","content":[{"type":"text","text":"Sure"},{"type":"tool_use","name":"Edit","input":{"file_path":"/Users/me/proj/auth.ts"}}]}}',
  '{"type":"assistant","message":{"role":"assistant","content":[{"type":"tool_use","name":"Write","input":{"file_path":"/Users/me/proj/new.ts"}}]}}',
  '{"type":"assistant","message":{"role":"assistant","content":[{"type":"tool_use","name":"Read","input":{"file_path":"/Users/me/proj/auth.ts"}}]}}',
  '{"type":"user","message":{"role":"user","content":[{"type":"text","text":"thanks"}]}}',
].join('\n');

/** Mixed valid/garbage lines plus a blank line — bad lines must be skipped. */
export const CORRUPT_LINES = [
  'not json at all',
  '{"type":"summary","summary":"Has corrupt lines"}',
  '{ broken json',
  '{"type":"user","cwd":"/tmp/x","message":{"role":"user","content":"valid prompt here"}}',
  '',
  '{"type":"assistant","message":{"role":"assistant","content":[{"type":"tool_use","name":"Write","input":{"file_path":"/tmp/x/a.ts"}}]}}',
].join('\n');

/** No cwd anywhere and no summary — falls back to first prompt for title. */
export const NO_CWD = [
  '{"type":"user","message":{"role":"user","content":"hello no cwd"}}',
  '{"type":"assistant","message":{"role":"assistant","content":[{"type":"text","text":"hi"}]}}',
].join('\n');

/** First user line is a meta/system message (starts with "<") and is ignored for the title. */
export const META_PROMPT_SKIPPED = [
  '{"type":"user","message":{"role":"user","content":"<command-name>/init</command-name>"}}',
  '{"type":"user","cwd":"/tmp/y","message":{"role":"user","content":"Actual first prompt"}}',
  '{"type":"assistant","message":{"role":"assistant","content":[{"type":"text","text":"ok"}]}}',
].join('\n');

/** Empty file — no lines at all. */
export const EMPTY_FILE = '';

let counter = 0;

/** Create a fresh temp directory; caller is responsible for cleanup via {@link cleanup}. */
export function makeTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'csh-test-'));
  return dir;
}

/** Write a single .jsonl session file into `dir` and return its path. */
export function writeSession(dir: string, content: string, id?: string): string {
  const name = `${id ?? `session-${counter++}`}.jsonl`;
  const filePath = path.join(dir, name);
  fs.writeFileSync(filePath, content, 'utf8');
  return filePath;
}

/**
 * Build a fake CLAUDE_CONFIG_DIR layout: <base>/projects/<dirName>/<file>.jsonl.
 * `groups` maps a project dir name to a list of session contents.
 * Returns the base dir to assign to process.env.CLAUDE_CONFIG_DIR.
 */
export function makeProjectsLayout(groups: Record<string, string[]>): string {
  const base = makeTempDir();
  const projects = path.join(base, 'projects');
  fs.mkdirSync(projects);
  for (const [dirName, sessions] of Object.entries(groups)) {
    const groupDir = path.join(projects, dirName);
    fs.mkdirSync(groupDir);
    sessions.forEach((content, i) => writeSession(groupDir, content, `s${i}`));
  }
  return base;
}

/** Recursively remove a temp dir created by the helpers above. */
export function cleanup(dir: string): void {
  fs.rmSync(dir, { recursive: true, force: true });
}
