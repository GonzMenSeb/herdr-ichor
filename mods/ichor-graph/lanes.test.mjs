// @ts-nocheck
// (a node test: it runs outside the Herdr runtime)
// Unit test for lanes.js. Run: node mods/ichor-graph/lanes.test.mjs
// Copyright 2026 Sebastián Mendoza González. MIT licence.
import assert from "node:assert/strict";
import { assignLanes } from "./lanes.js";

const c = (hash, ...parents) => ({ hash, parents });
const lanesOf = (r) => r.rows.map((row) => row.lane);
let passed = 0;
const test = (name, fn) => { fn(); passed++; console.log(`ok ${name}`); };

test("linear history stays in column 0 with HEAD's colour", () => {
  const r = assignLanes([c("c", "b"), c("b", "a"), c("a")], "c");
  assert.deepEqual(lanesOf(r), [0, 0, 0]);
  assert.ok(r.rows.every((row) => row.color === 0));
  assert.equal(r.width, 1);
  assert.deepEqual(r.rows[0].into, []);
  assert.deepEqual(r.rows[0].out, [{ to: 0, color: 0 }]);
  assert.deepEqual(r.rows[2].out, []);
  assert.deepEqual(r.rows[2].below, []);
});

test("merge: second parent gets its own lane and colour, joins back at the fork", () => {
  // m merges f into main; f branched from a.
  const r = assignLanes([c("m", "b", "f"), c("f", "a"), c("b", "a"), c("a")], "m");
  assert.deepEqual(lanesOf(r), [0, 1, 0, 0]);
  const [m, f, b, a] = r.rows;
  assert.equal(m.merge, true);
  assert.deepEqual(m.out, [{ to: 0, color: 0 }, { to: 1, color: 1 }]);
  assert.equal(f.color, 1);
  assert.deepEqual(f.pass, [{ lane: 0, color: 0 }]);
  // f's first parent a is not open yet: f keeps lane 1 for it.
  assert.deepEqual(f.out, [{ to: 1, color: 1 }]);
  // b's parent a already waits in lane 1, but b is on HEAD's line: it keeps column 0.
  assert.deepEqual(b.into, [{ from: 0, color: 0 }]);
  assert.deepEqual(b.out, [{ to: 0, color: 0 }]);
  // At a, both lanes converge; the dot sits in HEAD's lane.
  assert.deepEqual(a.into.map((i) => i.from).sort(), [0, 1]);
  assert.equal(a.lane, 0);
  assert.equal(a.color, 0);
  assert.deepEqual(a.below, []);
  assert.equal(r.width, 2);
});

test("a branch above HEAD (All branches) never takes column 0", () => {
  // x is a branch tip listed before HEAD's line.
  const r = assignLanes([c("x", "b"), c("h", "b"), c("b", "a"), c("a")], "h");
  assert.equal(r.rows[0].lane, 1);
  assert.notEqual(r.rows[0].color, 0);
  // Column 0 is held for HEAD but draws nothing above it.
  assert.deepEqual(r.rows[0].pass, []);
  assert.deepEqual(r.rows[1].into, []);
  assert.equal(r.rows[1].lane, 0);
  // x's line ends at b, in HEAD's lane.
  assert.deepEqual(r.rows[2].into.map((i) => i.from).sort(), [0, 1]);
  assert.equal(r.rows[2].lane, 0);
});

test("first parent already open: the line bends into the open lane and frees its column", () => {
  // h and y both have parent b; y is listed after h's line opened b in lane 0.
  const r = assignLanes([c("h", "b"), c("y", "b"), c("b")], "h");
  assert.equal(r.rows[1].lane, 1);
  assert.deepEqual(r.rows[1].out, [{ to: 0, color: r.rows[1].color }]);
  assert.deepEqual(r.rows[1].below, [{ lane: 0, color: 0 }]);
  assert.equal(r.rows[2].lane, 0);
});

test("octopus merge opens one lane per extra parent", () => {
  const r = assignLanes([c("o", "a", "b", "d"), c("d", "a"), c("b", "a"), c("a")], "o");
  assert.deepEqual(r.rows[0].out.map((o) => o.to), [0, 1, 2]);
  assert.equal(new Set(r.rows[0].out.map((o) => o.color)).size, 3);
  assert.equal(r.rows[1].lane, 2);
  assert.equal(r.rows[2].lane, 1);
  assert.equal(r.width, 3);
});

test("parents outside the list keep their line open to the bottom", () => {
  const r = assignLanes([c("b", "a")], "b");
  assert.deepEqual(r.rows[0].below, [{ lane: 0, color: 0 }]);
});

test("detached or missing HEAD reserves nothing", () => {
  const r = assignLanes([c("b", "a"), c("a")], null);
  assert.deepEqual(lanesOf(r), [0, 0]);
  assert.equal(r.rows[0].color, 1);
});

test("freed columns are reused", () => {
  // Two short side branches one after the other reuse column 1.
  const r = assignLanes([
    c("m2", "m1", "s2"), c("s2", "m1"), c("m1", "base", "s1"), c("s1", "base"), c("base"),
  ], "m2");
  assert.deepEqual(lanesOf(r), [0, 1, 0, 1, 0]);
  assert.equal(r.width, 2);
});

test("a column freed by a joining line is not reused in the same row", () => {
  // s sits above HEAD, so both lines wait for j; j is also a merge whose second parent needs a column.
  const r = assignLanes([c("s", "j"), c("h", "j"), c("j", "a", "x"), c("x", "a"), c("a")], "h");
  const j = r.rows[2];
  assert.deepEqual(j.into.map((i) => i.from).sort(), [0, 1]);
  assert.equal(j.out[1].to, 2);
});

console.log(`${passed} passed`);
