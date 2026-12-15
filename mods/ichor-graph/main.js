// Ichor graph: a git commit graph for the repo of the focused pane (or props.folder).
// A right-side panel (props {bare: true} in a panel stack) or a pane (props {folder?, machine?}).
// Rows show lanes drawn with PathBuilder, the commit's refs, subject, short hash and age.
// A click selects a commit and opens its message, author, date and changed files under it;
// a changed file opens read-only in ichor-view at that commit.
//
// Copyright 2026 Sebastián Mendoza González. MIT licence.
// location() and the read-only git flags are adapted from Herdr's mods/changes (Apache-2.0).

import { View, div, svg, PathBuilder } from "gpui-kit";
import { v_flex, h_flex, Scrollbar, v_virtual_list, VirtualListScrollHandle } from "gpui-base";
import { spaces, panes, focused, exec, watchFolder, theme, settings, fonts, props, run, checking, home, nextCommand } from "herdr";
import { assignLanes } from "./lanes.js";
import { inSight, Keeper } from "./sight.js";

const MAX_COMMITS = 400;
const MAX_FILES = 300;
const ROW = 26;
const LANE = 14, LANE_PAD = 5, MAX_LANES = 10;
const MID = ROW / 2;
const STROKE = 1.5;
const POLL_MS = 5000;
const SEP = "\x1f", END = "\x1e";
const ICON = "mods/ichor-graph";
const MOD = "ichor-graph";
// The code font ships in mods/ichor-side/fonts; the names it may be listed under.
const MONO = ["MonaspiceNe Nerd Font", "MonaspiceNe NF", "MonaspiceNe Nerd Font Mono", "Monaspace Neon"];
// Reads write nothing under .git (no index refresh or lock, no fsmonitor cookie),
// so the folder watch never sees its own reads.
const READ = ["--no-optional-locks", "-c", "core.fsmonitor=false", "-c", "color.ui=never", "-c", "log.showSignature=false"];
// Git writes these on reads by other tools (status, fetch); they don't change what the graph shows.
const NOISE = /(\/objects(\/|$)|\.lock$|\/index$|\/logs\/|\/FETCH_HEAD$|\/gc\.pid$)/;
const HAIR = " ";

const git = (args, cwd, on, timeout = 15000) => exec("git", [...READ, ...args], { cwd, on, timeout });

// Where the graph looks: the focused pane's live folder on its machine. A mod pane
// (this graph, a viewer) has no folder: null keeps what was shown.
function location() {
  const p = props() ?? {};
  if (typeof p.folder === "string" && p.folder) return { cwd: p.folder, on: p.machine ?? null };
  const space = spaces().find((s) => s.active), f = focused();
  const pane = f?.pane ? panes().find((x) => x.pane === f.pane) : null;
  if (pane && pane.terminal === null) return null;
  const on = f?.pane === null ? (f.terminal?.includes("/") ? f.terminal.split("/")[0] : null) : space?.machine ?? null;
  return { cwd: pane?.cwd || f?.cwd || space?.folder || null, on };
}

// Colours: the design system's reds and greys. HEAD's line is the theme's working red, other lines
// cycle bone, a darker blood red, fog and mute, so the graph reads in the same hues as the rest.
function hex(c) {
  const m = /^#?([0-9a-f]{6})/i.exec(String(c ?? ""));
  return m ? [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16)) : null;
}
function mix(a, b, amount) {
  const x = hex(a), y = hex(b);
  if (!x || !y) return a;
  return "#" + x.map((v, i) => Math.round(v + (y[i] - v) * amount).toString(16).padStart(2, "0")).join("");
}
// #rrggbb plus an alpha byte; a colour that is not plain #rrggbb comes back unchanged.
function alpha(c, a) {
  const m = /^#([0-9a-f]{6})$/i.exec(String(c ?? ""));
  return m ? `#${m[1]}${Math.round(a * 255).toString(16).padStart(2, "0")}` : c;
}
function palette(t) {
  const red = t.working ?? t.accent;
  return [red, t.ansi7 ?? t.foreground, mix(red, t.background, 0.25), t.muted, t.dim];
}
const laneSlot = (pal, id) => id === 0 ? 0 : 1 + ((id - 1) % (pal.length - 1));
const laneColor = (pal, id) => pal[laneSlot(pal, id)];
// Branch pills wear their lane: the two reds get a tinted fill and ring, the greys a quiet one.
function pillTone(t, pal, id) {
  const slot = laneSlot(pal, id), c = pal[slot];
  switch (slot) {
    case 0: return { bg: alpha(c, 0.2), fg: mix(c, t.accent, 0.8), ring: alpha(c, 0.55) };
    case 2: return { bg: alpha(c, 0.28), fg: mix(c, t.accent, 0.6), ring: alpha(c, 0.6) };
    case 1: return { bg: t.raised, fg: t.foreground, ring: mix(t.border, t.muted, 0.15) };
    case 3: return { bg: mix(t.hover, t.raised, 0.5), fg: mix(t.muted, t.foreground, 0.3), ring: t.border };
    default: return { bg: t.hover, fg: t.muted, ring: t.border };
  }
}

