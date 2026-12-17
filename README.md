# Ichor for Herdr

[![Herdr](https://img.shields.io/badge/Herdr-0.1.21%2B-8a1c2b)](https://herdr.dev)
[![dependencies](https://img.shields.io/badge/dependencies-0-brightgreen)](mods)
[![license](https://img.shields.io/badge/license-MIT-lightgrey)](LICENSE)

A dark layout for [Herdr](https://herdr.dev) 0.1.21+, made for running many coding agents at once.

With five agents across three machines, the hard part is knowing where each one is and which one is waiting on you. Ichor puts every agent on the space it works in and keeps the window quiet. Everything at rest is grey, so red stands out: an agent that needs you, the focused pane, a deleted line, HEAD's lane in the commit graph. When an agent needs you, its logo beats like a heart. Press one key and a map shows every machine, space and agent at once.

It also adds four git views Herdr doesn't have: a changes tree, a commit graph, blame and a read-only file viewer.

![Ichor in Herdr](preview.png)

## Agents on their spaces

Each space row in the sidebar ends with the logos of the agents running in it, most urgent first, up to three and then +N. Agents keep their makers' own logos, and there are no status dots, because the logo is the status:

| State | What you see |
|---|---|
| Needs you | The logo beats like a heart and the row turns faintly red |
| Working or done | The logo at full strength, still |
| Idle | The logo dimmed |

The space you're in opens to list its agents, each with its task and how long it has been in that state, or "needs you" in red. Click one to focus its pane.

- An agent working in a linked worktree shows on that worktree's row, not on its checkout's.
- A folded machine card still shows its agents' logos, and its border turns red when one of them needs you.
- When a machine has two or more spaces with no agents, they fold into one "quiet spaces" row with small swatches of their tiles, so the busy ones stay in view. Click it to list them again. The order of your spaces doesn't change.

The same logo, beat and dimming show on the sidebar row, the tab and the pane header.

Every agent Herdr recognises shows up, even one that never tells Herdr what it is doing: its logo sits on its space row and in the map, still, and the Agents heading counts it as silent. Claude Code, Codex, Antigravity and Kiro report their state themselves. For Cursor, Gemini CLI and Hermes, [agent-hooks](agent-hooks/README.md) adds a small hook so they report working, done and (Gemini, Hermes) needs you too.

## The map

Press `ctrl-shift-m`, or the map button at the top of the sidebar, to see every machine, space and agent at once.

![The map: every machine, space and agent at once](docs/map.png)

Each machine is a column. Each space with agents is a card listing them, most urgent first, with a red border when one needs you; quiet spaces sit as small chips at the foot of the column. The header counts machines, spaces and agents, and how many need you, in red. Click a card to go to that space, or an agent to focus its pane; either closes the map, as do `Esc`, `ctrl-shift-m` and the x.

## An agents list that waits for you

Sorted by priority, the agents list keeps only what needs you: a faint red Needs you card, then a Done line folded to its logos until you open it. Working and idle agents are already on their spaces, so the list's heading just counts them ("2 working · 3 idle"). With nothing in either, it says so in one line: "Nothing needs you right now." Grouped by space, the list works as before.

## The rest of the window

- **Machines as cards:** this computer first, then each SSH machine with an SSH pill and a connection dot on the corner of its server icon.
- **Letter tiles:** each space gets a tile with its first letter (or leading emoji) in one of six deep colours. Worktrees hang under their checkout.
- **Panes:** dark cards on a near-black canvas. The focused pane gets a 1 px red outline.
- **Type:** Geist for the interface, and MonaspiceNe Nerd Font for code and terminals. The font is bundled.

## Git views

Four views in the right panel, next to Herdr's Files and Changes, with Tree and Graph buttons in the tab bar:

| View | What it shows |
|---|---|
| Tree | Changed files as a folder tree, by Working, Staged, Both or Branch, with `+ −` counts and a small bar per file |
| Graph | Commit history with HEAD's lane in red and the others in greys and a dark blood tone. Click a commit to see its message and files |
| Blame | Who changed each line and when, with an age bar and a strip for the selected commit |
| Viewer | Any file, read-only, at the working copy or at a commit |

You open blame and the viewer from the tree or the graph; each splits to the right of your terminal. Ctrl-click (Cmd-click on macOS) a file path in any terminal, such as one an agent printed, and the viewer opens it beside that terminal at the line the path names (`src/app.ts:42`). A second click in the same tab replaces that view. Pictures, PDFs, media, archives and folders still open with your system.

The views follow the focused pane's folder and machine, and only run `git` and Herdr's own commands there (on an SSH machine, on that machine through Herdr). They never fetch, pull or push. They read nothing until you first open them, stop polling while out of sight, and drop what they loaded after five minutes hidden.

## Install

You need Herdr 0.1.21 or newer and `git`.

The easy way: tell your Herdr agent "Add the Ichor layout from github.com/GonzMenSeb/herdr-ichor". It follows [RECIPE.md](RECIPE.md).

By hand:

```sh
git clone https://github.com/GonzMenSeb/herdr-ichor && cd herdr-ichor
cp layouts/ichor.json layouts/ichor.svg ~/.config/herdr-app/layouts/
cp themes/ichor.json ~/.config/herdr-app/themes/
cp -r mods/ichor-* ~/.config/herdr-app/mods/
for m in mods/ichor-*; do herdr-app check ~/.config/herdr-app/$m; done
```

Merge `keys.json` into `~/.config/herdr-app/keys.json` for the map key (`ctrl-shift-m`). Pick **Ichor** in the layout menu, then restart Herdr once so it loads the bundled font.

`programs.ichor.json` is optional: merge it into `~/.config/herdr-app/programs.json` to get names and logos for six agents Herdr doesn't list yet (Qwen Code, Cline, Devin, Kilo Code, Aider, Droid).

The layout sets its own colours, so Herdr's theme picker changes nothing while Ichor is shown. Remove `colors` from the root of `layouts/ichor.json` if you want the picker back.

## Update

Your installed copy doesn't change when this repo does.

The easy way: tell your Herdr agent "Update Ichor from github.com/GonzMenSeb/herdr-ichor". It follows the update steps in [RECIPE.md](RECIPE.md#install-and-update): it replaces your Ichor files where they are instead of adding a second copy, keeps the edits you made to them, and removes files the update dropped.

By hand, inside your clone. Copying overwrites the installed files, so if you edited them, find your edits first, before pulling: for example `diff -r mods/ichor-side ~/.config/herdr-app/mods/ichor-side` (Herdr adds `gpui-kit.d.ts` and `jsconfig.json` to every mod folder; ignore those). Make them again afterwards.

```sh
old=$(git rev-parse HEAD) && git pull --ff-only
git log --oneline $old..HEAD
git diff --name-status --diff-filter=DR $old HEAD -- layouts themes mods
cp layouts/ichor.json layouts/ichor.svg ~/.config/herdr-app/layouts/
cp themes/ichor.json ~/.config/herdr-app/themes/
cp -r mods/ichor-* ~/.config/herdr-app/mods/
for m in mods/ichor-*; do herdr-app check ~/.config/herdr-app/$m; done
```

`git log` shows what's new. Copying never deletes, so the `git diff` line lists the files the update removed (`D`) or renamed (`R`, old name first): delete those from `~/.config/herdr-app/`. Herdr reloads mods and layouts as soon as they're saved, so there's nothing to restart unless the update changed the font in `mods/ichor-side/fonts/` and the old one still shows.

- Your clicks (sizes, what's shown or hidden) and the options you picked in Settings are kept outside the layout file, so they stay, except where the update changes that same field in the layout.
- If `keys.json` or `programs.ichor.json` changed, merge them into your files again. If you installed the [agent hooks](agent-hooks/README.md) and `agent-hooks/herdr-status` changed, copy it again.
- An early install may still have Ichor Glass (`layouts/ichor-glass.json` and `.svg`), which this repo no longer ships. Delete them if you don't use it.

## Make it yours

Fork it, then change these:

| To change | Edit |
|---|---|
| Palette | `colors` in `layouts/ichor.json`. Keep `themes/ichor.json` in step if you use it as a theme |
| Agent state colours | `working`, `blocked`, `done`, `idle` in the same `colors` |
| Space tile colours | `PALETTE` and `TILES` in `mods/ichor-side/spaces.js` |
| Graph lane colours | `palette()` in `mods/ichor-graph/main.js` |
| Syntax colours (viewer, blame) | `look.js` in `mods/ichor-view` and `mods/ichor-blame` |
| Focus outline | `focus` in `layouts/ichor.json` (width and colour token) |
| Fonts | `ui_font`, `font`, `font_size` in `layouts/ichor.json`; the bundled font files are in `mods/ichor-side/fonts/` |
| Layout and sizes | `layouts/ichor.json` (sidebar, tab bar, panel, gaps, padding) |
| Heartbeat speed | `BEAT` in `ichor.js` of `ichor-side`, `ichor-tabs` and `ichor-pane` |
| Map key | `keys.json` |

To have your version sit next to Ichor instead of replacing it, rename the layout file and the mod folders, along with the mod names in the layout and in `keys.json` and the mods' own `mods/<name>/` paths. After editing a mod, check it with `herdr-app check ~/.config/herdr-app/mods/<mod>`.

The palette by name, as used in the code and in RECIPE.md:

| Greys | Reds | Supports |
|---|---|---|
| abyss `#060506`, void `#0b0a0c`, crypt `#121014`, ash `#1a171b`, smoke `#252126`, seam `#2e292f`, mute `#5c5459`, fog `#8f8589`, bone `#d9cfcf`, ivory `#f2ebe9` | clot `#3d0c12`, arterial `#d42a35`, alarm `#ff4545`, deletion `#d23f48` | plum `#b46b9e`, lichen `#7f9a6a`, dusk `#6f7fa8`, amber `#c9a46b`, teal `#6f9a99` |

## How it's built

```
layouts/ichor.json    the layout: palette, fonts, sizes, which mod draws what
layouts/ichor.svg     its picture in Herdr's layout menu
themes/ichor.json     the same palette as a theme
mods/ichor-side/      sidebar: machine cards, spaces and their agents, agents list, map, footer; logos in icons/, font in fonts/
mods/ichor-tabs/      tab bar with the Files, Changes, Tree and Graph buttons
mods/ichor-pane/      pane header
mods/ichor-difftree/  changes tree
mods/ichor-graph/     commit graph
mods/ichor-blame/     blame (parser ported from vscode-gitblame, in vendor/)
mods/ichor-view/      read-only file viewer
keys.json             the map key, to merge into Herdr's keys.json
agent-hooks/          herdr-status, a hook that makes Cursor, Gemini and Hermes report their state
programs.ichor.json   extra agents for Herdr's new-agent menu
RECIPE.md             full spec for rebuilding it, and the install and update steps agents follow; also what Herdr's gallery reads
```

Mods are QuickJS files using Herdr's UI kit; `defaults/AGENTS.md` in the Herdr repo documents the API. `ichor-side`, `ichor-tabs` and `ichor-pane` started as copies of Herdr's `sheet-side`, `sheet-tabs` and `sheet-pane`, so a diff against those shows what Ichor changed.

## Credits and licences

- Ichor's own work: MIT, © 2026 Sebastián Mendoza González.
- Files adapted from [Herdr](https://github.com/herdrdev/herdr-app) 0.1.21 (`ichor-side`, `ichor-tabs`, `ichor-pane`, `layouts/ichor.json`): Apache-2.0.
- Blame parser ported from [vscode-gitblame](https://github.com/Sertion/vscode-gitblame) v14.0.0: MIT.
- Agent logos are their owners' trademarks; the four bundled ones come from [LobeHub icons](https://github.com/lobehub/lobe-icons) (MIT). Glyphs from [Lucide](https://lucide.dev) (ISC).
- MonaspiceNe Nerd Font (Monaspace Neon by GitHub Next): SIL Open Font License 1.1.

Full texts are in [LICENSE](LICENSE), [LICENSE-APACHE](LICENSE-APACHE), [NOTICE](NOTICE) and [licenses/](licenses/). Ichor is a community layout, not made or reviewed by the Herdr team.
