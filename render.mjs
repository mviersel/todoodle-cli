import { idColumnWidth, label } from './store.mjs';
import { displayDay } from './tasks.mjs';

const shortcuts = [
  'j/k or ↑↓   Select task', 'h/l or ←→   Change day', 'g           Today',
  'Enter       Add task', 't           Add subtask', 'e           Rename',
  'Shift+E     Edit notes and title (✎ = has notes)',
  'Space / x   Complete or reopen', '-           In progress', '!           Toggle priority',
  '>           Copy to next day', 'd           Delete with confirmation',
  '/           Search all days', 'i           Show or hide task IDs', 'Esc         Cancel', 'q           Quit',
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
  const { day, picker, showIds, mode, text, message, details } = state;
  const { rows, index, across, action } = view;
  const paint = (code, line) => color ? `\x1b[${code}m${line}\x1b[0m` : line;
  const accent = line => paint('1;36', line);
  const dim = line => paint('2', line);
  const width = Math.max(1, Math.min(88, columns - 4));
  const rule = dim('─'.repeat(width));
  const idWidth = showIds ? idColumnWidth(rows) : 0;
  const title = action || (mode === 'Search' ? 'All days' : (day === today ? 'Today · ' : '') + displayDay(day));
  const lines = ['', `  ${accent('todoodle')}   ${title}   ${dim(`${rows.length} tasks`)}`, '  ' + rule];
  const size = Math.max(1, height - 8);
  const offset = Math.max(0, Math.min(index - Math.floor(size / 2), rows.length - size));
  if (details) lines.push(...renderDetails(details, columns, size));
  else if (mode === 'Help') lines.push(...shortcuts.map(s => '  ' + s));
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
    : 'Enter add   E notes   Space toggle   h/l day   / search   ? help   q quit';
  const prompt = details ? 'Tab title/notes   Enter newline   Ctrl+S save   Esc cancel'
    : mode === 'Help' ? 'Press ? or Esc to return'
    : mode === 'Delete' ? 'Delete task and its subtasks? y/N'
    : mode ? `${mode}: ${text}▏` : hint;
  lines.push('  ' + accent(prompt), '  ' + message);
  return '\x1b[H' + lines.slice(0, height).map(line => '\x1b[2K' + line).join('\r\n') + '\x1b[J';
}
