export const STATUSES = {
  todo: { marker: '', label: 'To do' },
  doing: { marker: '-', label: 'In progress' },
  done: { marker: 'x', label: 'Done' },
};

const statusOrder = Object.keys(STATUSES);
const alphabetical = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

export function byTitle(a, b) {
  return alphabetical.compare(a.title, b.title);
}

export function parseTitle(text) {
  const trimmed = text.trimStart();
  const match = trimmed.match(/^([-!>x])\s+/);
  const marker = match?.[1];
  return {
    title: (match ? trimmed.slice(match[0].length) : trimmed).trim(),
    status: statusOrder.find((key) => STATUSES[key].marker === marker),
    priority: marker === '!',
    copy: marker === '>',
  };
}

export function createTask(title, status) {
  return { id: crypto.randomUUID(), title, status: status || 'todo', notes: '', deadline: '', children: [] };
}

export function migrateTasks(tasks) {
  for (const task of tasks) {
    if (task.status === 'blocked') {
      task.status = 'todo';
      task.priority = true;
    }
    migrateTasks(task.children);
  }
}

export function insertChild(parent, child, index = parent.children.length) {
  if (parent.status === 'done') parent.status = 'todo';
  parent.children.splice(index, 0, child);
}

function orderedSiblings(tasks, sortMode, progress) {
  return [...tasks].sort((a, b) => {
    const completionOrder = Number(progress.get(b).status === 'done') - Number(progress.get(a).status === 'done');
    if (completionOrder || sortMode === 'manual') return completionOrder;
    const priorityOrder = Number(Boolean(b.priority)) - Number(Boolean(a.priority));
    if (priorityOrder) return priorityOrder;
    const order = byTitle(a, b);
    return sortMode === 'za' ? -order : order;
  });
}

function measureProgress(task, progress) {
  let completedChildren = 0;
  for (const child of task.children) {
    if (measureProgress(child, progress).status === 'done') completedChildren += 1;
  }
  const status = completedChildren > 0 && completedChildren === task.children.length ? 'done' : task.status;
  const result = { status, completedChildren };
  progress?.set(task, result);
  return result;
}

export function findTask(tasks, id) {
  const number = String(id);
  function visit(siblings, parent, root, depth) {
    for (const task of siblings) {
      if (String(task.number) === number) {
        return { task, siblings, parent, root: root ?? task, depth, ...measureProgress(task) };
      }
      if (task.children.length) {
        const found = visit(task.children, task, root ?? task, depth + 1);
        if (found) return found;
      }
    }
  }
  return visit(tasks, null, null, 0);
}

export function rowsForDay(tasks, day, sortMode = 'az') {
  return rowsForRoots(tasks, tasks.filter(task => task.day === day), sortMode);
}

export function rowsForAllDays(tasks) {
  const groups = Map.groupBy(tasks, task => task.day);
  return [...groups.keys()].sort().flatMap(day => rowsForRoots(tasks, groups.get(day), 'az'));
}

// Keep the full root array as siblings so mutations affect the original tree.
function rowsForRoots(tasks, roots, sortMode) {
  const progress = new Map();
  for (const task of roots) measureProgress(task, progress);

  const rows = [];
  function visit(task, siblings, parent, root, depth) {
    const row = { task, siblings, parent, root: root ?? task, depth, ...progress.get(task) };
    rows.push(row);

    for (const child of orderedSiblings(task.children, sortMode, progress)) {
      visit(child, task.children, task, row.root, depth + 1);
    }
  }

  for (const task of orderedSiblings(roots, sortMode, progress)) {
    visit(task, tasks, null, null, 0);
  }
  return rows;
}

export function searchTasks(tasks, query, currentDay) {
  const term = query.trim().toLocaleLowerCase();
  if (!term) return [];

  const matches = [];
  function visit(task, day, parentTitle) {
    if (task.title.toLocaleLowerCase().includes(term)) {
      matches.push({ id: task.id, title: task.title, day, parentTitle });
    }
    for (const child of task.children) visit(child, day, task.title);
  }

  for (const task of tasks) visit(task, task.day, '');
  return matches.sort((a, b) => Number(b.day === currentDay) - Number(a.day === currentDay)
    || a.day.localeCompare(b.day)
    || alphabetical.compare(a.title, b.title));
}

export function prioritize(task, siblings) {
  task.priority = true;
  siblings.splice(siblings.indexOf(task), 1);
  siblings.unshift(task);
}

function copyTask(task) {
  const { day, copiedToDays, ...copy } = task;
  return { ...copy, id: crypto.randomUUID(), children: task.children.map(copyTask) };
}

export function copyTaskToDay(tasks, task, day) {
  const copiedToDays = task.copiedToDays ?? [];
  if (copiedToDays.includes(day)) return false;

  tasks.push({ ...copyTask(task), day });
  task.copiedToDays = [...copiedToDays, day];
  return true;
}

export function setStatus(row, status) {
  const { task } = row;
  if (!task.children.length) {
    task.status = status;
    return;
  }

  task.status = status === 'done' ? 'todo' : status;
  if (status === 'done' || row.status === 'done') {
    function updateDescendants(parent) {
      for (const child of parent.children) {
        child.status = child.children.length || status !== 'done' ? 'todo' : 'done';
        updateDescendants(child);
      }
    }
    updateDescendants(task);
  }
}

export function cycleStatus(row) {
  setStatus(row, row.status === 'doing' ? 'done' : 'doing');
}

function neighboringSibling(row, rows, offset) {
  const group = rows.filter((sibling) => sibling.parent === row.parent);
  return group[group.indexOf(row) + offset];
}

export function moveTask(row, offset, rows) {
  const { task, siblings } = row;
  const neighbor = neighboringSibling(row, rows, offset);
  if (!neighbor || (neighbor.status === 'done') !== (row.status === 'done')) return false;

  const taskIndex = siblings.indexOf(task);
  const neighborIndex = siblings.indexOf(neighbor.task);
  siblings[taskIndex] = neighbor.task;
  siblings[neighborIndex] = task;
  return true;
}

export function indent(row, rows) {
  const { task, siblings } = row;
  const previous = neighboringSibling(row, rows, -1)?.task;
  if (!previous) return false;
  siblings.splice(siblings.indexOf(task), 1);
  delete task.day;
  insertChild(previous, task);
  return true;
}

export function outdent(row, parentRow) {
  if (!parentRow) return false;
  const { task, siblings } = row;
  siblings.splice(siblings.indexOf(task), 1);
  if (!parentRow.parent) task.day = parentRow.task.day;
  parentRow.siblings.splice(parentRow.siblings.indexOf(parentRow.task) + 1, 0, task);
  return true;
}

export function dateKey(date = new Date()) {
  const year = String(date.getFullYear()).padStart(4, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

const weekdays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function displayDay(key) {
  return `${weekdays[localDate(key).getDay()]} ${key}`;
}

export function localDate(key) {
  const [year, month, day] = key.split('-').map(Number);
  const date = new Date(0);
  date.setFullYear(year, month - 1, day);
  date.setHours(12, 0, 0, 0);
  return date;
}

export function shiftDay(key, amount) {
  const date = localDate(key);
  date.setDate(date.getDate() + amount);
  return dateKey(date);
}

export function shiftMonth(key, amount) {
  const date = localDate(key);
  const day = date.getDate();
  date.setDate(1);
  date.setMonth(date.getMonth() + amount + 1, 0);
  date.setDate(Math.min(day, date.getDate()));
  return dateKey(date);
}
