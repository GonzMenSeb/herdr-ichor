# Ichor

Herdr's default window in a near-black palette where red only means an agent's state, with four git views added to the right panel. The chrome is crypt `#121014`, terminals and panels sit on a void `#0b0a0c` sheet, and everything at rest is grey. A working agent breathes arterial red, an agent that needs you is alarm red, deletions stay red. Program marks are one colour. The panel stack gains a changes tree and a commit graph, and both open files in a read-only viewer or a blame pane.

![Ichor](preview.png)

## What you see

Colours by name: abyss `#060506`, void `#0b0a0c`, crypt `#121014`, ash `#1a171b`, smoke `#252126`, seam `#2e292f`, mute `#5c5459`, fog `#8f8589`, bone `#d9cfcf`, ivory `#f2ebe9`; reds clot `#3d0c12`, arterial `#d42a35`, alarm `#ff4545`, deletion `#d23f48` (ansi1); supports plum `#b46b9e`, copper `#c46a3c`, lichen `#7f9a6a`, dusk `#6f7fa8` (ansi4), amber `#c9a46b`, teal `#6f9a99`. UI type Geist, code and terminal MonaspiceNe Nerd Font.

Left to right:

- **Sidebar** (268 px, crypt), as Herdr's main: title row 46 px (logo, search, sidebar toggle), Spaces and Agents lists (equal weight), footer 32 px (machine picker, settings).
  - Spaces: rows radius 6; a grey dot or a letter on smoke instead of a colour; the selected row is smoke. Linked worktrees sit under their repo with a 1.5 px branch glyph in fog and the branch in mute. `↑2` ahead counts in mute.
  - Agents: "AGENTS" 11 px caps fog with the count in mute. Status sections Needs you (heading alarm), Done, Working, Idle (folded). Rows 30 px: a 20 px smoke tile (radius 5, crypt when the row is selected) with the agent mark 12 px in bone, the space name 15 px bone, the task 12 px fog, the time since the state changed 11 px mute, a 6 px status dot at the right. A row that needs you has a 2 px alarm rule on its left edge, inset 6 px top and bottom.
- **Tab bar** (46 px, crypt): inactive tabs fog with no fill until hovered; the active tab is void with a 1 px seam on its top and sides and 10x9 px feet whose seam arc curves into the sheet. A tab shows its program mark in one colour and its status dot. On the right: + , Files, Changes, Tree, Graph (28 px, radius 6), then the window buttons.
- **Sheet** (void, 8 px outer corners, 8 px margins): panes split by a 1 px seam; the focused pane has a 1 px ivory outline. Pane header 32 px: program mark 14 px (bone focused, fog otherwise), name, folder and branch 12 px mute, a worktree glyph 13 px fog before the branch on a linked worktree, the status dot at the right ("needs you" before it when blocked). Terminal padding 8 px top and bottom, 14 px sides; cursor arterial, selection clot.
- **Right panel** (368 px, a stack): Herdr's Files and Changes, then:
  - **Changes tree**: header 32 px ("CHANGES TREE" 11 px fog, `N files +A −D`), scope bar 32 px (segmented Working | Staged | Both | Branch, the branch and `↑ ↓` at right), then a tree of 26 px rows with 1 px seam indent guides at 14 px per level. Folder rows: chevron, folder icon, name, file count, summed `+ −`. File rows: status letter (M dusk, A lichen, D deletion red, R amber, ? mute), name (deleted: mute, struck through), `← old` for renames, a staged dot (filled, ring, ring with centre), `+N −N` mono 11 px, a 40x2 px bar split lichen/red on a seam track, log scaled.
  - **Graph**: header 32 px ("GRAPH", branch glyph and branch in bone, `↑ ↓`, Branch | All toggle, refresh). Rows 26 px: lanes 14 px each (max 10) drawn as 1.5 px paths with rounded elbows, HEAD's first-parent line in column 0 in bone, other lanes dusk, plum, lichen, amber, teal, fog pulled 22 % toward fog. Dots: HEAD an 11 px ivory ring, merges 9 px hollow rings, others 8 px filled. Up to 2 refs then `+N`: local branch a smoke pill in bone (checked out: ivory semibold), a matching remote as "origin" inside that pill, other remotes fog text, tags copper. Then the subject in bone, the short hash mono 11 px mute, the age 11 px fog.
- **Viewer** (a pane split right of the terminal): header 32 px (file icon, name bone, folder fog, language caps dim, line count, `@ rev`, Blame, Wrap, Copy path), then Herdr's editor read-only with Ichor syntax: keyword plum, function dusk, string lichen, number amber, type and constant ivory, comment and punctuation dim, operator and property fog.
- **Blame** (a pane split right): header 32 px (name, folder, "BLAME", `N commits`, Group | Every line, Open file). Rows: a 3 px age bar (seam to ivory by rank, uncommitted dusk), a 220 px gutter with short hash mute, author bone, short age mute at the start of each run and a seam rule through it, the line number dim, the code coloured as in the viewer. A 64 px strip at the bottom for the selected commit.

## How it behaves

