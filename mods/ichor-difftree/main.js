// ichor-difftree: the files that changed in the focused pane's git repo, as a folder tree.
// Header: totals and a scope toggle (Working, Staged, Both, or Branch: everything since the merge-base with the
// default branch). Click a file to open it read-only in ichor-view; right-click, Alt-click or the hover button opens
// ichor-blame. Folders fold, and the fold state is kept per repo. Keys: j/k or arrows, h/l, Enter, b, r.
//
// MIT, Copyright 2026 Sebastián Mendoza González
// Adapted from Herdr's mods/changes and mods/files (Apache-2.0): finding the focused pane's folder, the read-only
// git flags, the folder watch loop and the chevron and folder row layout.

import { View, div, svg } from "gpui-kit";
import { v_flex, h_flex, Scrollbar, v_virtual_list, VirtualListScrollHandle } from "gpui-base";
import { spaces, panes, focused, exec, watchFolder, theme, settings, props, run, checking, nextCommand, fonts } from "herdr";
import {
  parseStatus, parseNumstat, parseNameStatus, parseNames, parseLineCounts, collectFiles, buildTree, flatten,
  largestChange, barParts, shortCount,
} from "./tree.js";
import { inSight, Keeper } from "./sight.js";

// Reads write nothing under .git (no index refresh or lock, no fsmonitor cookie): the folder watch would see it,
// and every refresh would start the next one. quotepath=off keeps non-ASCII names as they are.
const READ = ["--no-optional-locks", "-c", "core.fsmonitor=false", "-c", "diff.autoRefreshIndex=false", "-c", "core.quotepath=off"];
const MODES = /** @type {const} */ ([["working", "Working"], ["staged", "Staged"], ["both", "Both"], ["branch", "Branch"]]);
const ROW = 26, INDENT = 14, BAR = 40, COUNTS = 70;
const MAX_FILES = 5000, COUNT_UNTRACKED = 200;
const POLL = 5000, SAFETY_POLL = 30000, SETTLE = 250;
const SPIN = ["⠋", "⠙", "⠹", "⠸", "⠼", "⠴", "⠦", "⠧", "⠇", "⠏"];
const MOD = "ichor-difftree";
const ICON = (name) => `mods/ichor-difftree/${name}.svg`;
const MONO = ["MonaspiceNe Nerd Font", "MonaspiceNe NF", "MonaspiceNe Nerd Font Mono", "Monaspace Neon"];
const join = (root, path) => `${root.endsWith("/") ? root : root + "/"}${path}`;
const rowKey = (row) => `${row.node.type}:${row.node.path}`;
const grouped = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
const plural = (n, word) => `${grouped(n)} ${word}${n === 1 ? "" : "s"}`;

function read(key, fallback) {
  try { const v = localStorage.getItem(key); return v === null ? fallback : JSON.parse(v); } catch { return fallback; }
}
const write = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* storage unavailable */ } };

// The default branch to compare a feature branch with: origin's HEAD, then the usual names. On the default
// branch itself this picks its remote copy, so Branch shows what is not pushed yet.
async function branchBase(git, head, upstream) {
  const refs = await git(["for-each-ref", "--format=%(refname:short)\t%(symref:short)",
    "refs/remotes/origin/HEAD", "refs/remotes/origin/main", "refs/remotes/origin/master", "refs/heads/main", "refs/heads/master"]);
  const found = new Map();
  for (const line of refs.stdout.split("\n")) {
    const [name, target] = line.split("\t");
    if (name) found.set(name, target || null);
  }
  const candidates = [found.get("origin/HEAD") ?? found.get("origin") ?? null, "origin/main", "origin/master", "main", "master", upstream];
  for (const ref of candidates) {
    if (!ref || ref === head) continue;
    if (ref === upstream || found.has(ref)) return ref;
  }
  return upstream && upstream !== head ? upstream : null;
}

