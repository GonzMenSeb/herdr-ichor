// ichor-view: a read-only file view for Herdr in the Ichor colours.
// MIT, Copyright 2026 Sebastián Mendoza González.
//
// Shows one file (or the file as of a commit) in Herdr's built-in code
// editor, read-only, with the Ichor nvim syntax mapping taken from theme()
// slots. Header: file name, folder, language, line count, the commit when
// one is given, and buttons for Blame, Wrap and Copy path.
//
// Open it with (other mods do):
//   run("pane.split", { direction: "right", mod: "ichor-view",
//     props: { file: "/abs/path", machine: null, rev: "abc1234", line: 42 } })
// or tab.new { mod: "ichor-view", props }. Only `file` is required.
//
// Credits: the editor setup, the binary check and the folder watch follow
// Herdr's shipped Files mod (Apache-2.0); no code is copied from it.
import { View, div, svg } from "gpui-kit";
import { v_flex, h_flex, Editor, EditorState } from "gpui-base";
import { exec, readTextFile, watchFolder, run, panes, props, checking, home, nextCommand } from "herdr";
import { detectLanguage } from "./lang.js";
import { palette, syntaxColors, pickCodeFont, formatBytes, formatCount, dirname, basename, prettyDir } from "./look.js";
import { inSight, Keeper } from "./sight.js";

const MOD = "ichor-view";
const icon = (/** @type {string} */ name) => `mods/${MOD}/icons/${name}.svg`;
/** Ask before showing files larger than this. */
const LARGE = 2 * 1024 * 1024;
/** exec returns at most 8 MiB; read no more than this. */
const HARD = 8 * 1024 * 1024 - 64 * 1024;
/** Reads write nothing under .git, so a watch elsewhere never sees our own work. */
const READ = ["--no-optional-locks", "-c", "core.fsmonitor=false"];

/**
 * @typedef {{ file: string, machine: string | null, rev: string | null, line: number | null }} Args
 * @typedef {{ status: "ok", text: string, truncated?: boolean }
 *   | { status: "missing", atRev?: boolean }
 *   | { status: "binary", size: number }
 *   | { status: "large", size: number }
 *   | { status: "error", title: string, detail?: string }} Loaded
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

/** UTF-16 offset where 1-based `line` starts, and where it ends. @param {string} text @param {number} line */
function lineRange(text, line) {
  let start = 0;
  for (let n = 1; n < line; n++) {
    const next = text.indexOf("\n", start);
    if (next < 0) break;
    start = next + 1;
  }
  const end = text.indexOf("\n", start);
  return { start, end: end < 0 ? text.length : end };
}

/** 1-based line at a UTF-16 offset. @param {string} text @param {number} offset */
function lineAt(text, offset) {
  let n = 1;
  for (let i = text.indexOf("\n"); i >= 0 && i < offset; i = text.indexOf("\n", i + 1)) n++;
  return n;
}

/** @param {string} text */
const countLines = (text) => (text ? text.split("\n").length - Number(text.endsWith("\n")) : 0);

/** Bytes of a JS string as UTF-8, for the binary-size label. @param {string} text */
function utf8Length(text) {
  let n = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    n += c < 0x80 ? 1 : c < 0x800 ? 2 : c >= 0xd800 && c < 0xdc00 ? (i++, 4) : 3;
  }
  return n;
}

export default class IchorView extends View {
  /** @param {any} initial @param {import("gpui-kit").AsyncContext} cx */
  init(initial, cx) {
    this.args = readArgs(initial ?? props());
    this.lang = detectLanguage(this.args.file || "untitled");
    this.font = pickCodeFont();
    this.home = this.args.machine ? null : home();
    /** @type {Loaded | { status: "loading" } | { status: "nofile" }} */
    this.loaded = this.args.file ? { status: "loading" } : { status: "nofile" };
    /** @type {import("gpui-base").EditorState | null} */
    this.code = null;
    this.text = "";
    this.lines = 0;
    this.wrap = false;
    this.copied = false;
    this.force = false;
    this.gen = 0;
    this.closed = false;
    this.shortRev = this.args.rev && /^[0-9a-f]{7,}$/i.test(this.args.rev) ? this.args.rev.slice(0, 7) : this.args.rev;
    /** @type {import("herdr").FolderWatch | null} */
    this.watch = null;
    /** @type {import("gpui-kit").Task | null} */
    this.poll = null;
    /** @type {string} */
    this.signature = "";
    // Out of sight for KEEP_MS: stop watching and let go of the text; render reads it again at the same line.
    this.expired = false;
    this.live = 0;
    /** @type {number | null} */
    this.resume = null;
    this.keeper = new Keeper(MOD, () => this.expire());
    if (!this.args.file || checking()) return;
    this.keeper.start(cx);
    this.load(cx);
    if (!this.args.rev && !this.args.machine) this.startWatch(cx);
    cx.spawn(async (cx) => {
      for (;;) {
        const command = await nextCommand();
        if (this.closed) return;
        if (command === "focus") this.code?.focus();
        else if (command === "blame") this.openBlame();
        else if (command === "wrap") this.toggleWrap();
        cx.notify();
      }
    });
  }

