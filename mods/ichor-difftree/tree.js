// ichor-difftree: pure parsing and tree building for the changes tree.
// No herdr or gpui imports here, so tree.test.mjs can run it under plain node.
//
// MIT, Copyright 2026 Sebastián Mendoza González

/** @typedef {"working" | "staged" | "both" | "branch"} Mode */

/**
 * One changed path as the view shows it.
 * @typedef {{
 *   path: string, orig: string | null, status: string,
 *   add: number, del: number, binary: boolean, counted: boolean,
 *   staged: boolean, unstaged: boolean, fresh: boolean
 * }} ChangedFile
 */

/**
 * @typedef {{ x: string, y: string, kind: string, path: string, orig: string | null }} StatusEntry
 * @typedef {{ oid: string | null, head: string | null, upstream: string | null, ahead: number, behind: number }} BranchInfo
 * @typedef {{ add: number, del: number, binary: boolean, orig: string | null }} Stat
 */

/**
 * Parses `git status --porcelain=v2 -z --branch`.
 * Ordinary entries: "1 XY sub mH mI mW hH hI path". Renames and copies: "2 XY sub mH mI mW hH hI Xscore path" then
 * the original path as the next NUL field. Conflicts: "u XY sub m1 m2 m3 mW h1 h2 h3 path". Untracked: "? path".
 * @param {string} stdout
 * @returns {{ branch: BranchInfo, entries: StatusEntry[] }}
 */
export function parseStatus(stdout) {
  /** @type {BranchInfo} */
  const branch = { oid: null, head: null, upstream: null, ahead: 0, behind: 0 };
  /** @type {StatusEntry[]} */
  const entries = [];
  const fields = stdout.split("\0");
  for (let i = 0; i < fields.length; i++) {
    const line = fields[i];
    if (!line) continue;
    const kind = line[0];
    if (kind === "#") {
      const [, key, ...rest] = line.split(" ");
      const value = rest.join(" ");
      if (key === "branch.oid") branch.oid = value === "(initial)" ? null : value;
      else if (key === "branch.head") branch.head = value === "(detached)" ? null : value;
      else if (key === "branch.upstream") branch.upstream = value;
      else if (key === "branch.ab") {
        const m = /^\+(\d+) -(\d+)$/.exec(value);
        if (m) { branch.ahead = +m[1]; branch.behind = +m[2]; }
      }
    } else if (kind === "1") {
      entries.push({ kind, x: line[2], y: line[3], path: nthField(line, 8), orig: null });
    } else if (kind === "2") {
      entries.push({ kind, x: line[2], y: line[3], path: nthField(line, 9), orig: fields[++i] ?? null });
    } else if (kind === "u") {
      entries.push({ kind, x: line[2], y: line[3], path: nthField(line, 10), orig: null });
    } else if (kind === "?") {
      entries.push({ kind, x: "?", y: "?", path: line.slice(2), orig: null });
    }
  }
  return { branch, entries };
}

// The rest of the line after `count` space-separated fields (paths may hold spaces).
function nthField(line, count) {
  let at = 0;
  for (let n = 0; n < count; n++) {
    at = line.indexOf(" ", at) + 1;
    if (at === 0) return "";
  }
  return line.slice(at);
}

/**
 * Parses `git diff --numstat -z`. A plain entry is "add\tdel\tpath"; a rename is "add\tdel\t" followed by the
 * old and new paths as their own NUL fields. Binary files show "-" for both counts.
 * @param {string} stdout
 * @returns {Map<string, Stat>}
 */