export default class DiffTree extends View {
  init(_props, cx) {
    this.handle = cx.focus_handle();
    this.scroll = VirtualListScrollHandle.new();
    this.mode = /** @type {"working" | "staged" | "both" | "branch"} */ (read("mode", "both"));
    if (!MODES.some(([m]) => m === this.mode)) this.mode = "both";
    /** @type {any} */ this.view = { kind: "loading" };
    /** @type {any[]} */ this.rows = [];
    this.collapsed = new Set();
    this.cursor = null; this.hover = null; this.blameClick = false;
    this.roots = new Map(); this.cache = new Map(); this.bases = new Map();
    this.repo = null; this.loc = null; this.lkey = null;
    this.loading = false; this.again = false; this.dirtyAt = 0; this.nextPoll = 0; this.notBefore = 0;
    this.watch = null; this.timer = null; this.expired = false;
    // Out of sight for KEEP_MS: stop watching and drop every cached tree; render reads again.
    this.keeper = new Keeper(MOD, () => this.expire());
    const installed = new Set(fonts());
    this.mono = MONO.find((f) => installed.has(f)) ?? /** @type {string | undefined} */ (settings().font_family) ?? "JetBrains Mono";
    if (checking()) return;
    cx.spawn(async (cx) => {
      for (;;) {
        const command = await nextCommand();
        if (command === "focus") this.handle.focus();
        else if (command === "refresh") this.refresh(cx, true);
        cx.notify();
      }
    });
    this.keeper.start(cx);
    this.startTimer(cx);
    this.refresh(cx, true);
  }

  // Out of sight too long: let go of the repo and everything read from it.
  expire() {
    this.expired = true;
    this.timer?.cancel(); this.timer = null;
    this.watch?.pending?.cancel(); this.watch = null;
    this.cache.clear(); this.roots.clear(); this.bases.clear();
    this.repo = null; this.loc = null; this.lkey = null;
    this.view = { kind: "loading" }; this.rows = [];
    this.again = false; this.dirtyAt = 0; this.nextPoll = 0; this.notBefore = 0;
  }

  // Where to look: the focused terminal's folder. A focused mod pane (this tree, a file view) has no folder,
  // so keep the last terminal's while it is in the same space.
  where() {
    const space = spaces().find((s) => s.active), f = focused();
    const pane = f?.pane ? panes().find((p) => p.pane === f.pane) : null;
    if (pane?.mod) {
      if (this.last && this.last.space === space?.id) return this.last;
      return { cwd: space?.folder || null, on: space?.machine ?? null, space: space?.id ?? null };
    }
    const on = f?.pane === null ? (f.terminal?.includes("/") ? f.terminal.split("/")[0] : null) : space?.machine ?? null;
    this.last = { cwd: pane?.cwd || f?.cwd || space?.folder || null, on, space: space?.id ?? null };
    return this.last;
  }

  startTimer(cx) {
    this.timer = cx.timer.every(1000, (cx) => this.tick(cx));
  }

  // Runs once a second and only reads flags. Stops while out of sight (file events stay marked); render starts it again.
  tick(cx) {
    if (!inSight(MOD)) { this.timer?.cancel(); this.timer = null; return; }
    if (this.loading) return;
    const now = Date.now();
    const settled = this.dirtyAt && now - this.dirtyAt >= SETTLE && now >= this.notBefore;
    const due = now >= this.nextPoll && (!this.watch?.live || now - this.lastLoad >= SAFETY_POLL);
    if (settled || due) this.refresh(cx);
  }

  startWatch(repo, cx) {
    this.watch?.pending?.cancel();
    this.watch = null;
    if (repo.on) return; // Another machine: the timer polls instead.
    const watch = { key: repo.key, live: true, pending: null };
    this.watch = watch;
    cx.spawn(async (cx) => {
      try {
        while (this.watch === watch) {
          watch.pending = watchFolder(repo.root);
          const paths = await watch.pending;
          if (this.watch !== watch) return;
          if (paths.length) { this.dirtyAt = this.dirtyAt || Date.now(); this.tick(cx); }
        }
      } catch {
        // Too many folders to watch (Linux), or no watch slots left: poll instead.
        if (this.watch === watch) watch.live = false;
      }
    });
  }