function age(seconds) {
  const s = Math.max(0, Date.now() / 1000 - seconds);
  if (s < 60) return "now";
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86400) return `${Math.floor(s / 3600)}h`;
  if (s < 86400 * 7) return `${Math.floor(s / 86400)}d`;
  if (s < 86400 * 60) return `${Math.floor(s / (86400 * 7))}w`;
  if (s < 86400 * 365) return `${Math.floor(s / (86400 * 30))}mo`;
  return `${Math.floor(s / (86400 * 365))}y`;
}
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
function date(seconds) {
  const d = new Date(seconds * 1000), pad = (n) => String(n).padStart(2, "0");
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}, ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
const tilde = (path) => {
  const h = home?.();
  return h && path && (path === h || path.startsWith(h + "/")) ? "~" + path.slice(h.length) : path;
};

// Word wrap by an estimated character count, so every detail line has a known height.
function wrap(text, columns, limit) {
  const out = [];
  for (const raw of text.split("\n")) {
    if (out.length >= limit) break;
    let line = "";
    for (const word of raw.replace(/\t/g, "    ").split(" ")) {
      let w = word;
      while (w.length > columns) {
        if (line) { out.push(line); line = ""; }
        out.push(w.slice(0, columns)); w = w.slice(columns);
      }
      if (!line) line = w;
      else if (line.length + 1 + w.length <= columns) line += " " + w;
      else { out.push(line); line = w; }
    }
    out.push(line);
  }
  if (out.length > limit) { out.length = limit; out[limit - 1] = out[limit - 1].replace(/.?$/, "…"); }
  return out;
}

const errorText = (e) => String(e instanceof Error ? e.message : e);

const laneX = (k) => LANE_PAD + k * LANE + LANE / 2;
const laneWidth = (width) => LANE_PAD * 2 + Math.min(MAX_LANES, Math.max(1, width)) * LANE;

// One row's lines, one stroked path per colour. `gap` keeps lines off the dot's edge.
function lanePaths(g, pal, gap) {
  const byColor = new Map();
  const path = (color) => {
    let p = byColor.get(color);
    if (!p) byColor.set(color, p = PathBuilder.stroke(STROKE));
    return p;
  };
  const x0 = laneX(g.lane);
  for (const l of g.pass) path(l.color).move_to(laneX(l.lane), 0).line_to(laneX(l.lane), ROW);
  for (const i of g.into) {
    const xs = laneX(i.from);
    if (i.from === g.lane) { path(i.color).move_to(xs, 0).line_to(xs, MID - gap); continue; }
    // Down its own column, then an elbow into the side of the dot.
    const s = Math.sign(x0 - xs), end = x0 - s * gap, r = Math.min(MID, Math.abs(end - xs));
    path(i.color).move_to(xs, 0).line_to(xs, MID - r).curve_to(xs + s * r, MID, xs, MID).line_to(end, MID);
  }
  for (const o of g.out) {
    const xt = laneX(o.to);
    if (o.to === g.lane) { path(o.color).move_to(xt, MID + gap).line_to(xt, ROW); continue; }
    const s = Math.sign(xt - x0), start = x0 + s * gap, r = Math.min(MID, Math.abs(xt - start));
    path(o.color).move_to(start, MID).line_to(xt - s * r, MID).curve_to(xt, MID + r, xt, MID).line_to(xt, ROW);
  }
  return [...byColor].map(([color, p]) =>
    globalThis.window.paint_path(p.build(), laneColor(pal, color)).absolute().top(0).left(0).size_full());
}

// Lines that carry on under a row, for the detail rows inserted beneath it.
function throughPaths(lines, pal, height) {
  const byColor = new Map();
  for (const l of lines) {
    let p = byColor.get(l.color);
    if (!p) byColor.set(l.color, p = PathBuilder.stroke(STROKE));
    p.move_to(laneX(l.lane), 0).line_to(laneX(l.lane), height);
  }
  return [...byColor].map(([color, p]) =>
    globalThis.window.paint_path(p.build(), laneColor(pal, color)).absolute().top(0).left(0).size_full());
}

function parseLog(stdout) {
  const out = [];
  for (const record of stdout.split(END)) {
    const r = record.replace(/^\n+/, "");
    if (!r) continue;
    const [hash, parents, author, at, ...subject] = r.split(SEP);
    if (!/^[0-9a-f]{7,64}$/.test(hash)) continue;
    out.push({ hash, parents: parents ? parents.split(" ").filter(Boolean) : [], author, at: Number(at) || 0, subject: subject.join(" ").trim() });
  }
  return out;
}

// Refs by commit: the checked-out branch first, then local, remote, tags.
function parseRefs(stdout, branch, worktreeBranches) {
  const refs = new Map(), locals = new Map();
  const add = (hash, ref) => { if (!refs.has(hash)) refs.set(hash, []); refs.get(hash).push(ref); };
  const lines = stdout.split("\n").filter(Boolean).map((l) => l.split(SEP));
  for (const [obj, peeled, name] of lines) {
    if (name?.startsWith("refs/heads/")) {
      const short = name.slice(11);
      locals.set(short, peeled || obj);
      add(peeled || obj, { kind: short === branch ? "head" : "local", name: short, worktree: worktreeBranches.has(short) });
    }
  }
  for (const [obj, peeled, name] of lines) {
    const hash = peeled || obj;
    if (name?.startsWith("refs/remotes/")) {
      const short = name.slice(13);
      if (short.endsWith("/HEAD")) continue;
      const slash = short.indexOf("/"), remote = short.slice(0, slash), rest = short.slice(slash + 1);
      // A remote branch level with its local branch rides on the local pill.
      const local = refs.get(hash)?.find((r) => (r.kind === "local" || r.kind === "head") && r.name === rest && locals.get(rest) === hash);
      if (local) { local.remote = remote; continue; }
      add(hash, { kind: "remote", name: short });
    } else if (name?.startsWith("refs/tags/")) add(hash, { kind: "tag", name: name.slice(10) });
  }
  /** @type {Record<string, number>} */
  const order = { head: 0, local: 1, remote: 2, tag: 3 };
  for (const list of refs.values()) list.sort((a, b) => order[a.kind] - order[b.kind]);
  return refs;
}