export function parseNumstat(stdout) {
  /** @type {Map<string, Stat>} */
  const out = new Map();
  const fields = stdout.split("\0");
  for (let i = 0; i < fields.length; i++) {
    const field = fields[i];
    if (!field) continue;
    const first = field.indexOf("\t"), second = field.indexOf("\t", first + 1);
    if (first < 0 || second < 0) continue;
    const a = field.slice(0, first), d = field.slice(first + 1, second);
    let path = field.slice(second + 1), orig = null;
    if (!path) { orig = fields[++i] ?? null; path = fields[++i] ?? ""; }
    if (!path) continue;
    const binary = a === "-" || d === "-";
    out.set(path, { add: binary ? 0 : Number(a) || 0, del: binary ? 0 : Number(d) || 0, binary, orig });
  }
  return out;
}

/**
 * Parses `git diff --name-status -z`: "X\0path" or "Rnnn\0old\0new" (C for copies).
 * @param {string} stdout
 * @returns {Map<string, { code: string, orig: string | null }>}
 */
export function parseNameStatus(stdout) {
  const out = new Map();
  const fields = stdout.split("\0");
  for (let i = 0; i < fields.length; i++) {
    const code = fields[i];
    if (!code) continue;
    const letter = code[0];
    if (letter === "R" || letter === "C") {
      const orig = fields[++i] ?? null, path = fields[++i];
      if (path) out.set(path, { code: letter, orig });
    } else {
      const path = fields[++i];
      if (path) out.set(path, { code: letter, orig: null });
    }
  }
  return out;
}

/** Parses `git diff --name-only -z`. */
export function parseNames(stdout) {
  return new Set(stdout.split("\0").filter(Boolean));
}

/**
 * Parses `git grep -c -z -e ''` output: "path\0count\n" per file with at least one line.
 * @param {string} stdout
 * @returns {Map<string, number>}
 */
export function parseLineCounts(stdout) {
  const out = new Map();
  for (const line of stdout.split("\n")) {
    const nul = line.lastIndexOf("\0");
    if (nul < 0) continue;
    out.set(line.slice(0, nul), Number(line.slice(nul + 1)) || 0);
  }
  return out;
}

const indexLetter = (x) => x === "C" ? "A" : x === "T" ? "M" : x;

/**
 * Turns parsed git output into the list of files a mode shows.
 * @param {Mode} mode
 * @param {{
 *   entries: StatusEntry[],
 *   staged?: Map<string, Stat>, unstaged?: Map<string, Stat>, combined?: Map<string, Stat> | null,
 *   branch?: Map<string, { code: string, orig: string | null }>, branchStats?: Map<string, Stat>,
 *   committed?: Set<string> | null,
 *   lines?: Map<string, number> | null, binaries?: Set<string> | null
 * }} data  lines: untracked line counts, null when they were not counted (too many files).
 *   committed: paths changed between the branch base and HEAD (`git diff --name-only -z <base> HEAD`).
 * @returns {ChangedFile[]}
 */
