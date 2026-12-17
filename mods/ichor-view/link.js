// Ctrl-click (Cmd-click on macOS) a file path in any terminal, an agent's included,
// and it opens read-only in an ichor-view pane beside that terminal.
// MIT, Copyright 2026 Sebastián Mendoza González.
//
// Herdr finds the path and hands it here (mod.json `link_handlers`). A local path
// arrives resolved and checked; a path printed on an SSH machine arrives raw, so it's
// placed against the terminal's folder and checked there. Pictures, documents, media
// and archives, folders, and anything that isn't a readable file go back to Herdr,
// which opens them with the system as before.
//
// One view per tab: a second click replaces the view the first one opened.
import { run, panes, exec, setShared, shared } from "herdr";
import { forSystem, remotePath } from "./linkpath.js";

const KEY = "ichor-view.links";

/** @param {string} path @param {string | null} on @returns {Promise<boolean>} */
async function isFile(path, on) {
  try {
    const r = await exec("sh", ["-c", 'test -f "$1" && test -r "$1"', "ichor-view", path], { on, timeout: 8000 });
    return r.code === 0;
  } catch { return false; }
}

/** @param {string | null} on @returns {Promise<string | null>} */
async function remoteHome(on) {
  try {
    const r = await exec("sh", ["-c", 'printf %s "$HOME"'], { on, timeout: 8000 });
    return r.code === 0 && r.stdout.startsWith("/") ? r.stdout : null;
  } catch { return null; }
}

/** @type {import("herdr").HandleLink} */
export async function handleLink({ link, source }) {
  if (link.kind !== "file") return "pass";
  const machine = source.machine || null;
  let file = link.path;
  if (!file && machine) {
    const raw = link.raw;
    const home = /^(~|\$HOME)\//.test(raw) ? await remoteHome(machine) : null;
    file = remotePath(raw, source.cwd, home);
  }
  if (!file || forSystem(file) || !(await isFile(file, machine))) return "pass";

  const props = { file, machine, line: link.line ?? null };
  const all = panes();
  const tab = source.tab ?? all.find((p) => p.pane === source.pane)?.tab ?? null;
  /** @type {Record<string, string>} */
  const opened = { ...(/** @type {any} */ (shared(KEY)) ?? {}) };
  const earlier = tab ? opened[tab] : null;
  if (earlier && all.some((p) => p.pane === earlier && p.mod === "ichor-view")) run("pane.close", { pane: earlier });

  const before = new Set(panes().map((p) => p.pane));
  const at = source.pane && panes().some((p) => p.pane === source.pane) ? { pane: source.pane } : {};
  run("pane.split", { direction: "right", ...at, mod: "ichor-view", props });
  const made = panes().find((p) => !before.has(p.pane) && p.mod === "ichor-view");
  if (tab && made) setShared(KEY, { ...opened, [tab]: made.pane });
  return "handled";
}
