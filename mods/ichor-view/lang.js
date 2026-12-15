// ichor-view: language detection from a file name.
// MIT, Copyright 2026 Sebastián Mendoza González.
//
// Herdr's editor highlights with syntect's default grammar set and finds a
// grammar by token or extension ("js", "rs", "py", "sh", "yaml", ...).
// TypeScript, TOML, Vue and a few others have no grammar there, so they borrow
// the nearest one (the same choice Herdr's own Files mod makes).

/** @typedef {{ token: string, label: string }} Language */

/** extension -> [editor token, label] */
const BY_EXT = {
  js: ["js", "JavaScript"], mjs: ["js", "JavaScript"], cjs: ["js", "JavaScript"], jsx: ["js", "JSX"],
  ts: ["js", "TypeScript"], mts: ["js", "TypeScript"], cts: ["js", "TypeScript"], tsx: ["js", "TSX"],
  json: ["json", "JSON"], jsonc: ["json", "JSON"], json5: ["json", "JSON5"], jsonl: ["json", "JSON Lines"],
  rs: ["rs", "Rust"], py: ["py", "Python"], pyi: ["py", "Python"], go: ["go", "Go"],
  c: ["c", "C"], h: ["c", "C"], cc: ["cpp", "C++"], cpp: ["cpp", "C++"], cxx: ["cpp", "C++"], hpp: ["cpp", "C++"], hh: ["cpp", "C++"],
  m: ["m", "Objective-C"], mm: ["mm", "Objective-C++"], cs: ["cs", "C#"], java: ["java", "Java"],
  kt: ["java", "Kotlin"], kts: ["java", "Kotlin"], scala: ["scala", "Scala"], groovy: ["groovy", "Groovy"], gradle: ["groovy", "Gradle"],
  swift: ["swift", "Swift"], rb: ["rb", "Ruby"], php: ["php", "PHP"], pl: ["pl", "Perl"], pm: ["pl", "Perl"],
  lua: ["lua", "Lua"], hs: ["hs", "Haskell"], ml: ["ml", "OCaml"], mli: ["ml", "OCaml"], erl: ["erl", "Erlang"], ex: ["rb", "Elixir"], exs: ["rb", "Elixir"],
  clj: ["clj", "Clojure"], lisp: ["lisp", "Lisp"], el: ["lisp", "Emacs Lisp"], r: ["r", "R"], d: ["d", "D"], tcl: ["tcl", "Tcl"],
  sh: ["sh", "Shell"], bash: ["sh", "Bash"], zsh: ["sh", "Zsh"], fish: ["sh", "Fish"], ksh: ["sh", "Shell"],
  ps1: ["sh", "PowerShell"], bat: ["bat", "Batch"], cmd: ["bat", "Batch"],
  html: ["html", "HTML"], htm: ["html", "HTML"], xhtml: ["html", "HTML"], vue: ["html", "Vue"], svelte: ["html", "Svelte"], astro: ["html", "Astro"],
  css: ["css", "CSS"], scss: ["css", "SCSS"], sass: ["css", "Sass"], less: ["css", "Less"],
  xml: ["xml", "XML"], svg: ["xml", "SVG"], plist: ["xml", "Plist"], xsl: ["xml", "XSL"],
  md: ["md", "Markdown"], markdown: ["md", "Markdown"], mdx: ["md", "MDX"], rst: ["rst", "reST"], tex: ["tex", "LaTeX"],
  yaml: ["yaml", "YAML"], yml: ["yaml", "YAML"], toml: ["yaml", "TOML"], ini: ["yaml", "INI"], cfg: ["yaml", "Config"], conf: ["sh", "Config"],
  sql: ["sql", "SQL"], diff: ["diff", "Diff"], patch: ["diff", "Patch"], mk: ["mk", "Makefile"],
  dot: ["dot", "Graphviz"], gv: ["dot", "Graphviz"], txt: ["txt", "Text"], log: ["txt", "Log"], csv: ["txt", "CSV"], tsv: ["txt", "TSV"],
  nix: ["sh", "Nix"], zig: ["rs", "Zig"], dart: ["java", "Dart"], proto: ["c", "Protobuf"], graphql: ["js", "GraphQL"],
};

/** whole file names (lower case) -> [editor token, label] */
const BY_NAME = {
  makefile: ["mk", "Makefile"], gnumakefile: ["mk", "Makefile"], dockerfile: ["sh", "Dockerfile"], containerfile: ["sh", "Containerfile"],
  justfile: ["sh", "Justfile"], ".bashrc": ["sh", "Bash"], ".bash_profile": ["sh", "Bash"], ".zshrc": ["sh", "Zsh"], ".profile": ["sh", "Shell"],
  ".gitconfig": ["yaml", "Git config"], ".gitignore": ["sh", "Gitignore"], ".gitattributes": ["sh", "Git"], ".editorconfig": ["yaml", "EditorConfig"],
  ".env": ["sh", "Env"], gemfile: ["rb", "Ruby"], rakefile: ["rb", "Ruby"], "cargo.lock": ["yaml", "TOML"], "go.mod": ["go", "Go module"],
  license: ["txt", "Licence"], "license.md": ["md", "Markdown"], copying: ["txt", "Licence"], readme: ["txt", "Text"], notice: ["txt", "Text"],
};

/**
 * @param {string} path
 * @returns {Language}
 */
export function detectLanguage(path) {
  const name = path.split(/[\\/]/).pop() ?? "";
  const lower = name.toLowerCase();
  const named = BY_NAME[/** @type {keyof typeof BY_NAME} */ (lower)];
  if (named) return { token: named[0], label: named[1] };
  if (lower.startsWith("dockerfile")) return { token: "sh", label: "Dockerfile" };
  if (lower.startsWith(".env")) return { token: "sh", label: "Env" };
  const dot = lower.lastIndexOf(".");
  const ext = dot > 0 ? lower.slice(dot + 1) : "";
  const known = BY_EXT[/** @type {keyof typeof BY_EXT} */ (ext)];
  if (known) return { token: known[0], label: known[1] };
  return { token: ext || "txt", label: ext ? ext.toUpperCase() : "Text" };
}
