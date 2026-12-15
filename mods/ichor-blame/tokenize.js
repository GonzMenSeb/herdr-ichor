// ichor-blame: a small regex tokenizer for the code column.
// MIT, Copyright 2026 Sebastián Mendoza González.
//
// Not a parser: it finds comments, strings, numbers, keywords, calls,
// capitalised names, operators and punctuation for about a dozen language
// families, carrying block comments and multi-line strings from one line to
// the next. Lines are tokenized on demand, in order, so a 20k-line file costs
// only what has been scrolled to.

/** @typedef {"comment" | "string" | "number" | "keyword" | "boolean" | "constant" | "type" | "function" | "operator" | "punctuation" | "plain"} Kind */
/** @typedef {{ kind: Kind, text: string }} Token */
/** @typedef {{ end: string, kind: Kind } | null} Carry */

/** @param {string} words */
const set = (words) => new Set(words.split(/\s+/).filter(Boolean));

const C_LIKE_SHARED = "if else for while do switch case default break continue return goto try catch finally throw new delete";
const KEYWORDS = {
  js: set(`${C_LIKE_SHARED} var let const function class extends super this import export from as async await yield typeof instanceof in of void with static get set type interface enum implements private protected public readonly declare namespace keyof satisfies abstract`),
  c: set(`${C_LIKE_SHARED} auto char const double enum extern float int long register short signed sizeof static struct typedef union unsigned void volatile inline restrict bool class namespace template typename using public private protected virtual override final friend operator this nullptr constexpr noexcept explicit mutable include define ifdef ifndef endif pragma`),
  java: set(`${C_LIKE_SHARED} abstract assert boolean byte char class const double enum extends final float implements import instanceof int interface long native package private protected public short static strictfp super synchronized this throws transient void volatile var record sealed permits fun val object when is companion data open override lateinit internal suspend`),
  cs: set(`${C_LIKE_SHARED} abstract as base bool byte char checked class const decimal delegate double enum event explicit extern fixed float foreach implicit in int interface internal is lock long namespace object operator out override params private protected public readonly ref sbyte sealed short sizeof stackalloc static string struct this typeof uint ulong unchecked unsafe ushort using var virtual void volatile async await get set record`),
  go: set("break case chan const continue default defer else fallthrough for func go goto if import interface map package range return select struct switch type var"),
  rust: set("as async await break const continue crate dyn else enum extern fn for if impl in let loop match mod move mut pub ref return self Self static struct super trait type unsafe use where while macro_rules"),
  swift: set(`${C_LIKE_SHARED} associatedtype class deinit enum extension fileprivate func import init inout internal let open operator private protocol public rethrows static struct subscript typealias var guard in is as some any where self Self async await`),
  py: set("and as assert async await break class continue def del elif else except finally for from global if import in is lambda nonlocal not or pass raise return try while with yield match case self cls"),
  rb: set("alias and begin break case class def defined do else elsif end ensure for if in module next not or redo rescue retry return self super then undef unless until when while yield require require_relative attr_accessor attr_reader private public protected defmodule defp fn"),
  sh: set("if then else elif fi case esac for while until do done in function select time return exit export local readonly declare unset source alias echo set shift trap eval exec cd test"),
  lua: set("and break do else elseif end for function goto if in local not or repeat return then until while"),
  sql: set("select from where and or not insert into values update set delete create table index view drop alter add column primary key foreign references join inner left right outer full on group by order having limit offset as distinct union all case when then else end is in like between exists returning with"),
  hs: set("case class data default deriving do else foreign if import in infix infixl infixr instance let module newtype of then type where qualified as hiding"),
  php: set(`${C_LIKE_SHARED} abstract and array as class clone const declare echo enddeclare endfor endforeach endif endswitch endwhile extends final fn foreach function global implements include include_once instanceof insteadof interface isset list namespace or print private protected public require require_once static trait unset use var xor yield match`),
  css: set("important media import supports keyframes font-face from to and not only"),
  yaml: set(""),
  json: set(""),
  markup: set(""),
};

const BOOLEANS = set("true false null nil None True False undefined NULL nullptr NaN Infinity");

/**
 * Language families: comment markers, string quotes, keyword set.
 * @typedef {{ line: string[], block?: [string, string][], strings: string[], multi?: string[], keywords: Set<string>, caseInsensitive?: boolean, markup?: boolean, dollarVars?: boolean, hashColor?: boolean }} Family
 */
