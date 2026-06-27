import * as assert from 'assert';
import {
  TagMap,
  distinctTags,
  tagsForCwd,
  matchesSelection,
  withTag,
  withoutTag,
} from '../tags';

const MAP: TagMap = {
  '/ws/a': ['client', 'active'],
  '/ws/b': ['active'],
  '/ws/c': [],
};

suite('tags — distinctTags', () => {
  test('returns the sorted union of all tags', () => {
    assert.deepStrictEqual(distinctTags(MAP), ['active', 'client']);
  });

  test('returns an empty array for an empty map', () => {
    assert.deepStrictEqual(distinctTags({}), []);
  });
});

suite('tags — tagsForCwd', () => {
  test('returns assigned tags', () => {
    assert.deepStrictEqual(tagsForCwd(MAP, '/ws/a'), ['client', 'active']);
  });

  test('returns an empty array for an unknown cwd', () => {
    assert.deepStrictEqual(tagsForCwd(MAP, '/ws/zzz'), []);
  });
});

suite('tags — matchesSelection', () => {
  test('"all" matches everything', () => {
    assert.ok(matchesSelection(MAP, '/ws/a', { kind: 'all' }));
    assert.ok(matchesSelection(MAP, '/ws/zzz', { kind: 'all' }));
  });

  test('"tag" matches only workspaces carrying that tag', () => {
    assert.ok(matchesSelection(MAP, '/ws/a', { kind: 'tag', tag: 'client' }));
    assert.ok(!matchesSelection(MAP, '/ws/b', { kind: 'tag', tag: 'client' }));
  });

  test('"untagged" matches workspaces with no tags or unknown cwds', () => {
    assert.ok(matchesSelection(MAP, '/ws/c', { kind: 'untagged' }));
    assert.ok(matchesSelection(MAP, '/ws/zzz', { kind: 'untagged' }));
    assert.ok(!matchesSelection(MAP, '/ws/a', { kind: 'untagged' }));
  });
});

suite('tags — withTag / withoutTag', () => {
  test('withTag adds a tag, deduped and sorted, without mutating the input', () => {
    const next = withTag(MAP, '/ws/b', 'client');
    assert.deepStrictEqual(next['/ws/b'], ['active', 'client']);
    assert.deepStrictEqual(MAP['/ws/b'], ['active'], 'original map untouched');
  });

  test('withTag is idempotent for an already-present tag', () => {
    const next = withTag(MAP, '/ws/b', 'active');
    assert.deepStrictEqual(next['/ws/b'], ['active']);
  });

  test('withTag creates the entry for a new cwd', () => {
    const next = withTag(MAP, '/ws/new', 'fresh');
    assert.deepStrictEqual(next['/ws/new'], ['fresh']);
  });

  test('withoutTag removes a tag', () => {
    const next = withoutTag(MAP, '/ws/a', 'client');
    assert.deepStrictEqual(next['/ws/a'], ['active']);
  });

  test('withoutTag drops the key when the last tag is removed', () => {
    const next = withoutTag(MAP, '/ws/b', 'active');
    assert.ok(!('/ws/b' in next), 'empty entry removed entirely');
  });
});
