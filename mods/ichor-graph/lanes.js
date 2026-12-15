// Lane assignment for the commit graph. Pure: no Herdr imports, so node can test it.
//
// Input: commits in display order (git log --topo-order), each { hash, parents }.
// Output: one entry per commit describing what to draw in that row:
//   lane   the column of the commit's dot
//   color  colour id of the dot (0: HEAD's first-parent line, 1.. other lines)
//   into   lines arriving from the top of the row into the dot, { from, color }
//   pass   lines crossing the row without touching the dot, { lane, color }
//   out    lines leaving the dot for the bottom of the row, { to, color }
//   below  every line open under the row, { lane, color } (for rows inserted under it)
//   width  columns the row uses
// Colour ids above 0 are handed out in order as lines start; the view cycles them.
//
// Copyright 2026 Sebastián Mendoza González. MIT licence.

/**
 * @typedef {{ hash: string, parents: string[] }} Commit
 * @typedef {{ lane: number, color: number }} Line
 * @typedef {{ lane: number, color: number, merge: boolean,
 *   into: { from: number, color: number }[], pass: Line[],
 *   out: { to: number, color: number }[], below: Line[], width: number }} Row
 */

/**
 * @param {Commit[]} commits
 * @param {string | null} head the commit HEAD points at, or null
 * @returns {{ rows: Row[], width: number }}
 */
export function assignLanes(commits, head) {
  const byHash = new Map(commits.map((c) => [c.hash, c]));
  // HEAD's first-parent chain keeps colour 0 and column 0.
  const chain = new Set();
  for (let h = head; h && byHash.has(h) && !chain.has(h);) {
    chain.add(h);
    h = byHash.get(h).parents[0];
  }
  // A reserved column draws nothing until HEAD's row reaches it (phantom).
  /** @type {({ hash: string, color: number, phantom?: boolean } | null)[]} */
  const lanes = [];
  let reserved = false;
  if (head && byHash.has(head)) { lanes[0] = { hash: head, color: 0, phantom: true }; reserved = true; }
  let nextColor = 1;
  const colorFor = (hash) => chain.has(hash) ? 0 : nextColor++;
  // Columns whose line just ended in this row's dot are not handed out again in the same row:
  // a new line there would read as the old one carrying on.
  let joined = new Set();
  const alloc = () => {
    for (let i = reserved ? 1 : 0; i < lanes.length; i++) if (!lanes[i] && !joined.has(i)) return i;
    if (reserved && lanes.length === 0) lanes.push(null);
    return lanes.length;
  };
  const find = (hash) => lanes.findIndex((l) => l?.hash === hash);
  const open = () => lanes.flatMap((l, i) => l && !l.phantom ? [{ lane: i, color: l.color }] : []);

  /** @type {Row[]} */
  const rows = [];
  let width = 0;
  for (const commit of commits) {
    joined = new Set();
    const startWidth = lanes.filter((l) => l && !l.phantom).length ? lanes.length : 0;
    const waiting = [];
    lanes.forEach((l, i) => { if (l?.hash === commit.hash) waiting.push(i); });
    let lane, color;
    const into = [];
    if (!waiting.length) {
      lane = alloc();
      color = colorFor(commit.hash);
    } else {
      lane = waiting.find((i) => lanes[i].color === 0) ?? waiting[0];
      color = chain.has(commit.hash) ? 0 : lanes[lane].color;
      for (const i of waiting) {
        if (!lanes[i].phantom) into.push({ from: i, color: lanes[i].color });
        lanes[i] = null;
      }
      joined = new Set(waiting.filter((i) => i !== lane));
    }
    if (lane === 0 && color !== 0) reserved = false;
    const pass = open();
    const out = [];
    const [first, ...rest] = commit.parents;
    if (first !== undefined) {
      const existing = find(first);
      // Bend into a line that already waits for the parent, unless this is HEAD's line:
      // that one keeps its column and the other line joins it at the parent.
      if (existing >= 0 && !(color === 0 && lanes[existing].color !== 0)) out.push({ to: existing, color });
      else {
        lanes[lane] = { hash: first, color };
        out.push({ to: lane, color });
      }
    }
    for (const parent of rest) {
      const existing = find(parent);
      if (existing >= 0) { out.push({ to: existing, color: lanes[existing].color }); continue; }
      const slot = alloc();
      lanes[slot] = { hash: parent, color: colorFor(parent) };
      out.push({ to: slot, color: lanes[slot].color });
    }
    // Column 0 stays HEAD's until its line ends.
    if (reserved && !lanes[0]) reserved = false;
    while (lanes.length && !lanes[lanes.length - 1]) lanes.pop();
    const rowWidth = Math.max(startWidth, lane + 1, lanes.length, ...out.map((o) => o.to + 1));
    width = Math.max(width, rowWidth);
    rows.push({ lane, color, merge: commit.parents.length > 1, into, pass, out, below: open(), width: rowWidth });
  }
  return { rows, width };
}
