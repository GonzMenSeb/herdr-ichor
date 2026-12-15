// @ts-nocheck (node test, not a mod module)
// Unit test for tree.js against real git output. Run: node mods/ichor-difftree/tree.test.mjs
// Builds a throwaway repo in the system temp folder; needs git on PATH. Not loaded by Herdr.
//
// MIT, Copyright 2026 Sebastián Mendoza González
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync, mkdirSync, rmSync, appendFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";
import {
  parseStatus, parseNumstat, parseNameStatus, parseNames, parseLineCounts, collectFiles, buildTree, flatten,
  folderPaths, barParts, compareNames, largestChange, shortCount,
} from "./tree.js";

const dir = mkdtempSync(join(tmpdir(), "difftree-"));
const git = (...args) => execFileSync("git", args, { cwd: dir, encoding: "utf8" });
const put = (path, text) => { mkdirSync(join(dir, path, ".."), { recursive: true }); writeFileSync(join(dir, path), text); };

try {
  git("init", "-q", "-b", "main");
  git("config", "user.email", "t@example.invalid"); git("config", "user.name", "t");
  put("src/api/handlers/user.js", "a\nb\nc\n");
  put("src/api/handlers/auth.js", "x\n");
  put("docs/readme.md", "doc\n");
  put("old.txt", "old\n");
  put("img.bin", "\0\x01bin");
  put("keep.txt", "k\n");
  put("file10.txt", "1\n"); put("file2.txt", "2\n");
  git("add", "-A"); git("commit", "-qm", "init");
  git("checkout", "-q", "-b", "feature");
  put("committed/on-branch.js", "c1\nc2\n"); git("add", "-A"); git("commit", "-qm", "branch work");

  git("mv", "old.txt", "new.txt");                         // staged rename
  put("src/api/handlers/user.js", "a\nB\nc\nd\n");          // staged: +2 -1
  git("add", "src/api/handlers/user.js");
  put("src/api/handlers/user.js", "a\nB\nc\nd\ne\n");       // then unstaged: +1
  rmSync(join(dir, "docs/readme.md"));                     // unstaged delete
  put("img.bin", "\0\x02bin2");                             // binary change
  appendFileSync(join(dir, "keep.txt"), "kk\n"); git("add", "keep.txt"); // staged only
  put("untracked.js", "n1\nn2\n");
  put("deep/x/y.txt", "z");
  put("sp ace.txt", "q\n");
  put("ubin.dat", "\0x");
  put("empty.txt", "");

  // Same content, new mtime: stat-dirty. With index refresh off, name-status lists it; numstat must not.
  const later = new Date(Date.now() + 5000);
  put("file10.txt", "1\n"); (await import("node:fs")).utimesSync(join(dir, "file10.txt"), later, later);
  const READ = ["--no-optional-locks", "-c", "core.quotepath=off", "-c", "diff.autoRefreshIndex=false", "-c", "core.fsmonitor=false"];
  const status = parseStatus(git(...READ, "status", "--porcelain=v2", "-z", "--branch", "--untracked-files=all"));
  assert.equal(status.branch.head, "feature");
  assert.ok(status.branch.oid);
  const byPath = Object.fromEntries(status.entries.map((e) => [e.path, e]));
  assert.equal(byPath["new.txt"].orig, "old.txt");
  assert.equal(byPath["new.txt"].x, "R");
  assert.equal(byPath["src/api/handlers/user.js"].x + byPath["src/api/handlers/user.js"].y, "MM");
  assert.equal(byPath["docs/readme.md"].y, "D");
  assert.equal(byPath["sp ace.txt"].kind, "?");

  const unstaged = parseNumstat(git(...READ, "diff", "--numstat", "-z"));
  const staged = parseNumstat(git(...READ, "diff", "--cached", "--numstat", "-z"));
  const combined = parseNumstat(git(...READ, "diff", "HEAD", "--numstat", "-z"));
  assert.deepEqual(staged.get("new.txt"), { add: 0, del: 0, binary: false, orig: "old.txt" });
  assert.equal(unstaged.get("img.bin").binary, true);
  assert.equal(combined.get("src/api/handlers/user.js").add, 3);
  assert.equal(combined.get("src/api/handlers/user.js").del, 1);

  const untracked = status.entries.filter((e) => e.kind === "?").map((e) => `:(literal)${e.path}`);
  let lines, binaries;
  {
    const run = (extra) => { try { return git(...READ, "grep", "--untracked", ...extra, "-c", "-z", "-e", "", "--", ...untracked); } catch (e) { return e.stdout ?? ""; } };
    lines = parseLineCounts(run(["-I"]));
    const all = parseLineCounts(run([]));
    binaries = new Set([...all.keys()].filter((p) => !lines.has(p)));
  }
  assert.equal(lines.get("untracked.js"), 2);
  assert.equal(lines.get("deep/x/y.txt"), 1);
  assert.ok(binaries.has("ubin.dat"));
  assert.ok(!lines.has("empty.txt"));

  // Working: unstaged + untracked.
  const working = collectFiles("working", { entries: status.entries, staged, unstaged, lines, binaries });
  const w = Object.fromEntries(working.map((f) => [f.path, f]));
  assert.ok(!w["keep.txt"] && !w["new.txt"], "staged-only files are not in Working");
  assert.equal(w["docs/readme.md"].status, "D");
  assert.equal(w["src/api/handlers/user.js"].add, 1);
  assert.equal(w["src/api/handlers/user.js"].staged, true, "partly staged keeps its staged flag");
  assert.equal(w["untracked.js"].status, "?");
  assert.equal(w["untracked.js"].add, 2);
  assert.equal(w["ubin.dat"].binary, true);
  assert.equal(w["empty.txt"].add, 0);

  // Staged.
  const stagedFiles = collectFiles("staged", { entries: status.entries, staged, unstaged, lines, binaries });
  const s = Object.fromEntries(stagedFiles.map((f) => [f.path, f]));
  assert.deepEqual(Object.keys(s).sort(), ["keep.txt", "new.txt", "src/api/handlers/user.js"]);
  assert.equal(s["new.txt"].status, "R");
  assert.equal(s["new.txt"].orig, "old.txt");

  // Both.
  const both = collectFiles("both", { entries: status.entries, staged, unstaged, combined, lines, binaries });
  const b = Object.fromEntries(both.map((f) => [f.path, f]));
  assert.equal(b["src/api/handlers/user.js"].add, 3);
  assert.equal(b["src/api/handlers/user.js"].staged && b["src/api/handlers/user.js"].unstaged, true);
  assert.equal(b["keep.txt"].unstaged, false);
  assert.equal(b["img.bin"].binary, true);
  // Without HEAD (empty repo), Both sums staged and unstaged.
  const summed = collectFiles("both", { entries: status.entries, staged, unstaged, combined: null, lines, binaries });
  assert.equal(summed.find((f) => f.path === "src/api/handlers/user.js").add, 3);

  // Untracked counts skipped (too many files): counted false.
  const uncounted = collectFiles("working", { entries: status.entries, staged, unstaged, lines: null, binaries: null });
  assert.equal(uncounted.find((f) => f.path === "untracked.js").counted, false);

  // Branch: merge-base with main, to the working tree.
  const base = git("merge-base", "HEAD", "main").trim();
  const named = parseNameStatus(git(...READ, "diff", "-M", "--name-status", "-z", base));
  const branchStats = parseNumstat(git(...READ, "diff", "-M", "--numstat", "-z", base));
  assert.equal(named.get("new.txt").code, "R");
  assert.equal(named.get("committed/on-branch.js").code, "A");
  const committed = parseNames(git(...READ, "diff", "--name-only", "-z", base, "HEAD"));
  assert.deepEqual([...committed], ["committed/on-branch.js"]);
  // A stat-dirty binary: numstat against the working tree may list it; the committed/status filter drops it.
  branchStats.set("img-stat-only.png", { add: 0, del: 0, binary: true, orig: null });
  const branch = collectFiles("branch", { entries: status.entries, branch: named, branchStats, committed, lines, binaries });
  const br = Object.fromEntries(branch.map((f) => [f.path, f]));
  assert.equal(br["committed/on-branch.js"].add, 2);
  assert.equal(br["committed/on-branch.js"].staged || br["committed/on-branch.js"].unstaged, false);
  assert.equal(br["new.txt"].orig, "old.txt");
  assert.ok(br["untracked.js"]);
  assert.ok(!br["file10.txt"], "a stat-only change is not a change");
  assert.ok(!br["img-stat-only.png"], "paths neither committed nor in status are dropped");

  // Tree: chains merge, folders first, natural order.
  const tree = buildTree(both);
  const top = tree.children.map((n) => n.name);
  assert.deepEqual(top, ["deep/x", "docs", "src/api/handlers", "empty.txt", "img.bin", "keep.txt", "new.txt", "sp ace.txt", "ubin.dat", "untracked.js"]);
  assert.equal(tree.children[0].type, "dir");
  const handlers = tree.children.find((n) => n.name === "src/api/handlers");
  assert.equal(handlers.path, "src/api/handlers");
  assert.equal(handlers.count, 1);
  assert.equal(handlers.add, 3);
  assert.equal(tree.count, both.length);
  assert.equal(tree.add, both.reduce((n, f) => n + f.add, 0));

  const rows = flatten(tree, new Set());
  assert.equal(rows.length, both.length + 3);
  const handlersRow = rows.findIndex((r) => r.node.path === "src/api/handlers");
  assert.equal(rows[handlersRow + 1].parent, handlersRow);
  assert.equal(rows[handlersRow + 1].depth, 1);
  const folded = flatten(tree, new Set(["src/api/handlers"]));
  assert.equal(folded.length, rows.length - 1);
  assert.equal(folded.find((r) => r.node.path === "src/api/handlers").open, false);
  assert.deepEqual([...folderPaths(tree)].sort(), ["deep/x", "docs", "src/api/handlers"]);

  // Nested folders inside a merged chain still split where they branch.
  const t2 = buildTree([{ path: "a/b/c/one.js" }, { path: "a/b/d/two.js" }, { path: "a/b/c/e/three.js" }].map((f) => ({ ...f, orig: null, status: "M", add: 1, del: 0, binary: false, counted: true, staged: false, unstaged: true, fresh: false })));
  assert.equal(t2.children[0].name, "a/b");
  assert.deepEqual(t2.children[0].children.map((n) => n.name), ["c", "d"]);
  assert.deepEqual(t2.children[0].children[0].children.map((n) => n.name), ["e", "one.js"]);

  // Helpers.
  assert.deepEqual(["file10", "File2", "file1"].sort(compareNames), ["file1", "File2", "file10"]);
  assert.deepEqual(barParts(0, 0, 10), { add: 0, del: 0 });
  const big = barParts(500, 500, 1000);
  assert.ok(big.add + big.del <= 40 && big.add + big.del >= 39);
  const small = barParts(1, 0, 1000);
  assert.ok(small.add >= 3 && small.del === 0);
  assert.equal(largestChange(both), Math.max(...both.map((f) => f.add + f.del)));
  assert.equal(shortCount(999), "999");
  assert.equal(shortCount(1200), "1.2k");
  assert.equal(shortCount(25400), "25k");

  // Conflicts and detached/initial heads.
  const v2 = "# branch.oid (initial)\0# branch.head (detached)\0u UU N... 100644 100644 100644 100644 a b c we ird name.txt\0";
  const parsed = parseStatus(v2);
  assert.equal(parsed.branch.oid, null);
  assert.equal(parsed.branch.head, null);
  assert.equal(parsed.entries[0].path, "we ird name.txt");
  assert.equal(collectFiles("both", { entries: parsed.entries })[0].status, "U");
  assert.equal(collectFiles("staged", { entries: parsed.entries })[0].status, "U");

  console.log(`tree.js: all checks passed (${both.length} files in Both, ${rows.length} rows)`);
} finally {
  rmSync(dir, { recursive: true, force: true });
}
