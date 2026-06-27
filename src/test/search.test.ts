import * as assert from 'assert';
import { matchesQuery } from '../search';

suite('search — matchesQuery', () => {
  test('an empty or whitespace query matches anything', () => {
    assert.ok(matchesQuery('', ['anything']));
    assert.ok(matchesQuery('   ', ['anything']));
  });

  test('matches case-insensitively as a substring', () => {
    assert.ok(matchesQuery('AUTH', ['Fix the auth bug']));
    assert.ok(matchesQuery('juri', ['juripano']));
  });

  test('matches when any field hits', () => {
    assert.ok(matchesQuery('hipatiya', ['Fix bug', 'juripano', 'hipatiya', '⭐ mine']));
  });

  test('does not match when no field contains the query', () => {
    assert.ok(!matchesQuery('zzz', ['Fix bug', 'juripano', 'hipatiya']));
  });

  test('ignores undefined fields', () => {
    assert.ok(matchesQuery('auth', [undefined, 'auth flow']));
    assert.ok(!matchesQuery('auth', [undefined, undefined]));
  });

  test('trims the query before matching', () => {
    assert.ok(matchesQuery('  auth  ', ['auth']));
  });
});
