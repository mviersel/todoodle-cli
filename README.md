# Todoodle for the terminal

**`tdl` is short for `todoodle`.** Once set up, you can use either name in
every example below. `tdl` opens the interactive list, and `tdl today` prints
the same tasks as `todoodle today`.

## Installation

Download the binary for your OS and CPU from [Releases](https://github.com/mviersel/todoodle-cli/releases).
On Linux or macOS, rename it to `todoodle` and run `chmod +x todoodle`.
On Windows, rename it to `todoodle.exe`. Put it on your PATH to run it anywhere.
These binaries include Node.js. The macOS builds are ad hoc signed, and Windows
builds are unsigned, so your OS may show a security warning.

### Enable `tdl`

- **Linux or macOS:** Run `ln -s todoodle tdl` in the directory containing
  the installed `todoodle` binary.
- **Windows PowerShell:** Run `Set-Alias tdl todoodle` for the current session.
  Add the same line to your PowerShell profile (`$PROFILE`) to keep it.
- **From source:** With Node.js 22.12+, run `npm link` in this repository
  to install both commands. You can also run `./todoodle` directly without
  installing any runtime dependencies.

## Try the same list three ways

```sh
todoodle add "Try the picker" -p
tdl add "Explore the keyboard shortcuts"
tdl today
tdl done
todoodle
```

`add` is a subcommand, the quoted title is one argument, and `-p` is
short for `--priority`. `today` prints the list and returns to your shell.
`done` opens a picker: choose with j/k or arrows and confirm with Enter.
Press `i` in the interactive list or picker to show or hide task IDs.
IDs start hidden each session. Printed lists like `tdl list` always show
them. Use `todoodle done 2` to finish task 2 directly. IDs stay attached
to tasks as they move.

With no arguments you stay in the interactive list. Enter starts a new
task and Enter saves it. Try `t` for a subtask, Space to toggle completion,
`>` to copy to tomorrow, `l` to see tomorrow and `h` to return. The original
shows `[>]` until completed. Press `/`
to search, `?` for shortcuts, `q` to quit. Esc cancels an edit or closes
help and stays in the app. Ctrl+C also leaves the app running.

`✎` in the right-hand column means a task has notes. Use `e` for a quick rename.
**Shift+E** opens the selected task with the
cursor in its notes. Use Tab to switch between notes and title, arrow keys
to move, Enter for a new note line, Ctrl+S to save, or Esc to discard.
While editing, `q` types a letter.

Completing or reopening a parent also updates its children.

```sh
todoodle --help
todoodle add "Plan the weekend" --tomorrow
todoodle tomorrow
todoodle search weekend
todoodle open --json | less
```

## Collections

Press `c` from a daily list to keep records such as books read or gift ideas.
Press `n` for a plain list or `N` for a checklist, type a collection name
and press Enter to create and open it.
Enter opens an existing collection or adds an entry inside one. Esc goes
back one level, returning to the day you were viewing.

In a checklist, press `-` to mark the selected entry in progress `[-]`.
It stays with the unfinished entries until you press Space or `x` to
complete it `[x]`. Press Space or `x` again to reopen it `[ ]`.
Press `C` on a collection or inside it to switch between the two formats.
Switching to a plain list hides progress and preserves it for later.

Collection names and entries sort A–Z. Checked entries float to the top,
with each group sorted A–Z. Daily tasks and subtasks also show completed
items first, then sort by priority and title within each group.

Entries default to today's local date. Use `D` to
change the date (`YYYY-MM-DD`), `E` to edit notes and title (Ctrl+S saves),
and `/` to search titles, notes or dates within the collection. Use `e` to
rename a collection or entry, and `d` then `y` to delete it. Deleting a
collection removes all its entries.

```sh
tdl collection "Books read" add "Dune"
tdl collection "Packing" add "Passport" --checklist
tdl collection "Books read" add "The Hobbit" --date 2025-11-30
tdl collections
tdl collection "Books read"
tdl collection "Books read" --json
```

The first `add` creates the collection. Names are case-insensitive.
Collections share `tasks.json` with daily lists but have their own IDs
and stay out of task searches and daily counts. Checkmarks are independent
of daily tasks.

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

## Releases

Open **Actions → Release → Run workflow** on `main`. Choose `current` for
the first `v0.1.0` release, or `patch`, `minor`, or `major` to bump the
version. After all five builds pass, the workflow pushes the version commit
(if needed) and tag together, then publishes binaries, SHA256SUMS and generated
release notes. Repository rules must allow GitHub Actions to push these changes.

Alternatively, push a tag matching the version in `package.json` (for example
`v0.1.0`). This also works when version changes must go through a pull request.
If publication fails after a manual run pushes the tag, use the existing tag
and the run's build artifacts to finish the release. Artifacts expire after one day.

To build locally, use Node.js 26, run `npm ci --ignore-scripts`, then
`npm run build`. This bundles the CLI with esbuild, creates a native Node.js
single executable for the current machine and runs the CLI tests against it.