export function collectFiles(mode, data) {
  const { entries } = data;
  const staged = data.staged ?? new Map(), unstaged = data.unstaged ?? new Map();
  /** @type {ChangedFile[]} */
  const files = [];
  const byPath = new Map(entries.map((e) => [e.path, e]));

  const fresh = (e) => {
    const counted = Boolean(data.lines), binary = Boolean(data.binaries?.has(e.path));
    return file(e.path, null, "?", binary ? 0 : data.lines?.get(e.path) ?? 0, 0, binary, counted, false, true, true);
  };

  if (mode === "branch") {
    const named = data.branch ?? new Map(), stats = data.branchStats ?? new Map();
    // With index refresh off, a diff against the working tree also lists files whose stat changed but whose
    // content did not (a touch, a checkout; binaries show as "-"). Keep only paths that changed in a commit since
    // the base (data.committed) or that status reports, which compares content.
    const keep = data.committed ? new Set([...data.committed, ...entries.flatMap((e) => e.orig ? [e.path, e.orig] : [e.path])]) : null;
    for (const [path, s] of stats) {
      if (keep && !keep.has(path) && !(s.orig && keep.has(s.orig))) continue;
      const { code, orig } = named.get(path) ?? { code: "M", orig: s.orig };
      const e = byPath.get(path), conflict = e?.kind === "u";
      const status = conflict ? "U" : code === "C" ? "A" : code === "T" ? "M" : code === "U" ? "U" : code;
      files.push(file(path, orig, status, s.add, s.del, s.binary, true, stagedFlag(e), unstagedFlag(e), false));
    }
    for (const e of entries) {
      if (e.kind === "?") files.push(fresh(e));
      else if (e.kind === "u" && !stats.has(e.path)) files.push(file(e.path, null, "U", 0, 0, false, true, false, true, false));
    }
    return files;
  }

  for (const e of entries) {
    if (e.kind === "?") {
      if (mode !== "staged") files.push(fresh(e));
      continue;
    }
    if (e.kind === "u") {
      const s = unstaged.get(e.path) ?? { add: 0, del: 0, binary: false };
      files.push(file(e.path, null, "U", s.add, s.del, s.binary, true, false, true, false));
      continue;
    }
    const inIndex = e.x !== ".", inTree = e.y !== ".";
    if (mode === "working") {
      if (!inTree) continue;
      const s = unstaged.get(e.path) ?? { add: 0, del: 0, binary: false, orig: null };
      const status = e.y === "D" ? "D" : e.y === "A" ? "A" : "M";
      files.push(file(e.path, null, status, s.add, s.del, s.binary, true, inIndex, true, false));
    } else if (mode === "staged") {
      if (!inIndex) continue;
      const s = staged.get(e.path) ?? { add: 0, del: 0, binary: false, orig: null };
      files.push(file(e.path, e.orig, indexLetter(e.x), s.add, s.del, s.binary, true, true, inTree, false));
    } else {
      const s = data.combined?.get(e.path) ?? sum(staged.get(e.path), unstaged.get(e.path));
      const x = indexLetter(e.x);
      const status = x === "R" ? "R" : x === "A" ? (e.y === "D" ? "D" : "A") : (x === "D" || e.y === "D") ? "D" : "M";
      files.push(file(e.path, e.orig, status, s.add, s.del, s.binary, true, inIndex, inTree, false));
    }
  }
  return files;
}

const stagedFlag = (e) => Boolean(e && e.kind !== "?" && e.kind !== "u" && e.x !== ".");
const unstagedFlag = (e) => Boolean(e && (e.kind === "?" || e.kind === "u" || e.y !== "."));

function sum(a, b) {
  if (!a && !b) return { add: 0, del: 0, binary: false };
  return { add: (a?.add ?? 0) + (b?.add ?? 0), del: (a?.del ?? 0) + (b?.del ?? 0), binary: Boolean(a?.binary || b?.binary) };
}

/** @returns {ChangedFile} */
function file(path, orig, status, add, del, binary, counted, staged, unstaged, isFresh) {
  return { path, orig, status, add, del, binary, counted, staged, unstaged, fresh: isFresh };
}

/** Case-insensitive, digit-aware name order ("file2" before "file10"). */
export function compareNames(a, b) {
  const re = /(\d+)|(\D+)/g;
  const pa = a.toLowerCase().match(re) ?? [], pb = b.toLowerCase().match(re) ?? [];
  for (let i = 0; i < Math.min(pa.length, pb.length); i++) {
    const x = pa[i], y = pb[i];
    if (x === y) continue;
    const nx = /^\d/.test(x), ny = /^\d/.test(y);
    if (nx && ny && +x !== +y) return +x - +y;
    return x < y ? -1 : 1;
  }
  if (pa.length !== pb.length) return pa.length - pb.length;
  return a < b ? -1 : a > b ? 1 : 0;
}

/**
 * @typedef {{
 *   type: "dir", name: string, path: string, children: TreeNode[], add: number, del: number, count: number
 * }} DirNode
 * @typedef {{ type: "file", name: string, path: string, file: ChangedFile }} FileNode
 * @typedef {DirNode | FileNode} TreeNode
 */

