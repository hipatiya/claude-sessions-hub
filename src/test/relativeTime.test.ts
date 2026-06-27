import * as assert from 'assert';
import { relativeTime } from '../sessionTree';

const SEC = 1000;
const MIN = 60 * SEC;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

/** ms timestamp `delta` milliseconds in the past, relative to now. */
function ago(delta: number): number {
  return Date.now() - delta;
}

suite('relativeTime', () => {
  test('returns "unknown" for a falsy timestamp', () => {
    assert.strictEqual(relativeTime(0), 'unknown');
  });

  test('returns "just now" under a minute', () => {
    assert.strictEqual(relativeTime(ago(5 * SEC)), 'just now');
    assert.strictEqual(relativeTime(ago(59 * SEC)), 'just now');
  });

  test('crosses into minutes at the 60s boundary', () => {
    assert.strictEqual(relativeTime(ago(MIN + SEC)), '1m ago');
    assert.strictEqual(relativeTime(ago(5 * MIN)), '5m ago');
    assert.strictEqual(relativeTime(ago(59 * MIN)), '59m ago');
  });

  test('crosses into hours at the 60m boundary', () => {
    assert.strictEqual(relativeTime(ago(HOUR + MIN)), '1h ago');
    assert.strictEqual(relativeTime(ago(2 * HOUR)), '2h ago');
    assert.strictEqual(relativeTime(ago(23 * HOUR)), '23h ago');
  });

  test('crosses into days at the 24h boundary', () => {
    assert.strictEqual(relativeTime(ago(DAY + HOUR)), '1d ago');
    assert.strictEqual(relativeTime(ago(3 * DAY)), '3d ago');
    assert.strictEqual(relativeTime(ago(29 * DAY)), '29d ago');
  });

  test('crosses into months at the 30d boundary', () => {
    assert.strictEqual(relativeTime(ago(30 * DAY + HOUR)), '1mo ago');
    assert.strictEqual(relativeTime(ago(60 * DAY)), '2mo ago');
  });
});
