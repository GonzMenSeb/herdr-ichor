// Ichor marks for pane headers: agents' own logos, which beat
// when they need you.
// Part of herdr-ichor. MIT License. Copyright 2026 Sebastián Mendoza González.

import { div, svg, image } from "gpui-kit";
import { h_flex } from "gpui-base";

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
  return h_flex().size(slot).flex_none().items_center().justify_center()
    .when(status === "idle", el => el.opacity(0.45))
    .child(shown);
}

export const spacer = () => div().w(6).flex_none();
