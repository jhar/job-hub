import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseCSV } from '../src/files.js';

test('parseCSV maps rows to header keys', () => {
  assert.deepEqual(parseCSV('a,b\n1,2\n'), [{ a: '1', b: '2' }]);
});

test('parseCSV handles quotes, escaped quotes, commas and newlines in fields', () => {
  const rows = parseCSV('name,note\r\n"Acme, Inc.","said ""hi""\nthen left"\r\n');
  assert.deepEqual(rows, [{ name: 'Acme, Inc.', note: 'said "hi"\nthen left' }]);
});

test('parseCSV skips blank lines and fills missing fields', () => {
  assert.deepEqual(parseCSV('a,b,c\n\n1\n'), [{ a: '1', b: '', c: '' }]);
});

test('parseCSV returns [] for empty input', () => {
  assert.deepEqual(parseCSV(''), []);
});
