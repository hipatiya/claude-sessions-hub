import * as assert from 'assert';
import {
  listWorkspaces,
  listSessions,
  readSessionDetail,
} from '../sessionReader';
import {
  VALID_SESSION,
  CORRUPT_LINES,
  NO_CWD,
  META_PROMPT_SKIPPED,
  EMPTY_FILE,
  makeTempDir,
  writeSession,
  makeProjectsLayout,
  cleanup,
} from './fixtures';

suite('sessionReader — readSessionDetail', () => {
  let dir: string;
  setup(() => {
    dir = makeTempDir();
  });
  teardown(() => cleanup(dir));

  test('parses a well-formed session', async () => {
    const file = writeSession(dir, VALID_SESSION);
    const d = await readSessionDetail(file);

    assert.strictEqual(d.cwd, '/Users/me/proj');
    assert.strictEqual(d.title, 'Refactor auth module', 'summary takes priority for the title');
    assert.strictEqual(d.firstPrompt, 'Please refactor the auth code');
    assert.strictEqual(d.messageCount, 5, '4 assistant/user msgs + 1 user content-array msg');
  });

  test('extracts filesTouched from Edit/Write/Read tool calls (deduped)', async () => {
    const file = writeSession(dir, VALID_SESSION);
    const d = await readSessionDetail(file);

    assert.deepStrictEqual(
      d.filesTouched.sort(),
      ['/Users/me/proj/auth.ts', '/Users/me/proj/new.ts'],
      'auth.ts edited then read collapses to one entry'
    );
  });

  test('skips corrupt and blank JSONL lines', async () => {
    const file = writeSession(dir, CORRUPT_LINES);
    const d = await readSessionDetail(file);

    assert.strictEqual(d.title, 'Has corrupt lines');
    assert.strictEqual(d.cwd, '/tmp/x');
    assert.strictEqual(d.firstPrompt, 'valid prompt here');
    assert.deepStrictEqual(d.filesTouched, ['/tmp/x/a.ts']);
  });

  test('falls back to first prompt for the title when no summary', async () => {
    const file = writeSession(dir, NO_CWD);
    const d = await readSessionDetail(file);

    assert.strictEqual(d.cwd, '', 'missing cwd resolves to empty string');
    assert.strictEqual(d.title, 'hello no cwd');
  });

  test('ignores meta prompts (starting with "<") when choosing the title', async () => {
    const file = writeSession(dir, META_PROMPT_SKIPPED);
    const d = await readSessionDetail(file);

    assert.strictEqual(d.title, 'Actual first prompt');
    assert.strictEqual(d.firstPrompt, 'Actual first prompt');
    assert.strictEqual(d.cwd, '/tmp/y');
  });

  test('handles an empty file gracefully', async () => {
    const file = writeSession(dir, EMPTY_FILE);
    const d = await readSessionDetail(file);

    assert.strictEqual(d.title, '(untitled session)');
    assert.strictEqual(d.messageCount, 0);
    assert.deepStrictEqual(d.filesTouched, []);
  });
});

suite('sessionReader — listSessions', () => {
  let dir: string;
  setup(() => {
    dir = makeTempDir();
  });
  teardown(() => cleanup(dir));

  test('lists every .jsonl session in a directory', async () => {
    writeSession(dir, VALID_SESSION, 'a');
    writeSession(dir, NO_CWD, 'b');
    const sessions = await listSessions(dir);

    assert.strictEqual(sessions.length, 2);
    const titles = sessions.map((s) => s.title).sort();
    assert.deepStrictEqual(titles, ['Refactor auth module', 'hello no cwd']);
  });

  test('prefers summary over the first prompt for the title', async () => {
    writeSession(dir, VALID_SESSION, 'a');
    const [s] = await listSessions(dir);
    assert.strictEqual(s.title, 'Refactor auth module');
  });

  test('returns an empty list for a directory with no sessions', async () => {
    const sessions = await listSessions(dir);
    assert.deepStrictEqual(sessions, []);
  });
});

suite('sessionReader — listWorkspaces', () => {
  let base: string | undefined;
  const original = process.env.CLAUDE_CONFIG_DIR;

  teardown(() => {
    if (base) {
      cleanup(base);
      base = undefined;
    }
    if (original === undefined) {
      delete process.env.CLAUDE_CONFIG_DIR;
    } else {
      process.env.CLAUDE_CONFIG_DIR = original;
    }
  });

  test('groups sessions by project directory and reads the real cwd', async () => {
    base = makeProjectsLayout({
      '-Users-me-proj': [VALID_SESSION, NO_CWD],
      '-tmp-x': [CORRUPT_LINES],
    });
    process.env.CLAUDE_CONFIG_DIR = base;

    const groups = await listWorkspaces();
    assert.strictEqual(groups.length, 2);

    const proj = groups.find((g) => g.dirName === '-Users-me-proj');
    assert.ok(proj, 'project group present');
    assert.strictEqual(proj!.cwd, '/Users/me/proj', 'cwd comes from session content');
    assert.strictEqual(proj!.label, 'proj');
    assert.strictEqual(proj!.sessionCount, 2);
  });

  test('skips project dirs that contain no .jsonl files', async () => {
    base = makeProjectsLayout({ empty: [] });
    process.env.CLAUDE_CONFIG_DIR = base;

    const groups = await listWorkspaces();
    assert.deepStrictEqual(groups, []);
  });

  test('returns an empty list when the projects dir does not exist', async () => {
    process.env.CLAUDE_CONFIG_DIR = '/nonexistent/path/does/not/exist-csh';
    const groups = await listWorkspaces();
    assert.deepStrictEqual(groups, []);
  });
});
