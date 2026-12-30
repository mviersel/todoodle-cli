import { idColumnWidth, label } from './store.mjs';
import { displayDay } from './tasks.mjs';
import { entryCount, entryLabel } from './collections.mjs';

const shortcuts = [
  'j/k or ↑↓   Select task', 'h/l or ←→   Change day', 'g           Today',
  'Enter       Add task', 't           Add subtask', 'e           Rename',
  'Shift+E     Edit notes and title (✎ = has notes)',
  'Space / x   Complete or reopen', '-           In progress', '!           Toggle priority',
  '>           Copy to next day', 'd           Delete with confirmation',
  'c           Collections',
  '/           Search all days', 'i           Show or hide task IDs', 'Esc         Cancel', 'q           Quit',
];

const collectionShortcuts = [
  'Shift+N     New checklist', 'Shift+C     Switch between plain list and checklist',
  'Space / x   Check or uncheck an entry', '-           Mark in progress',
  'j/k or ↑↓   Select', 'n           New collection', 'Enter       Open collection or add entry',
  'e           Rename', 'Shift+E     Edit entry notes and title', 'Shift+D     Change date (YYYY-MM-DD)',
  'd           Delete with confirmation', '/           Search this list', 'Esc         Cancel or go back', 'q           Quit',
];

function renderDetails({ fields, line, col }, width, height) {
  const start = Math.max(0, line - height + 1);
  return fields.slice(start, start + height).map((chars, i) => {
    const n = start + i;
    const prefix = n === 0 ? 'Title: ' : n === 1 ? 'Notes: ' : '       ';
    const visible = chars.slice();
    if (n === line) visible.splice(col, 0, '▏');
    const left = n === line ? Math.max(0, col - width + 12) : 0;
    return '  ' + prefix + visible.slice(left).join('').replace(/[\x00-\x1f\x7f-\x9f]/g, ' ');
  });
}

export function render(state, view, { columns, height, today, color }) {
  const { day, picker, showIds, mode, text, message, details, browser } = state;
  const { rows, index, across, action, collection } = view;
  const paint = (code, line) => color ? `\x1b[${code}m${line}\x1b[0m` : line;
  const accent = line => paint('1;36', line);
  const dim = line => paint('2', line);
  const width = Math.max(1, Math.min(88, columns - 4));
  const rule = dim('─'.repeat(width));
  const idWidth = showIds && !browser ? idColumnWidth(rows) : 0;
  const title = browser ? collection?.title ?? 'Collections'
    : action || (mode === 'Search' ? 'All days' : (day === today ? 'Today · ' : '') + displayDay(day));
  const count = collection ? entryCount(collection, rows) : browser ? `${rows.length} ${rows.length === 1 ? 'list' : 'lists'}` : `${rows.length} tasks`;
  const lines = ['', `  ${accent('todoodle')}   ${title}   ${dim(count)}`, '  ' + rule];
  const size = Math.max(1, height - 8);
  const offset = Math.max(0, Math.min(index - Math.floor(size / 2), rows.length - size));
  if (details) lines.push(...renderDetails(details, columns, size));
  else if (mode === 'Help') lines.push(...(browser ? collectionShortcuts : shortcuts).map(s => '  ' + s));
  else if (browser) {
    if (!rows.length) lines.push(dim(mode === 'Search' ? '  No matches.'
      : collection ? '  Press Enter to add an entry.' : '  Press n for a plain list or N for a checklist.'));
    for (const row of rows.slice(offset, offset + size)) {
      const suffix = collection ? (row.notes ? '✎  ' : '') + row.day : entryCount(row);
      const labelText = collection ? entryLabel(collection, row) : row.title;
      const line = labelText + `\x1b[${Math.max(1, width - suffix.length + 2)}G\x1b[K` + suffix;
      lines.push(row === rows[index] ? accent('› ' + line) : '  ' + line);
    }
  }
  else if (!rows.length) lines.push(dim(across ? '  No matching tasks.' : '  Nothing here yet. Press Enter to add a task.'));
  else for (const row of rows.slice(offset, offset + size)) {
    const titleLine = (across ? displayDay(row.root.day) + '  ' : '') + label(row, idWidth);
    // Position by terminal column so wide characters don't shift the pencil.
    const note = row.task.notes?.trim() ? '  ✎' : '';
    const line = titleLine + `\x1b[${width}G\x1b[K` + note;
    lines.push(row === rows[index] ? accent('› ' + line) : '  ' + (row.status === 'done' ? dim(line) : line));
  }
  while (lines.length < height - 4) lines.push('');
  lines.push('  ' + rule);
  const hint = picker ? '↑↓ select   Enter confirm   i IDs   q quit'
    : collection?.checklist ? 'Enter add  Space check  - in progress  E notes  / search  ? help  Esc back'
    : collection ? 'Enter add  C checklist  e rename  E notes  D date  / search  ? help  Esc back'
    : browser ? 'n plain  N checklist  Enter open  C switch type  / search  ? help  Esc back'
    : 'Enter add  E notes  Space toggle  h/l day  c collections  / search  ? help  q quit';
  const deletion = collection ? 'Delete entry?' : browser ? 'Delete collection and all its entries?' : 'Delete task and its subtasks?';
  const prompt = details ? 'Tab title/notes   Enter newline   Ctrl+S save   Esc cancel'
    : mode === 'Help' ? 'Press ? or Esc to return'
    : mode === 'Delete' ? `${deletion} y/N`
    : mode ? `${mode}: ${text}▏` : hint;
  lines.push('  ' + accent(prompt), '  ' + message);
  return '\x1b[H' + lines.slice(0, height).map(line => '\x1b[2K' + line).join('\r\n') + '\x1b[J';
}
