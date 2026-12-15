// ichor-blame: a git blame panel for Herdr in the Ichor colours.
// MIT, Copyright 2026 Sebastián Mendoza González.
//
// Each line of a file with the commit that last changed it: a gutter with
// the short hash, author and age at the start of every run of lines from one
// commit (or on every line), a 3 px bar whose grey encodes age (newest ivory,
// oldest seam; uncommitted lines dusk), the line number and the code with a
// small regex highlighter. Click a line to see its commit at the bottom; from
// there open `git show` in a terminal or the file as of that commit.
//
// Open it with (other mods do):
//   run("pane.split", { direction: "right", mod: "ichor-blame",
//     props: { file: "/abs/path", machine: null, rev: "abc1234", line: 42 } })
// or tab.new { mod: "ichor-blame", props }. Only `file` is required.
//
// Runs `git blame --incremental [-L 1,20000] [<rev>] -- <name>` in the file's
// folder (on the file's machine), plus `git rev-list --count` for the header.
//
// Credits: the blame output parser, the relative-time rule and the message
// template code in ./vendor/gitblame are ported from vscode-gitblame
// (MIT, Copyright (c) 2015 Wade Anderson; github.com/Sertion/vscode-gitblame).
// The folder-watch and virtual-list idioms follow Herdr's shipped Changes mod
// (Apache-2.0); no code is copied from it.
import { View, div, svg } from "gpui-kit";
import { v_flex, h_flex, v_virtual_list, Scrollbar, VirtualListScrollHandle } from "gpui-base";
import { exec, readTextFile, watchFolder, run, panes, props, checking, home, nextCommand, settings, shared, setShared } from "herdr";
import { StreamParser } from "./vendor/gitblame/git/stream-parsing.js";
import { between, short } from "./vendor/gitblame/ago.js";
import { isoDate } from "./vendor/gitblame/string-stuff/text-decorator.js";
import { Highlighter } from "./tokenize.js";
import { palette, pickCodeFont, alpha, mix, formatCount, dirname, basename, prettyDir } from "./look.js";
import { inSight, Keeper } from "./sight.js";

const MOD = "ichor-blame";
const icon = (/** @type {string} */ name) => `mods/${MOD}/icons/${name}.svg`;
const MAX_LINES = 20000;
const MAX_COLUMNS = 400;
const READ = ["--no-optional-locks", "-c", "core.fsmonitor=false"];
const MODE_KEY = "ichor-blame.mode";

/**
 * @typedef {import("./vendor/gitblame/git/Commit.js").Commit} Commit
 * @typedef {{ text: string, commit: Commit | null, source: number, run: number }} Row
 * @typedef {{ start: number, end: number, hash: string }} Run
 * @typedef {{ file: string, machine: string | null, rev: string | null, line: number | null }} Args
 * @typedef {{ status: "loading" } | { status: "nofile" } | { status: "ok" }
 *   | { status: "empty" } | { status: "missing", atRev?: boolean } | { status: "binary" }
 *   | { status: "untracked" } | { status: "error", title: string, detail?: string }} State
 */

/** @param {any} p @returns {Args} */
function readArgs(p) {
  const file = typeof p?.file === "string" ? p.file.trim() : "";
  const line = Number(p?.line);
  return {
    file,
    machine: typeof p?.machine === "string" && p.machine ? p.machine : null,
    rev: typeof p?.rev === "string" && p.rev.trim() ? p.rev.trim() : null,
    line: Number.isInteger(line) && line > 0 ? line : null,
  };
}

/** Text draws a tab as nothing: pad each to the next 4-column stop. @param {string} text */
const untab = (text) => text.replace(/[^\t]*\t/g, (s) => s.slice(0, -1).padEnd((s.length - 1) - (s.length - 1) % 4 + 4));

