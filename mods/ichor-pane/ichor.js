// Ichor marks for pane headers: one-colour program glyphs and the 6 px status
// dot. The art lives in mods/ichor-side, which this layout always has.
// Part of herdr-ichor. MIT License. Copyright 2026 Sebastián Mendoza González.

import { div, svg } from "gpui-kit";

// Marks whose silhouette would be a blank shape, redrawn in one colour.
const MONO = {
  codex: "mods/ichor-side/agents/codex.svg",
  kiro: "mods/ichor-side/agents/kiro.svg",
  crush: "mods/ichor-side/agents/crush.svg",
};
const DOT = "mods/ichor-side/dot.svg";
export const WORKTREE = "mods/ichor-side/worktree.svg";

// svg() draws any program icon as its silhouette in one colour: no brand colours.
export function glyph(program, size, color) {
  const path = MONO[program?.key] ?? program?.icon ?? null;
  return path ? svg(path).size(size).flex_none().text_color(color) : null;
}

// Working breathes in arterial (a native opacity loop, no timer), blocked is
// alarm, done ivory. Idle shows nothing.
export function statusDot(t, status) {
  if (status === "working") return svg(DOT).size(6).flex_none().text_color(t.working)
    .loop("opacity", { from: 0.3, to: 1, period: 2000 });
  if (status === "blocked" || status === "done") return svg(DOT).size(6).flex_none().text_color(t[status]);
  return null;
}

export const hasDot = status => status === "working" || status === "blocked" || status === "done";
export const spacer = () => div().w(6).flex_none();
