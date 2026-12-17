// Path helpers for link.js, kept free of Herdr calls so they can be tested alone.
// MIT, Copyright 2026 Sebastián Mendoza González.

/** Files the system opens better than a code view: pictures, documents, media, archives. */
const SYSTEM = /\.(png|jpe?g|gif|webp|bmp|ico|tiff?|avif|heic|pdf|docx?|xlsx?|pptx?|odt|ods|odp|mp3|wav|flac|ogg|m4a|mp4|mov|mkv|webm|avi|zip|tar|gz|tgz|bz2|xz|7z|rar|dmg|iso|deb|rpm|appimage|exe)$/i;

/** Whether a Ctrl-clicked file should go to the system opener instead. @param {string} path */
export const forSystem = (path) => SYSTEM.test(path);

/**
 * The path a remote terminal's link names, without the `:line[:col]`, `:start-end`
 * or `#Lstart[-end]` after it and without a final period, as Herdr reads it locally.
 * @param {string} raw
 */
export function bare(raw) {
  let s = raw.endsWith(".") ? raw.slice(0, -1) : raw;
  const hash = s.match(/^(.*)#L\d+(?:-L?\d+)?$/);
  if (hash) return hash[1];
  const range = s.match(/^(.*):\d+-L?\d+$/);
  if (range) return range[1];
  for (let i = 0; i < 2; i++) {
    const m = s.match(/^(.*):\d+$/);
    if (!m) break;
    s = m[1];
  }
  return s;
}

/**
 * An absolute POSIX path for a remote link: `~/` and `$HOME/` use `home`,
 * a relative path joins the terminal's folder. Null when it can't be placed.
 * @param {string} raw @param {string | null} cwd @param {string | null} home
 */
export function remotePath(raw, cwd, home) {
  const path = bare(raw);
  if (!path) return null;
  if (path.startsWith("~/") || path.startsWith("$HOME/")) return home ? join(home, path.slice(path.indexOf("/") + 1)) : null;
  if (path.startsWith("$")) return null;
  if (path.startsWith("/")) return normalize(path);
  return cwd ? join(cwd, path) : null;
}

/** @param {string} base @param {string} rest */
function join(base, rest) { return normalize(`${base.replace(/\/+$/, "")}/${rest}`); }

/** Folds `.` and `..` segments and doubled slashes. @param {string} path */
function normalize(path) {
  const out = [];
  for (const part of path.split("/")) {
    if (!part || part === ".") continue;
    if (part === "..") out.pop(); else out.push(part);
  }
  return `/${out.join("/")}`;
}
