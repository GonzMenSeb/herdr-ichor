# Ichor for Herdr

A dark layout for [Herdr](https://herdr.dev) 0.1.21+. Everything at rest is grey, and red is kept for agent state, focus and deletions. It also adds the git views Herdr doesn't have: a changes tree, a commit graph, blame and a read-only file viewer.

![Ichor in Herdr](preview.png)

## What it changes

- **Sidebar:** spaces are grouped in one card per machine (this computer, then each SSH machine with a connection dot on its icon). Each space has a colored letter tile; worktrees hang under their checkout.
- **Agents on their spaces:** each space row ends with the logos of the agents running in it, and the logo is the status: it beats when the agent needs you, and the row turns faintly red. The space you're in opens to list its agents; click one to focus it. An agent whose folder is in a linked worktree shows on that worktree's row. A folded machine card still shows its agents' logos, and spaces with no agents fold into one "quiet spaces" row.
- **Agents list:** only what needs you (a faint red Needs you card) and a folded Done line. Working and idle agents are counted in its heading.
- **Map:** `ctrl-shift-m` (or the map button at the top of the sidebar) opens every machine, space and agent at once.
- **Panes:** dark cards on a near-black canvas. The focused pane gets a 1 px red outline.
- **Git views** (right panel, next to Files and Changes):
  - **Tree:** changed files as a folder tree, by Working, Staged, Both or Branch.
  - **Graph:** commit history with HEAD's lane in red and the rest in greys.
  - **Blame** and a **viewer** for any file, opened from either view.

The mods only run `git` and Herdr's own commands, in the focused pane's folder. Nothing goes over the network.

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

Merge `keys.json` into `~/.config/herdr-app/keys.json` for the map key (`ctrl-shift-m`). Pick **Ichor** in the layout menu, then restart Herdr once so it loads the bundled font. `programs.ichor.json` is optional: merge it into `~/.config/herdr-app/programs.json` to get names and logos for six agents Herdr doesn't list yet (Qwen Code, Cline, Devin, Kilo Code, Aider, Droid).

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

Change the layout's `id` and the mod folder names if you want your version to sit next to Ichor instead of replacing it. After editing a mod, check it with `herdr-app check ~/.config/herdr-app/mods/<mod>`.

The palette by name, as used in the code and in RECIPE.md:

| Greys | Reds | Supports |
|---|---|---|
| abyss `#060506`, void `#0b0a0c`, crypt `#121014`, ash `#1a171b`, smoke `#252126`, seam `#2e292f`, mute `#5c5459`, fog `#8f8589`, bone `#d9cfcf`, ivory `#f2ebe9` | clot `#3d0c12`, arterial `#d42a35`, alarm `#ff4545`, deletion `#d23f48` | plum `#b46b9e`, copper `#c46a3c`, lichen `#7f9a6a`, dusk `#6f7fa8`, amber `#c9a46b`, teal `#6f9a99` |

## How it's built

```
layouts/ichor.json    the layout: palette, fonts, sizes, which mod draws what
layouts/ichor.svg     its picture in Herdr's layout menu
themes/ichor.json     the same palette as a theme
mods/ichor-side/      sidebar: machine cards, spaces, agents, footer; logos in icons/, font in fonts/
mods/ichor-tabs/      tab bar with the Files, Changes, Tree and Graph buttons
mods/ichor-pane/      pane header
mods/ichor-difftree/  changes tree
mods/ichor-graph/     commit graph
mods/ichor-blame/     blame (parser ported from vscode-gitblame, in vendor/)
mods/ichor-view/      read-only file viewer
programs.ichor.json   extra agents for Herdr's new-agent menu
RECIPE.md             full spec for rebuilding it; also what Herdr's gallery reads
```

Mods are QuickJS files using Herdr's UI kit; `defaults/AGENTS.md` in the Herdr repo documents the API. `ichor-side`, `ichor-tabs` and `ichor-pane` started as copies of Herdr's `sheet-side`, `sheet-tabs` and `sheet-pane`, so a diff against those shows what Ichor changed.

## Credits and licences

- Ichor's own work: MIT, © 2026 Sebastián Mendoza González.
- Files adapted from [Herdr](https://github.com/herdrdev/herdr-app) 0.1.21 (`ichor-side`, `ichor-tabs`, `ichor-pane`, `layouts/ichor.json`): Apache-2.0.
- Blame parser ported from [vscode-gitblame](https://github.com/Sertion/vscode-gitblame) v14.0.0: MIT.
- Agent logos are their owners' trademarks; the four bundled ones come from [LobeHub icons](https://github.com/lobehub/lobe-icons) (MIT). Glyphs from [Lucide](https://lucide.dev) (ISC).
- MonaspiceNe Nerd Font (Monaspace Neon by GitHub Next): SIL Open Font License 1.1.

Full texts are in [LICENSE](LICENSE), [LICENSE-APACHE](LICENSE-APACHE), [NOTICE](NOTICE) and [licenses/](licenses/). Ichor is a community layout, not made or reviewed by the Herdr team.