function parseWorktrees(stdout, root) {
  const branches = new Set();
  for (const block of stdout.split("\n\n")) {
    const path = /^worktree (.*)$/m.exec(block)?.[1], branch = /^branch refs\/heads\/(.*)$/m.exec(block)?.[1];
    if (path && branch && path.replace(/\/+$/, "") !== root.replace(/\/+$/, "")) branches.add(branch);
  }
  return branches;
}

// diff-tree -z: --name-status gives "S\0path\0" (renames "R100\0old\0new\0"),
// --numstat gives "a\td\tpath\0" (renames "a\td\t\0old\0new\0"). Both list files in the same order.
/** @typedef {{ status: string, path: string, old: string | null, add?: number | null, del?: number | null, binary?: boolean }} FileChange */
/** @returns {FileChange[]} */
function parseFiles(status, numstat) {
  /** @type {FileChange[]} */
  const files = [];
  const s = status.split("\0"), n = numstat.split("\0");
  for (let i = 0; i < s.length && s[i];) {
    const code = s[i][0], renamed = code === "R" || code === "C";
    const path = renamed ? s[i + 2] : s[i + 1];
    files.push({ status: code, path, old: renamed ? s[i + 1] : null });
    i += renamed ? 3 : 2;
  }
  let k = 0;
  for (let i = 0; i < n.length && k < files.length;) {
    if (!n[i]) { i++; continue; }
    const [a, d, path] = n[i].split("\t");
    files[k].add = a === "-" ? null : Number(a) || 0;
    files[k].del = d === "-" ? null : Number(d) || 0;
    files[k].binary = a === "-";
    k++;
    i += path === "" ? 3 : 1;
  }
  return files;
}

export default class Graph extends View {
  init(_props, cx) {
    this.handle = cx.focus_handle();
    this.scroll = VirtualListScrollHandle.new();
    this.scope = localStorage.getItem("ichor-graph.scope") === "all" ? "all" : "branch";
    this.width = 368;
    this.reset();
    this.token = 0;
    /** @type {Set<string>} */
    this.watchFailed = new Set();
    const have = new Set((fonts?.() ?? []).map((f) => f.toLowerCase()));
    this.mono = MONO.find((f) => have.has(f.toLowerCase())) ?? String(settings()?.font_family ?? "monospace");
    // Out of sight for KEEP_MS: stop following the repo and drop the graph; render reads it again.
    this.keeper = new Keeper(MOD, () => this.expire());
    if (checking()) return;
    this.keeper.start(cx);
    cx.spawn(async (cx) => {
      for (;;) {
        const command = await nextCommand();
        if (command === "focus") this.handle.focus();
        cx.notify();
      }
    });
  }

  reset() {
    this.state = "idle"; this.repo = null; this.commits = []; this.graph = { rows: [], width: 1 };
    this.refs = new Map(); this.branch = null; this.headHash = null; this.ahead = 0; this.behind = 0;
    this.upstream = false; this.selected = null; this.expanded = null; this.details = new Map();
    this.error = null; this.fingerprint = null; this.loading = false; this.again = false;
  }

  // Stop following the shown repo: its watch, its poll and what was read from it.
  forget() {
    this.watch?.pending?.cancel(); this.watch = null;
    this.poll?.cancel(); this.poll = null;
    this.reset();
  }

  // Out of sight too long: let go of the repo. The next render in sight visits the folder afresh.
  expire() {
    this.token++;
    this.forget();
    this.loc = null; this.locKey = null; this.dirty = false; this.watchFailed.clear();
  }

  // A new folder or machine. Another folder of the same repo keeps the graph as it is:
  // load() compares the repo it finds with the one shown.
  visit(loc, cx) {
    this.loc = loc; this.locKey = JSON.stringify(loc);
    this.token++;
    this.loading = false; this.again = false;
    if (checking()) return;
    if (!loc?.cwd) { this.forget(); this.state = "nofolder"; return; }
    this.load(cx);
  }