  // ---- loading -------------------------------------------------------------

  /** @param {import("gpui-kit").Context} cx */
  load(cx) {
    const gen = ++this.gen;
    const { file, machine, rev } = this.args;
    cx.spawn(async (cx) => {
      /** @type {Loaded} */
      let next;
      try {
        next = rev ? await this.readAtRev(file, machine, rev) : await this.readWorking(file, machine);
      } catch (e) {
        next = { status: "error", title: "Couldn't read this file", detail: String(/** @type {any} */ (e)?.message ?? e) };
      }
      if (gen !== this.gen || this.closed) return;
      this.apply(next);
      cx.notify();
    });
  }

  // Out of sight too long: stop the watch and the poll, and free the editor and its text.
  expire() {
    this.resume = this.currentLine() ?? null;
    this.expired = true;
    this.live++; this.gen++;
    this.watch?.cancel(); this.watch = null;
    this.poll?.cancel(); this.poll = null; this.signature = "";
    this.code?.release(); this.code = null;
    this.text = ""; this.lines = 0;
    this.loaded = { status: "loading" };
  }

  /** @param {Loaded} next */
  apply(next) {
    if (next.status !== "ok") {
      this.code?.release();
      this.code = null;
      this.text = "";
      this.loaded = next;
      return;
    }
    const first = !this.code;
    if (first) {
      const p = palette();
      this.code = EditorState.new({
        language: this.lang.token, value: next.text, readonly: true,
        font_family: this.font.family, font_size: this.font.size,
        line_numbers: true, folding: true, soft_wrap: this.wrap, tab_size: 4,
        syntax: syntaxColors(p),
      });
    } else if (next.text !== this.text) {
      // A live reload: keep the place, as near as the editor allows.
      const at = this.code.selected_range();
      this.code.set_value(next.text);
      const end = Math.min(at.start, next.text.length);
      this.code.set_selected_range({ start: end, end });
    }
    this.text = next.text;
    this.lines = countLines(next.text);
    this.loaded = next;
    const line = this.resume ?? this.args.line;
    this.resume = null;
    if (first && line) {
      // Selecting the line moves the editor's cursor there, which scrolls it into view.
      const range = lineRange(next.text, line);
      this.code.set_selected_range(range);
    }
  }

  /**
   * The working-tree file. readTextFile covers UTF-8 files up to 1 MiB;
   * anything it refuses is probed with sh (size, NUL bytes) and read with cat.
   * @param {string} file @param {string | null} on @returns {Promise<Loaded>}
   */
  async readWorking(file, on) {
    let text = null, refused = false;
    try { text = await readTextFile(file, { on }); }
    catch { refused = true; }
    if (!refused) {
      if (text === null) return { status: "missing" };
      if (text.slice(0, 8000).includes("\0")) return { status: "binary", size: utf8Length(text) };
      return { status: "ok", text };
    }
    const probe = await exec("sh", ["-c",
      'test -e "$1" || exit 3; test -d "$1" && exit 5; test -r "$1" || exit 4; wc -c < "$1"; head -c 8000 "$1" | tr -d -c "\\000" | wc -c',
      "ichor-view", file], { on, timeout: 15000 });
    if (probe.code === 3) return { status: "missing" };
    if (probe.code === 4) return { status: "error", title: "No permission to read this file" };
    if (probe.code === 5) return { status: "error", title: "This is a folder" };
    if (probe.code !== 0) return { status: "error", title: "Couldn't read this file", detail: probe.stderr.trim() };
    const [size, nul] = probe.stdout.trim().split(/\s+/).map(Number);
    if (nul > 0) return { status: "binary", size };
    if (size > LARGE && !this.force) return { status: "large", size };
    const r = await exec("head", ["-c", String(HARD), "--", file], { on, timeout: 30000 });
    if (r.code !== 0) return { status: "error", title: "Couldn't read this file", detail: r.stderr.trim() };
    return { status: "ok", text: r.stdout, truncated: size > HARD };
  }