  refresh(cx, force = false) {
    if (checking() || this.expired) return;
    const loc = this.where(), lkey = JSON.stringify([loc.on, loc.cwd]);
    if (lkey !== this.lkey) { this.lkey = lkey; this.loc = loc; force = true; }
    // A forced refresh (new folder, new mode) waits for the running one; file events wait for the timer's backoff.
    if (this.loading) { if (force) this.again = true; return; }
    this.loading = true;
    this.dirtyAt = 0;
    const started = Date.now(), mode = this.mode;
    cx.spawn(async (cx) => {
      try {
        await this.load(loc, lkey, mode, cx);
      } catch (e) {
        this.roots.delete(lkey);
        if (this.lkey === lkey) this.view = { kind: "error", message: String(e?.message ?? e).trim().split("\n")[0] || "git failed" };
      } finally {
        const finished = Date.now(), took = finished - started;
        this.loading = false;
        this.lastLoad = finished;
        if (this.expired) return;
        // A slow repo waits longer between scans, as Changes does.
        // Bursts of file events (an agent writing) refresh at most every 1.5 s.
        this.notBefore = finished + (took < 300 ? 1500 : Math.min(60000, 5 * took));
        this.nextPoll = finished + Math.max(POLL, took * 5);
        if (this.again || this.lkey !== lkey || this.mode !== mode) { this.again = false; this.refresh(cx, true); }
        cx.notify();
      }
    });
  }

