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

// Agent logos fill their boxes very differently: Claude's is a wide, short
// mark, Cursor's a solid cube that fills the box. Each logo is scaled so its
// drawn part covers about the same area as Claude's at the same size. The
// factors come from measuring each logo's ink box (Herdr 0.1.21's icons and
// Ichor's own); a logo not listed is drawn at the size asked for.
const INK = { "amp": 0.8, "antigravity": 0.83, "cline": 0.82, "codex": 0.8, "command-code": 0.8, "copilot": 0.9, "crush": 0.86, "cursor": 0.85, "devin": 0.87, "dsh-tui": 0.93, "gemini": 0.82, "goose": 0.8, "grok": 0.82, "hermes": 0.82, "kilo": 0.8, "kimi": 0.94, "kiro": 0.8, "ollama": 0.92, "omp": 1.15, "opencode": 1.07, "pi": 1.15, "pig": 0.86, "qoder": 0.81, "qwen": 0.81 };
/** @param {any} program @param {number} size */
export function logoSize(program, size) {
  const path = program?.icon ?? (program?.agent ? GENERIC : "");
  const name = String(path).split("/").pop().replace(/\.svg$/, "");
  return Math.round(size * (INK[name] ?? 1));
}

export function logo(t, program, size, color) {
  const path = program?.icon ?? (program?.agent ? GENERIC : null);
  if (!path) return null;
  const tint = program?.icon ? program.tint !== false : true;
  const s = logoSize(program, size);
  return tint ? svg(path).size(s).flex_none().text_color(color || t.foreground)
    : image(path).size(s).flex_none();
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
  const s = logoSize(program, size), big = Math.round(s * 1.36);
  const shown = status === "blocked"
    ? pic.loop("width", { from: s, to: big, period: BEAT, easing: "ease-in" })
      .loop("height", { from: s, to: big, period: BEAT, easing: "ease-in" })
    : pic;
  return h_flex().size(slot).flex_none().items_center().justify_center()
    .when(status === "idle", el => el.opacity(0.45))
    .child(shown);
}

export const spacer = () => div().w(6).flex_none();
