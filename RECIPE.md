# Ichor

Herdr's default window in a near-black palette where red only means an agent's state, with four git views added to the right panel. The chrome is crypt `#121014`, terminals and panels are void `#0b0a0c` cards on an abyss `#060506` canvas, and everything at rest is grey. Agents show their makers' own logos with no status dot; an agent that needs you makes its logo beat like a heart, and gets an alarm rule. Deletions stay red. The panel stack gains a changes tree and a commit graph, and both open files in a read-only viewer or a blame pane.

![Ichor](preview.png)

## What you see

Colours by name: abyss `#060506`, void `#0b0a0c`, crypt `#121014`, ash `#1a171b`, smoke `#252126`, seam `#2e292f`, mute `#5c5459`, fog `#8f8589`, bone `#d9cfcf`, ivory `#f2ebe9`; reds clot `#3d0c12`, arterial `#d42a35`, alarm `#ff4545`, deletion `#d23f48` (ansi1); supports plum `#b46b9e`, copper `#c46a3c`, lichen `#7f9a6a`, dusk `#6f7fa8` (ansi4), amber `#c9a46b`, teal `#6f9a99`. UI type Geist, code and terminal MonaspiceNe Nerd Font.

Left to right:

- **Sidebar** (255 px, crypt, then a 1 px ash line), as Herdr's main: title row 43 px (search, sidebar toggle), Spaces and Agents lists (equal weight), footer 39 px (machine picker, settings), split by 1 px ash lines.
  - Spaces: rows radius 6; a 7 px round dot in mute (fog when selected), or a letter on smoke, instead of a colour; names in bone, ivory when selected; the selected row is smoke. Linked worktrees sit under their repo with a 1.5 px branch glyph in fog and the branch in mute. `↑2` ahead counts in mute.
  - Agents: "AGENTS" 11 px caps fog with the count in mute. Status sections Needs you (heading alarm), Done, Working, Idle (folded). Rows 30 px: the agent's own logo 16 px in a 20 px slot (Herdr's program icon: a picture in its colours, or a tinted mark in bone), the space name 15 px bone, the task 12 px fog, the time since the state changed 11 px mute. No status dot. A row that needs you has a 2 px alarm rule on its left edge, inset 6 px top and bottom.
- **Tab bar** (43 px, crypt, then a 1 px ash line), everything centred on its middle: inactive tabs fog with no fill until hovered; the active tab is a 30 px void box with a 1 px seam border and 8 px corners, floating in the bar. A tab shows its lead program's logo (14 px in a 16 px slot), no status dot. Then +; on the right Files, Changes, Tree, Graph (28 px, radius 6, 12 px labels), a 1 px ash separator, and the window buttons as three 14 px hollow fog circles (Windows keeps its square buttons).
- **Panes** (on an abyss canvas, 6 px apart and 6 px from its edges): each pane is a void card with 8 px corners and a 1 px seam border; the focused pane has a 1 px ivory outline. Pane header 28 px with a 1 px seam line at 30 % under it: the program's logo 14 px in an 18 px slot 11 px from the edge (tinted marks bone when focused, fog otherwise), the name 12 px medium, then folder, a dot and the branch 12 px, fog on the focused pane and mute otherwise, with a worktree glyph 13 px after the dot on a linked worktree, and "needs you" 12 px alarm at the right when blocked. Terminal padding 8 px top and bottom, 14 px sides; cursor arterial, selection clot.
- **Right panel** (368 px, a void card with 8 px corners and a 1 px seam border, a stack): Herdr's Files and Changes, then:
  - **Changes tree**: header 32 px ("CHANGES TREE" 11 px fog, `N files` 12 px bone, `+A −D`, a 1 px ash line under it), scope bar 32 px (a 26 px segmented Working | Staged | Both | Branch with 12 px labels, the branch and `↑ ↓` mono 11 px mute at right, a 1 px ash line under it), then a tree of 26 px rows with 1 px seam indent guides at 14 px per level. Folder rows: chevron, folder icon, name, file count, summed `+ −`. File rows: status letter (M dusk, A lichen, D deletion red, R amber, ? mute), name (deleted: fog, struck through), `← old` for renames, a staged dot in every scope (filled or ring with centre in fog, a plain ring in mute), `+N −N` mono 11 px, a 40x2 px bar split lichen/red on a seam track, log scaled.
  - **Graph**: header 32 px ("GRAPH", branch glyph and branch in bone, `↑ ↓`, Branch | All toggle, refresh). Rows 26 px: lanes 14 px each (max 10) drawn as 1.5 px paths with rounded elbows, HEAD's first-parent line in column 0 in bone, other lanes dusk, plum, lichen, amber, teal, fog pulled 22 % toward fog. Dots: HEAD an 11 px ivory ring, merges 9 px hollow rings, others 8 px filled. Up to 2 refs then `+N`: local branch a smoke pill in bone (checked out: ivory semibold), a matching remote as "origin" inside that pill, other remotes fog text, tags copper. Then the subject in bone, the short hash mono 11 px mute, the age 11 px fog.
