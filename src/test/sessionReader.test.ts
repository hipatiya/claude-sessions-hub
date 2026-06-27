import * as assert from 'assert';
import * as os from 'os';
import * as path from 'path';
import * as fs from 'fs';
import {
  listWorkspaces,
  listSessions,
  readSessionDetail,
  groupNameForCwd,
  expandHome,
  discoverClaudeProjectDirs,
  mergeDiscovered,
  projectsDirStatus,
  WorkspaceGroup,
  OTHER_GROUP,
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

    const groups = await listWorkspaces(['/Users/me']);
    assert.strictEqual(groups.length, 2);

    const proj = groups.find((g) => g.dirName === '-Users-me-proj');
    assert.ok(proj, 'project group present');
    assert.strictEqual(proj!.cwd, '/Users/me/proj', 'cwd comes from session content');
    assert.strictEqual(proj!.label, 'proj');
    assert.strictEqual(proj!.sessionCount, 2);
    assert.strictEqual(proj!.group, 'proj', 'company segment under /Users/me');

    const x = groups.find((g) => g.dirName === '-tmp-x');
    assert.strictEqual(x!.group, OTHER_GROUP, 'cwd outside the root falls under Other');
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

suite('sessionReader — projectsDirStatus', () => {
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

  test('"missing" when the projects dir does not exist', () => {
    process.env.CLAUDE_CONFIG_DIR = '/nonexistent/path/does/not/exist-csh';
    assert.strictEqual(projectsDirStatus(), 'missing');
  });

  test('"empty" when the projects dir exists but has no project folders', () => {
    base = makeProjectsLayout({});
    process.env.CLAUDE_CONFIG_DIR = base;
    assert.strictEqual(projectsDirStatus(), 'empty');
  });

  test('"ok" when at least one project folder exists', () => {
    base = makeProjectsLayout({ '-Users-me-proj': [VALID_SESSION] });
    process.env.CLAUDE_CONFIG_DIR = base;
    assert.strictEqual(projectsDirStatus(), 'ok');
  });
});

suite('sessionReader — groupNameForCwd', () => {
  const ROOTS = ['/Users/me/Workspaces'];

  test('uses the first segment beneath the root', () => {
    assert.strictEqual(groupNameForCwd('/Users/me/Workspaces/hipatiya/juripano', ROOTS), 'hipatiya');
  });

  test('keeps the same group for deeply nested projects', () => {
    assert.strictEqual(
      groupNameForCwd('/Users/me/Workspaces/siguntech/backend/nakkash-ui', ROOTS),
      'siguntech'
    );
  });

  test('treats sibling roots with shared prefixes as distinct groups', () => {
    assert.strictEqual(groupNameForCwd('/Users/me/Workspaces/siguntech', ROOTS), 'siguntech');
    assert.strictEqual(
      groupNameForCwd('/Users/me/Workspaces/siguntech-works/coach-intel', ROOTS),
      'siguntech-works'
    );
  });

  test('returns Other for a cwd outside every root', () => {
    assert.strictEqual(groupNameForCwd('/Users/me/Documents/doc-work/hipatiya', ROOTS), OTHER_GROUP);
  });

  test('returns Other for an empty cwd or for the root itself', () => {
    assert.strictEqual(groupNameForCwd('', ROOTS), OTHER_GROUP);
    assert.strictEqual(groupNameForCwd('/Users/me/Workspaces', ROOTS), OTHER_GROUP);
  });

  test('picks the deepest matching root when roots are nested', () => {
    const nested = ['/Users/me/Workspaces', '/Users/me/Workspaces/hipatiya'];
    assert.strictEqual(
      groupNameForCwd('/Users/me/Workspaces/hipatiya/juripano', nested),
      'juripano',
      'deepest root wins so the segment is the project, not the company'
    );
  });

  test('expands a leading ~ in roots to the home directory', () => {
    const cwd = path.join(os.homedir(), 'Workspaces', 'hipatiya', 'juripano');
    assert.strictEqual(groupNameForCwd(cwd, ['~/Workspaces']), 'hipatiya');
  });
});

suite('sessionReader — discoverClaudeProjectDirs', () => {
  let base: string;
  setup(() => {
    base = makeTempDir();
  });
  teardown(() => cleanup(base));

  const mkproj = (rel: string, withClaude = true) => {
    const dir = path.join(base, rel);
    fs.mkdirSync(dir, { recursive: true });
    if (withClaude) {
      fs.writeFileSync(path.join(dir, 'CLAUDE.md'), '# project', 'utf8');
    }
    return dir;
  };

  test('finds directories containing CLAUDE.md', () => {
    const a = mkproj('hipatiya/juripano');
    const b = mkproj('venhancer');
    mkproj('hipatiya/no-claude', false);

    const found = discoverClaudeProjectDirs([base], 4).sort();
    assert.deepStrictEqual(found.sort(), [a, b].sort());
  });

  test('respects maxDepth', () => {
    mkproj('a/b/c/d/deep'); // depth 5 from base
    const found = discoverClaudeProjectDirs([base], 2);
    assert.deepStrictEqual(found, [], 'too deep to be discovered at depth 2');
  });

  test('skips node_modules and hidden directories', () => {
    mkproj('node_modules/pkg');
    mkproj('.cache/x');
    const keep = mkproj('real');
    const found = discoverClaudeProjectDirs([base], 4);
    assert.deepStrictEqual(found, [keep]);
  });
});

suite('sessionReader — mergeDiscovered', () => {
  const group = (cwd: string, sessionCount: number): WorkspaceGroup => ({
    dirName: cwd,
    dirPath: '/sessions',
    cwd,
    label: path.basename(cwd),
    group: 'g',
    sessionCount,
    lastActivity: 1,
  });

  test('appends discovered dirs that have no session group', () => {
    const groups = [group('/ws/has-sessions', 3)];
    const merged = mergeDiscovered(groups, ['/ws/has-sessions', '/ws/fresh'], ['/ws']);

    assert.strictEqual(merged.length, 2);
    const fresh = merged.find((g) => g.cwd === '/ws/fresh');
    assert.ok(fresh);
    assert.strictEqual(fresh!.sessionCount, 0, 'placeholder has no sessions');
    assert.strictEqual(fresh!.group, 'fresh', 'group derived from root');
  });

  test('does not duplicate a dir that already has sessions', () => {
    const groups = [group('/ws/proj', 2)];
    const merged = mergeDiscovered(groups, ['/ws/proj'], ['/ws']);
    assert.strictEqual(merged.length, 1);
  });

  test('dedupes repeated discovered dirs', () => {
    const merged = mergeDiscovered([], ['/ws/x', '/ws/x'], ['/ws']);
    assert.strictEqual(merged.length, 1);
  });
});

suite('sessionReader — expandHome', () => {
  test('expands ~ and ~/...', () => {
    assert.strictEqual(expandHome('~'), os.homedir());
    assert.strictEqual(expandHome('~/Workspaces'), path.join(os.homedir(), 'Workspaces'));
  });

  test('leaves absolute and relative paths untouched', () => {
    assert.strictEqual(expandHome('/abs/path'), '/abs/path');
    assert.strictEqual(expandHome('relative/path'), 'relative/path');
  });
});