  load(cx) {
    if (checking() || !this.loc?.cwd) return;
    if (this.loading) { this.again = true; return; }
    this.loading = true; this.again = false; this.dirty = false;
    const { cwd, on } = this.loc, token = this.token, scope = this.scope;
    if (!this.commits.length && this.state !== "empty") this.state = "loading";
    cx.spawn(async (cx) => {
      const current = () => token === this.token;
      try {
        const [top, common] = await Promise.all([
          git(["rev-parse", "--path-format=absolute", "--show-toplevel"], cwd, on),
          git(["rev-parse", "--path-format=absolute", "--git-common-dir"], cwd, on),
        ]);
        if (!current()) return;
        if (top.code !== 0 || common.code !== 0) {
          const err = (top.code !== 0 ? top.stderr : common.stderr).trim();
          if (/not a git repository/i.test(err)) { this.forget(); this.loading = true; this.state = "norepo"; return; }
          throw new Error(err || "git rev-parse failed");
        }
        const root = top.stdout.replace(/\n$/, ""), commonDir = common.stdout.replace(/\n$/, "");
        if (!this.repo || this.repo.root !== root || this.repo.on !== on) {
          this.forget();
          this.loading = true;
          this.state = "loading";
        }
        const [symbolic, head, refs, worktrees, counts, print] = await Promise.all([
          git(["symbolic-ref", "-q", "--short", "HEAD"], root, on),
          git(["rev-parse", "-q", "--verify", "HEAD^{commit}"], root, on),
          git(["for-each-ref", `--format=%(objectname)${SEP}%(*objectname)${SEP}%(refname)`, "refs/heads", "refs/remotes", "refs/tags"], root, on),
          git(["worktree", "list", "--porcelain"], root, on),
          git(["rev-list", "--left-right", "--count", "@{upstream}...HEAD"], root, on),
          git(["show-ref", "--head"], root, on),
        ]);
        if (!current()) return;
        const branch = symbolic.code === 0 ? symbolic.stdout.trim() : null;
        const headHash = head.code === 0 ? head.stdout.trim() : null;
        if (refs.code !== 0) throw new Error(refs.stderr.trim() || "git for-each-ref failed");
        const hasRefs = refs.stdout.trim().length > 0;
        let commits = [];
        if (headHash || (scope === "all" && hasRefs)) {
          // --topo-order keeps each line of work together (no interleaving by date), so lines stay short.
          const revs = scope === "all" ? ["--branches", "--remotes", "--tags", ...(headHash ? ["HEAD"] : [])] : ["HEAD"];
          const log = await git(["log", "--topo-order", "--no-color", `--format=%H${SEP}%P${SEP}%an${SEP}%at${SEP}%s${END}`, "-n", String(MAX_COMMITS), ...revs, "--"], root, on, 30000);
          if (!current()) return;
          if (log.code !== 0) throw new Error(log.stderr.trim() || "git log failed");
          commits = parseLog(log.stdout);
        }
        const wt = worktrees.code === 0 ? parseWorktrees(worktrees.stdout, root) : new Set();
        this.repo = { root, common: commonDir, on };
        this.branch = branch; this.headHash = headHash;
        this.refs = parseRefs(refs.stdout, branch, wt);
        this.upstream = counts.code === 0;
        [this.behind, this.ahead] = this.upstream ? counts.stdout.trim().split(/\s+/).map(Number) : [0, 0];
        this.fingerprint = `${branch}|${print.stdout}`;
        this.commits = commits;
        this.graph = assignLanes(commits, headHash);
        this.index = new Map(commits.map((c, i) => [c.hash, i]));
        if (this.selected && !this.index.has(this.selected)) this.selected = null;
        if (this.expanded && !this.index.has(this.expanded)) this.expanded = null;
        this.truncated = commits.length >= MAX_COMMITS;
        // props.commit (a hash or prefix) opens that commit once, on the first read of a repo.
        const wanted = props()?.commit;
        if (typeof wanted === "string" && wanted.length >= 4 && !this.opened) {
          const hit = commits.findIndex((c) => c.hash.startsWith(wanted));
          if (hit >= 0) {
            this.opened = true;
            this.selected = this.expanded = commits[hit].hash;
            this.loadDetail(commits[hit].hash, cx);
            cx.timer.after(0, () => this.reveal(hit));
          }
        }
        this.error = null;
        this.state = commits.length ? "ready" : "empty";
        this.follow(cx);
      } catch (e) {
        if (current()) { this.error = errorText(e).split("\n")[0]; this.state = this.commits.length ? "ready" : "error"; }
      } finally {
        if (current()) {
          this.loading = false;
          if (this.again) this.load(cx);
        }
        cx.notify();
      }
    });
  }

  // Keep up with the repo: watch its git folder here, poll cheap refs elsewhere.
  follow(cx) {
    const repo = this.repo;
    if (!repo) return;
    if (!repo.on && !this.watchFailed.has(repo.common)) this.startWatch(repo.common, cx);
    else this.startPoll(cx);
  }

  startWatch(dir, cx) {
    if (this.watch?.dir === dir) return;
    this.watch?.pending?.cancel();
    /** @type {{ dir: string, pending?: import("herdr").FolderWatch }} */
    const w = { dir };
    this.watch = w;
    cx.spawn(async (cx) => {
      try {
        while (this.watch === w) {
          w.pending = watchFolder(dir);
          const paths = await w.pending;
          if (this.watch !== w) return;
          const root = paths.some((p) => p.replace(/\/+$/, "") === dir.replace(/\/+$/, ""));
          if (root || paths.some((p) => !NOISE.test(p.replace(/\\/g, "/")))) this.soon(cx);
        }
      } catch {
        // Too many folders or no watcher: fall back to polling.
        if (this.watch === w) {
          this.watch = null;
          this.watchFailed.add(dir);
          this.startPoll(cx);
        }
      }
    });
  }

  // A commit writes several files in a burst: read once after it settles.
  soon(cx) {
    if (this.queued) return;
    this.queued = true;
    cx.timer.after(350, (cx) => {
      this.queued = false;
      if (!inSight(MOD)) { this.dirty = true; return; }
      this.load(cx);
    });
  }

  startPoll(cx) {
    if (this.poll || checking()) return;
    this.poll = cx.timer.every(POLL_MS, (cx) => {
      if (!inSight(MOD)) { this.poll?.cancel(); this.poll = null; return; }
      if (this.loading || !this.repo) return;
      const { root, on } = this.repo, token = this.token;
      cx.spawn(async (cx) => {
        try {
          const [symbolic, print] = await Promise.all([
            git(["symbolic-ref", "-q", "--short", "HEAD"], root, on, 10000),
            git(["show-ref", "--head"], root, on, 10000),
          ]);
          const next = `${symbolic.code === 0 ? symbolic.stdout.trim() : null}|${print.stdout}`;
          if (token === this.token && next !== this.fingerprint) this.load(cx);
        } catch {}
      });
    });
  }

