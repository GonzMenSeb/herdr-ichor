// Ichor marks for the sidebar: one-colour program glyphs on a tile, and the
// status dots every Ichor list uses. Part of herdr-ichor.
// MIT License. Copyright 2026 Sebastián Mendoza González.

import { div, svg } from "gpui-kit";
import { h_flex } from "gpui-base";

// svg() draws a picture's silhouette in the text colour. Three agent marks are
// pictures on a solid square or carry details drawn in black, so their
// silhouette would be a blank shape: these are the same marks redrawn in one
// colour with the details cut out.
const MONO = {
  codex: "mods/ichor-side/agents/codex.svg",
  kiro: "mods/ichor-side/agents/kiro.svg",
  crush: "mods/ichor-side/agents/crush.svg",
};
const GENERIC = "icons/agent.svg";

export const DOT = "mods/ichor-side/dot.svg";
export const RING = "mods/ichor-side/ring.svg";
export const WORKTREE = "mods/ichor-side/worktree.svg";

export function glyphPath(program) {
  return MONO[program?.key] ?? program?.icon ?? null;
}

// A program's mark in one colour. Brand colours and tiles from the program
// table are left out on purpose: Ichor is monochrome.
export function glyph(program, size, color) {
  const path = glyphPath(program);
  return path ? svg(path).size(size).flex_none().text_color(color) : null;
}

// The 20 px tile an agent's mark sits on: smoke on the crypt sidebar, crypt
// when the row itself is smoke (selected), so the tile always reads.
export function tile(t, program, { size = 20, on = false, color = "" } = {}) {
  const path = glyphPath(program) ?? (program?.agent ? GENERIC : null);
  return h_flex().size(size).flex_none().items_center().justify_center().rounded(5)
    .bg(on ? t.chrome : t.raised)
    .when(Boolean(path), el => el.child(svg(path).size(Math.round(size * 0.6)).flex_none().text_color(color || t.foreground)));
}

// The status dot, 6 px. Working breathes (a native opacity loop on a plain
// SVG, no timer), blocked and done are solid, idle is a ring, anything else
// keeps the slot empty so the column stays aligned.
export function dot(t, status, size = 6) {
  if (status === "working") return svg(DOT).size(size).flex_none().text_color(t.working)
    .loop("opacity", { from: 0.3, to: 1, period: 2000 });
  if (status === "blocked") return svg(DOT).size(size).flex_none().text_color(t.blocked);
  if (status === "done") return svg(DOT).size(size).flex_none().text_color(t.done);
  if (status === "idle") return svg(RING).size(size).flex_none().text_color(t.idle ?? t.dim);
  return div().size(size).flex_none();
}

// The right-edge mark of a row: the dot, and "needs you" before it when the
// row stands alone (in the Needs you section the heading already says it).
export function mark(t, status, compact = false) {
  return h_flex().flex_none().gap(6).items_center().justify_end()
    .when(status === "blocked" && !compact, el => el.child(div().text_size(11).text_color(t.blocked).child("needs you")))
    .child(dot(t, status));
}

// A 2 px alarm rule on the left edge of a row that needs the person.
export function needsRule(t) {
  return div().absolute().left(0).top(6).bottom(6).w(2).rounded(1).bg(t.blocked);
}

// Small caps label: Geist at 11 px in fog. The API has no letter spacing, so
// the caps carry the label alone.
export function caps(text) {
  return String(text).toUpperCase();
}