- **Viewer** (a pane split right of the terminal): header 32 px (file icon, name bone, folder fog, language caps dim, line count, `@ rev`, Blame, Wrap, Copy path), then Herdr's editor read-only with Ichor syntax: keyword plum, function dusk, string lichen, number amber, type and constant ivory, comment and punctuation dim, operator and property fog.
- **Blame** (a pane split right): header 32 px (name, folder, "BLAME", `N commits`, Group | Every line, Open file). Rows: a 3 px age bar (seam to ivory by rank, uncommitted dusk), a 220 px gutter with short hash mute, author bone, short age mute at the start of each run and a seam rule through it, the line number dim, the code coloured as in the viewer. A 64 px strip at the bottom for the selected commit.

## How it behaves

- **Blocked**: the logo beats: a native `loop` on its width and height from size to 136 %, period 1100 ms, ease-in (rests small, swells fast), inside a fixed slot so nothing moves (sidebar, tab, pane header, hidden-tabs menu). Plus "needs you" 11 px alarm and, in the sidebar, the alarm rule; the row moves to Needs you.
- **Working** and **Done**: the logo at full strength, still. No bar, dot or tint; Done rows sit under Done until you look.
- **Idle**: the logo at 45 % opacity, on rows, tabs and pane headers alike.
- The sidebar's time column starts from the agent's reported `since` the first time it sees an agent, then from each change of state.
- Tab bar buttons toggle the panel stack child; Files and Changes follow the shared `workspace.panels`, Tree and Graph show whenever the layout has them.
- Changes tree: click a folder to fold it (remembered per repo); click a file to split the viewer right; right-click, Alt-click, the hover blame button or `b` split the blame right. Scope is remembered. Keys j/k, g/G, h/l, Enter/o/space, b, r, Escape.
- Graph: follows the focused pane's folder and machine. Click a commit to open its message, author, date, full hash (click copies) and changed files under it; click a file to open it at that commit. Keys j/k, g/G, Enter/space, Escape, y (copy hash), r, h (back to the terminal).
- Blame: hover lights the whole run; click selects the line and tints the commit's other lines in the gutter; the strip offers Show commit (a terminal below running `git show --stat --patch`) and File at commit. Keys j/k, ctrl-d/ctrl-u, g/G, n/p (next and previous run), Enter/o, s, Escape.
- Viewer and blame reload when the file changes; the graph and tree when the repo changes. Remote repos poll every 5 to 6 s while the view is in sight.
- Nothing in the git views runs before the person first opens them.
- `sight.js` (in each git view): `inSight(mod)` is false when the window is hidden, the mod's layout block sits under a hidden node or an inactive stack child, or its pane is in another tab; when it can't find the mod it says true. Out of sight, polls and the tree's 1 s tick stop and file events only mark the view dirty. A `Keeper` checks every 30 s and, after `KEEP_MS` (5 min) out of sight, cancels the watches and drops the loaded data; `render` reads again when the view is back in sight (the viewer at the line it was on).

## Built from