  setScope(scope, cx) {
    if (scope === this.scope) return;
    this.scope = scope;
    localStorage.setItem("ichor-graph.scope", scope);
    this.load(cx);
    cx.notify();
  }

  // The commit's message and changed files, read when its detail first opens.
  loadDetail(hash, cx) {
    if (this.details.has(hash) || !this.repo) return;
    const { root, on } = this.repo, token = this.token, commit = this.commits[this.index.get(hash)];
    /** @type {Record<string, any>} */
    const entry = { loading: true };
    this.details.set(hash, entry);
    cx.spawn(async (cx) => {
      try {
        const range = commit?.parents.length ? [commit.parents[0], hash] : ["--root", hash];
        const [show, status, numstat] = await Promise.all([
          git(["show", "-s", "--no-color", `--format=%an${SEP}%ae${SEP}%at${SEP}%B`, hash, "--"], root, on),
          git(["diff-tree", "-r", "-z", "-M", "--no-commit-id", "--name-status", ...range], root, on),
          git(["diff-tree", "-r", "-z", "-M", "--no-commit-id", "--numstat", ...range], root, on),
        ]);
        if (token !== this.token) return;
        if (show.code !== 0) throw new Error(show.stderr.trim() || "git show failed");
        const [author, email, at, ...message] = show.stdout.split(SEP);
        entry.author = author; entry.email = email; entry.at = Number(at) || 0;
        entry.message = message.join(" ").replace(/\s+$/, "");
        const files = status.code === 0 ? parseFiles(status.stdout, numstat.code === 0 ? numstat.stdout : "") : [];
        entry.more = Math.max(0, files.length - MAX_FILES);
        entry.files = files.slice(0, MAX_FILES);
        entry.add = files.reduce((n, f) => n + (f.add ?? 0), 0);
        entry.del = files.reduce((n, f) => n + (f.del ?? 0), 0);
      } catch (e) {
        entry.error = errorText(e).split("\n")[0];
      } finally {
        entry.loading = false;
        cx.notify();
      }
    });
  }

  toggle(hash, cx) {
    if (this.selected === hash && this.expanded === hash) this.expanded = null;
    else { this.selected = hash; this.expanded = hash; this.loadDetail(hash, cx); }
    cx.notify();
  }

  openFile(hash, index) {
    const d = this.details.get(hash), f = d?.files?.[index], repo = this.repo;
    if (!f || !repo) return;
    const commit = this.commits[this.index.get(hash)];
    // A deleted file is shown as it was just before this commit.
    const rev = f.status === "D" ? commit?.parents[0] : hash;
    /** @type {{ file: string, machine?: string, rev?: string }} */
    const p = { file: `${repo.root}/${f.path}` };
    if (repo.on) p.machine = repo.on;
    if (rev) p.rev = rev;
    run("pane.split", { direction: "right", mod: "ichor-view", props: p });
  }

  copy(hash, cx) {
    cx.write_to_clipboard(hash);
    this.copied = hash;
    cx.timer.after(1600, (cx) => { if (this.copied === hash) { this.copied = null; cx.notify(); } });
    cx.notify();
  }

  // Move the selection by commits, never into a detail block; closes an open detail.
  move(delta, cx) {
    if (!this.commits.length) return;
    const at = this.selected ? this.index.get(this.selected) ?? -1 : -1;
    const next = delta === Infinity ? this.commits.length - 1 : delta === -Infinity ? 0
      : Math.max(0, Math.min(this.commits.length - 1, at < 0 ? 0 : at + delta));
    this.selected = this.commits[next].hash;
    if (this.expanded && this.expanded !== this.selected) this.expanded = null;
    this.reveal(next);
    cx.notify();
  }

  // Scroll only as far as needed to show a commit row.
  reveal(commitIndex) {
    const items = this.items ?? [];
    const index = items.findIndex((it) => it.kind === "commit" && it.i === commitIndex);
    if (index < 0) return;
    let top = 0;
    for (let i = 0; i < index; i++) top += items[i].h;
    const y = Math.abs(this.scroll.offset().y), view = this.scroll.viewport_size().height;
    if (view <= 0 || top < y || top + ROW > y + view) this.scroll.scroll_to_item(index);
  }

  key(e, cx) {
    const k = e.key, mods = e.modifiers ?? {};
    if (mods.control || mods.alt || mods.platform) return;
    if (k === "j" || k === "down") this.move(1, cx);
    else if (k === "k" || k === "up") this.move(-1, cx);
    else if (k === "home" || (k === "g" && !mods.shift)) this.move(-Infinity, cx);
    else if (k === "end" || (k === "g" && mods.shift)) this.move(Infinity, cx);
    else if (k === "enter" || k === "space") { if (this.selected) this.toggle(this.selected, cx); else this.move(0, cx); }
    else if (k === "escape") { if (!this.expanded) return; this.expanded = null; cx.notify(); }
    else if (k === "y") { if (this.selected) this.copy(this.selected, cx); }
    else if (k === "r") this.load(cx);
    else if (k === "left" || k === "h") run("pane.go", { direction: "left" });
    else return;
    cx.stop_propagation();
  }

