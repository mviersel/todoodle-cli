import { emitKeypressEvents } from 'node:readline';
import { stdin, stdout } from 'node:process';
import { dateKey, displayDay, rowsForDay, setStatus, shiftDay } from './tasks.mjs';
import { add, allRows, change, copy, find, load, titleOf } from './store.mjs';
import { render } from './render.mjs';

function detailsEditor(task) {
  const fields = [task.title, ...(task.notes ?? '').split(/\r?\n/)].map(s => [...s]);
  let line = 1, col = fields[1].length;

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
  return { fields, get line() { return line; }, get col() { return col; }, edit };
}

export function buildView(data, { picker, mode, text, day, selected }) {
  const across = Boolean(picker) || mode === 'Search';
  const rows = across ? allRows(data).filter(r => picker
    ? r.status !== picker : r.task.title.toLowerCase().includes(text.toLowerCase()))
    : rowsForDay(data.tasks, day);
  const index = Math.max(0, rows.findIndex(r => r.task.number === selected));
  const action = { done: 'Complete', doing: 'Start', todo: 'Reopen' }[picker];
  return { rows, index, across, action };
}

export function interactive(day, picker) {
  if (!stdin.isTTY || !stdout.isTTY) throw Error('Interactive mode needs a terminal. Try todoodle today or pass a task ID.');
  const state = {
    day, picker, showIds: false, selected: undefined,
    mode: '', text: '', message: '', details: undefined,
  };
  let data = load();
  let view;

  function refresh() {
    view = buildView(data, state);
    state.selected = view.rows[view.index]?.task.number;
    draw();
  }

  function draw() {
    stdout.write(render(state, view, {
      columns: stdout.columns, height: stdout.rows, today: dateKey(), color: process.env.NO_COLOR === undefined,
    }));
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
    state.message = '';
    const { day, mode, text, selected, details } = state;
    const { rows, index, action } = view;
    const name = key.name;
    const row = rows[index];
    if (key.ctrl && name === 'c') return;
    if (name === 'escape' || mode === 'Help') {
      state.details = undefined;
      state.mode = '';
      state.text = '';
    } else if (details) {
      if (details.edit(ch, key)) {
        state.details = undefined;
        state.message = 'Task saved';
      }
    } else if (mode === 'Delete') {
      if (ch === 'y') change(db => {
        const { siblings, task } = find(db, selected);
        siblings.splice(siblings.indexOf(task), 1);
      });
      state.mode = '';
    } else if (name === 'up' || name === 'down' || (!mode && ['j', 'k'].includes(ch))) {
      const step = name === 'up' || ch === 'k' ? -1 : 1;
      state.selected = rows[index + step]?.task.number ?? selected;
    } else if (mode) {
      if (name === 'return') {
        if (mode === 'Search') {
          if (row) state.day = row.root.day;
        } else if (mode === 'Rename') {
          change(db => { find(db, selected).task.title = titleOf(text); });
        } else {
          state.selected = change(db => add(db, text, day, false, mode === 'Subtask' ? selected : null)).number;
        }
        state.mode = state.text = '';
      } else if (name === 'backspace') state.text = [...text].slice(0, -1).join('');
      else if (ch && !key.ctrl && !key.meta && !/[\x00-\x1f\x7f-\x9f]/.test(ch)) state.text += ch;
    } else if (ch === 'q') return quit();
    else if (ch === 'i') state.showIds = !state.showIds;
    else if (picker) {
      if (name === 'return' && row) {
        change(db => setStatus(find(db, selected), picker));
        return quit(`${action}: ${row.task.title}`);
      }
    } else if (ch === '?') state.mode = 'Help';
    else if (ch === '/') state.mode = 'Search';
    else if (ch === 'g') state.day = dateKey();
    else if (ch === 'h' || name === 'left') state.day = shiftDay(day, -1);
    else if (ch === 'l' || name === 'right') state.day = shiftDay(day, 1);
    else if (name === 'return') state.mode = 'Add';
    else if (row) {
      if (ch === 't') state.mode = 'Subtask';
      if (ch === 'd' || name === 'delete') state.mode = 'Delete';
      if (ch === 'e') { state.mode = 'Rename'; state.text = row.task.title; }
      if (ch === 'E') state.details = detailsEditor(row.task);
      if ([' ', 'x', '-', '!', '>'].includes(ch)) change(db => {
        const current = find(db, selected);
        if (ch === '!') current.task.priority = !current.task.priority;
        else if (ch === '>') {
          copy(db, current.task, day);
          state.message = 'Copied to ' + displayDay(shiftDay(day, 1));
        } else setStatus(current, ch === '-' ? 'doing' : current.status === 'done' ? 'todo' : 'done');
      });
    }
    data = load();
    refresh();
  }

  function keypress(ch, key) {
    try { handle(ch, key); }
    catch (error) {
      state.message = error.message;
      refresh();
    }
  }
  emitKeypressEvents(stdin);
  stdin.setRawMode(true);
  stdin.on('keypress', keypress);
  stdout.on('resize', draw);
  stdout.write('\x1b[?1049h\x1b[?25l\x1b[?7l\x1b[2J');
  refresh();
}