- **Working**: a 6 px arterial dot looping opacity 0.3 to 1 over 2 s (sidebar, tab, pane header, hidden-tabs menu).
- **Blocked**: alarm dot, "needs you" 11 px alarm, and in the sidebar the alarm rule; the row moves to Needs you.
- **Done**: an ivory dot until the person looks.
- **Idle**: a 6 px mute ring in the sidebar; nothing on tabs.
- The sidebar's time column starts from the agent's reported `since` the first time it sees an agent, then from each change of state.
- Tab bar buttons toggle the panel stack child; Files and Changes follow the shared `workspace.panels`, Tree and Graph show whenever the layout has them.
- Changes tree: click a folder to fold it (remembered per repo); click a file to split the viewer right; right-click, Alt-click, the hover blame button or `b` split the blame right. Scope is remembered. Keys j/k, g/G, h/l, Enter/o/space, b, r, Escape.
- Graph: follows the focused pane's folder and machine. Click a commit to open its message, author, date, full hash (click copies) and changed files under it; click a file to open it at that commit. Keys j/k, g/G, Enter/space, Escape, y (copy hash), r, h (back to the terminal).
- Blame: hover lights the whole run; click selects the line and tints the commit's other lines in the gutter; the strip offers Show commit (a terminal below running `git show --stat --patch`) and File at commit. Keys j/k, ctrl-d/ctrl-u, g/G, n/p (next and previous run), Enter/o, s, Escape.
- Viewer and blame reload when the file changes; the graph and tree when the repo changes. Remote repos poll every 5 to 6 s while the window is visible.
- Nothing in the git views runs before the person first opens them.

## Built from

- `layouts/ichor.json`: Herdr's `main` (0.1.21) cloned, `title "Ichor"`, `theme "ichor"`, `ui_font "Geist"`, `font "MonaspiceNe Nerd Font"`, `terminal_padding [8, 14]`, every radius 8. Sidebar blocks use `ichor-side` with `props.part` top, spaces, agents, foot; the tabs block `ichor-tabs`; the pane frame header `ichor-pane` 32 px; the panel stack `files`, `changes`, then `{id: "tree", mod: "ichor-difftree", props: {bare: true}}` and `{id: "graph", mod: "ichor-graph", props: {bare: true}}`. The `space_marks` option's colour choice is labelled "Dot".
- `themes/ichor.json`: the colours above as Herdr tokens (`chrome` crypt, `surface` crypt, `raised` smoke, `border` seam, `muted` fog, `dim` mute, `accent` ivory, `working` arterial, `blocked` alarm, `done` ivory, `idle` mute) and the 16 terminal colours.
- `ichor-side`, `ichor-tabs`, `ichor-pane`: Herdr's `sheet-side`, `sheet-tabs`, `sheet-pane` with the look above. Program marks are `svg()` silhouettes in one colour; `codex`, `kiro`, `crush` are redrawn in `mods/ichor-side/agents/`. `ichor-pane` runs `git rev-parse --git-dir` and `--git-common-dir` once per folder to spot linked worktrees.
- `ichor-difftree`: `git status --porcelain=v2 -z`, `git diff --numstat -z` (with `--cached`, `HEAD`, or a merge base), `git for-each-ref`, `git merge-base`, `git grep --untracked -c` for new files' line counts; `watchFolder` on the repo.
- `ichor-graph`: `git log --topo-order -n 400`, `rev-parse`, `symbolic-ref`, `for-each-ref`, `worktree list --porcelain`, `rev-list --left-right --count`, `show-ref --head`, `show -s`, `diff-tree`; lanes from a pure `assignLanes()`; paths with `PathBuilder.stroke()` and `window.paint_path`; `watchFolder` on the git common dir.
- `ichor-view`: `EditorState.new({readonly: true})`, `readTextFile`, `git cat-file` for a `rev`.
- `ichor-blame`: `git blame --incremental`, `git rev-list --count`, `git cat-file`; parser ported from vscode-gitblame v14.0.0 (MIT) in `vendor/gitblame/`; a virtual list.
- Every git call: `--no-optional-locks -c core.fsmonitor=false`, `{cwd, on: machine}`, skipped under `checking()`.
- Viewer and blame are opened with `run("pane.split", {direction: "right", mod, props: {file, machine?, rev?, line?}})`. Palette entries: "Git graph" and "Changes tree" (`tab.new`).
- Art: 16 px line icons, 1.5 px strokes, `currentColor`.

## Watch out

- A container with `corners` may not have a border, so the sheet has none; the seam comes from the pane gaps and the active tab's feet.
- `svg()` draws a silhouette: brand pictures on a solid square come out as a blank tile. Redraw them.
- gpui-kit has no letter spacing; caps labels are untracked.
- No `setTimeout`: animate with `.loop` and `.frames`, poll with `cx.timer.every` and cancel it when `window().visible` is false.
- `git diff` against the working tree with index refresh off lists touched-but-unchanged files; Branch scope keeps only paths changed in a commit since the base or reported by status.
- `--topo-order`, not `--date-order`, or a 368 px panel fills with parallel lanes.
- Blame caps at 20,000 lines and cuts lines at 400 columns; the graph reads 400 commits; the tree 5,000 entries.
- `terminal.open` has no machine argument: Show commit on a remote space opens on the focused space's machine.
- Assumes `git` on the PATH. Without Monaspace, terminals use JetBrains Mono.

## Done when

- `herdr-app check` passes for every `mods/ichor-*`, and `layout.switch {name: "ichor"}` shows the window above.
- A Claude pane working shows a breathing arterial dot on its tab, its pane header and its sidebar row; a Codex pane asking for approval moves to Needs you with the alarm rule.
- No brand colour appears anywhere; every mark is one colour on a smoke tile.
- Tree shows the repo's changed files with correct `+ −`; a deleted file is struck through in red; clicking a file opens it read-only to the right.
- Graph draws lanes and merge curves for a repo with a merged branch, tags in copper, and a worktree glyph on a branch checked out elsewhere.
- Blame on a file shows authors per run and "You · uncommitted" on edited lines; Show commit opens `git show` below.