  // The list: commit rows, and under the expanded one its detail rows. Each has a known height.
  buildItems() {
    const items = [];
    const box = Math.max(120, this.width - 12 - laneWidth(this.graph.width) - 26);
    for (let i = 0; i < this.commits.length; i++) {
      const c = this.commits[i];
      items.push({ kind: "commit", key: `c:${c.hash}`, i, h: ROW });
      if (this.expanded !== c.hash) continue;
      const d = this.details.get(c.hash), add = (kind, h, extra = {}) =>
        items.push({ kind, key: `d:${c.hash}:${items.length}`, i, h, ...extra });
      add("top", 8);
      if (!d || d.loading) add("info", 24, { spinner: true, text: "Reading commit" });
      else if (d.error) add("info", 24, { text: d.error });
      else {
        const [subject, ...body] = d.message.split("\n");
        for (const line of wrap(subject, Math.floor(box / 7), 4)) add("subject", 19, { text: line });
        const rest = body.join("\n").replace(/^\n+/, "");
        if (rest) {
          add("gap", 6);
          for (const line of wrap(rest, Math.floor(box / 6.1), 14)) add("body", 17, { text: line });
        }
        add("gap", 8);
        add("meta", 20, { author: d.author, at: d.at });
        items.push({ kind: "hash", key: `h:${c.hash}`, i, h: 20 });
        add("gap", 6);
        add("files", 24, { count: d.files.length + d.more, add: d.add, del: d.del });
        d.files.forEach((f, n) => items.push({ kind: "file", key: `f:${c.hash}:${n}`, i, h: 22, file: f }));
        if (d.more) add("info", 22, { text: `${d.more} more files not shown` });
      }
      add("bottom", 10);
    }
    if (this.truncated) items.push({ kind: "limit", key: "limit", i: -1, h: 30 });
    return items;
  }

  laneCell(item, t, pal, width) {
    const cell = div().relative().w(width).h(item.h).flex_none().overflow_hidden();
    if (item.kind !== "commit") {
      const g = this.graph.rows[item.i];
      return g ? cell.children(throughPaths(g.below, pal, item.h)) : cell;
    }
    const g = this.graph.rows[item.i], c = this.commits[item.i];
    const isHead = c.hash === this.headHash, merge = g.merge && !isHead;
    const size = isHead ? 10 : merge ? 9 : 8;
    const gap = isHead ? 7 : merge ? 6 : 4;
    const color = laneColor(pal, g.color);
    const x = laneX(g.lane);
    const dot = div().absolute().left(x - size / 2).top(MID - size / 2).w(size).h(size).rounded_full();
    return cell.children(lanePaths(g, pal, gap)).child(
      isHead ? dot.border_2().border_color(t.accent).bg(t.background)
        : merge ? dot.border(1.5).border_color(color)
          : dot.bg(color));
  }

  pill(ref, t, tone, selected) {
    const base = h_flex().h(17).flex_none().items_center().gap(4).text_size(11).rounded(4);
    if (ref.kind === "remote") return base.px(1).text_color(t.muted).child(div().max_w(132).truncate().child(ref.name));
    if (ref.kind === "tag") return base.px(5).border_1().border_color(t.border).text_color(t.muted)
      .child(div().max_w(100).truncate().child(ref.name));
    const head = ref.kind === "head";
    // On a selected row (smoke) a grey pill steps up to the seam grey so it stays a pill.
    const bg = selected && tone.bg === t.raised ? t.border : tone.bg;
    return base.px(6).bg(bg).border_1().border_color(tone.ring).text_color(head ? t.accent : tone.fg)
      .when(head, (el) => el.font_semibold())
      .when(Boolean(ref.worktree), (el) => el.child(svg(`${ICON}/worktree.svg`).size(11).flex_none().text_color(t.muted)))
      .child(div().max_w(120).truncate().child(ref.name))
      .when(Boolean(ref.remote), (el) => el.child(div().text_color(t.muted).font_normal().child(ref.remote)));
  }

  commitRow(item, t, pal, width) {
    const c = this.commits[item.i], selected = c.hash === this.selected;
    let refs = this.refs.get(c.hash) ?? [];
    if (c.hash === this.headHash && !this.branch) refs = [{ kind: "head", name: "HEAD" }, ...refs];
    const shown = refs.slice(0, 2), more = refs.length - shown.length;
    const lane = this.graph.rows[item.i]?.color ?? 0, tone = pillTone(t, pal, lane);
    return h_flex().h(ROW).w_full().relative().items_center().pr(8).rounded(6).cursor_pointer()
      .when(selected, (el) => el.bg(t.selected))
      .when(!selected, (el) => el.hover((s) => s.bg(t.hover)))
      .child(this.laneCell(item, t, pal, width))
      .child(h_flex().flex_1().min_w(0).gap(5).items_center()
        .children(shown.map((r) => this.pill(r, t, tone, selected)))
        .when(more > 0, (el) => el.child(div().flex_none().text_size(11).text_color(t.muted).child(`+${more}`)))
        .child(div().flex_1().min_w(0).truncate().text_size(13).text_color(t.foreground).child(c.subject || " ")))
      .child(div().flex_none().ml(8).font_family(this.mono).text_size(11).text_color(t.dim).child(c.hash.slice(0, 7)))
      .child(div().w(30).flex_none().text_right().text_size(11).text_color(t.muted).child(age(c.at)))
      .when(selected, (el) => el.child(div().absolute().left(0).top(6).w(2).h(ROW - 12).rounded(1).bg(laneColor(pal, lane))));
  }