  /**
   * The file as of a commit: `git cat-file` on "<rev>:./<name>", run in the
   * file's folder so the path needs no repository root.
   * @param {string} file @param {string | null} on @param {string} rev @returns {Promise<Loaded>}
   */
  async readAtRev(file, on, rev) {
    const cwd = dirname(file), spec = `${rev}:./${basename(file)}`;
    const git = (/** @type {string[]} */ args) => exec("git", [...READ, ...args], { cwd, on, timeout: 30000 });
    const [meta, short] = await Promise.all([git(["cat-file", "-s", spec]), git(["rev-parse", "--short", `${rev}^{commit}`])]);
    if (short.code === 0) this.shortRev = short.stdout.trim();
    if (meta.code !== 0) {
      const err = meta.stderr.trim();
      if (/not a git repository/i.test(err)) return { status: "error", title: "Not in a git repository", detail: cwd };
      if (short.code !== 0) return { status: "error", title: `Unknown commit ${rev}`, detail: err };
      return { status: "missing", atRev: true };
    }
    const size = Number(meta.stdout.trim());
    if (size > LARGE && !this.force) return { status: "large", size };
    const r = size > HARD
      ? await exec("sh", ["-c", 'git --no-optional-locks cat-file -p "$1" | head -c "$2"', "ichor-view", spec, String(HARD)], { cwd, on, timeout: 30000 })
      : await git(["cat-file", "-p", spec]);
    if (r.code !== 0) return { status: "error", title: "Couldn't read this file at that commit", detail: r.stderr.trim() };
    if (r.stdout.slice(0, 8000).includes("\0")) return { status: "binary", size };
    return { status: "ok", text: r.stdout, truncated: size > HARD };
  }

  // ---- live reload ---------------------------------------------------------

  /** Local files: watch the folder while this copy lives. @param {import("gpui-kit").Context} cx */
  startWatch(cx) {
    const file = this.args.file, dir = dirname(file), live = this.live;
    const gone = () => this.closed || live !== this.live;
    cx.spawn(async (cx) => {
      for (;;) {
        if (gone()) return;
        let paths;
        try {
          this.watch = watchFolder(dir);
          paths = await this.watch;
        } catch {
          if (gone()) return;
          // Too many folders watched, or too big a tree: check now and then instead.
          this.watch = null;
          this.startPoll(cx);
          return;
        }
        if (gone()) return;
        if (paths.some((p) => p === file || p === dir || p === dir + "/")) this.reloadSoon(cx);
      }
    });
  }

