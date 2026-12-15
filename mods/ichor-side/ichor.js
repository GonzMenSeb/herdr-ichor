// Ichor marks for the sidebar: agents' own logos, which beat when they need
// you, and the small shapes the other lists use. Part of herdr-ichor.
// MIT License. Copyright 2026 Sebastián Mendoza González.

import { div, svg, image } from "gpui-kit";
import { h_flex } from "gpui-base";

export const DOT = "mods/ichor-side/dot.svg";
export const RING = "mods/ichor-side/ring.svg";
export const WORKTREE = "mods/ichor-side/worktree.svg";

// An agent shows its maker's own logo, exactly as Herdr's program table gives
// it: a picture in its own colours, or a one-colour mark drawn in the text
// colour. Agents Herdr doesn't list get theirs from programs.ichor.json.
const GENERIC = "icons/agent.svg";

export function logo(t, program, size, color) {
  const path = program?.icon ?? (program?.agent ? GENERIC : null);
  if (!path) return null;
  const tint = program?.icon ? program.tint !== false : true;
  return tint ? svg(path).size(size).flex_none().text_color(color || t.foreground)
    : image(path).size(size).flex_none();
}

// The logo is the status, no dot beside it. Needs you: it beats, swelling fast
// and contracting inside a fixed slot so nothing around it moves (a native
// size loop, no timer, and only while blocked). Idle sits back at 45 %.
// Working and done are the logo at full strength.
export const BEAT = 1100;
/** @param {{ slot?: number, size?: number, color?: string }} [o] */
export function agentIcon(t, program, status, o = {}) {
  const { slot = 20, size = 14, color = "" } = o;
  const pic = logo(t, program, size, color);
  if (!pic) return null;
  const big = Math.round(size * 1.36);
  const shown = status === "blocked"
    ? pic.loop("width", { from: size, to: big, period: BEAT, easing: "ease-in" })
      .loop("height", { from: size, to: big, period: BEAT, easing: "ease-in" })
    : pic;
  // Working: an 8 x 2 px live bar centred under the logo, its bottom 4 px below the logo's box.
  const bar = status === "working"
    ? div().absolute().w(8).h(2).rounded(1).bg(t.working).left((slot - 8) / 2).bottom((slot - size) / 2 - 4)
    : null;
  return h_flex().size(slot).flex_none().relative().items_center().justify_center()
    .when(status === "idle", el => el.opacity(0.42))
    .child(shown)
    .when(Boolean(bar), el => el.child(bar));
}

// The right-edge words of a row: "needs you" in alarm when the row stands
// alone (in the Needs you section the heading already says it).
export function mark(t, status, compact = false) {
  return status === "blocked" && !compact
    ? div().flex_none().text_size(11).text_color(t.blocked).child("needs you")
    : div().flex_none();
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
