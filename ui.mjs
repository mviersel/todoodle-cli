import { emitKeypressEvents } from 'node:readline';
import { stdin, stdout } from 'node:process';
import { dateKey, rowsForDay, setStatus, shiftDay } from './tasks.mjs';
import { add, allRows, change, copy, find, idColumnWidth, label, load, titleOf } from './store.mjs';

const shortcuts = [
  'j/k or ↑↓   Select task', 'h/l or ←→   Change day', 'g           Today',
  'Enter       Add task', 't           Add subtask', 'e           Rename',
  'Shift+E     Edit notes and title (✎ = has notes)',
  'Space / x   Complete or reopen', '-           In progress', '!           Toggle priority',
  '>           Copy to next day', 'd           Delete with confirmation',
  '/           Search all days', 'i           Show or hide task IDs', 'Esc         Cancel', 'q           Quit',
];

function detailsEditor(task) {
  const fields = [task.title, ...(task.notes ?? '').split(/\r?\n/)].map(s => [...s]);
  let line = 1, col = fields[1].length;

  function render(width, height) {
    const start = Math.max(0, line - height + 1);
    return fields.slice(start, start + height).map((chars, i) => {
      const n = start + i;
      const label = n === 0 ? 'Title: ' : n === 1 ? 'Notes: ' : '       ';
      const visible = chars.slice();
      if (n === line) visible.splice(col, 0, '▏');
      const left = n === line ? Math.max(0, col - width + 12) : 0;
      return '  ' + label + visible.slice(left).join('').replace(/[\x00-\x1f\x7f-\x9f]/g, ' ');
    });
  }

  function edit(ch, key) {
    const chars = fields[line];
    const move = n => {
      line = n;
      col = Math.min(col, fields[line].length);
    };
    if (key.ctrl && key.name === 's') {
      const title = titleOf(fields[0].join(''));
      const notes = fields.slice(1).map(row => row.join('')).join('\n');
      change(db => {
        const current = find(db, task.number).task;
        if (current.title !== task.title || current.notes !== task.notes)
          throw Error('Task changed elsewhere. Esc to cancel and reopen.');
        current.title = title;
        current.notes = notes.trim() ? notes : '';
      });
      return true;
    }
    if (key.name === 'tab') move(line ? 0 : 1);
    else if (key.name === 'up' && line) move(line - 1);
    else if (key.name === 'down' && line + 1 < fields.length) move(line + 1);
    else if (key.name === 'home') col = 0;
    else if (key.name === 'end') col = chars.length;
    else if (key.name === 'left' && col) col--;
    else if (key.name === 'right' && col < chars.length) col++;
    else if (key.name === 'return' || key.name === 'enter') {
      if (line) fields.splice(line + 1, 0, chars.splice(col));
      line++;
      col = 0;
    } else if (key.name === 'backspace') {
      if (col) chars.splice(--col, 1);
      else if (line > 1) {
        fields.splice(line--, 1);
        col = fields[line].length;
        fields[line] = fields[line].concat(chars);
      }
    } else if (key.name === 'delete') {
      if (col < chars.length) chars.splice(col, 1);
      else if (line && fields[line + 1]) fields[line] = chars.concat(fields.splice(line + 1, 1)[0]);
    } else if (ch && !key.ctrl && !key.meta && !/[\x00-\x1f\x7f-\x9f]/.test(ch)) {
      chars.splice(col, 0, ...ch);
      col += [...ch].length;
    }
  }
  return { render, edit };
}

