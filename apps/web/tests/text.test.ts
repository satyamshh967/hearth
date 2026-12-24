import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fromServerTime, keepRecent, replaceWord } from '../src/services/text.ts';

test('replaces whole words in any case', () => {
  assert.equal(replaceWord('Matt took matt, not matte.', 'matt', 'Mat'), 'Mat took Mat, not matte.');
});

test('user text is never treated as a pattern', () => {
  assert.equal(replaceWord('Is it C++ (really)?', 'C++', 'Rust'), 'Is it Rust (really)?');
  assert.equal(replaceWord('costs five', 'five', '$& $1'), 'costs $& $1');
  assert.equal(replaceWord('unchanged', '', 'x'), 'unchanged');
});

test('works for scripts without ASCII letters', () => {
  assert.equal(replaceWord('आप रोटी खाओ', 'रोटी', 'Roti'), 'आप Roti खाओ');
});

test('the on-screen list stays bounded and keeps the newest', () => {
  const list = Array.from({ length: 500 }, (_, i) => i);
  const next = keepRecent(list, 500);
  assert.equal(next.length, 500);
  assert.equal(next.at(-1), 500);
  assert.equal(next[0], 1);
});

test('times from the database are UTC, whatever the local time zone', () => {
  assert.equal(fromServerTime('2026-12-24 10:46:19').toISOString(), '2026-12-24T10:46:19.000Z');
});