  async load(loc, lkey, mode, cx) {
    const current = () => this.lkey === lkey && this.mode === mode;
    if (!loc.cwd) { this.setRepo(null, cx); this.view = { kind: "nofolder" }; return; }
    let root = this.roots.get(lkey);
    if (!root) {
      const top = await exec("git", ["rev-parse", "--show-toplevel"], { cwd: loc.cwd, on: loc.on, timeout: 10000 });
      if (this.lkey !== lkey) return;
      if (top.code !== 0) {
        if (!/not a git repository/i.test(top.stderr)) throw new Error(top.stderr || "git rev-parse failed");
        this.setRepo(null, cx);
        this.view = { kind: "norepo", folder: loc.cwd.split(/[\\/]/).filter(Boolean).pop() ?? loc.cwd };
        return;
      }
      root = top.stdout.trim();
      this.roots.set(lkey, root);
      if (this.roots.size > 64) this.roots.delete(this.roots.keys().next().value);
    }
    const on = loc.on ?? null;
    this.setRepo({ key: JSON.stringify([on, root]), root, on }, cx);
    const git = (args, timeout = 20000) => exec("git", [...READ, ...args], { cwd: root, on, timeout });
    const ok = (r) => { if (r.code !== 0) throw new Error(r.stderr || `git exited ${r.code}`); return r.stdout; };

    const status = parseStatus(ok(await git(["status", "--porcelain=v2", "-z", "--branch", "--untracked-files=all"])));
    if (!current()) return;
    const limited = status.entries.length > MAX_FILES;
    const entries = status.entries.slice(0, MAX_FILES);
    const hasHead = status.branch.oid !== null;
    const tracked = entries.some((e) => e.kind !== "?");
    let effective = mode, note = null, base = null;
    if (mode === "branch" && !hasHead) { effective = "both"; note = "No commits yet"; }

    const data = { entries, lines: null, binaries: null };
    if (effective === "branch") {
      const bkey = `${this.repo.key}\t${status.branch.head}\t${status.branch.upstream}`;
      let ref = this.bases.get(bkey);
      if (ref === undefined) { ref = await branchBase(git, status.branch.head, status.branch.upstream); this.bases.set(bkey, ref); }
      const mb = ref ? await git(["merge-base", "HEAD", ref]) : null;
      if (!mb || mb.code !== 0) {
        effective = "both";
        note = ref ? `No common history with ${ref}` : "No default branch to compare with";
      } else {
        const point = mb.stdout.trim();
        base = { ref, point };
        data.branch = parseNameStatus(ok(await git(["diff", "-M", "--name-status", "-z", point])));
        data.branchStats = parseNumstat(ok(await git(["diff", "-M", "--numstat", "-z", point])));
        data.committed = parseNames(ok(await git(["diff", "--name-only", "-z", point, "HEAD"])));
      }
    }
    if (effective === "working" && tracked) data.unstaged = parseNumstat(ok(await git(["diff", "--numstat", "-z"])));
    if (effective === "staged" && tracked) data.staged = parseNumstat(ok(await git(["diff", "--cached", "--numstat", "-z"])));
    if (effective === "both" && tracked) {
      if (hasHead) data.combined = parseNumstat(ok(await git(["diff", "HEAD", "--numstat", "-z"])));
      else {
        data.staged = parseNumstat(ok(await git(["diff", "--cached", "--numstat", "-z"])));
        data.unstaged = parseNumstat(ok(await git(["diff", "--numstat", "-z"])));
      }
    }
    const untracked = effective === "staged" ? [] : entries.filter((e) => e.kind === "?").map((e) => e.path);
    if (untracked.length && untracked.length <= COUNT_UNTRACKED) {
      // One git grep counts every new file's lines; -I leaves binaries out, and a second pass tells them from empty files.
      const grep = async (extra) => (await git(["grep", "--untracked", ...extra, "-c", "-z", "-e", "", "--", ...untracked.map((p) => `:(literal)${p}`)])).stdout;
      data.lines = parseLineCounts(await grep(["-I"]));
      const missing = untracked.filter((p) => !data.lines.has(p));
      data.binaries = new Set();
      if (missing.length) {
        const all = parseLineCounts((await git(["grep", "--untracked", "-c", "-z", "-e", "", "--", ...missing.map((p) => `:(literal)${p}`)])).stdout);
        for (const p of all.keys()) data.binaries.add(p);
      }
    }
    if (!current()) return;

    const files = collectFiles(effective, data);
    const tree = buildTree(files);
    const add = files.reduce((n, f) => n + f.add, 0), del = files.reduce((n, f) => n + f.del, 0);
    const uncounted = files.filter((f) => f.fresh && !f.counted).length;
    this.view = {
      kind: files.length ? "tree" : "clean", files, tree, add, del, max: largestChange(files), limited, uncounted,
      branch: status.branch, base, note, mode: effective,
    };
    this.cache.set(this.repo.key, this.view);
    if (this.cache.size > 8) this.cache.delete(this.cache.keys().next().value);
    this.relist();
  }

  // A new repo: load its fold state, start watching it, and show what we last knew of it.
  setRepo(repo, cx) {
    if ((repo?.key ?? null) === (this.repo?.key ?? null)) return;
    this.repo = repo;
    this.cursor = null; this.hover = null;
    this.collapsed = new Set(repo ? read(`fold:${repo.key}`, []) : []);
    this.view = (repo && this.cache.get(repo.key)) ?? { kind: "loading" };
    if (repo) this.startWatch(repo, cx);
    else { this.watch?.pending?.cancel(); this.watch = null; }
    this.relist();
  }

  relist() {
    this.rows = this.view.tree ? flatten(this.view.tree, this.collapsed) : [];
  }

  toggle(path, cx) {
    if (this.collapsed.has(path)) this.collapsed.delete(path); else this.collapsed.add(path);
    if (this.repo) write(`fold:${this.repo.key}`, [...this.collapsed].slice(-500));
    this.relist();
    cx.notify();
  }

  setMode(mode, cx) {
    if (mode === this.mode) return;
    this.mode = mode;
    write("mode", mode);
    this.refresh(cx, true);
    cx.notify();
  }