export function interactive(day, picker) {
  if (!stdin.isTTY || !stdout.isTTY) throw Error('Interactive mode needs a terminal. Try todoodle today or pass a task ID.');
  let data = load();
  let showIds = false;
  let selected, mode = '', text = '', message = '', rows, index, details;
  const across = () => picker || mode === 'Search';
  const paint = (code, line) => process.env.NO_COLOR === undefined ? `\x1b[${code}m${line}\x1b[0m` : line;
  const accent = line => paint('1;36', line);
  const dim = line => paint('2', line);
  const action = { done: 'Complete', doing: 'Start', todo: 'Reopen' }[picker];

  function draw() {
    rows = across() ? allRows(data).filter(r => picker
      ? r.status !== picker : r.task.title.toLowerCase().includes(text.toLowerCase()))
      : rowsForDay(data.tasks, day);
    index = Math.max(0, rows.findIndex(r => r.task.number === selected));
    selected = rows[index]?.task.number;
    const height = stdout.rows;
    const width = Math.max(1, Math.min(88, stdout.columns - 4));
    const rule = dim('─'.repeat(width));
    const idWidth = showIds ? idColumnWidth(rows) : 0;
    const title = action || (mode === 'Search' ? 'All days' : (day === dateKey() ? 'Today · ' : '') + day);
    const lines = ['', `  ${accent('todoodle')}   ${title}   ${dim(`${rows.length} tasks`)}`, '  ' + rule];
    const size = Math.max(1, height - 8);
    const offset = Math.max(0, Math.min(index - Math.floor(size / 2), rows.length - size));
    if (details) lines.push(...details.render(stdout.columns, size));
    else if (mode === 'Help') lines.push(...shortcuts.map(s => '  ' + s));
    else if (!rows.length) lines.push(dim(across() ? '  No matching tasks.' : '  Nothing here yet. Press Enter to add a task.'));
    else for (const row of rows.slice(offset, offset + size)) {
      const titleLine = (across() ? row.root.day + '  ' : '') + label(row, idWidth);
      // Position by terminal column so wide characters don't shift the pencil.
      const note = row.task.notes?.trim() ? '  ✎' : '';
      const line = titleLine + `\x1b[${width}G\x1b[K` + note;
      lines.push(row.task.number === selected ? accent('› ' + line) : '  ' + (row.status === 'done' ? dim(line) : line));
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
    stdout.write('\x1b[H' + lines.slice(0, height).map(line => '\x1b[2K' + line).join('\r\n') + '\x1b[J');
  }

  function quit(result) {
    stdin.setRawMode(false);
    stdin.pause();
    stdin.off('keypress', keypress);
    stdout.off('resize', draw);
    stdout.write('\x1b[0m\x1b[?7h\x1b[?25h\x1b[?1049l');
    if (result) console.log(result);
  }

  function handle(ch, key) {
    message = '';
    const name = key.name;
    const row = rows[index];
    if (key.ctrl && name === 'c') return;
    if (name === 'escape' || mode === 'Help') {
      details = undefined;
      mode = '';
      text = '';
    } else if (details) {
      if (details.edit(ch, key)) {
        details = undefined;
        message = 'Task saved';
      }
    } else if (mode === 'Delete') {
      if (ch === 'y') change(db => {
        const { siblings, task } = find(db, selected);
        siblings.splice(siblings.indexOf(task), 1);
      });
      mode = '';
    } else if (name === 'up' || name === 'down' || (!mode && ['j', 'k'].includes(ch))) {
      const step = name === 'up' || ch === 'k' ? -1 : 1;
      selected = rows[index + step]?.task.number ?? selected;
    } else if (mode) {
      if (name === 'return') {
        if (mode === 'Search') {
          if (row) day = row.root.day;
        } else if (mode === 'Rename') {
          change(db => { find(db, selected).task.title = titleOf(text); });
        } else {
          selected = change(db => add(db, text, day, false, mode === 'Subtask' ? selected : null)).number;
        }
        mode = text = '';
      } else if (name === 'backspace') text = [...text].slice(0, -1).join('');
      else if (ch && !key.ctrl && !key.meta && !/[\x00-\x1f\x7f-\x9f]/.test(ch)) text += ch;
    } else if (ch === 'q') return quit();
    else if (ch === 'i') showIds = !showIds;
    else if (picker) {
      if (name === 'return' && row) {
        change(db => setStatus(find(db, selected), picker));
        return quit(`${action}: ${row.task.title}`);
      }
    } else if (ch === '?') mode = 'Help';
    else if (ch === '/') mode = 'Search';
    else if (ch === 'g') day = dateKey();
    else if (ch === 'h' || name === 'left') day = shiftDay(day, -1);
    else if (ch === 'l' || name === 'right') day = shiftDay(day, 1);
    else if (name === 'return') mode = 'Add';
    else if (row) {
      if (ch === 't') mode = 'Subtask';
      if (ch === 'd' || name === 'delete') mode = 'Delete';
      if (ch === 'e') { mode = 'Rename'; text = row.task.title; }
      if (ch === 'E') details = detailsEditor(row.task);
      if ([' ', 'x', '-', '!', '>'].includes(ch)) change(db => {
        const current = find(db, selected);
        if (ch === '!') current.task.priority = !current.task.priority;
        else if (ch === '>') {
          copy(db, current.task, day);
          message = 'Copied to ' + shiftDay(day, 1);
        } else setStatus(current, ch === '-' ? 'doing' : current.status === 'done' ? 'todo' : 'done');
      });
    }
    data = load();
    draw();
  }

  function keypress(ch, key) {
    try { handle(ch, key); }
    catch (error) {
      message = error.message;
      draw();
    }
  }
  emitKeypressEvents(stdin);
  stdin.setRawMode(true);
  stdin.on('keypress', keypress);
  stdout.on('resize', draw);
  stdout.write('\x1b[?1049h\x1b[?25l\x1b[?7l\x1b[2J');
  draw();
}