/** @type {Record<string, Family>} */
const FAMILIES = {
  js: { line: ["//"], block: [["/*", "*/"]], strings: ['"', "'"], multi: ["`"], keywords: KEYWORDS.js },
  c: { line: ["//"], block: [["/*", "*/"]], strings: ['"', "'"], keywords: KEYWORDS.c },
  java: { line: ["//"], block: [["/*", "*/"]], strings: ['"', "'"], multi: ['"""'], keywords: KEYWORDS.java },
  cs: { line: ["//"], block: [["/*", "*/"]], strings: ['"', "'"], keywords: KEYWORDS.cs },
  go: { line: ["//"], block: [["/*", "*/"]], strings: ['"', "'"], multi: ["`"], keywords: KEYWORDS.go },
  rust: { line: ["//"], block: [["/*", "*/"]], strings: ['"'], keywords: KEYWORDS.rust },
  swift: { line: ["//"], block: [["/*", "*/"]], strings: ['"'], multi: ['"""'], keywords: KEYWORDS.swift },
  php: { line: ["//", "#"], block: [["/*", "*/"]], strings: ['"', "'"], keywords: KEYWORDS.php, dollarVars: true },
  py: { line: ["#"], strings: ['"', "'"], multi: ['"""', "'''"], keywords: KEYWORDS.py },
  rb: { line: ["#"], block: [["=begin", "=end"]], strings: ['"', "'"], keywords: KEYWORDS.rb },
  sh: { line: ["#"], strings: ['"', "'"], keywords: KEYWORDS.sh, dollarVars: true },
  yaml: { line: ["#"], strings: ['"', "'"], keywords: KEYWORDS.yaml },
  lua: { line: ["--"], block: [["--[[", "]]"]], strings: ['"', "'"], keywords: KEYWORDS.lua },
  sql: { line: ["--"], block: [["/*", "*/"]], strings: ["'", '"'], keywords: KEYWORDS.sql, caseInsensitive: true },
  hs: { line: ["--"], block: [["{-", "-}"]], strings: ['"'], keywords: KEYWORDS.hs },
  css: { line: [], block: [["/*", "*/"]], strings: ['"', "'"], keywords: KEYWORDS.css, hashColor: true },
  json: { line: ["//"], block: [["/*", "*/"]], strings: ['"'], keywords: KEYWORDS.json },
  markup: { line: [], block: [["<!--", "-->"]], strings: ['"', "'"], keywords: KEYWORDS.markup, markup: true },
  text: { line: [], strings: [], keywords: set("") },
};

const BY_EXT = {
  js: "js", mjs: "js", cjs: "js", jsx: "js", ts: "js", mts: "js", cts: "js", tsx: "js", graphql: "js",
  c: "c", h: "c", cc: "c", cpp: "c", cxx: "c", hpp: "c", hh: "c", m: "c", mm: "c", proto: "c", zig: "c",
  java: "java", kt: "java", kts: "java", scala: "java", groovy: "java", gradle: "java", dart: "java",
  cs: "cs", go: "go", rs: "rust", swift: "swift", php: "php",
  py: "py", pyi: "py", rb: "rb", ex: "rb", exs: "rb", pl: "sh", pm: "sh", r: "py",
  sh: "sh", bash: "sh", zsh: "sh", fish: "sh", ksh: "sh", ps1: "sh", nix: "sh", mk: "sh", conf: "sh",
  yaml: "yaml", yml: "yaml", toml: "yaml", ini: "yaml", cfg: "yaml",
  lua: "lua", sql: "sql", hs: "hs", elm: "hs",
  css: "css", scss: "css", sass: "css", less: "css",
  json: "json", jsonc: "json", json5: "json", jsonl: "json",
  html: "markup", htm: "markup", xhtml: "markup", xml: "markup", svg: "markup", vue: "markup", svelte: "markup", astro: "markup", plist: "markup", md: "markup", markdown: "markup", mdx: "markup",
};
const BY_NAME = { makefile: "sh", gnumakefile: "sh", dockerfile: "sh", containerfile: "sh", justfile: "sh", ".bashrc": "sh", ".zshrc": "sh", ".profile": "sh", ".gitignore": "sh", ".env": "sh", gemfile: "rb", rakefile: "rb", "cargo.lock": "yaml" };

