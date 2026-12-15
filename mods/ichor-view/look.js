// Ichor look helpers shared by ichor-view and ichor-blame (each mod keeps its own copy).
// MIT, Copyright 2026 Sebastián Mendoza González.
//
// Every colour comes from theme() so another Herdr theme still reads well.
// Ichor names map onto Herdr tokens as themes/ichor.json sets them:
// bone = foreground, fog = muted, mute = dim, ivory = accent, seam = border,
// crypt = chrome, void = background, ash = hover, smoke = selected,
// and the syntax supports on the ANSI slots (plum 5, dusk 4, lichen 2, copper 3, teal 6).
import { theme, settings, fonts } from "herdr";

/** @typedef {`#${string}`} Color */

/** @returns {Record<string, Color>} */
export function palette() {
  const t = /** @type {Record<string, Color>} */ (theme());
  return {
    ...t,
    bone: t.foreground, fog: t.muted, mute: t.dim, ivory: t.accent, seam: t.border,
    crypt: t.chrome, abyss: t.canvas, void: t.background, ash: t.hover, smoke: t.selected, clot: t.selection,
    plum: t.ansi5, dusk: t.ansi4, lichen: t.ansi2, copper: t.ansi3, teal: t.ansi6, red: t.ansi1,
  };
}

/**
 * Ichor nvim syntax mapping, in the editor's semantic names.
 * comment mute, keyword plum, function dusk, string lichen, number/boolean copper,
 * constant/type ivory, operator fog, punctuation mute, variable bone, escape copper.
 * (Herdr's editor has no italic for comments; `property` is passed for completeness, its
 * built-in grammar names member access `variable`.)
 * @param {Record<string, Color>} p
 * @returns {Record<string, Color>}
 */
export function syntaxColors(p) {
  return {
    comment: p.mute, keyword: p.plum, function: p.dusk, string: p.lichen,
    number: p.copper, boolean: p.copper, constant: p.ivory, type: p.ivory,
    operator: p.fog, punctuation: p.mute, variable: p.bone, property: p.fog, "string.escape": p.copper,
    heading: p.ivory, strong: p.ivory, emphasis: p.bone, code: p.lichen, quote: p.mute, list: p.plum, link: p.dusk,
  };
}

const PREFERRED = ["MonaspiceNe Nerd Font", "MonaspiceNe NF", "MonaspiceNe Nerd Font Mono", "Monaspace Neon", "Monaspace Neon Var"];

/** The code font: Monaspace Neon when installed, else the person's terminal font. Call from init. */
export function pickCodeFont() {
  /** @type {string[]} */
  let installed = [];
  try { installed = fonts() ?? []; } catch { installed = []; }
  const found = PREFERRED.find((name) => installed.includes(name));
  const s = settings();
  return {
    family: found ?? /** @type {string} */ (s.font_family) ?? "monospace",
    size: Math.max(10, Math.min(18, Number(s.font_size) || 13)),
  };
}

/**
 * #rrggbb with an alpha byte (0..1). Leaves other colour forms alone.
 * @param {Color} color
 * @param {number} a
 * @returns {Color}
 */
export function alpha(color, a) {
  if (!/^#[0-9a-f]{6}$/i.test(color ?? "")) return color;
  return /** @type {Color} */ (color + Math.round(Math.max(0, Math.min(1, a)) * 255).toString(16).padStart(2, "0"));
}

/**
 * Blend two #rrggbb colours; w = 0 gives a, 1 gives b.
 * @param {Color} a
 * @param {Color} b
 * @param {number} w
 * @returns {Color}
 */
export function mix(a, b, w) {
  const rgb = (/** @type {string} */ c) => /^#[0-9a-f]{6}/i.test(c ?? "") ? [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)) : null;
  const x = rgb(a), y = rgb(b);
  if (!x || !y) return w < 0.5 ? a : b;
  return /** @type {Color} */ ("#" + x.map((v, i) => Math.round(v + (y[i] - v) * w).toString(16).padStart(2, "0")).join(""));
}

/** @param {number} bytes */
export function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

/** @param {number} n */
export function formatCount(n) {
  return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

/** @param {string} path */
export const dirname = (path) => {
  const i = path.replace(/[\\/]+$/, "").search(/[\\/][^\\/]*$/);
  return i <= 0 ? (path.startsWith("/") ? "/" : ".") : path.slice(0, i);
};

/** @param {string} path */
export const basename = (path) => path.replace(/[\\/]+$/, "").split(/[\\/]/).pop() ?? path;

/**
 * The folder for a header: "~/src/app/lib" for local paths under home.
 * @param {string} dir
 * @param {string | null} home
 */
export function prettyDir(dir, home) {
  if (home && (dir === home || dir.startsWith(home + "/"))) return "~" + dir.slice(home.length);
  return dir;
}
