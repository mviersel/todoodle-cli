import { emitKeypressEvents } from 'node:readline';
import { stdin, stdout } from 'node:process';
import { dateKey, rowsForDay, setStatus, shiftDay } from './tasks.mjs';
import { add, allRows, change, copy, find, label, load, titleOf } from './store.mjs';

const shortcuts = [
  'j/k or ↑↓   Select task', 'h/l or ←→   Change day', 'g           Today',
  'Enter       Add task', 't           Add subtask', 'e           Rename',
  'Space / x   Complete or reopen', '-           In progress', '!           Toggle priority',
  '>           Copy to next day', 'd           Delete with confirmation',
  '/           Search all days', 'Esc         Cancel', 'q           Quit',
];

export function interactive(day, picker) {
  if (!stdin.isTTY || !stdout.isTTY) throw Error('Interactive mode needs a terminal. Try todoodle today or pass a task ID.');
  let data = load();
  let selected, mode = '', text = '', message = '', rows, index;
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
    const rule = dim('─'.repeat(Math.max(1, Math.min(88, stdout.columns - 4))));
    const title = action || (mode === 'Search' ? 'All days' : (day === dateKey() ? 'Today · ' : '') + day);
    const lines = ['', `  ${accent('todoodle')}   ${title}   ${dim(`${rows.length} tasks`)}`, '  ' + rule];
    const size = Math.max(1, height - 8);
    const offset = Math.max(0, Math.min(index - Math.floor(size / 2), rows.length - size));
    if (mode === 'Help') lines.push(...shortcuts.map(s => '  ' + s));
    else if (!rows.length) lines.push(dim(across() ? '  No matching tasks.' : '  Nothing here yet. Press Enter to add a task.'));
    else for (const row of rows.slice(offset, offset + size)) {
      const line = (across() ? row.root.day + '  ' : '') + label(row);
      lines.push(row.task.number === selected ? accent('› ' + line) : '  ' + (row.status === 'done' ? dim(line) : line));
    }
    while (lines.length < height - 4) lines.push('');
    lines.push('  ' + rule);
    const hint = picker ? '↑↓ select   Enter confirm   Esc cancel'
      : 'Enter add   Space toggle   h/l day   / search   ? help   q quit';
    const prompt = mode === 'Help' ? 'Press ? or Esc to return'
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
    if (key.ctrl && name === 'c') return quit();
    if (name === 'escape' || mode === 'Help') {
      if (!mode) return quit();
      mode = '';
      text = '';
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
