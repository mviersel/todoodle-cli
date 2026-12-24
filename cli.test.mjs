import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { label, listLines } from './store.mjs';

test('hiding IDs removes the column but preserves subtask indentation', () => {
  const row = { task: { number: 42, title: 'Read' }, depth: 1, status: 'todo' };
  assert.equal(label(row), '  [ ]   Read');
  assert.equal(label(row, 3), ' 42    [ ]   Read');
});

test('titles and trailing note indicators align across priorities and ID widths', () => {
  const row = (number, title, notes, priority) => ({ task: { number, title, notes, priority }, depth: 0, status: 'todo' });
  assert.deepEqual(listLines([
    row(1, 'Read', 'First line\nSecond line'), row(1000, 'Write', 'draft', true),
    row(3, 'Walk', ' \n '), row(4, 'Run'),
  ]), [
    '   1  [ ]   Read   ✎',
    '1000  [ ] ! Write  ✎',
    '   3  [ ]   Walk',
    '   4  [ ]   Run',
  ]);
});

function sandbox(t) {
  const dir = mkdtempSync(join(tmpdir(), 'todoodle-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const binary = process.env.TODOODLE_BINARY;
  const entry = binary ? [] : [join(import.meta.dirname, 'todoodle')];
  return (...args) => execFileSync(binary || process.execPath, [...entry, ...args], {
    env: { ...process.env, TODOODLE_HOME: dir }, encoding: 'utf8', stdio: 'pipe',
  });
}

test('IDs survive sorting and status changes', t => {
  const run = sandbox(t);
  run('add', 'Walk');
  run('add', 'Coffee', '-p');
  const today = () => JSON.parse(run('today', '--json'));
  assert.deepEqual(today().map(r => r.id), [2, 1]);
  run('done', '1');
  assert.equal(today()[0].title, 'Walk');
  assert.equal(today()[0].status, 'done');
  run('undo', '1');
  assert.equal(today()[1].status, 'todo');
});

test('copies have different IDs; search spans days', t => {
  const run = sandbox(t);
  run('add', '> Read', '--date', '2028-02-28');
  assert.match(run('list', '--date', '2028-02-28'), /\[>\]   Read/);
  assert.match(run('list', '--date', '2028-02-29'), /\[ \]   Read/);
  run('done', '1');
  assert.match(run('list', '--date', '2028-02-28'), /\[x\]   Read/);
  const rows = JSON.parse(run('search', 'read', '--json'));
  assert.deepEqual(rows.map(r => [r.day, r.id]).sort(), [['2028-02-28', 1], ['2028-02-29', 2]]);
});

test('bad input leaves saved tasks alone', t => {
  const run = sandbox(t);
  run('add', 'Keep');
  const before = run('today');
  assert.throws(() => run('done', '9'));
  assert.throws(() => run('add', 'Oops', '--date', '2026-02-29'));
  assert.throws(() => run('add', '  '));
  assert.equal(run('today'), before);
});