/** @param {string} path @returns {string} family name */
export function familyFor(path) {
  const name = (path.split(/[\\/]/).pop() ?? "").toLowerCase();
  const byName = BY_NAME[/** @type {keyof typeof BY_NAME} */ (name)];
  if (byName) return byName;
  if (name.startsWith("dockerfile") || name.startsWith(".env")) return "sh";
  const dot = name.lastIndexOf(".");
  return BY_EXT[/** @type {keyof typeof BY_EXT} */ (dot > 0 ? name.slice(dot + 1) : "")] ?? "text";
}

/** @type {WeakMap<Family, Set<string>>} */
const STARTS = new WeakMap();
/** First characters that can open a comment or a string in this family. @param {Family} f */
function startsOf(f) {
  let found = STARTS.get(f);
  if (!found) {
    found = new Set([...f.line, ...(f.block ?? []).map(([open]) => open), ...(f.multi ?? []), ...f.strings].map((m) => m[0]));
    STARTS.set(f, found);
  }
  return found;
}

const IDENT = /[A-Za-z_][\w$]*/y;
const NUMBER = /(?:0[xX][\da-fA-F_]+|0[bB][01_]+|0[oO][0-7_]+|(?:\d[\d_]*)?\.?\d[\d_]*(?:[eE][+-]?\d+)?)[a-zA-Z%]*/y;
const OPERATOR = /[+\-*/%=&|^!<>?:~@]+/y;
const PUNCT = /[()[\]{},.;]/y;
const SPACE = /\s+/y;

/**
 * @param {RegExp} re sticky
 * @param {string} s
 * @param {number} i
 */
function at(re, s, i) {
  re.lastIndex = i;
  const m = re.exec(s);
  return m ? m[0] : "";
}

/**
 * One line. Returns its tokens and what carries into the next line.
 * @param {Family} f
 * @param {string} s
 * @param {Carry} carry
 * @returns {{ tokens: Token[], carry: Carry }}
 */