  // A detail row: the lanes carry on at left, the block sits right of them.
  detailRow(item, t, pal, width) {
    const first = item.kind === "top", last = item.kind === "bottom";
    const box = h_flex().flex_1().min_w(0).h_full().items_center().px(item.kind === "file" ? 6 : 12).bg(t.background)
      .border_l_1().border_r_1().border_color(t.border)
      .when(first, (el) => el.border_t_1().rounded_t(8))
      .when(last, (el) => el.border_b_1().rounded_b(8));
    let content = null;
    const c = this.commits[item.i];
    switch (item.kind) {
      case "subject": content = div().truncate().text_size(13).font_medium().text_color(t.accent).child(item.text || " "); break;
      case "body": content = div().truncate().text_size(12).text_color(t.muted).child(item.text || " "); break;
      case "meta": content = h_flex().min_w(0).gap(6).text_size(12)
        .child(div().flex_none().max_w(160).truncate().text_color(t.foreground).child(item.author || "Unknown"))
        .child(div().flex_none().text_color(t.dim).child("·"))
        .child(div().min_w(0).truncate().text_color(t.muted).child(date(item.at))); break;
      case "hash": content = h_flex().min_w(0).w_full().gap(8).cursor_pointer()
        .child(div().min_w(0).truncate().font_family(this.mono).text_size(11).text_color(t.dim).child(c.hash))
        .child(div().flex_none().text_size(11).text_color(this.copied === c.hash ? t.muted : t.dim).child(this.copied === c.hash ? "Copied" : "Copy")); break;
      case "files": content = h_flex().w_full().gap(8).text_size(11).text_color(t.muted)
        .child(div().flex_1().child(`${item.count} ${item.count === 1 ? "file" : "files"} changed`))
        .when(item.add > 0, (el) => el.child(div().text_color(t.ansi2).child(`+${item.add}`)))
        .when(item.del > 0, (el) => el.child(div().text_color(t.ansi1).child(`−${item.del}`))); break;
      case "file": {
        const f = item.file, parts = f.path.split("/"), name = parts.pop();
        const tone = f.status === "A" ? t.ansi2 : f.status === "D" ? t.muted : f.status === "R" || f.status === "C" ? t.ansi4 : t.ansi4;
        content = h_flex().w_full().h(20).px(6).gap(7).items_center().rounded(4).cursor_pointer().hover((s) => s.bg(t.hover))
          .child(div().w(10).flex_none().font_family(this.mono).text_size(11).text_color(tone).child(f.status))
          .child(div().flex_none().max_w(180).truncate().text_size(12).text_color(f.status === "D" ? t.muted : t.foreground).child(name))
          .child(div().flex_1().min_w(0).truncate().text_size(11).text_color(t.dim).child(parts.join("/")))
          .when(f.binary, (el) => el.child(div().flex_none().text_size(11).text_color(t.dim).child("bin")))
          .when((f.add ?? 0) > 0, (el) => el.child(div().flex_none().text_size(11).text_color(t.ansi2).child(`+${f.add}`)))
          .when((f.del ?? 0) > 0, (el) => el.child(div().flex_none().text_size(11).text_color(t.ansi1).child(`−${f.del}`)));
        break;
      }
      case "info": content = h_flex().gap(8).text_size(12).text_color(t.muted)
        .when(Boolean(item.spinner), (el) => el.child(div().w(10).font_family(this.mono).text_color(t.dim).frames(["⠋", "⠙", "⠹", "⠸", "⠼", "⠴", "⠦", "⠧", "⠇", "⠏"], 110)))
        .child(div().min_w(0).truncate().child(item.text)); break;
    }
    return h_flex().h(item.h).w_full().pr(8)
      .child(this.laneCell(item, t, pal, width))
      .child(box.when(content !== null, (el) => el.child(content)));
  }

  renderItem(item, t, pal, width) {
    if (item.kind === "commit") return this.commitRow(item, t, pal, width);
    if (item.kind === "limit") return h_flex().h(item.h).w_full().px(12).items_center().text_size(11).text_color(t.dim)
      .child(`Showing the latest ${MAX_COMMITS} commits`);
    return this.detailRow(item, t, pal, width);
  }

  clickItem(key, cx) {
    this.handle.focus();
    if (key.startsWith("c:")) this.toggle(key.slice(2), cx);
    else if (key.startsWith("h:")) this.copy(key.slice(2), cx);
    else if (key.startsWith("f:")) {
      const [, hash, n] = key.split(":");
      this.openFile(hash, Number(n));
    }
  }

  empty(t) {
    const center = v_flex().flex_1().min_h(0).items_center().pt(56).px(24).gap(6);
    const title = (s) => div().text_size(13).text_color(t.foreground).child(s);
    const sub = (s, color = t.dim) => div().max_w_full().truncate().text_size(12).text_color(color).child(s);
    switch (this.state) {
      case "norepo": return center.child(title("No repository here"))
        .child(sub(this.loc?.on ? `${this.loc.on}: ${this.loc.cwd}` : tilde(this.loc?.cwd ?? "")));
      case "nofolder": return center.child(title("No folder")).child(sub("Focus a terminal to see its history"));
      case "empty": return center.child(title("No commits yet"))
        .child(sub(this.branch ? `${this.branch} has no commits` : "This repository has no commits", t.muted));
      case "error": return center.child(title("Could not read history")).child(
        div().max_w_full().text_size(12).text_color(t.muted).text_center().child(this.error ?? "git failed"));
      default: return center.child(h_flex().gap(8).text_size(12).text_color(t.muted)
        .child(div().w(10).font_family(this.mono).text_color(t.dim).frames(["⠋", "⠙", "⠹", "⠸", "⠼", "⠴", "⠦", "⠧", "⠇", "⠏"], 110))
        .child("Reading history"));
    }
  }

