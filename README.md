# Todoodle for the terminal

Node.js 22.12+; no dependencies. Run `./todoodle` from this directory or
use `todoodle` if it's on your PATH.

## Try the same list three ways

```sh
todoodle add "Try the picker" -p
todoodle add "Explore the keyboard shortcuts"
todoodle today
todoodle done
todoodle
```

`add` is a subcommand, the quoted title is one argument, and `-p` is
short for `--priority`. `today` prints the list and returns to your shell.
`done` opens a picker: choose with j/k or arrows and confirm with Enter.
If you already know the number in the left column, `todoodle done 2`
finishes task 2 directly. Numbers stay attached to tasks as they move.

With no arguments you stay in the interactive list. Enter starts a new
task and Enter saves it. Try `t` for a subtask, Space to toggle completion,
`>` to copy to tomorrow, `l` to see tomorrow and `h` to return. Press `/`
to search, `?` for shortcuts, `q` to quit. Rename with `e` and Backspace.
Completing or reopening a parent also updates its children.

```sh
todoodle --help
todoodle add "Plan the weekend" --tomorrow
todoodle tomorrow
todoodle search weekend
todoodle open --json | less
```

## How it works

- `todoodle` is the executable. Follow `parseArgs` through `main()` to see
  how a command chooses a single action or starts `interactive()`.
- `ui.mjs` listens for terminal keypresses and redraws the list.
- `tasks.mjs` is a standalone copy of the desktop task logic.
- `store.mjs` handles numeric IDs and saves each change in
  `~/.config/todoodle-cli/tasks.json`. This format is separate from the
  desktop app. A running TUI refreshes on the next keypress.

To experiment with a disposable list, start a subshell with
`(export TODOODLE_HOME="$(mktemp -d)"; todoodle)` or set `TODOODLE_HOME`
to a dedicated test directory. Run `npm test` for isolated CLI tests.