- `layouts/ichor.json`: Herdr's `main` (0.1.21) cloned, `title "Ichor"`, `theme "ichor"`, `ui_font "Geist"`, `font "MonaspiceNe Nerd Font"`, `font_size 12`, `font_weight 400`, `font_weight_bold 700`, `terminal_line_height 1.15`, `terminal_padding [14, 8]` (Herdr reads it as sides, then top and bottom), every radius 8. The work column is the tab bar (43 px), a 1 px ash line, and a canvas row with 6 px padding holding the tab block (pane cards: `gap 6`, `border` seam, `focus` ivory, `corners` 8 on canvas, no veil) and the panel (368 px, `radius 8`, seam `border`, void) 6 px apart. The `pane_gaps` option defaults to 6 and offers Off (the old flat sheet), 4, 8 and 12. Sidebar blocks use `ichor-side` with `props.part` top, spaces, agents, foot; the tabs block `ichor-tabs`; the pane frame header `ichor-pane` 28 px; the panel stack `files`, `changes`, then `{id: "tree", mod: "ichor-difftree", props: {bare: true}}` and `{id: "graph", mod: "ichor-graph", props: {bare: true}}`. The `space_marks` option's colour choice is labelled "Dot".
- The layout root's `colors` holds the whole palette (every panel token, `background`, `terminal_foreground`, `selection`, `cursor`, `ring` and `ansi0`–`ansi15`), so the look needs no theme file. `themes/ichor.json` repeats it as a theme: the colours above as Herdr tokens (`chrome` crypt, `surface` crypt, `raised` smoke, `border` seam, `muted` fog, `dim` mute, `accent` ivory, `working` arterial, `blocked` alarm, `done` ivory, `idle` mute) and the 16 terminal colours.
- `ichor-side`, `ichor-tabs`, `ichor-pane`: Herdr's `sheet-side`, `sheet-tabs`, `sheet-pane` with the look above. Logos come from each program's `icon`: `image()` for pictures (`tint: false`), `svg()` in the text colour for marks. `programs.ichor.json` adds Qwen Code, Cline, Devin and Kilo Code (logos in `mods/ichor-side/icons/`, LobeHub MIT) and Aider and Droid (Herdr's generic mark). `ichor-pane` runs `git rev-parse --git-dir` and `--git-common-dir` once per folder to spot linked worktrees.
- `ichor-difftree`: `git status --porcelain=v2 -z`, `git diff --numstat -z` (with `--cached`, `HEAD`, or a merge base), `git for-each-ref`, `git merge-base`, `git grep --untracked -c` for new files' line counts; `watchFolder` on the repo.
- `ichor-graph`: `git log --topo-order -n 400`, `rev-parse`, `symbolic-ref`, `for-each-ref`, `worktree list --porcelain`, `rev-list --left-right --count`, `show-ref --head`, `show -s`, `diff-tree`; lanes from a pure `assignLanes()`; paths with `PathBuilder.stroke()` and `window.paint_path`; `watchFolder` on the git common dir.
- `ichor-view`: `EditorState.new({readonly: true})`, `readTextFile`, `git cat-file` for a `rev`.
- `ichor-blame`: `git blame --incremental`, `git rev-list --count`, `git cat-file`; parser ported from vscode-gitblame v14.0.0 (MIT) in `vendor/gitblame/`; a virtual list.
- Every git call: `--no-optional-locks -c core.fsmonitor=false`, `{cwd, on: machine}`, skipped under `checking()`.
- Viewer and blame are opened with `run("pane.split", {direction: "right", mod, props: {file, machine?, rev?, line?}})`. Palette entries: "Git graph" and "Changes tree" (`tab.new`).
- `layouts/ichor-glass.json`: `ichor.json` with `title "Ichor Glass"`, `window_blur: true`, `terminal_opacity: 0`, and these root `colors` changed: `background` `#0b0a0c99`, `canvas` `#06050633`, `chrome` and `surface` `#1210145c`, `hover` `#f2ebe90d`, `selected` `#f2ebe914`, `border` `#f2ebe917`. The sheet and the pane-gap panes swap `corners` for `radius 8` and a 1 px `border` hairline; panes have no gap and a 1 px `border` each, so the seam is the two hairlines.
- Art: 16 px line icons, 1.5 px strokes, `currentColor`.

## Watch out

- The root `colors` override every theme colour, so Herdr's theme picker changes nothing while Ichor is shown. That is on purpose: the layout looks the same on any install. Remove `colors` from the root to let the picker work.
- A container with `corners` may not have a border, so the panel card uses `radius` and `border` instead; the panes get their corners from the tab block's pane style.
- Draw a `tint: false` icon with `image()`, not `svg()`: `svg()` turns a picture on a solid square into a blank tile.
- A size loop rebuilds that one element each frame; keep it on the logo alone and only while blocked.
- gpui-kit has no letter spacing; caps labels are untracked.
- No `setTimeout`: animate with `.loop` and `.frames`, poll with `cx.timer.every` and cancel it when the view is out of sight (`window().visible` false, panel closed, another tab).
- `git diff` against the working tree with index refresh off lists touched-but-unchanged files; Branch scope keeps only paths changed in a commit since the base or reported by status.
- `--topo-order`, not `--date-order`, or a 368 px panel fills with parallel lanes.
- Blame caps at 20,000 lines and cuts lines at 400 columns; the graph reads 400 commits; the tree 5,000 entries.
- `terminal.open` has no machine argument: Show commit on a remote space opens on the focused space's machine.
- Assumes `git` on the PATH. The code font ships in `mods/ichor-side/fonts/` (MonaspiceNe Nerd Font Regular, Italic, Bold, Bold Italic; OFL); Herdr loads a mod's `fonts/` at start, so restart once after installing. Geist ships with Herdr.

- Ichor Glass: Herdr ignores `corners` when the window blurs or its background is translucent, so the glass layout uses `radius` and `border`. `ichor-tabs` fades its overflow edges from `chrome` with the alpha cut off (`chrome.slice(0, 7)`), so a translucent `chrome` still makes a valid colour. The blur needs a compositor that blurs windows.

## Done when

- `herdr-app check` passes for every `mods/ichor-*`, and `layout.switch {name: "ichor"}` shows the window above.
- A Claude pane shows Claude's logo on its tab, its pane header and its sidebar row, with no dot; a Codex pane asking for approval moves to Needs you with the alarm rule, and its logo beats in all three places.
- An idle agent's logo is dimmed; none of the rows shows a status dot.
- Tree shows the repo's changed files with correct `+ −`; a deleted file is struck through, with its D, count and bar in red; clicking a file opens it read-only to the right.
- Graph draws lanes and merge curves for a repo with a merged branch, tags in copper, and a worktree glyph on a branch checked out elsewhere.
- Blame on a file shows authors per run and "You · uncommitted" on edited lines; Show commit opens `git show` below.
- With Ichor Glass on a blurring desktop, the wallpaper shows blurred through the sidebar, tab bar and terminals, the text stays readable, and each pane has a hairline edge with rounded corners.