/** @param {Date} d */
const clock = (d) => `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;

export default class IchorBlame extends View {
  /** @param {any} initial @param {import("gpui-kit").AsyncContext} cx */
  init(initial, cx) {
    this.args = readArgs(initial ?? props());
    this.font = pickCodeFont();
    this.home = this.args.machine ? null : home();
    /** @type {State} */
    this.state = this.args.file ? { status: "loading" } : { status: "nofile" };
    /** @type {Row[]} */
    this.rows = [];
    /** @type {Run[]} */
    this.runs = [];
    /** @type {Map<string, number>} hash -> 0 (oldest) .. 1 (newest) */
    this.heat = new Map();
    this.commitCount = null;
    this.capped = false;
    /** @type {Highlighter | null} */
    this.hl = null;
    this.selLine = -1;
    /** @type {string | null} */
    this.selHash = null;
    /** @type {number} */
    this.hoverRun = -1;
    this.width = 0;
    this.gen = 0;
    this.closed = false;
    this.loading = false;
    this.again = false;
    this.revealed = false;
    this.shortRev = this.args.rev && /^[0-9a-f]{7,}$/i.test(this.args.rev) ? this.args.rev.slice(0, 7) : this.args.rev;
    /** @type {string | null} */
    this.gitDir = null;
    /** @type {import("herdr").FolderWatch[]} */
    this.watches = [];
    /** @type {import("gpui-kit").Task | null} */
    this.poll = null;
    /** @type {string} */
    this.signature = "";
    this.scroll = VirtualListScrollHandle.new();
    this.handle = cx.focus_handle();
    // Out of sight for KEEP_MS: stop watching and drop the blame; render runs it again.
    this.expired = false;
    this.live = 0;
    this.keeper = new Keeper(MOD, () => this.expire());
    if (!this.args.file || checking()) return;
    this.keeper.start(cx);
    this.load(cx);
    cx.spawn(async (cx) => {
      for (;;) {
        const command = await nextCommand();
        if (this.closed) return;
        if (command === "focus") this.handle.focus();
        else if (command === "open") this.openFile();
        cx.notify();
      }
    });
  }

  // Out of sight too long: stop the watches and the poll, and let go of the lines and their colours.
  expire() {
    this.expired = true;
    this.live++; this.gen++;
    this.loading = false; this.again = false;
    for (const w of this.watches) w.cancel();
    this.watches = [];
    this.poll?.cancel(); this.poll = null; this.signature = "";
    this.rows = []; this.runs = []; this.heat = new Map(); this.hl = null;
    this.commitCount = null; this.capped = false; this.hoverRun = -1;
    this.state = { status: "loading" };
  }

  get grouped() {
    return shared(MODE_KEY) !== "line";
  }

  // ---- loading -------------------------------------------------------------

  /** @param {import("gpui-kit").Context} cx */
  load(cx) {
    if (this.loading) { this.again = true; return; }
    this.loading = true;
    const gen = ++this.gen;
    cx.spawn(async (cx) => {
      /** @type {State} */
      let next;
      try {
        next = await this.blame();
      } catch (e) {
        next = { status: "error", title: "Couldn't run git blame", detail: String(/** @type {any} */ (e)?.message ?? e) };
      }
      this.loading = false;
      if (gen !== this.gen || this.closed) return;
      this.state = next;
      if (next.status === "ok") {
        this.highlightInBackground(cx);
        if (!this.revealed && this.args.line) {
          this.revealed = true;
          const i = Math.min(this.rows.length - 1, this.args.line - 1);
          this.select(i);
          this.scroll.scroll_to_item(i, "center");
        }
        if (!this.args.rev && !this.watches.length && !this.poll) {
          if (this.args.machine) this.startPoll(cx);
          else this.startWatch(cx);
        }
      }
      cx.notify();
      if (this.again) { this.again = false; this.load(cx); }
    });
  }

  /** Reads the text, runs blame, and builds rows, runs and the age scale. @returns {Promise<State>} */
  async blame() {
    const { file, machine: on, rev } = this.args;
    const cwd = dirname(file), name = basename(file);
    const git = (/** @type {string[]} */ args, timeout = 30000) => exec("git", [...READ, ...args], { cwd, on, timeout });

    // 1. The text: the working file, or the blob at rev.
    let text;
    if (rev) {
      const r = await git(["cat-file", "-p", `${rev}:./${name}`]);
      if (r.code !== 0) {
        if (/not a git repository/i.test(r.stderr)) return { status: "error", title: "Not in a git repository", detail: prettyDir(cwd, this.home) };
        return { status: "missing", atRev: true };
      }
      text = r.stdout;
    } else {
      let refused = false;
      try { text = await readTextFile(file, { on }); } catch { refused = true; }
      if (refused) {
        // Over 1 MiB, or not UTF-8: read only what the view will show.
        const r = await exec("sh", ["-c", 'test -e "$1" || exit 3; head -n "$2" "$1" | head -c 8000000', MOD, file, String(MAX_LINES + 1)], { on, timeout: 30000 });
        if (r.code === 3) return { status: "missing" };
        if (r.code !== 0) return { status: "error", title: "Couldn't read this file", detail: r.stderr.trim() };
        text = r.stdout;
      }
      if (text === null) return { status: "missing" };
    }
    if (text.slice(0, 8000).includes("\0")) return { status: "binary" };
    let lines = text.split("\n");
    if (text.endsWith("\n")) lines.pop();
    if (!lines.length || (lines.length === 1 && !lines[0])) return { status: "empty" };
    const capped = lines.length > MAX_LINES;
    if (capped) lines = lines.slice(0, MAX_LINES);

    // 2. Blame and the header's commit count, side by side.
    const range = ["-L", `1,${Math.min(lines.length, MAX_LINES)}`];
    const [b, count, dir] = await Promise.all([
      git(["blame", "--incremental", ...range, ...(rev ? [rev] : []), "--", name]),
      git(["rev-list", "--count", rev ?? "HEAD", "--", name], 15000).catch(() => /** @type {import("herdr").ExecResult | null} */ (null)),
      this.gitDir || rev || on ? Promise.resolve(null) : git(["rev-parse", "--absolute-git-dir"], 10000).catch(() => /** @type {import("herdr").ExecResult | null} */ (null)),
    ]);
    if (dir?.code === 0) this.gitDir = dir.stdout.trim();
    if (b.code !== 0) {
      const err = b.stderr.trim();
      if (/not a git repository/i.test(err)) return { status: "error", title: "Not in a git repository", detail: prettyDir(cwd, this.home) };
      if (/no such path|no such ref|bad revision.*HEAD/i.test(err)) return rev ? { status: "missing", atRev: true } : { status: "untracked" };
      return { status: "error", title: "git blame failed", detail: err.split("\n")[0] };
    }
    this.commitCount = count?.code === 0 ? Number(count.stdout.trim()) || null : null;

    // 3. Parse (ported vscode-gitblame parser) and attach commits to lines.
    const parser = new StreamParser();
    const attached = [...parser.push(b.stdout), ...parser.end()];
    /** @type {(Commit | null)[]} */
    const byLine = new Array(lines.length).fill(null);
    /** @type {number[]} */
    const sourceLine = new Array(lines.length).fill(0);
    for (const a of attached) {
      const i = a.line.result - 1;
      if (i >= 0 && i < lines.length) { byLine[i] = a.commit; sourceLine[i] = a.line.source; }
    }

    /** @type {Row[]} */
    const rows = [];
    /** @type {Run[]} */
    const runs = [];
    for (let i = 0; i < lines.length; i++) {
      const commit = byLine[i], hash = commit?.hash ?? "";
      const last = runs[runs.length - 1];
      if (!last || last.hash !== hash) runs.push({ start: i, end: i, hash });
      else last.end = i;
      let raw = lines[i].endsWith("\r") ? lines[i].slice(0, -1) : lines[i];
      if (raw.length > MAX_COLUMNS) raw = raw.slice(0, MAX_COLUMNS) + " …";
      rows.push({ text: untab(raw), commit, source: sourceLine[i], run: runs.length - 1 });
    }

    // 4. Age scale by rank, so one ancient commit doesn't flatten the rest.
    const committed = [...new Map(rows.filter((r) => r.commit?.isCommitted()).map((r) => [r.commit.hash, r.commit])).values()]
      .sort((x, y) => x.author.date.valueOf() - y.author.date.valueOf());
    /** @type {Map<string, number>} */
    const heat = new Map();
    committed.forEach((c, k) => heat.set(c.hash, committed.length > 1 ? k / (committed.length - 1) : 1));

    this.rows = rows;
    this.runs = runs;
    this.heat = heat;
    this.capped = capped;
    this.hl = new Highlighter(file, rows.map((r) => r.text));
    if (this.selLine >= rows.length) { this.selLine = -1; this.selHash = null; }
    else if (this.selLine >= 0) this.selHash = rows[this.selLine].commit?.hash ?? null;
    return { status: "ok" };
  }

  /** Works out block comments and long strings ahead of the scroll, a little at a time. @param {import("gpui-kit").Context} cx */
  highlightInBackground(cx) {
    const hl = this.hl;
    if (!hl || hl.done) return;
    cx.spawn(async (cx) => {
      while (!this.closed && this.hl === hl && !hl.advance(400)) await cx.sleep(4);
      if (!this.closed && this.hl === hl) cx.notify();
    });
  }

  // ---- live refresh --------------------------------------------------------

  /** Local files: re-blame when the file changes or HEAD moves. @param {import("gpui-kit").Context} cx */
  startWatch(cx) {
    const file = this.args.file, dir = dirname(file), gitDir = this.gitDir, live = this.live;
    const gone = () => this.closed || live !== this.live;
    /** @param {string} root @param {(path: string) => boolean} matters */
    const follow = (root, matters) => cx.spawn(async (cx) => {
      for (;;) {
        if (gone()) return;
        let paths;
        const watch = watchFolder(root);
        this.watches.push(watch);
        try { paths = await watch; }
        catch { if (!gone()) this.startPoll(cx); return; }
        finally { this.watches = this.watches.filter((w) => w !== watch); }
        if (gone()) return;
        if (paths.some((p) => p === root || matters(p))) this.reloadSoon(cx);
      }
    });
    follow(dir, (p) => p === file);
    // A commit changes HEAD's log and the branch ref, not the file.
    if (gitDir) follow(gitDir, (p) => /[\\/](HEAD|ORIG_HEAD)$|[\\/](refs|logs)[\\/]/.test(p.slice(gitDir.length)));
  }

  /** Another machine (or a refused watch): compare the file's mtime and HEAD now and then. @param {import("gpui-kit").Context} cx */
  startPoll(cx) {
    if (this.poll || this.args.rev || this.closed) return;
    this.poll = cx.timer.every(6000, (cx) => {
      if (this.closed) return;
      if (!inSight(MOD)) { this.poll?.cancel(); this.poll = null; return; }
      if (this.polling) return;
      this.polling = true;
      cx.spawn(async (cx) => {
        try {
          const r = await exec("sh", ["-c",
            '{ stat -c "%Y %s" "$1" 2>/dev/null || stat -f "%m %z" "$1" 2>/dev/null; git -C "$2" --no-optional-locks rev-parse HEAD 2>/dev/null; } | tr "\\n" " "',
            MOD, this.args.file, dirname(this.args.file)], { on: this.args.machine, timeout: 10000 });
          const signature = r.stdout.trim();
          if (this.signature && signature !== this.signature) this.load(cx);
          this.signature = signature;
        } catch { /* the machine may be away; try again next tick */ }
        finally { this.polling = false; }
      });
    });
  }

  /** @param {import("gpui-kit").Context} cx */
  reloadSoon(cx) {
    if (this.reloadQueued) return;
    this.reloadQueued = true;
    cx.timer.after(300, (cx) => { this.reloadQueued = false; if (!this.closed && !this.expired) this.load(cx); });
  }

  async close() {
    this.closed = true;
    this.keeper.stop();
    for (const w of this.watches) w.cancel();
    this.watches = [];
    this.poll?.cancel();
    this.scroll.release();
  }

  // ---- actions -------------------------------------------------------------

  /** @param {number} i */
  select(i) {
    if (i < 0 || i >= this.rows.length) { this.selLine = -1; this.selHash = null; return; }
    this.selLine = i;
    this.selHash = this.rows[i].commit?.hash ?? null;
  }

  /** Moves the selection and scrolls only as far as needed. @param {number} i */
  moveTo(i) {
    i = Math.max(0, Math.min(this.rows.length - 1, i));
    this.select(i);
    const h = this.rowHeight(), top = this.scroll.offset().y, view = this.scroll.viewport_size().height;
    if (i * h < top) this.scroll.scroll_to_item(i, "top");
    else if ((i + 1) * h > top + view) this.scroll.scroll_to_item(Math.max(0, i - Math.floor(view / h) + 2), "top");
  }

  /** @param {1 | -1} dir */
  jumpRun(dir) {
    if (!this.rows.length) return;
    const at = this.selLine < 0 ? (dir > 0 ? -1 : this.rows.length) : this.selLine;
    const run = at >= 0 && at < this.rows.length ? this.rows[at].run : dir > 0 ? -1 : this.runs.length;
    const next = this.runs[run + dir];
    if (next) this.moveTo(next.start);
  }

  ownPane() {
    return panes().find((p) => p.mod === MOD && p.focused)?.pane;
  }

  /** ichor-view at the selected line (or the line we were opened at). */
  openFile() {
    const { file, machine, rev } = this.args;
    const pane = this.ownPane();
    const line = this.selLine >= 0 ? this.selLine + 1 : this.args.line;
    run("pane.split", { direction: "right", ...(pane ? { pane } : {}), mod: "ichor-view", props: { file, machine, rev, line } });
  }

  /** The file as it was at the selected commit, at the same line there. */
  openAtCommit() {
    const row = this.rows[this.selLine];
    if (!row?.commit?.isCommitted()) return;
    const pane = this.ownPane();
    run("pane.split", { direction: "right", ...(pane ? { pane } : {}), mod: "ichor-view",
      props: { file: this.args.file, machine: this.args.machine, rev: row.commit.hash, line: row.source || this.selLine + 1 } });
  }

  /** `git show` in a terminal below: the whole commit, scrollable in the pager. */
  showCommit() {
    const hash = this.selHash;
    if (!hash || /^0+$/.test(hash)) return;
    const dir = dirname(this.args.file);
    run("terminal.open", { argv: ["git", "-C", dir, "show", "--stat", "--patch", hash], folder: dir, place: "down" });
  }

  /** @param {import("gpui-kit").KeyEvent} e @param {import("gpui-kit").Context} cx */
  onKey(e, cx) {
    const k = e.key, page = Math.max(1, Math.floor(this.scroll.viewport_size().height / this.rowHeight()) - 1);
    const at = this.selLine < 0 ? -1 : this.selLine;
    if (k === "j" || k === "down") this.moveTo(at + 1);
    else if (k === "k" || k === "up") this.moveTo(at < 0 ? 0 : at - 1);
    else if (k === "pagedown" || (k === "d" && e.modifiers.control)) this.moveTo(at + page);
    else if (k === "pageup" || (k === "u" && e.modifiers.control)) this.moveTo(at - page);
    else if (k === "g" && !e.modifiers.shift) this.moveTo(0);
    else if (k === "G" || (k === "g" && e.modifiers.shift) || k === "end") this.moveTo(this.rows.length - 1);
    else if (k === "home") this.moveTo(0);
    else if (k === "n" || k === "]") this.jumpRun(1);
    else if (k === "p" || k === "[") this.jumpRun(-1);
    else if (k === "enter" || k === "o") this.openFile();
    else if (k === "s") this.showCommit();
    else if (k === "escape" && this.selLine >= 0) this.select(-1);
    else return;
    cx.stop_propagation();
    cx.notify();
  }

  // ---- view ----------------------------------------------------------------

  rowHeight() {
    return Math.max(20, Math.round(this.font.size * 1.6));
  }

  gutterWidth() {
    return this.width && this.width < 560 ? 150 : 220;
  }

  /**
   * @param {Record<string, import("./look.js").Color>} p
   * @param {Commit | null} c
   */
  heatColor(p, c) {
    if (!c) return p.seam;
    if (!c.isCommitted()) return p.dusk;
    return mix(p.seam, p.ivory, this.heat.get(c.hash) ?? 0);
  }

  /**
   * One row; built inside the list's layout pass, so no handlers here.
   * @param {Record<string, import("./look.js").Color>} p
   * @param {number} i
   * @param {{ gutter: number, numberWidth: number, now: Date, compact: boolean }} m
   */
  row(p, i, m) {
    const r = this.rows[i], c = r.commit, run = this.runs[r.run];
    const first = run.start === i, grouped = this.grouped;
    const uncommitted = Boolean(c && !c.isCommitted());
    const selectedLine = this.selLine === i;
    const inCommit = this.selHash !== null && c?.hash === this.selHash;
    const hovered = this.hoverRun === r.run;
    // The selected line is raised; the rest of its commit only lights the gutter.
    const bg = selectedLine ? p.smoke : hovered ? p.ash : null;
    const gutterBg = !selectedLine && inCommit ? alpha(p.smoke, 0.7) : null;
    const showInfo = !grouped || first;
    const h = this.rowHeight();

    let gutter = h_flex().w(m.gutter).h_full().flex_none().pl(10).pr(10).gap(8).items_center().overflow_hidden()
      .border_r(1).border_color(p.seam)
      .when(Boolean(gutterBg), (el) => el.bg(gutterBg));
    if (!c) {
      gutter = gutter.child(div());
    } else if (showInfo) {
      const dimmed = !grouped && !first;
      if (uncommitted) {
        gutter = gutter.child(div().flex_1().min_w(0).truncate().text_size(12).text_color(p.dusk).child("You · uncommitted"));
      } else {
        gutter = gutter
          .when(!m.compact, (el) => el.child(div().flex_none().w(54).font_family(this.font.family).text_size(11.5).text_color(p.mute).child(c.hash.slice(0, 7))))
          .child(div().flex_1().min_w(0).truncate().text_size(12).text_color(dimmed ? p.fog : p.bone).child(c.author.name || "Unknown"))
          .child(div().flex_none().text_size(11.5).text_color(p.fog).child(short(m.now, c.author.date)));
      }
    } else {
      // Inside a run: a thin seam rule instead of repeating the commit.
      gutter = gutter.child(div().w(1).h_full().ml(3).bg(inCommit || hovered ? p.fog : p.seam));
    }

    const code = h_flex().flex_1().min_w(0).h_full().items_center().overflow_hidden().whitespace_nowrap()
      .font_family(this.font.family).text_size(this.font.size).text_color(p.bone)
      .children(this.tokens(p, i));

    return h_flex().w_full().h(h).flex_none().items_center()
      .when(Boolean(bg), (el) => el.bg(bg))
      .when(grouped && first && i > 0, (el) => el.border_t(1).border_color(alpha(p.seam, 0.7)))
      .child(div().w(3).h_full().flex_none().bg(this.heatColor(p, c)).when(!showInfo && !uncommitted, (el) => el.opacity(0.85)))
      .child(gutter)
      .child(div().w(m.numberWidth).flex_none().pr(12).text_right().font_family(this.font.family).text_size(Math.max(10, this.font.size - 1.5))
        .text_color(selectedLine ? p.bone : p.mute).child(String(i + 1)))
      .child(code);
  }

  /** @param {Record<string, import("./look.js").Color>} p @param {number} i */
  tokens(p, i) {
    /** @type {Record<string, import("./look.js").Color>} */
    const color = {
      comment: p.mute, keyword: p.plum, function: p.dusk, string: p.lichen, number: p.copper, boolean: p.copper,
      constant: p.ivory, type: p.ivory, operator: p.fog, punctuation: p.mute, plain: p.bone,
    };
    const tokens = this.hl ? this.hl.tokens(i) : [{ kind: "plain", text: this.rows[i].text }];
    if (!tokens.length) return [div().child(" ")];
    return tokens.map((t) => div().flex_none().text_color(color[t.kind] ?? p.bone).child(t.text));
  }

  /**
   * @param {Record<string, import("./look.js").Color>} p
   * @param {string} id @param {string} name @param {string} tip
   * @param {(cx: import("gpui-kit").Context) => void} act
   * @param {string} [label]
   */
  button(p, id, name, tip, act, label) {
    return h_flex().id(id).h(24).flex_none().gap(6).px(label ? 8 : 0).when(!label, (el) => el.w(24)).items_center().justify_center()
      .rounded(6).cursor_pointer().text_size(12).text_color(p.fog)
      .hover((s) => s.bg(p.ash).text_color(p.bone))
      .tooltip(tip)
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .on_click((_e, cx) => { cx.stop_propagation(); act(cx); cx.notify(); })
      .child(svg(icon(name)).size(14).flex_none())
      .when(Boolean(label), (el) => el.child(label));
  }

  /** @param {Record<string, import("./look.js").Color>} p */
  modeToggle(p) {
    const grouped = this.grouped;
    /** @param {string} id @param {string} label @param {boolean} on @param {string} value @param {string} tip */
    const seg = (id, label, on, value, tip) => div().id(id).h(20).px(8).flex().items_center().rounded(4).cursor_pointer()
      .text_size(11.5).text_color(on ? p.bone : p.fog).when(on, (el) => el.bg(p.smoke))
      .when(!on, (el) => el.hover((s) => s.text_color(p.bone)))
      .tooltip(tip)
      .on_click((_e, cx) => { cx.stop_propagation(); setShared(MODE_KEY, value); cx.notify(); })
      .child(label);
    return h_flex().flex_none().h(24).p(2).gap(2).items_center().rounded(6).border_1().border_color(p.seam).bg(p.abyss)
      .child(seg("ib-group", "Group", grouped, "group", "One label per run of lines from the same commit"))
      .child(seg("ib-every", "Every line", !grouped, "line", "A label on every line"));
  }

  /** @param {Record<string, import("./look.js").Color>} p */
  header(p) {
    const { file } = this.args;
    const dir = file ? prettyDir(dirname(file), this.home) : "";
    const narrow = this.width > 0 && this.width < 560;
    return h_flex().id("ib-head").h(32).flex_none().pl(12).pr(6).gap(8).items_center()
      .bg(p.crypt).border_b(1).border_color(p.seam).text_size(13)
      .child(svg(icon("blame")).size(14).flex_none().text_color(p.fog))
      .child(h_flex().flex_1().min_w(0).gap(8).items_center()
        .child(div().flex_shrink(1).min_w(48).max_w(260).truncate().font_medium().text_color(p.bone).child(file ? basename(file) : "No file"))
        .when(!narrow, (el) => el.child(div().flex_1().min_w(30).overflow_hidden().whitespace_nowrap().text_ellipsis_middle().text_size(12).text_color(p.fog).child(dir))))
      .child(h_flex().flex_none().gap(8).items_center().text_size(11).text_color(p.mute)
        .child(div().font_medium().child("BLAME"))
        .when(Boolean(this.args.rev), (el) => el.child(div().font_family(this.font.family).text_size(11.5).child(`@ ${this.shortRev}`)))
        .when(this.state.status === "ok" && this.commitCount !== null && !narrow, (el) => el.child(div().text_size(12).text_color(p.fog)
          .child(`${formatCount(this.commitCount)} ${this.commitCount === 1 ? "commit" : "commits"}`))))
      .when(Boolean(file), (el) => el.child(div().w(1).h(14).flex_none().bg(p.seam)))
      .when(this.state.status === "ok", (el) => el.child(this.modeToggle(p)))
      .when(Boolean(file), (el) => el.child(this.button(p, "ib-open", "open", "Open file at the selected line", () => this.openFile())));
  }

  /** @param {Record<string, import("./look.js").Color>} p */
  detail(p) {
    const r = this.rows[this.selLine];
    const c = r?.commit;
    if (!c) return null;
    const now = new Date();
    const committed = c.isCommitted();
    const lines = this.rows.reduce((n, row) => n + Number(row.commit?.hash === c.hash), 0);
    const d = c.author.date;
    const narrow = this.width > 0 && this.width < 560;
    return v_flex().id("ib-detail").flex_none().h(64).px(12).py(9).gap(5).justify_center().bg(p.crypt).border_t(1).border_color(p.seam)
      .child(h_flex().gap(8).items_center()
        .child(div().w(3).h(14).flex_none().rounded(2).bg(this.heatColor(p, c)))
        .child(div().flex_1().min_w(0).truncate().text_size(13).font_medium().text_color(p.bone)
          .child(committed ? c.summary || "(no message)" : "Uncommitted changes"))
        .when(committed, (el) => el
          .child(this.button(p, "ib-show", "terminal", "git show in a terminal below", () => this.showCommit(), narrow ? undefined : "Show commit"))
          .child(this.button(p, "ib-at", "file", "The file as of this commit", () => this.openAtCommit(), narrow ? undefined : "File at commit")))
        .child(this.button(p, "ib-close", "close", "Clear selection", () => this.select(-1))))
      .child(h_flex().pl(11).gap(8).items_center().text_size(12).text_color(p.fog).overflow_hidden().whitespace_nowrap()
        .when(committed, (el) => el
          .child(div().flex_none().font_family(this.font.family).text_size(11.5).text_color(p.mute).child(c.hash.slice(0, 7)))
          .child(div().flex_none().max_w(200).truncate().text_color(p.bone).child(c.author.name || "Unknown"))
          .child(div().flex_none().child(`${isoDate(d)} ${clock(d)}`))
          .child(div().flex_none().text_color(p.mute).child("·"))
          .child(div().flex_none().child(between(now, d))))
        .when(!committed, (el) => el.child(div().flex_none().text_color(p.dusk).child("Not committed yet")))
        .child(div().flex_none().text_color(p.mute).child("·"))
        .child(div().flex_none().child(`${formatCount(lines)} ${lines === 1 ? "line" : "lines"} here`)));
  }

  /**
   * @param {Record<string, import("./look.js").Color>} p
   * @param {string} name @param {string} title @param {string} [detail]
   * @param {{ label: string, act: (cx: import("gpui-kit").Context) => void }} [action]
   */
  note(p, name, title, detail, action) {
    return v_flex().flex_1().min_h(0).items_center().justify_center().gap(10).p(24).bg(p.void)
      .child(div().size(40).flex().items_center().justify_center().rounded(10).bg(p.crypt).border_1().border_color(p.seam)
        .child(svg(icon(name)).size(18).text_color(p.fog)))
      .child(div().text_size(13).font_medium().text_color(p.bone).text_center().child(title))
      .when(Boolean(detail), (el) => el.child(div().max_w(420).text_size(12).text_color(p.fog).text_center().child(detail)))
      .when(Boolean(action), (el) => el.child(div().id("ib-note-action").mt(4).h(26).px(12).flex().items_center().rounded(6)
        .border_1().border_color(p.seam).bg(p.crypt).text_size(12).text_color(p.bone).cursor_pointer()
        .hover((s) => s.bg(p.ash))
        .on_click((_e, cx) => { action.act(cx); cx.notify(); })
        .child(action.label)));
  }

  /** @param {Record<string, import("./look.js").Color>} p */
  list(p) {
    const now = new Date();
    const gutter = this.gutterWidth();
    const digits = String(this.rows.length).length;
    const m = { gutter, numberWidth: Math.ceil(digits * this.font.size * 0.62) + 22, now, compact: gutter < 200 };
    const h = this.rowHeight();
    return div().id("ib-body").flex_1().min_h(0).relative().bg(p.void)
      .on_mouse_move((e, cx) => {
        const zoom = Number(settings().zoom) || 1;
        const i = Math.floor((e.local_position.y / zoom + this.scroll.offset().y) / h);
        const run = this.rows[i]?.run ?? -1;
        if (run !== this.hoverRun) { this.hoverRun = run; cx.notify(); }
      })
      .on_hover((hovered, cx) => { if (!hovered && this.hoverRun !== -1) { this.hoverRun = -1; cx.notify(); } })
      .child(v_virtual_list("ib-rows", this.rows.length, h, (i) => String(i),
        (range) => {
          const out = [];
          for (let i = range.start; i < range.end; i++) out.push(this.row(p, i, m));
          return out;
        })
        .track_scroll(this.scroll)
        .on_item_click((key, cx) => { this.handle.focus(); this.select(Number(key)); cx.notify(); })
        .size_full())
      .child(Scrollbar.vertical("ib-rows").viewport_from_layout().absolute().inset_0());
  }

  /** @param {import("gpui-kit").Context} cx */
  render(cx) {
    const p = palette();
    if (this.args.file && !this.closed && !checking() && inSight(MOD)) {
      this.keeper.start(cx);
      if (this.expired) { this.expired = false; this.load(cx); }
      else if (this.args.machine && !this.args.rev && !this.poll && this.state.status === "ok") this.startPoll(cx);
    }
    const s = this.state;
    const open = { label: "Open file", act: () => this.openFile() };
    const detail = s.status === "ok" && this.selLine >= 0 ? this.detail(p) : null;
    let body;
    if (s.status === "ok") body = this.list(p);
    else if (s.status === "loading") body = v_flex().flex_1().min_h(0).items_center().justify_center().bg(p.void)
      .child(div().text_size(12).text_color(p.mute).loop("opacity", { from: 0.45, to: 1, period: 1600 }).child("Running git blame"));
    else if (s.status === "nofile") body = this.note(p, "blame", "No file to blame", "Open ichor-blame with props { file: \"/absolute/path\" }.");
    else if (s.status === "missing") body = s.atRev
      ? this.note(p, "missing", `Not in commit ${this.shortRev}`, "The file didn't exist at that commit, or had another name.")
      : this.note(p, "missing", "File not found", prettyDir(this.args.file, this.home));
    else if (s.status === "binary") body = this.note(p, "binary", "Binary file", "Blame works on text files only.");
    else if (s.status === "empty") body = this.note(p, "file", "Empty file", "There are no lines to blame.");
    else if (s.status === "untracked") body = this.note(p, "file", "Not tracked by git yet", "Commit the file once to see who changed what.", open);
    else if (s.status === "error") body = this.note(p, "missing", s.title, s.detail);

    return v_flex().id("ichor-blame").size_full().min_h(0).overflow_hidden().bg(p.void).text_color(p.bone)
      .on_size_change((size, cx) => {
        const width = size.width / (Number(settings().zoom) || 1);
        if (Math.abs(width - this.width) >= 1) { this.width = width; cx.notify(); }
      })
      .track_focus(this.handle)
      .on_key_down((e, cx) => this.onKey(e, cx))
      .child(this.header(p))
      .when(this.capped && s.status === "ok", (el) => el.child(div().flex_none().px(12).py(5).border_b(1).border_color(p.seam).bg(p.crypt)
        .text_size(11.5).text_color(p.fog).child(`Showing the first ${formatCount(MAX_LINES)} lines`)))
      .child(body)
      .when(Boolean(detail), (el) => el.child(detail));
  }
}