/**
 * Builds the folder tree of the changed files. Folders with exactly one child folder and no files merge into
 * one row ("src/api/handlers"). Folders sort before files, both by name.
 * @param {ChangedFile[]} files
 * @returns {DirNode}
 */
export function buildTree(files) {
  const root = { type: "dir", name: "", path: "", dirs: new Map(), files: [], add: 0, del: 0, count: 0 };
  for (const f of files) {
    const parts = f.path.split("/");
    const name = parts.pop() ?? f.path;
    let node = root;
    for (const part of parts) {
      let next = node.dirs.get(part);
      if (!next) {
        next = { type: "dir", name: part, path: node.path ? `${node.path}/${part}` : part, dirs: new Map(), files: [], add: 0, del: 0, count: 0 };
        node.dirs.set(part, next);
      }
      node = next;
    }
    node.files.push({ type: "file", name, path: f.path, file: f });
  }
  return /** @type {DirNode} */ (finish(root, true));
}

function finish(raw, isRoot) {
  let node = raw;
  // Merge single-child folder chains, never the root.
  while (!isRoot && node.files.length === 0 && node.dirs.size === 1) {
    const only = node.dirs.values().next().value;
    node = { ...only, name: `${node.name}/${only.name}` };
  }
  const dirs = [...node.dirs.values()].map((d) => finish(d, false)).sort((a, b) => compareNames(a.name, b.name));
  const files = node.files.sort((a, b) => compareNames(a.name, b.name));
  let add = 0, del = 0, count = files.length;
  for (const f of files) { add += f.file.add; del += f.file.del; }
  for (const d of dirs) { add += d.add; del += d.del; count += d.count; }
  return { type: "dir", name: node.name, path: node.path, children: [...dirs, ...files], add, del, count };
}

/**
 * @typedef {{
 *   node: TreeNode, depth: number, parent: number, open: boolean
 * }} Row
 */

/**
 * Lists the rows to draw: the root's children, folders open unless their path is in `collapsed`.
 * `parent` is the index of the row's folder row, -1 at the top level.
 * @param {DirNode} root
 * @param {Set<string>} collapsed
 * @param {number} [limit]
 * @returns {Row[]}
 */
export function flatten(root, collapsed, limit = 20000) {
  /** @type {Row[]} */
  const rows = [];
  const walk = (dir, depth, parent) => {
    for (const node of dir.children) {
      if (rows.length >= limit) return;
      const open = node.type === "dir" && !collapsed.has(node.path);
      rows.push({ node, depth, parent, open });
      if (node.type === "dir" && open) walk(node, depth + 1, rows.length - 1);
    }
  };
  walk(root, 0, -1);
  return rows;
}

/** Every folder path in the tree (for pruning saved fold state). */
export function folderPaths(root) {
  const out = new Set();
  const walk = (dir) => { for (const n of dir.children) if (n.type === "dir") { out.add(n.path); walk(n); } };
  walk(root);
  return out;
}

/** The largest add+del of any file: the bars scale against it. */
export function largestChange(files) {
  let max = 0;
  for (const f of files) max = Math.max(max, f.add + f.del);
  return max;
}

/**
 * Splits a `width` px hairline bar for one file. Its filled length grows with the size of the change on a log
 * scale against the largest change shown; the fill splits into additions and deletions by their share.
 * @returns {{ add: number, del: number }}
 */
export function barParts(add, del, max, width = 40) {
  const total = add + del;
  if (total <= 0 || max <= 0) return { add: 0, del: 0 };
  const fill = Math.max(3, Math.round(width * Math.log1p(total) / Math.log1p(max)));
  const a = Math.round(fill * add / total);
  return { add: a, del: fill - a };
}

/** Compact count: 1234 -> "1.2k". */
export function shortCount(n) {
  if (n < 1000) return String(n);
  if (n < 10000) return `${(n / 1000).toFixed(1).replace(/\.0$/, "")}k`;
  return `${Math.round(n / 1000)}k`;
}