  open(file, mod) {
    if (!this.repo || file.status === "D") return;
    run("pane.split", { direction: "right", mod, props: { file: join(this.repo.root, file.path), machine: this.repo.on } });
  }

  activate(row, blame, cx) {
    this.cursor = rowKey(row);
    if (row.node.type === "dir") this.toggle(row.node.path, cx);
    else this.open(row.node.file, blame ? "ichor-blame" : "ichor-view");
    cx.notify();
  }

  onKey(e, cx) {
    const rows = this.rows;
    if (e.keystroke === "r") { this.refresh(cx, true); cx.stop_propagation(); return; }
    if (!rows.length && e.keystroke !== "escape") return;
    let i = rows.findIndex((r) => rowKey(r) === this.cursor);
    const row = rows[i];
    const move = (to) => {
      i = Math.max(0, Math.min(rows.length - 1, to));
      this.cursor = rowKey(rows[i]);
      this.scroll.scroll_to_item(i);
    };
    switch (e.keystroke) {
      case "j": case "down": move(i < 0 ? 0 : i + 1); break;
      case "k": case "up": move(i < 0 ? 0 : i - 1); break;
      case "g": case "home": move(0); break;
      case "shift-g": case "end": move(rows.length - 1); break;
      case "l": case "right":
        if (!row) move(0);
        else if (row.node.type === "dir") { if (!row.open) this.toggle(row.node.path, cx); else move(i + 1); }
        break;
      case "h": case "left":
        if (!row) move(0);
        else if (row.node.type === "dir" && row.open) this.toggle(row.node.path, cx);
        else if (row.parent >= 0) move(row.parent);
        break;
      case "enter": case "o": case "space": if (row) this.activate(row, false, cx); break;
      case "b": if (row?.node.type === "file") this.activate(row, true, cx); break;
      case "escape": {
        // Give the keyboard back to the focused terminal pane.
        const pane = focused()?.pane, info = pane ? panes().find((p) => p.pane === pane) : null;
        if (info && !info.mod) run("pane.focus", { pane });
        else return;
        break;
      }
      default: return;
    }
    cx.stop_propagation();
    cx.notify();
  }

  async close() {
    this.keeper.stop();
    this.timer?.cancel();
    this.watch?.pending?.cancel();
    this.watch = null;
  }

  render(cx) {
    if (!checking() && inSight(MOD)) {
      this.expired = false;
      this.keeper.start(cx);
      const loc = this.where();
      if (JSON.stringify([loc.on, loc.cwd]) !== this.lkey) this.refresh(cx);
      if (!this.timer) { this.startTimer(cx); this.tick(cx); }
    }
    const t = /** @type {Record<string, import("gpui-kit").Color>} */ (theme()), bare = props()?.bare === true, v = this.view;
    return v_flex().id("difftree").size_full().min_h(0).overflow_hidden().text_color(t.foreground).text_size(13)
      .when(!bare, (el) => el.rounded(8).bg(t.background).border_1().border_color(t.border))
      .track_focus(this.handle)
      .on_key_down((e, cx) => this.onKey(e, cx))
      .child(this.header(t, v))
      .when(v.kind === "tree" || v.kind === "clean", (el) => el.child(this.scopeBar(t, v)))
      .child(this.body(t, v))
      .when(Boolean(v.limited || v.uncounted || v.note), (el) => el.child(this.footer(t, v)));
  }

  header(t, v) {
    const files = v.files?.length ?? 0;
    return h_flex().h(32).flex_none().px(12).gap(8).items_center().border_b(1).border_color(t.hover)
      .child(div().text_size(11).font_medium().text_color(t.muted).child("CHANGES TREE"))
      .child(div().flex_1())
      .when(v.kind === "tree" || v.kind === "clean", (el) => el
        .child(div().text_size(12).text_color(t.foreground).child(plural(files, "file")))
        .child(h_flex().gap(7).font_family(this.mono).text_size(11)
          .when(v.add > 0, (el) => el.child(div().text_color(t.ansi2).child(`+${grouped(v.add)}`)))
          .when(v.del > 0, (el) => el.child(div().text_color(t.ansi1).child(`−${grouped(v.del)}`)))));
  }

