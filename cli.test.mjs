import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { add, allRows, find, label, listLines } from './store.mjs';
import { setStatus } from './tasks.mjs';
import { buildView } from './ui.mjs';
import { render } from './render.mjs';

test('search and picker resolve selection without mutating UI state during rendering', () => {
  const data = { next: 1, tasks: [] };
  const day = '2028-03-01';
  add(data, 'x Finished', day);
  add(data, 'Read', '2028-03-02');
  const state = Object.freeze({ day, selected: 1, mode: 'Search', text: 'rea', message: '', showIds: true });
  const screen = { columns: 80, height: 20, today: day, color: false };
  const view = buildView(data, state);
  assert.equal(view.rows[view.index].task.number, 2);
  const output = render(state, view, screen);
  assert.match(output, /All days/);
  assert.match(output, /› Thu 2028-03-02\s+2  \[ \]   Read/);
  assert.match(output, /Search: rea▏/);
  assert.equal(render(state, view, screen), output);

  const picker = { ...state, mode: '', picker: 'done' };
  const prompt = render(picker, buildView(data, picker), screen);
  assert.match(prompt, /Complete   1 tasks/);
  assert.doesNotMatch(prompt, /Finished/);
});

test('details rendering keeps the cursor visible without modifying editor fields', () => {
  const fields = [['A'], [...'abc'], [...'def']];
  const state = { day: '2028-03-01', details: { fields, line: 2, col: 1 }, message: '' };
  const view = buildView({ tasks: [] }, state);
  const output = render(state, view, { columns: 40, height: 10, today: state.day, color: true });
  assert.match(output, /Today · Wed 2028-03-01/);
  assert.match(output, /Notes: abc/);
  assert.match(output, /d▏ef/);
  assert.doesNotMatch(output, /Title: A/);
  assert.deepEqual(fields[2], [...'def']);
});

test('lookup preserves nested progress and reopening a completed parent resets descendants', () => {
  const data = { next: 1, tasks: [] };
  const day = '2028-03-01';
  const root = add(data, 'Release', day);
  const parent = add(data, 'Documentation', day, false, root.number);
  const leaf = add(data, 'x README', day, false, parent.number);
  const other = add(data, 'Tests', day, false, root.number);

  const nested = find(data, String(leaf.number));
  assert.equal(nested.task, leaf);
  assert.equal(nested.parent, parent);
  assert.equal(nested.root, root);
  assert.equal(nested.depth, 2);
  assert.equal(find(data, root.number).completedChildren, 1);
  assert.equal(find(data, root.number).status, 'todo');
  setStatus(find(data, other.number), 'done');
  const completed = find(data, root.number);
  assert.equal(root.status, 'todo');
  assert.equal(completed.status, 'done');
  assert.equal(completed.completedChildren, 2);
  setStatus(completed, 'todo');
  assert.equal(leaf.status, 'todo');
  assert.equal(other.status, 'todo');
  assert.equal(find(data, root.number).completedChildren, 0);
});

test('allRows orders days and siblings while lookup returns live arrays for deletion', () => {
  const data = { next: 1, tasks: [] };
  const later = add(data, 'Later', '2028-03-01');
  const root = add(data, 'Zebra', '2028-02-29');
  const child = add(data, 'Child', root.day, false, root.number);
  const first = add(data, 'Apple', root.day);
  const rows = allRows(data);
  assert.deepEqual(rows.map(r => r.task.number), [first.number, root.number, child.number, later.number]);
  assert.equal(rows[1].siblings, data.tasks);
  assert.equal(rows[2].siblings, root.children);
  for (const task of [child, root]) {
    const row = find(data, task.number);
    assert.equal(row.siblings, task === child ? root.children : data.tasks);
    row.siblings.splice(row.siblings.indexOf(row.task), 1);
    assert.throws(() => find(data, task.number), /No task with ID/);
  }
  assert.deepEqual(data.tasks, [later, first]);
});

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
  assert.match(run('list', '--date', '2028-02-29'), /^Tue 2028-02-29\n.*\[ \]   Read/);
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