  /** A slow check for files the watch can't see (another machine, or a refused watch). @param {import("gpui-kit").Context} cx */
  startPoll(cx) {
    if (this.poll || this.args.rev || this.closed) return;
    this.poll = cx.timer.every(5000, (cx) => {
      if (this.closed) return;
      if (!inSight(MOD)) { this.poll?.cancel(); this.poll = null; return; }
      if (this.polling) return;
      this.polling = true;
      cx.spawn(async (cx) => {
        try {
          const r = await exec("sh", ["-c", 'stat -c "%Y %s" "$1" 2>/dev/null || stat -f "%m %z" "$1" 2>/dev/null || echo gone', "ichor-view", this.args.file],
            { on: this.args.machine, timeout: 10000 });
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
    cx.timer.after(150, (cx) => { this.reloadQueued = false; if (!this.closed && !this.expired) this.load(cx); });
  }

  async close() {
    this.closed = true;
    this.keeper.stop();
    this.watch?.cancel();
    this.poll?.cancel();
    this.code?.release();
    this.code = null;
  }

  // ---- actions -------------------------------------------------------------

  ownPane() {
    return panes().find((p) => p.mod === MOD && p.focused)?.pane;
  }

  currentLine() {
    if (!this.code || !this.text) return this.args.line;
    try { return lineAt(this.text, this.code.selected_range().start); } catch { return this.args.line; }
  }

  openBlame() {
    const { file, machine, rev } = this.args;
    const pane = this.ownPane();
    run("pane.split", { direction: "right", ...(pane ? { pane } : {}), mod: "ichor-blame", props: { file, machine, rev, line: this.currentLine() } });
  }

  toggleWrap() {
    this.wrap = !this.wrap;
    this.code?.set_soft_wrap(this.wrap);
  }

  // ---- view ----------------------------------------------------------------

  /**
   * @param {Record<string, import("./look.js").Color>} p
   * @param {string} id @param {string} name @param {string} tip @param {boolean} on
   * @param {(cx: import("gpui-kit").Context) => void} act
   */
  button(p, id, name, tip, on, act) {
    return div().id(id).size(24).flex_none().flex().items_center().justify_center().rounded(6).cursor_pointer()
      .text_color(on ? p.bone : p.fog).when(on, (el) => el.bg(p.smoke))
      .hover((s) => s.bg(p.ash).text_color(p.bone))
      .tooltip(tip)
      .on_click((_e, cx) => { cx.stop_propagation(); act(cx); cx.notify(); })
      .child(svg(icon(name)).size(14));
  }

  /** @param {Record<string, import("./look.js").Color>} p */
  header(p) {
    const { file, rev } = this.args;
    const dir = file ? prettyDir(dirname(file), this.home) : "";
    const ok = this.loaded.status === "ok";
    return h_flex().id("iv-head").h(32).flex_none().pl(12).pr(6).gap(8).items_center()
      .bg(p.crypt).border_b(1).border_color(p.seam).text_size(13)
      .child(svg(icon("file")).size(14).flex_none().text_color(p.fog))
      .child(h_flex().flex_1().min_w(0).gap(8).items_center()
        .child(div().flex_shrink(1).min_w(48).max_w(320).truncate().font_medium().text_color(p.bone).child(file ? basename(file) : "No file"))
        .child(div().flex_1().min_w(40).overflow_hidden().whitespace_nowrap().text_ellipsis_middle().text_size(12).text_color(p.fog).child(dir)))
      .child(h_flex().flex_none().gap(8).items_center().text_size(11).text_color(p.mute)
        .when(Boolean(file), (el) => el.child(div().font_medium().child(this.lang.label.toUpperCase())))
        .when(ok, (el) => el.child(div().text_size(12).child(`${formatCount(this.lines)} ${this.lines === 1 ? "line" : "lines"}`)))
        .when(Boolean(rev), (el) => el.child(div().font_family(this.font.family).text_size(11.5).child(`@ ${this.shortRev}`))))
      .child(div().w(1).h(14).flex_none().bg(p.seam))
      .child(h_flex().flex_none().gap(2).items_center()
        .when(Boolean(file), (el) => el.child(this.button(p, "iv-blame", "blame", "Blame", false, () => this.openBlame())))
        .child(this.button(p, "iv-wrap", "wrap", this.wrap ? "Scroll long lines" : "Wrap long lines", this.wrap, () => this.toggleWrap()))
        .when(Boolean(file), (el) => el.child(this.button(p, "iv-copy", this.copied ? "check" : "copy", this.copied ? "Copied" : "Copy path", false, (cx) => {
          cx.write_to_clipboard(file);
          this.copied = true;
          cx.timer.after(1400, (cx) => { this.copied = false; cx.notify(); });
        }))));
  }

  /**
   * A calm centred note in place of the code.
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
      .when(Boolean(action), (el) => el.child(div().id("iv-note-action").mt(4).h(26).px(12).flex().items_center().rounded(6)
        .border_1().border_color(p.seam).bg(p.crypt).text_size(12).text_color(p.bone).cursor_pointer()
        .hover((s) => s.bg(p.ash))
        .on_click((_e, cx) => { action.act(cx); cx.notify(); })
        .child(action.label)));
  }

  /** @param {import("gpui-kit").Context} cx */
  render(cx) {
    const p = palette();
    if (this.args.file && !this.closed && !checking() && inSight(MOD)) {
      this.keeper.start(cx);
      if (this.expired) {
        this.expired = false;
        this.load(cx);
        if (!this.args.rev && !this.args.machine) this.startWatch(cx);
      } else if (this.args.machine && !this.args.rev && !this.poll) this.startPoll(cx);
    }
    const l = this.loaded;
    let body;
    if (l.status === "ok" && this.code) {
      body = v_flex().flex_1().min_h(0).bg(p.void)
        .child(Editor.new(this.code).font_family(this.font.family).text_size(this.font.size).flex_1().min_h(0))
        .when(Boolean(l.truncated), (el) => el.child(div().flex_none().px(12).py(5).border_t(1).border_color(p.seam).bg(p.crypt)
          .text_size(11.5).text_color(p.fog).child(`Showing the first ${formatBytes(HARD)} of this file`)));
    } else if (l.status === "loading") {
      body = v_flex().flex_1().min_h(0).items_center().justify_center().bg(p.void)
        .child(div().text_size(12).text_color(p.mute).loop("opacity", { from: 0.45, to: 1, period: 1600 }).child("Reading file"));
    } else if (l.status === "nofile") {
      body = this.note(p, "file", "No file to show", "Open ichor-view with props { file: \"/absolute/path\" }.");
    } else if (l.status === "missing") {
      body = l.atRev
        ? this.note(p, "missing", `Not in commit ${this.shortRev}`, "The file didn't exist at that commit, or had another name.")
        : this.note(p, "missing", "File not found", prettyDir(this.args.file, this.home));
    } else if (l.status === "binary") {
      body = this.note(p, "binary", `Binary file, ${formatBytes(l.size)}`, "There is no text to show.");
    } else if (l.status === "large") {
      body = this.note(p, "file", `Large file, ${formatBytes(l.size)}`, "Big files can make the view slow.",
        { label: "Open anyway", act: (cx) => { this.force = true; this.loaded = { status: "loading" }; this.load(cx); } });
    } else if (l.status === "error") {
      body = this.note(p, "missing", l.title, l.detail);
    }
    return v_flex().id("ichor-view").size_full().min_h(0).overflow_hidden().bg(p.void).text_color(p.bone)
      .child(this.header(p))
      .child(body);
  }
}