  scopeBar(t, v) {
    const b = v.branch;
    let label = "", hint = "";
    if (v.base) { label = `vs ${v.base.ref}`; hint = `Compared with ${v.base.point.slice(0, 7)}, the merge-base of HEAD and ${v.base.ref}`; }
    else if (b) {
      label = b.head ?? (b.oid ? `detached ${b.oid.slice(0, 7)}` : "no commits");
      const ab = [b.ahead ? `↑${b.ahead}` : "", b.behind ? `↓${b.behind}` : ""].filter(Boolean).join(" ");
      if (ab) label += ` ${ab}`;
      hint = b.upstream ? `Tracking ${b.upstream}` : "No upstream";
    }
    return h_flex().h(32).flex_none().px(10).pt(1).gap(8).items_center().border_b(1).border_color(t.hover)
      .child(h_flex().h(26).p(2).gap(2).flex_none().rounded(6).border_1().border_color(t.border).children(MODES.map(([mode, name]) => {
        const on = this.mode === mode;
        return div().id(`mode-${mode}`).h_full().px(7).flex().items_center().rounded(4).text_size(12).cursor_pointer()
          .when(on, (el) => el.bg(t.raised).text_color(t.foreground))
          .when(!on, (el) => el.text_color(t.muted).hover((s) => s.text_color(t.foreground)))
          .on_click((_e, cx) => this.setMode(mode, cx))
          .child(name);
      })))
      .when(Boolean(label), (el) => el.child(div().id("ref").ml_auto().min_w(0).truncate().font_family(this.mono).text_size(11).text_color(t.dim)
        .when(Boolean(hint), (d) => d.tooltip(hint)).child(label)));
  }

  footer(t, v) {
    const parts = [];
    if (v.note) parts.push(v.note);
    if (v.limited) parts.push(`Showing the first ${grouped(MAX_FILES)} changed files`);
    if (v.uncounted) parts.push(`${plural(v.uncounted, "new file")} not line-counted`);
    return div().flex_none().px(12).py(6).border_t(1).border_color(t.border).text_size(11).text_color(t.dim).child(parts.join(" · "));
  }

  zoom() { return Number(settings()?.zoom) || 1; }

  body(t, v) {
    if (v.kind !== "tree") return this.empty(t, v);
    return div().id("difftree-body").flex_1().min_h(0).relative()
      .on_mouse_move((e, cx) => this.track(e.local_position.y / this.zoom(), cx))
      .on_hover((h, cx) => { if (!h && this.hover) { this.hover = null; cx.notify(); } })
      // A row's click (on_item_click) does not say which modifiers were held or whether it hit the blame button.
      .on_mouse_down("left", (e) => {
        const m = e.modifiers, z = this.zoom(), x = (e.local_position?.x ?? 0) / z, w = (e.bounds?.width ?? 0) / z;
        this.blameClick = Boolean(m.alt || m.control || m.platform) || (this.hover !== null && x >= w - 32 && x <= w - 10);
      })
      .child(v_virtual_list("difftree-rows", this.rows.length, ROW, (i) => rowKey(this.rows[i]),
        (range) => this.rows.slice(range.start, range.end).map((row) => this.row(row, t, v)))
        .track_scroll(this.scroll).absolute().top(4).bottom(4).left(0).right(0)
        .on_item_click((key, cx) => { const blame = this.blameClick; this.blameClick = false; this.pick(key, blame, cx); })
        .on_item_secondary_click((key, _e, cx) => this.pick(key, true, cx)))
      .child(Scrollbar.vertical("difftree-rows").viewport_from_layout().absolute().inset_0());
  }