export function tokenizeLine(f, s, carry) {
  /** @type {Token[]} */
  const out = [];
  /** @param {Kind} kind @param {string} text */
  const push = (kind, text) => {
    if (!text) return;
    const last = out[out.length - 1];
    // Whitespace takes any colour, so it joins its neighbour: fewer elements per row.
    if (last && (last.kind === kind || /^\s+$/.test(text))) last.text += text;
    else out.push({ kind, text });
  };
  let i = 0;
  if (carry) {
    const end = s.indexOf(carry.end);
    if (end < 0) { push(carry.kind, s); return { tokens: out, carry }; }
    push(carry.kind, s.slice(0, end + carry.end.length));
    i = end + carry.end.length;
  }
  let prevIdent = "";
  const starts = startsOf(f);
  while (i < s.length) {
    const ch = s[i];
    const special = starts.has(ch);
    // Comments
    const line = special && f.line.find((m) => s.startsWith(m, i) && !(m === "#" && f.hashColor));
    if (line && !(f === FAMILIES.sh && line === "#" && i > 0 && !/\s/.test(s[i - 1]))) { push("comment", s.slice(i)); break; }
    const block = special && f.block?.find(([open]) => s.startsWith(open, i));
    if (block) {
      const end = s.indexOf(block[1], i + block[0].length);
      if (end < 0) { push("comment", s.slice(i)); return { tokens: out, carry: { end: block[1], kind: "comment" } }; }
      push("comment", s.slice(i, end + block[1].length));
      i = end + block[1].length;
      continue;
    }
    // Multi-line strings first (""" before ")
    const multi = special && f.multi?.find((q) => s.startsWith(q, i));
    if (multi) {
      let j = i + multi.length;
      for (; j < s.length; j++) {
        if (s[j] === "\\") { j++; continue; }
        if (s.startsWith(multi, j)) break;
      }
      if (j >= s.length) { push("string", s.slice(i)); return { tokens: out, carry: { end: multi, kind: "string" } }; }
      push("string", s.slice(i, j + multi.length));
      i = j + multi.length;
      continue;
    }
    if (special && f.strings.includes(ch) && !(ch === "'" && f === FAMILIES.rust)) {
      let j = i + 1;
      for (; j < s.length; j++) {
        if (s[j] === "\\") { j++; continue; }
        if (s[j] === ch) break;
      }
      push("string", s.slice(i, j + 1));
      i = j + 1;
      continue;
    }
    if (f.markup && ch === "<") {
      const tag = /<\/?[A-Za-z][\w:.-]*/y;
      const t = at(tag, s, i);
      if (t) { push("punctuation", t.startsWith("</") ? "</" : "<"); push("keyword", t.replace(/^<\/?/, "")); i += t.length; continue; }
    }
    if (f.hashColor && ch === "#") {
      const hex = at(/#[\da-fA-F]{3,8}\b/y, s, i);
      if (hex) { push("number", hex); i += hex.length; continue; }
    }
    if (f.dollarVars && ch === "$") {
      const v = at(/\$(?:\{[^}]*\}|[\w@#?*!$-]+)/y, s, i);
      if (v) { push("constant", v); i += v.length; continue; }
    }
    if (/\d/.test(ch) || (ch === "." && /\d/.test(s[i + 1] ?? ""))) {
      const n = at(NUMBER, s, i);
      if (n) { push("number", n); i += n.length; continue; }
    }
    if (/[A-Za-z_]/.test(ch)) {
      const word = at(IDENT, s, i);
      const key = f.caseInsensitive ? word.toLowerCase() : word;
      /** @type {Kind} */
      let kind = "plain";
      if (f.markup) kind = "plain";
      else if (f.keywords.has(key)) kind = "keyword";
      else if (BOOLEANS.has(word)) kind = "boolean";
      else if (/^\s*\(/.test(s.slice(i + word.length, i + word.length + 8)) && prevIdent !== "new") kind = "function";
      else if (/^[A-Z][A-Z0-9_]{2,}$/.test(word)) kind = "constant";
      else if (/^[A-Z]/.test(word) && f !== FAMILIES.sql) kind = "type";
      else if (f === FAMILIES.css && s[i + word.length] === ":") kind = "plain";
      push(kind, word);
      prevIdent = word;
      i += word.length;
      continue;
    }
    const space = at(SPACE, s, i);
    if (space) { push("plain", space); i += space.length; continue; }
    const op = at(OPERATOR, s, i);
    if (op) { push("operator", op); i += op.length; prevIdent = ""; continue; }
    const p = at(PUNCT, s, i);
    if (p) { push("punctuation", p); i += 1; prevIdent = ""; continue; }
    push("plain", ch);
    i++;
  }
  return { tokens: out, carry: null };
}

/** Tokenizes a file's lines lazily, in order, keeping what each line inherits. */
export class Highlighter {
  /** @param {string} path @param {string[]} lines */
  constructor(path, lines) {
    this.family = FAMILIES[familyFor(path)] ?? FAMILIES.text;
    this.lines = lines;
    /** @type {Carry[]} what line i starts inside of */
    this.carries = [null];
    /** @type {Map<number, Token[]>} */
    this.cache = new Map();
  }

  /** True once every line's carry is known. */
  get done() {
    return this.carries.length > this.lines.length;
  }

  /** Works out the carries of up to `count` more lines; call from a background task. @param {number} count */
  advance(count) {
    const stop = Math.min(this.lines.length, this.carries.length - 1 + count);
    while (this.carries.length - 1 < stop) {
      const k = this.carries.length - 1;
      const { tokens, carry } = tokenizeLine(this.family, this.lines[k] ?? "", this.carries[k]);
      if (this.cache.size < 4000) this.cache.set(k, tokens);
      this.carries.push(carry);
    }
    return this.done;
  }

  /** @param {number} index @returns {Token[]} */
  tokens(index) {
    const hit = this.cache.get(index);
    if (hit) return hit;
    // A far jump (the end of a long file) shouldn't stall a frame: draw the line
    // as if nothing carried into it until the background pass gets there.
    if (index - (this.carries.length - 1) > 1500) return tokenizeLine(this.family, this.lines[index] ?? "", null).tokens;
    this.advance(index + 1 - (this.carries.length - 1));
    const { tokens } = tokenizeLine(this.family, this.lines[index] ?? "", this.carries[index]);
    if (this.cache.size > 4000) this.cache.clear();
    this.cache.set(index, tokens);
    return tokens;
  }
}
