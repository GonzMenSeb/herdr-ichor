// Ichor views stay ready for a while after they go out of sight, then let go.
// A view is out of sight when the window is hidden, when its panel is closed or shows another view,
// or when its pane sits in another tab. After KEEP_MS out of sight the view stops watching the repo
// and drops what it read; it reads again, fresh, the next time it shows.
//
// MIT, Copyright 2026 Sebastián Mendoza González

import { layout, panes, focused, window, checking } from "herdr";

export const KEEP_MS = 5 * 60 * 1000;
const CHECK_MS = 30 * 1000;

/** Where the mod sits in the layout tree: "shown", "hidden", or null when it isn't there. @param {any} node @param {string} mod @param {boolean} [hidden] @returns {"shown" | "hidden" | null} */
function place(node, mod, hidden = false) {
  if (!node || typeof node !== "object") return null;
  const off = hidden || node.hidden === true;
  if (node.content?.mod === mod) return off ? "hidden" : "shown";
  const kids = Array.isArray(node.children) ? node.children : [];
  const active = node.type === "stack" ? (kids.find((c) => c?.id === node.active) ?? kids[0]) : null;
  let found = null;
  for (const kid of kids) {
    const at = place(kid, mod, off || (active !== null && kid !== active));
    if (at === "shown") return "shown";
    found = found ?? at;
  }
  return found;
}

/** Whether a copy of this mod is in front of the person now. When it can't tell, it says yes. @param {string} mod */
export function inSight(mod) {
  if (window()?.visible === false) return false;
  const inLayout = place(layout(), mod);
  if (inLayout === "shown") return true;
  const own = panes().filter((p) => p.mod === mod);
  if (own.length) {
    const tab = focused()?.tab;
    if (own.some((p) => p.tab === tab)) return true;
    return false;
  }
  return inLayout !== "hidden";
}

// Counts how long the view has been out of sight and calls drop() once it has been KEEP_MS.
// start() again (from render, when in sight) to keep counting from now.
export class Keeper {
  /** @param {string} mod @param {() => void} drop */
  constructor(mod, drop) {
    this.mod = mod;
    this.drop = drop;
    this.seen = Date.now();
    /** @type {import("gpui-kit").Task | null} */
    this.timer = null;
  }

  /** @param {import("gpui-kit").Context | import("gpui-kit").AsyncContext} cx */
  start(cx) {
    this.seen = Date.now();
    if (this.timer || checking()) return;
    this.timer = cx.timer.every(CHECK_MS, () => {
      if (inSight(this.mod)) { this.seen = Date.now(); return; }
      if (Date.now() - this.seen < KEEP_MS) return;
      this.stop();
      this.drop();
    });
  }

  stop() {
    this.timer?.cancel();
    this.timer = null;
  }
}
