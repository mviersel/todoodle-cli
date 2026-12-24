import { closeSync, mkdirSync, openSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { copyTaskToDay, createTask, insertChild, parseTitle, rowsForDay, shiftDay } from './tasks.mjs';

const file = join(process.env.TODOODLE_HOME || join(homedir(), '.config', 'todoodle-cli'), 'tasks.json');

export function load() {
  try {
    const data = JSON.parse(readFileSync(file, 'utf8'));
    if (!Array.isArray(data.tasks) || !Number.isSafeInteger(data.next)) throw Error('Invalid task file');
    return data;
  } catch (error) {
    if (error.code === 'ENOENT') return { next: 1, tasks: [] };
    throw error;
  }
}

// Each action operates on fresh data, even when the TUI has been open for hours.
export function change(action) {
  mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
  const tmp = file + '.tmp';
  let fd;
  let saved = false;
  try {
    fd = openSync(tmp, 'wx', 0o600);
    const data = load();
    const result = action(data);
    writeFileSync(fd, JSON.stringify(data, null, 2));
    renameSync(tmp, file);
    saved = true;
    return result;
  } catch (error) {
    if (error.code === 'EEXIST') throw Error(`Save in progress. Try again. Lock: ${tmp}`);
    throw error;
  } finally {
    if (fd !== undefined) {
      closeSync(fd);
      if (!saved) rmSync(tmp, { force: true });
    }
  }
}

export function allRows(data) {
  return [...new Set(data.tasks.map(t => t.day))].sort().flatMap(day => rowsForDay(data.tasks, day));
}

export function find(data, id) {
  const row = allRows(data).find(r => String(r.task.number) === String(id));
  if (!row) throw Error(`No task with ID ${id}`);
  return row;
}

export function titleOf(text) {
  const title = text.replace(/[\x00-\x1f\x7f-\x9f]/g, ' ').trim();
  if (!title) throw Error('Enter a task title');
  return title;
}

export function add(data, text, day, priority, parent) {
  const parsed = parseTitle(text);
  const task = createTask(titleOf(parsed.title), parsed.status);
  task.number = data.next++;
  task.priority = Boolean(priority || parsed.priority);
  if (parent) insertChild(find(data, parent).task, task);
  else {
    task.day = day;
    data.tasks.push(task);
  }
  if (parsed.copy) copy(data, task, day);
  return task;
}

export function copy(data, task, day) {
  const target = shiftDay(day, 1);
  if (!copyTaskToDay(data.tasks, task, target)) throw Error('Already copied to ' + target);
  function numberCopy(item) {
    item.number = data.next++;
    item.children.forEach(numberCopy);
  }
  numberCopy(data.tasks.at(-1));
}

export function label({ task, depth, status }, idWidth = 0) {
  const mark = status === 'done' ? 'x' : task.copiedToDays?.length ? '>' : status === 'doing' ? '-' : ' ';
  const id = idWidth ? String(task.number).padStart(idWidth) + '  ' : '';
  return `${id}${'  '.repeat(depth)}[${mark}] ${task.priority ? '!' : ' '} ${task.title}`;
}

export function idColumnWidth(rows) {
  return rows.reduce((max, r) => Math.max(max, String(r.task.number).length), 3);
}

export function listLines(rows, across) {
  const width = idColumnWidth(rows);
  const lines = rows.map(row => (across ? row.root.day + ' ' : '') + label(row, width));
  const end = lines.reduce((max, line) => Math.max(max, [...line].length), 0);
  return lines.map((line, i) => rows[i].task.notes?.trim()
    ? line + ' '.repeat(end - [...line].length + 2) + '✎' : line);
}