  track(y, cx) {
    const row = this.rows[Math.floor((y - 4 + this.scroll.offset().y) / ROW)];
    const key = row && y >= 4 ? rowKey(row) : null;
    if (key !== this.hover) { this.hover = key; cx.notify(); }
  }

  pick(key, blame, cx) {
    const row = this.rows.find((r) => rowKey(r) === key);
    if (!row) return;
    this.handle.focus();
    this.activate(row, blame && row.node.type === "file", cx);
  }

  empty(t, v) {
    const box = v_flex().flex_1().min_h(0).items_center().justify_center().gap(6).px(24);
    const line = (text, color, size = 13) => div().text_size(size).text_color(color).text_center().child(text);
    switch (v.kind) {
      case "loading":
        return box.child(h_flex().gap(8).items_center().text_color(t.muted)
          .child(div().font_family(this.mono).text_size(12).frames(SPIN, 90).child(SPIN[0]))
          .child(div().text_size(12).child("Reading changes")));
      case "nofolder":
        return box.child(line("No folder", t.muted)).child(line("Focus a terminal to see what changed there.", t.dim, 12));
      case "norepo":
        return box.child(line("Not a git repository", t.muted)).child(div().font_family(this.mono).text_size(11).text_color(t.dim).child(v.folder));
      case "error":
        return box.child(line("Git could not read this repository", t.muted)).child(line(v.message, t.dim, 11));
      default: {
        const words = { working: "No unstaged changes", staged: "Nothing staged", both: "Nothing changed", branch: "No changes on this branch" };
        const where = v.base ? `vs ${v.base.ref}` : v.branch?.head ? `on ${v.branch.head}` : v.branch?.oid ? `detached at ${v.branch.oid.slice(0, 7)}` : "";
        return box.child(line(words[v.mode] ?? "Nothing changed", t.foreground))
          .when(Boolean(where), (el) => el.child(div().font_family(this.mono).text_size(11).text_color(t.dim).child(where)));
      }
    }
  }

  guides(depth, t) {
    const out = [];
    for (let d = 0; d < depth; d++) out.push(div().w(INDENT).h_full().flex_none().child(div().ml(6).w(1).h_full().bg(t.border)));
    return out;
  }

  counts(add, del, t, dim) {
    /** @type {import("gpui-kit").Color} */ const a = dim ? `${t.ansi2.slice(0, 7)}b3` : t.ansi2;
    /** @type {import("gpui-kit").Color} */ const d = dim ? `${t.ansi1.slice(0, 7)}b3` : t.ansi1;
    return h_flex().w(COUNTS).flex_none().justify_end().gap(6).font_family(this.mono).text_size(11)
      .when(add > 0, (el) => el.child(div().text_color(a).child(`+${shortCount(add)}`)))
      .when(del > 0, (el) => el.child(div().text_color(d).child(`−${shortCount(del)}`)));
  }