  header(t, bare, scrolled) {
    const seg = (id, label, tip) => {
      const on = this.scope === id;
      return div().id(`scope-${id}`).h(18).px(7).flex().items_center().rounded(4).text_size(11)
        .bg(on ? t.raised : "#00000000").text_color(on ? t.foreground : t.muted)
        .when(!on, (el) => el.cursor_pointer().hover((s) => s.text_color(t.foreground)))
        .tooltip(tip).accessibility_label(tip)
        .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
        .on_click((_e, cx) => this.setScope(id, cx)).child(label);
    };
    const detached = !this.branch && this.headHash;
    return h_flex().h(bare ? 32 : 40).flex_none().pl(14).pr(8).gap(8).items_center()
      .when(!bare || scrolled, (el) => el.border_b(1).border_color(t.border))
      .child(div().flex_none().text_size(11).font_medium().text_color(t.muted).accessibility_label("Graph")
        .child(["G", "R", "A", "P", "H"].join(HAIR)))
      .child(h_flex().flex_1().min_w(0).gap(6).items_center()
        .when(Boolean(this.branch || detached), (el) => el
          .child(svg(`${ICON}/branch.svg`).size(13).flex_none().text_color(t.muted))
          .child(div().min_w(0).truncate().text_size(12.5).text_color(t.foreground)
            .when(Boolean(detached), (e) => e.font_family(this.mono).text_size(11.5))
            .child(this.branch ?? this.headHash?.slice(0, 7) ?? ""))
          .when(Boolean(detached), (e) => e.child(div().flex_none().text_size(11).text_color(t.dim).child("detached"))))
        .when(this.ahead > 0, (el) => el.child(div().flex_none().text_size(11).text_color(t.muted).child(`↑${this.ahead}`)))
        .when(this.behind > 0, (el) => el.child(div().flex_none().text_size(11).text_color(t.muted).child(`↓${this.behind}`))))
      .when(Boolean(this.repo), (el) => el.child(h_flex().flex_none().p(2).gap(2).rounded(6).border_1().border_color(t.border)
        .child(seg("branch", "Branch", "This branch"))
        .child(seg("all", "All", "All branches"))))
      .child(div().id("graph-refresh").size(24).flex_none().flex().items_center().justify_center().rounded(6).cursor_pointer()
        .text_color(t.muted).hover((s) => s.bg(t.hover).text_color(t.foreground))
        .tooltip("Refresh").accessibility_label("Refresh")
        .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
        .on_click((_e, cx) => this.load(cx))
        .child(this.loading && this.state !== "loading"
          ? svg(`${ICON}/spinner.svg`).size(14).spin(900)
          : svg(`${ICON}/refresh.svg`).size(14)));
  }

  render(cx) {
    // Reads and watches run only while the graph is in sight (window shown, panel open on it, or its tab active).
    if (inSight(MOD)) {
      const loc = location() ?? this.loc ?? { cwd: spaces().find((s) => s.active)?.folder || null, on: spaces().find((s) => s.active)?.machine ?? null };
      if (JSON.stringify(loc) !== this.locKey) this.visit(loc, cx);
      if (this.dirty && !this.loading) this.load(cx);
      if (this.repo && !this.poll && !this.watch && !checking()) this.follow(cx);
      if (!checking()) this.keeper.start(cx);
    }

    const t = /** @type {Record<string, any>} */ (theme()), pal = palette(t), bare = props()?.bare === true;
    const width = laneWidth(this.graph.width);
    this.items = this.state === "ready" ? this.buildItems() : [];
    const items = this.items;
    const scrolled = items.length > 0 && Math.abs(this.scroll.offset().y) > 1;
    return v_flex().id("ichor-graph").size_full().min_h(0).overflow_hidden().text_color(t.foreground).text_size(13)
      .when(!bare, (el) => el.rounded(10).bg(t.background).border_1().border_color(t.border))
      .on_size_change((size, cx) => {
        const w = Math.round(size.width / (Number(settings()?.zoom) || 1));
        if (w !== this.width) { this.width = w; cx.notify(); }
      })
      .track_focus(this.handle)
      .on_key_down((e, cx) => this.key(e, cx))
      .child(this.header(t, bare, scrolled))
      .when(Boolean(this.error) && this.state === "ready", (el) => el.child(
        div().px(14).py(4).flex_none().text_size(11).text_color(t.muted).truncate().child(this.error)))
      .when(items.length === 0, (el) => el.child(this.empty(t)))
      .when(items.length > 0, (el) => el.child(div().flex_1().min_h(0).relative()
        .child(div().size_full().px(6).pt(4)
          .child(v_virtual_list("ichor-graph-rows", items.length, items.map((it) => it.h), (i) => items[i].key,
            (range) => items.slice(range.start, range.end).map((it) => this.renderItem(it, t, pal, width)))
            .size_full().track_scroll(this.scroll).on_item_click((key, cx) => this.clickItem(key, cx))))
        .child(Scrollbar.vertical("ichor-graph-rows").viewport_from_layout().absolute().inset_0())));
  }

  async close() {
    this.keeper.stop();
    this.watch?.pending?.cancel();
    this.poll?.cancel();
  }
}
