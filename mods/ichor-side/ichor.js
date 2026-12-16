// Ichor marks for the sidebar: agents' own logos, which beat when they need
// you, and the small shapes the other lists use. Part of herdr-ichor.
// MIT License. Copyright 2026 Sebastián Mendoza González.

import { div, svg, image } from "gpui-kit";
import { h_flex } from "gpui-base";

export const DOT = "mods/ichor-side/dot.svg";
export const RING = "mods/ichor-side/ring.svg";
export const WORKTREE = "mods/ichor-side/worktree.svg";
export const COLUMNS = "mods/ichor-side/columns.svg";
export const GEAR = "mods/ichor-side/gear.svg";
export const MAP = "mods/ichor-side/map.svg";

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

// The right-edge words of a row: "needs you" in alarm when the row stands
// alone (in the Needs you section the heading already says it).
export function mark(t, status, compact = false) {
  return status === "blocked" && !compact
    ? div().flex_none().text_size(11).text_color(t.blocked).child("needs you")
    : div().flex_none();
}

// Colour helpers. `mix` moves a #rrggbb colour toward another; `alpha` adds an
// alpha byte to #rrggbb. Anything else comes back unchanged, so a theme that
// names colours another way still draws.
export function mix(a, b, weight) {
  const ok = c => /^#[0-9a-f]{6}/i.test(String(c ?? ""));
  if (!ok(a) || !ok(b)) return a;
  return "#" + [1, 3, 5].map(i => {
    const from = parseInt(a.slice(i, i + 2), 16), to = parseInt(b.slice(i, i + 2), 16);
    return Math.round(from + (to - from) * weight).toString(16).padStart(2, "0");
  }).join("");
}
export function alpha(c, a) {
  const m = /^#([0-9a-f]{6})$/i.exec(String(c ?? ""));
  return m ? `#${m[1]}${Math.round(a * 255).toString(16).padStart(2, "0")}` : c;
}

// The sidebar's quiet greys, from the design chart: headings in #6e6469 (the
// theme's ansi8), counts a step fainter, hairlines between ash and smoke, and the
// machine cards a shade above the sidebar with a border between ash and seam.
export function tones(t) {
  return {
    heading: t.ansi8 ?? t.muted,
    count: mix(t.dim, t.chrome, 0.2),
    hairline: mix(t.hover, t.raised, 0.5),
    card: mix(t.chrome, t.hover, 0.5),
    cardLine: mix(t.hover, t.border, 0.5),
    online: t.ansi10 ?? t.done,
  };
}

// A section heading: "Spaces 4" in sentence case, normal weight, with a
// hairline running to the buttons at its right.
export function heading(t, title, count) {
  const c = tones(t);
  return h_flex().h(24).flex_none().pl(16).pr(10).gap(8).items_center().text_size(12.5).text_color(c.heading)
    .child(div().flex_none().child(title))
    .when(count !== undefined && count !== null && count !== "", el => el.child(div().flex_none().text_size(11.5).text_color(c.count).child(String(count))))
    .child(div().flex_1().h(1).bg(c.hairline));
}

// A 2 px alarm rule on the left edge of a row that needs the person; `inset`
// moves it out to the sidebar's edge. The rail still uses it.
export function needsRule(t, inset = 0) {
  return div().absolute().left(-inset).top(6).bottom(6).w(2).rounded(1).bg(t.blocked);
}