  row(row, t, v) {
    const node = row.node, key = rowKey(row), selected = this.cursor === key, hovered = this.hover === key;
    const base = h_flex().id(key).h(ROW).flex_none().mx(4).pr(6).relative().items_center().rounded(6).cursor_pointer()
      .when(selected, (el) => el.bg(t.selected))
      .when(!selected, (el) => el.hover((s) => s.bg(t.hover)))
      .when(selected, (el) => el.child(div().absolute().left(0).top(6).w(2).h(ROW - 12).rounded(1).bg(t.accent)))
      .children(this.guides(row.depth, t));

    if (node.type === "dir") {
      return base
        .child(div().w(INDENT).flex_none().flex().items_center().justify_center()
          .child(svg(ICON(row.open ? "chevron-down" : "chevron-right")).size(12).text_color(t.dim)))
        .child(div().w(16).flex_none().flex().items_center().justify_center()
          .child(svg(ICON(row.open ? "folder-open" : "folder")).size(14).text_color(t.muted)))
        .child(h_flex().flex_1().min_w(0).ml(6).gap(6).items_center()
          .child(div().min_w(0).truncate().child(node.name))
          .child(div().flex_none().font_family(this.mono).text_size(11).text_color(t.dim).child(String(node.count))))
        .child(this.counts(node.add, node.del, t, true))
        .child(div().w(BAR + 10).flex_none());
    }

    const f = node.file;
    const color = { M: t.ansi4, A: t.ansi2, D: t.ansi1, R: t.ansi3, "?": t.muted, U: t.blocked }[f.status] ?? t.muted;
    const deleted = f.status === "D";
    const origin = f.orig ? (f.orig.split("/").slice(0, -1).join("/") === f.path.split("/").slice(0, -1).join("/") ? f.orig.split("/").pop() : f.orig) : null;
    const tip = f.orig ? `${f.orig} → ${f.path}` : deleted ? `${f.path} (deleted)` : f.status === "U" ? `${f.path} (conflict)` : null;
    const label = div().min_w(0).truncate().when(deleted, (el) => el.line_through().text_color(t.muted)).child(node.name);

    return base
      .when(Boolean(tip), (el) => el.tooltip(tip))
      .child(div().w(INDENT).flex_none())
      .child(div().w(16).flex_none().flex().items_center().justify_center().font_family(this.mono).text_size(11).font_medium().text_color(color)
        .child(f.status))
      .child(h_flex().flex_1().min_w(0).ml(6).gap(6).items_center()
        .child(label)
        .when(Boolean(origin), (el) => el.child(div().flex_1().min_w(0).truncate().text_size(12).text_color(t.dim).child(`← ${origin}`))))
      .child(this.stageDot(f, t))
      .child(f.binary ? this.note("bin", t) : f.fresh && !f.counted ? this.note("new", t) : this.counts(f.add, f.del, t, false))
      .child(div().w(BAR + 10).pl(10).flex_none().h_full().flex().items_center().justify_end()
        .child(hovered && !deleted ? this.blameButton(row, t) : this.bar(f, t, v.max)));
  }

  note(text, t) {
    return div().w(COUNTS).flex_none().text_right().font_family(this.mono).text_size(11).text_color(t.dim).child(text);
  }

  // Filled: all staged. Ring: not staged. Ring with a center: partly staged. Nothing: committed (Branch mode).
  stageDot(f, t) {
    const box = div().w(14).flex_none().flex().items_center().justify_center();
    if (!f.staged && !f.unstaged) return box;
    const tip = f.staged && f.unstaged ? "Partly staged" : f.staged ? "Staged" : f.fresh ? "Untracked" : "Not staged";
    const dot = f.staged && !f.unstaged
      ? div().size(6).rounded_full().bg(t.muted)
      : div().size(7).rounded_full().border_1().border_color(f.staged ? t.muted : t.dim).flex().items_center().justify_center()
        .when(f.staged, (el) => el.child(div().size(3).rounded_full().bg(t.muted)));
    return box.child(div().id(`dot-${f.path}`).size(12).flex().items_center().justify_center().tooltip(tip).child(dot));
  }

  bar(f, t, max) {
    const { add, del } = barParts(f.add, f.del, max, BAR);
    if (!add && !del) return div().w(BAR); // A pure rename or mode change: nothing to measure.
    return h_flex().w(BAR).h(2).rounded(1).overflow_hidden().bg(t.border)
      .when(add > 0, (el) => el.child(div().w(add).h_full().bg(t.ansi2)))
      .when(del > 0, (el) => el.child(div().w(del).h_full().bg(t.ansi1)));
  }

  blameButton(row, t) {
    return div().id(`blame-${row.node.path}`).w(22).h(20).flex_none().rounded(4).flex().items_center().justify_center()
      .hover((s) => s.bg(t.raised)).tooltip("Blame")
      .child(svg(ICON("blame")).size(13).text_color(t.muted));
  }
}
