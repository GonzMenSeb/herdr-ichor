<div align="center">

# Ichor for Herdr

**A blood-red void for [Herdr](https://herdr.dev): a near-black window where red only ever means an agent's state,<br>plus the git views Herdr leaves out: a commit graph, blame, a changes tree and a read-only file viewer.**

[![Herdr layout](https://img.shields.io/badge/herdr-layout-0b0a0c?labelColor=121014&color=d42a35)](https://herdr.dev/gallery/)
[![Built on Herdr 0.1.21](https://img.shields.io/badge/built%20on-Herdr%200.1.21-0b0a0c?labelColor=121014&color=5c5459)](https://github.com/herdrdev/herdr-app)
[![License](https://img.shields.io/badge/license-MIT%20%2B%20Apache--2.0-0b0a0c?labelColor=121014&color=5c5459)](#credits-and-licences)

![Ichor: two agents in the api tab, the git graph on the right](preview.png)

</div>

Ichor is a full Herdr layout: a theme, a sidebar, a tab bar, a pane header and four git views, all in one palette. Everything at rest is grey. The agents keep their own logos, and the logo itself is the status: when an agent needs you, its logo beats like a heart. Red appears only when something needs you or was deleted: an alarm rule down the row of an agent that is waiting, and deleted lines in a diff.

<table>
<tr>
<td width="33%" valign="top"><b>The logo is the status</b><br>Every agent shows its maker's own logo, small, with no status dot beside it. When it needs you, the logo beats.</td>
<td width="33%" valign="top"><b>Git, inside the window</b><br>Commit graph, blame, a tree of what changed, and a read-only viewer with Neovim-style Ichor colours. They open on the files your agents just touched.</td>
<td width="33%" valign="top"><b>Light until you look</b><br>A view starts the first time you open it. It reads only while you can see it, and five minutes after you look away it lets go of the repo.</td>
</tr>
</table>

---

## Agents

Each agent shows the logo Herdr already knows it by, at 14 to 16 px: a picture in its own colours, or a one-colour mark in bone. There is no status dot. The logo carries the state.

<p align="center"><img src="previews/heartbeat.gif" width="268" alt="Three agents that need you: their logos beat"></p>

| State | How it looks |
|---|---|
| **Needs you** | The logo **beats**: it swells to 136 % and contracts again, once every 1.1 s, with a fast swell and a slow settle. It grows inside a fixed slot, so nothing around it moves. The row also gets "needs you" in alarm `#ff4545` and a 2 px alarm rule down its left edge, and moves under the Needs you heading |
| **Working** | The logo at full strength, still. The time since it started sits on the right |
| **Done** | The logo at full strength, still, under Done until you look |
| **Idle** | The logo dimmed to 45 % |

The beat is a native size loop on the logo alone (no timer, nothing else redraws its frame), and it only runs while that agent waits for you. The same logo and the same beat appear on the tab, in the pane header and in the hidden-tabs menu.

![Every agent, in its own logo](previews/agents.png)

**Agents Herdr doesn't list yet.** Herdr 0.1.21 can start 19 coding agents from its menu. [`programs.ichor.json`](programs.ichor.json) adds six more: Qwen Code, Cline, Devin and Kilo Code with their own logos (from [LobeHub icons](https://github.com/lobehub/lobe-icons), MIT), and Aider and Droid, which have no openly licensed small logo, with Herdr's generic agent mark. Merge it into `~/.config/herdr-app/programs.json` to have them named, given their logo and offered in Herdr's new-agent menu.

<table>
<tr>
<td width="38%" valign="top"><img src="previews/sidebar-agents.png" alt="The sidebar with 25 agents grouped by state"></td>
<td valign="top">

**The sidebar** keeps Herdr's own grouping (Needs you, Done, Working, Idle) and its sorting, pins and helpers. What changed is the look:

- Agent rows: the logo, then the space in bone, the task in fog, and on the right the time since the state changed in mute.
- Spaces get grey marks instead of colours. A linked git worktree shows a branch glyph and its branch.
- The clock starts at the time the agent reported its state, so a fresh window shows "6m", not "<1m" for everything.
- Logos: Claude Code, Codex, Pi, OpenCode, Antigravity, Gemini, Cursor, Copilot, Amp, goose, Kiro, Kimi, Grok, Crush, Qoder, Hermes, oh-my-pi, PiG, DeepSeek Harness and the rest of Herdr's table, plus Qwen Code, Cline, Devin and Kilo Code from this repo. Any other agent gets Herdr's generic mark.

</td>
</tr>
</table>

---

## Reviewing what an agent changed

The right panel gets two new views next to Herdr's Files and Changes: **Tree** and **Graph**. Click a changed file and it opens read-only beside your terminal; open its blame from the same row.

![Claude on the left, blame of handlers.go in the middle, the changes tree on the right](previews/review.png)

### Changes tree

<table>
<tr>
<td width="42%" valign="top"><img src="previews/changes-tree.png" alt="Changes tree"></td>
<td valign="top">

The files that changed in the focused pane's repo, as a folder tree instead of a flat list.

- **Scope:** Working, Staged, Both, or Branch (everything since the branch left `origin/main`).
- **Each file:** its status letter (M, A, D, R, ?), a staged dot (filled, ring, or half), `+added −deleted`, and a 40 px bar on a log scale so one huge file doesn't flatten the rest.
- **Folders** add up their files; single-child chains collapse (`src/api/handlers`).
- **Deletions stay red** (`#d23f48`): the status letter, the count and the bar are red, and the file name is struck through.
- **Renames** show `← old name`.
- Click opens the file in the viewer. Alt-click, right-click or `b` opens its blame.

</td>
</tr>
</table>

### Blame

![Blame of handlers.go, grouped by commit](previews/blame.png)

`git blame --incremental` streamed into a virtual list, so a 20,000-line file opens without a pause.

- **Group** shows who and when once per run of lines, with a thin rule through the run; **Every line** repeats it.
- A 3 px age bar on the left goes from seam to ivory, newest brightest. Uncommitted lines are dusk blue and labelled "You · uncommitted".
- Click a line: its commit is highlighted through the file and a strip opens with the summary, hash, author, date and how many lines it owns here. **Show commit** opens `git show` in a terminal below; **File at commit** opens the file as it was.
- `n` / `p` jump between runs. Under 560 px wide the hash hides and the buttons go icon-only.

The parser is a port of [vscode-gitblame](https://github.com/Sertion/vscode-gitblame) (MIT), credited below.

### Commit graph

<table>
<tr>
<td width="42%" valign="top"><img src="previews/graph.png" alt="Commit graph"></td>
<td valign="top">

The history of the focused pane's repo, drawn with native paths: lanes, rounded merge curves, and up to two ref pills per commit.

- **Branch** or **All** branches. Topological order, so each line of work stays together and few lanes open at once in a 368 px panel.
- `HEAD`'s line is always the first lane and bone; other lanes are muted dusk, plum, lichen, amber and teal. **No red in the graph**: red is for agents.
- Tags are copper. A remote that matches its local branch rides on the local pill as "origin".
- A branch checked out in another **worktree** gets the worktree glyph in its pill.
- Click a commit for its message, author, date and changed files; click a file to open it at that commit.
- `↑2 ↓1` against the upstream in the header.

</td>
</tr>
</table>

### File viewer

![currency.go in the read-only viewer](previews/view.png)

Herdr's own editor, locked read-only, coloured with the same mapping as the Ichor Neovim colourscheme: keywords plum, functions dusk, strings lichen, numbers amber, comments dim. The header carries the language, the line count, and buttons for Blame, Wrap and Copy path. It follows the file live while it changes, opens any commit's version with `rev`, and asks before opening anything over 2 MB.

---

## Design

![The Ichor palette](previews/palette.png)

Three rules hold everywhere:

1. **Values are neutral, states are red.** Greys carry everything at rest. Reds are reserved for working (arterial), needs you (alarm), the cursor and selection (clot). Supports (plum, copper, lichen, dusk, amber, teal) colour *values*: syntax, graph lanes, additions.
2. **Deletions keep their red.** A removed line, a deleted file and a `−6` are `#d23f48` in every view, so a diff never has to be read twice.
3. **Focus is ivory, never red.** The focused pane gets a 1 px ivory outline, the selected row a 2 px ivory marker. Red never means "here".

| Part | Choice |
|---|---|
| Window chrome | crypt `#121014`, no title bar |
| Panes and panel | void `#0b0a0c` cards with 8 px corners and a 1 px seam `#2e292f` border, 6 px apart on abyss `#060506` |
| Active tab | a 30 px void box with a 1 px seam border and 8 px corners, floating in the tab bar |
| Window buttons | three hollow fog circles (Windows keeps its square buttons) |
| UI type | Geist |
| Code and terminal | MonaspiceNe Nerd Font (Monaspace Neon) 12 px, regular, line height 1.15. It ships inside the layout, so nothing needs installing |
| Terminal padding | 8 px top and bottom, 14 px sides, so the first column lines up with the pane header |
| Icons | 16 px grid, 1.5 px strokes, drawn for this layout where Herdr had none |

---

## Install

You need [Herdr](https://herdr.dev) 0.1.21 or newer and `git` on your `PATH`.

**Ask your Herdr agent.** In Herdr, tell your agent:

> Add the Ichor layout from github.com/GonzMenSeb/herdr-ichor

It reads [RECIPE.md](RECIPE.md) and the files, copies the layout, the theme and the mods into your Herdr home, checks each mod and switches to it. Your own layout stays as it was; `ctrl-shift-l` switches back.

**Or copy the files yourself:**

```sh
git clone https://github.com/GonzMenSeb/herdr-ichor
cd herdr-ichor
cp layouts/ichor.json layouts/ichor.svg ~/.config/herdr-app/layouts/
# Optional: the translucent variant
cp layouts/ichor-glass.json layouts/ichor-glass.svg ~/.config/herdr-app/layouts/
cp themes/ichor.json ~/.config/herdr-app/themes/
cp -r mods/ichor-* ~/.config/herdr-app/mods/
# Optional: names and logos for Qwen Code, Cline, Devin, Kilo Code, Aider, Droid.
# Merge programs.ichor.json's "programs" into ~/.config/herdr-app/programs.json
# (copy it there as programs.json if you have none).
for m in mods/ichor-*; do herdr-app check ~/.config/herdr-app/$m; done
```

Then pick **Ichor** in the layout menu. If you already have mods or a layout with these names, rename the new ones first; nothing here overwrites Herdr's own files.

**Nothing else to install.** The layout brings its whole look: the full palette in its own `colors` (so it looks right even if only `layouts/` and `mods/` are copied, as Herdr's gallery install does), the icons, and the terminal and code font in `mods/ichor-side/fonts/`, which Herdr loads by itself. Geist, the UI font, ships with Herdr. Restart Herdr once after copying, so it picks up the new font.

### Ichor Glass

`layouts/ichor-glass.json` is the same layout made translucent. Pick **Ichor Glass** in the layout menu to try it; **Ichor** stays as it is.

| Part | Glass |
|---|---|
| Window | blurs what is behind it (`window_blur`) |
| Sidebar and tab bar | crypt at 36 % |
| Sheet and terminals | void at 60 %; the terminal draws no background of its own |
| Lines, hover, selection | ivory at 9 %, 5 % and 8 % |
| Corners | 8 px radius with a 1 px ivory hairline, since Herdr turns off corner cuts on a translucent window |

The blur comes from your desktop, not from Herdr. It works on macOS, Windows and Wayland compositors that blur windows (KDE Plasma, Hyprland with blur on). Elsewhere the window is see-through without blur, which makes text harder to read; use **Ichor** there. On a near-black wallpaper the glass shows as a faint lift; it is clearest over a lighter or colourful one.

### What the mods run

Herdr asks that a shared mod say what it runs. Ichor's mods run **`git` only**, in the folder of the focused pane (or on that pane's machine for remote spaces), and read files in that repo. Nothing reaches the network: the graph shows the remote refs you already have and never fetches.

| Mod | Runs |
|---|---|
| `ichor-graph` | `git log`, `rev-parse`, `for-each-ref`, `worktree list`, `show`, `diff-tree` |
| `ichor-blame` | `git blame --incremental`, `rev-list --count`, `cat-file`; **Show commit** opens a terminal running `git show` |
| `ichor-difftree` | `git status`, `diff --numstat`, `for-each-ref`, `merge-base`, and `git grep -c` to count the lines of new files |
| `ichor-view` | reads the file; `git cat-file` when you open a commit's version |
| `ichor-pane` | `git rev-parse` once per folder, to spot linked worktrees |
| `ichor-side`, `ichor-tabs` | nothing beyond Herdr's own sidebar and tabs |

Every git call uses `--no-optional-locks` and `core.fsmonitor=false`, so it never fights your own git commands. Local repos are watched for changes; remote ones are polled every 5 s, only while that view is in sight.

**Views let go when you look away.** A git view is out of sight when the window is hidden, when the panel is closed or shows another view, or when its pane sits in another tab. Out of sight it reads nothing and only notes that the repo changed. After 5 minutes out of sight it stops watching the repo and drops what it read; the next time you open it, it reads the repo again. The viewer comes back at the line you were on. To change the wait, edit `KEEP_MS` in each view's `sight.js`.

---

## Keys

The git views take the keyboard once you click into them or move to them with `pane.go`.

| Key | Graph | Blame | Changes tree |
|---|---|---|---|
| `j` `k` / arrows | move | move | move |
| `g` `G` | top, bottom | top, bottom | top, bottom |
| `enter` / `space` | open the commit | open the file at this line | open the file |
| `escape` | close the commit | clear the selection | |
| `y` | copy the full hash | | |
| `r` | reload | | reload |
| `h` `l` | `h` back to the terminal | | fold, unfold |
| `n` `p` | | next, previous run | |
| `s` | | show the commit | |
| `b` | | | blame the file |

From the palette: **Git graph** and **Changes tree** open as tabs. Any mod can open the viewer or blame on a file:

```js
run("pane.split", { direction: "right", mod: "ichor-blame",   // or "ichor-view"
  props: { file: "/abs/path/to/file.go", rev: null, line: 42 } });
```

---

## What's in the repo

```
layouts/ichor.json        the layout (adapted from Herdr's main)
layouts/ichor.svg         its picture in Herdr's layout menu
layouts/ichor-glass.*     the translucent variant and its picture
themes/ichor.json         the same palette as a theme file, for Settings and other layouts
mods/ichor-side/          sidebar: spaces, agents, top and footer; icons/ holds the four added logos, fonts/ the code font
mods/ichor-tabs/          tab bar with the Files, Changes, Tree and Graph buttons
mods/ichor-pane/          pane header with the worktree glyph
mods/ichor-graph/         commit graph
mods/ichor-blame/         blame, with the vscode-gitblame port in vendor/
mods/ichor-view/          read-only file viewer
mods/ichor-difftree/      changes tree
programs.ichor.json       names and logos for six agents Herdr doesn't list yet
RECIPE.md                 the brief to rebuild it from scratch, in Herdr's gallery format
previews/                 the pictures in this README
```

### About the pictures

They were made without a running Herdr. Each mod's real code was run against a mock of Herdr's API, with real `git` on a fixture repository, and its output drawn in a headless browser with the layout's sizes. The terminal text inside the panes is hand-written, since no mod draws it. They match the code, but a real window will differ in small ways: font hinting and the parts Herdr itself draws. The heartbeat GIF samples the logo's size loop with Herdr's own curve at 14 points of one beat. A real `herdr-app shot` will replace them.

---

## Credits and licences

- **Herdr** ([herdrdev/herdr-app](https://github.com/herdrdev/herdr-app), Apache-2.0). `ichor-side`, `ichor-tabs` and `ichor-pane` are adapted from Herdr's `sheet-side`, `sheet-tabs` and `sheet-pane`, and `layouts/ichor.json` from its `main` layout, all at 0.1.21. Each changed file says what changed at its top.
- **vscode-gitblame** by Wade Anderson, maintained by [Sertion](https://github.com/Sertion/vscode-gitblame) (MIT). The blame parser and the age and date helpers in `mods/ichor-blame/vendor/gitblame/` are ported from v14.0.0.
- **Agent logos** are the agents' own marks, which are their owners' trademarks. Most come through Herdr ([LobeHub icons](https://github.com/lobehub/lobe-icons), MIT, and the agents' own marks); Qwen Code, Cline, Devin and Kilo Code are bundled in `mods/ichor-side/icons/` from LobeHub icons 1.107.0 (MIT). Glyphs are [Lucide](https://lucide.dev) (ISC, with MIT Feather-derived icons).
- **Monaspace Neon** by GitHub Next, in its [Nerd Fonts](https://www.nerdfonts.com) build MonaspiceNe Nerd Font 1.400, bundled unmodified in `mods/ichor-side/fonts/` under the SIL Open Font License 1.1.
- Ichor's own work is **MIT**, © 2026 Sebastián Mendoza González. Files adapted from Herdr stay under **Apache-2.0**.

See [LICENSE](LICENSE), [LICENSE-APACHE](LICENSE-APACHE), [NOTICE](NOTICE) and [licenses/](licenses/) for the full texts.

<div align="center"><sub>Ichor is a community layout. It is not made or reviewed by the Herdr team.</sub></div>
