import "./prismManual";
import Prism from "prismjs/components/prism-core";
// The grammars, in the order they need each other. Static imports, so the
// bundle carries them and nothing loads at run time.
import "prismjs/components/prism-markup";
import "prismjs/components/prism-css";
import "prismjs/components/prism-clike";
import "prismjs/components/prism-javascript";
import "prismjs/components/prism-typescript";
import "prismjs/components/prism-jsx";
import "prismjs/components/prism-tsx";
import "prismjs/components/prism-go";
import "prismjs/components/prism-python";
import "prismjs/components/prism-rust";
import "prismjs/components/prism-json";
import "prismjs/components/prism-yaml";
import "prismjs/components/prism-toml";
import "prismjs/components/prism-bash";
import "prismjs/components/prism-markdown";
import "prismjs/components/prism-sql";
import "prismjs/components/prism-diff";
import "prismjs/components/prism-docker";
import "prismjs/components/prism-java";
import "prismjs/components/prism-c";
import "prismjs/components/prism-cpp";
import "prismjs/components/prism-ruby";
import "prismjs/components/prism-swift";
import "prismjs/components/prism-kotlin";
import type { Token, TokenStream } from "prismjs";
import type { DiffRow } from "./diffRows";
import type { Span } from "./wordDiff";

// Syntax colours as tokens, never markup: Prism splits the text into a
// token stream, and each piece becomes a span with a class (Syntax.tsx).

// A piece of a line: its text, its colour class (syn-*, or "" for none)
// and whether it is a changed word.
export interface Seg {
  text: string;
  cls: string;
  mark: boolean;
}

// The languages Deck colours, by Prism's name, with the name a file header
// shows.
const NAMES: Record<string, string> = {
  typescript: "TypeScript",
  tsx: "TSX",
  javascript: "JavaScript",
  jsx: "JSX",
  go: "Go",
  python: "Python",
  rust: "Rust",
  json: "JSON",
  yaml: "YAML",
  toml: "TOML",
  css: "CSS",
  html: "HTML",
  xml: "XML",
  bash: "Shell",
  markdown: "Markdown",
  sql: "SQL",
  diff: "Diff",
  docker: "Dockerfile",
  java: "Java",
  c: "C",
  cpp: "C++",
  ruby: "Ruby",
  swift: "Swift",
  kotlin: "Kotlin",
};

const BY_EXT: Record<string, string> = {
  ts: "typescript",
  mts: "typescript",
  cts: "typescript",
  tsx: "tsx",
  js: "javascript",
  mjs: "javascript",
  cjs: "javascript",
  jsx: "jsx",
  go: "go",
  py: "python",
  pyi: "python",
  rs: "rust",
  json: "json",
  jsonc: "json",
  yaml: "yaml",
  yml: "yaml",
  toml: "toml",
  css: "css",
  html: "html",
  htm: "html",
  vue: "html",
  svelte: "html",
  xml: "xml",
  svg: "xml",
  plist: "xml",
  sh: "bash",
  bash: "bash",
  zsh: "bash",
  md: "markdown",
  markdown: "markdown",
  sql: "sql",
  diff: "diff",
  patch: "diff",
  dockerfile: "docker",
  java: "java",
  c: "c",
  h: "c",
  cc: "cpp",
  cpp: "cpp",
  cxx: "cpp",
  hpp: "cpp",
  hh: "cpp",
  hxx: "cpp",
  rb: "ruby",
  swift: "swift",
  kt: "kotlin",
  kts: "kotlin",
};

const BY_NAME: Record<string, string> = {
  dockerfile: "docker",
  containerfile: "docker",
  gemfile: "ruby",
  rakefile: "ruby",
  ".bashrc": "bash",
  ".zshrc": "bash",
  ".profile": "bash",
};

// The language of a file, from its name. Null for one Deck does not colour.
export function langOf(path: string): string | null {
  const base = (path.split(/[\\/]/).pop() ?? "").toLowerCase();
  const named = BY_NAME[base];
  if (named !== undefined) return named;
  if (base.startsWith("dockerfile.")) return "docker";
  const dot = base.lastIndexOf(".");
  if (dot <= 0) return null;
  return BY_EXT[base.slice(dot + 1)] ?? null;
}

const FENCE: Record<string, string> = {
  ...BY_EXT,
  typescript: "typescript",
  javascript: "javascript",
  golang: "go",
  python: "python",
  rust: "rust",
  shell: "bash",
  console: "bash",
  docker: "docker",
  "c++": "cpp",
  ruby: "ruby",
  kotlin: "kotlin",
  markup: "html",
};

// The language a fenced code block names after its ```.
export function langOfFence(info: string): string | null {
  const direct = FENCE[info];
  if (direct !== undefined) return direct;
  const word = info.trim().split(/\s+/)[0]?.toLowerCase() ?? "";
  return FENCE[word] ?? null;
}

export function langName(lang: string): string {
  return NAMES[lang] ?? lang;
}

// Prism's token types and aliases, by the colour class they take. Null
// starts over, so the code inside a string's ${…} is not a string.
const CLASS: Record<string, string | null> = {
  keyword: "keyword",
  atrule: "keyword",
  rule: "keyword",
  important: "keyword",
  directive: "keyword",
  macro: "keyword",
  title: "keyword",
  "control-flow": "keyword",
  module: "keyword",
  string: "string",
  char: "string",
  "template-string": "string",
  "triple-quoted-string": "string",
  "attr-value": "string",
  regex: "string",
  url: "string",
  inserted: "string",
  comment: "comment",
  prolog: "comment",
  doctype: "comment",
  cdata: "comment",
  shebang: "comment",
  number: "number",
  boolean: "number",
  constant: "number",
  null: "number",
  nil: "number",
  symbol: "number",
  datetime: "number",
  function: "function",
  "function-definition": "function",
  "function-name": "function",
  method: "function",
  decorator: "function",
  "class-name": "type",
  builtin: "type",
  namespace: "type",
  lifetime: "type",
  "type-definition": "type",
  punctuation: "punct",
  "interpolation-punctuation": "punct",
  variable: "variable",
  parameter: "variable",
  property: "attr",
  "attr-name": "attr",
  attribute: "attr",
  annotation: "attr",
  key: "attr",
  tag: "tag",
  selector: "tag",
  deleted: "tag",
  operator: "operator",
  entity: "operator",
  interpolation: null,
  "string-interpolation": null,
};

function classOf(t: Token, parent: string): string {
  const names = [t.type, ...(Array.isArray(t.alias) ? t.alias : t.alias === undefined ? [] : [t.alias])];
  for (const n of names) {
    const c = CLASS[n];
    if (c === null) return "";
    if (c !== undefined) return `syn-${c}`;
  }
  return parent;
}

function pushSegText(text: string, cls: string, lines: Seg[][]): void {
  if (text === "") return;
  let nl = text.indexOf("\n");
  if (nl < 0) {
    lines[lines.length - 1]!.push({ text, cls, mark: false });
    return;
  }
  let start = 0;
  while (nl >= 0) {
    if (nl > start) lines[lines.length - 1]!.push({ text: text.slice(start, nl), cls, mark: false });
    lines.push([]);
    start = nl + 1;
    nl = text.indexOf("\n", start);
  }
  if (start < text.length) lines[lines.length - 1]!.push({ text: text.slice(start), cls, mark: false });
}

function flattenLines(stream: TokenStream, cls: string, lines: Seg[][]): number {
  if (typeof stream === "string") {
    pushSegText(stream, cls, lines);
    return stream.length;
  }
  if (Array.isArray(stream)) {
    let n = 0;
    for (const s of stream) n += flattenLines(s, cls, lines);
    return n;
  }
  flattenLines(stream.content, classOf(stream, cls), lines);
  return stream.length;
}

// Past these a file or a line goes plain: colour is not worth the time.
export const MAX_ROWS = 5000;
export const MAX_LINE = 1000;

// The text's lines as coloured pieces. The whole text is tokenized at once
// and split at newlines, so a line inside a block comment or a template
// string still reads as one. Null for a language Deck does not colour.
export function tokenLines(text: string, lang: string | null): Seg[][] | null {
  const grammar = lang === null ? undefined : Prism.languages[lang];
  if (grammar === undefined) return null;
  const lines: Seg[][] = [[]];
  flattenLines(Prism.tokenize(text, grammar), "", lines);
  return lines;
}

const INCR_LANGS = new Set(["typescript", "javascript", "go", "python", "rust", "json", "c", "cpp", "java", "css"]);

function isJsLike(lang: string): boolean {
  return lang === "typescript" || lang === "javascript";
}

function isClosedPyTripleInterp(text: string, offset: number, len: number): boolean {
  if (len < 7) return false;
  const q = text.charCodeAt(offset + len - 1);
  if (q !== 34 /* " */ && q !== 39 /* ' */) return false;
  if (text.charCodeAt(offset + len - 2) !== q || text.charCodeAt(offset + len - 3) !== q) return false;
  let p = offset;
  while (p < offset + 2 && p < offset + len - 3 && text.charCodeAt(p) !== q) p++;
  return (
    p > offset &&
    offset + len - p >= 6 &&
    text.charCodeAt(p) === q &&
    text.charCodeAt(p + 1) === q &&
    text.charCodeAt(p + 2) === q
  );
}

function hasTripleQuoteAround(text: string, offset: number, len: number, quote: '"' | "'"): boolean {
  const from = offset > 2 ? offset - 2 : 0;
  const to = offset + len + 2 < text.length ? offset + len + 2 : text.length;
  const needle = quote === '"' ? '"""' : "'''";
  const idx = text.indexOf(needle, from);
  return idx >= 0 && idx + 3 <= to;
}

function isRustRawStringOpener(text: string, offset: number): boolean {
  if (offset < 2 || text.charCodeAt(offset) !== 34 /* " */ || text.charCodeAt(offset - 1) !== 35 /* # */) return false;
  let j = offset - 1;
  while (j > 0 && text.charCodeAt(j) === 35 /* # */) j--;
  return text.charCodeAt(j) === 114 /* r */;
}

function isSafeJsSplit(text: string, safeOffset: number): boolean {
  const c0 = text.charCodeAt(safeOffset);
  // Avoid matching /^#!.*/ hashbang at offset 0 of a tail slice.
  if (c0 === 35 /* # */ && text.charCodeAt(safeOffset + 1) === 33 /* ! */) return false;
  // Prism's JS/TS `catch` rule matches `((?:^|\})\s*)catch\b`; if the tail starts
  // with `\s*catch\b`, only split when the previous non-whitespace char was `}`.
  let i = safeOffset;
  while (i < text.length) {
    const ch = text.charCodeAt(i);
    if (ch === 32 || ch === 9 || ch === 10 || ch === 13) i++;
    else break;
  }
  if (text.startsWith("catch", i)) {
    const after = i + 5 < text.length ? text[i + 5]! : "";
    if (after === "" || !/[\w$]/.test(after)) {
      let j = safeOffset - 1;
      while (j >= 0) {
        const ch = text.charCodeAt(j);
        if (ch === 32 || ch === 9 || ch === 10 || ch === 13) j--;
        else break;
      }
      if (j < 0 || text.charCodeAt(j) !== 125 /* } */) return false;
    }
  }
  return true;
}

function tokenText(stream: TokenStream): string {
  if (typeof stream === "string") return stream;
  if (Array.isArray(stream)) {
    let out = "";
    for (const s of stream) out += tokenText(s);
    return out;
  }
  return tokenText(stream.content);
}

// Tokenize text and locate the latest newline boundary where Prism's lexer state
// is provably clean (no unclosed multiline delimiter, paren, bracket, generic
// angle, or cross-line lookahead), so subsequent streaming deltas only
// re-tokenize the tail.
function tokenizeTracked(text: string, grammar: Prism.Grammar, lang: string): { lines: Seg[][]; safeLine: number; safeOffset: number } {
  const stream = Prism.tokenize(text, grammar);
  const lines: Seg[][] = [[]];
  let offset = 0;
  let dirty = false;
  let parenDepth = 0;
  let bracketDepth = 0;
  let angleDepth = 0;
  let lineEnd: "safe" | "unsafe" = "safe";
  let endsBackslash = false;
  let prevChar = "";
  let safeLine = 0;
  let safeOffset = 0;
  const jsLike = isJsLike(lang);
  const trackAngles = lang === "typescript" || lang === "cpp" || lang === "java";
  const trackBrackets = lang === "rust";
  const isPython = lang === "python";
  const isRust = lang === "rust";
  const isCpp = lang === "cpp";
  const isCLike = lang === "c" || lang === "cpp";
  const isJava = lang === "java";
  const isCss = lang === "css";
  const isGo = lang === "go";
  const isJson = lang === "json";

  for (const item of stream) {
    if (typeof item === "string") {
      const startLine = lines.length - 1;
      pushSegText(item, "", lines);
      let curLine = startLine;
      for (let i = 0; i < item.length; i++) {
        const ch = item[i]!;
        if (ch === "\n") {
          curLine++;
          if (!dirty && !endsBackslash && parenDepth === 0 && bracketDepth === 0 && angleDepth === 0 && lineEnd !== "unsafe") {
            safeLine = curLine;
            safeOffset = offset + i + 1;
          }
          endsBackslash = false;
          prevChar = "\n";
          continue;
        }
        if (ch === "\r" || ch === " " || ch === "\t") {
          if (ch !== "\r") prevChar = ch;
          continue;
        }
        endsBackslash = ch === "\\";
        if (ch === "`" || ch === '"' || ch === "'") dirty = true;
        else if (prevChar === "/" && ch === "*") dirty = true;
        else if (ch === "(") parenDepth++;
        else if (ch === ")" && parenDepth > 0) parenDepth--;
        else if (trackBrackets && ch === "[") bracketDepth++;
        else if (trackBrackets && ch === "]" && bracketDepth > 0) bracketDepth--;
        else if (trackAngles && ch === "<") angleDepth++;
        else if (trackAngles && ch === ">" && angleDepth > 0) angleDepth--;
        lineEnd = "unsafe";
        prevChar = ch;
      }
      offset += item.length;
      continue;
    }

    const len = flattenLines(item, "", lines);
    const type = item.type;
    endsBackslash = false;
    if (type === "comment") {
      const raw = typeof item.content === "string" ? item.content : tokenText(item.content);
      if (raw.startsWith("/*") && !raw.endsWith("*/")) dirty = true;
      else if (jsLike) lineEnd = "unsafe";
      // Preserve prior lineEnd in other languages so comments do not turn an unsafe line into a safe split point.
      if (isCLike && raw.endsWith("\\")) endsBackslash = true;
      prevChar = raw[raw.length - 1] ?? "";
    } else if (type === "punctuation" || type === "operator") {
      const raw = typeof item.content === "string" ? item.content : tokenText(item.content);
      if (isRust && type === "operator" && raw === "|") dirty = true;
      for (let i = 0; i < raw.length; i++) {
        const ch = raw[i]!;
        if (prevChar === "/" && ch === "*") dirty = true;
        else if (ch === "(") parenDepth++;
        else if (ch === ")" && parenDepth > 0) parenDepth--;
        else if (trackBrackets && ch === "[") bracketDepth++;
        else if (trackBrackets && ch === "]" && bracketDepth > 0) bracketDepth--;
        else if (trackAngles && ch === "<") angleDepth++;
        else if (trackAngles && ch === ">" && angleDepth > 0) angleDepth--;
        prevChar = ch;
      }
      if (isJson) lineEnd = "safe";
      else if (
        type === "punctuation" &&
        ((raw === ";" && !isCss) ||
          raw === "}" ||
          raw === "{" ||
          (isGo && (raw === ")" || raw === "]")) ||
          (isPython && (raw === ":" || raw === ")" || raw === "]" || raw === "}")))
      ) {
        lineEnd = "safe";
      } else {
        lineEnd = "unsafe";
      }
    } else if (
      type === "string" ||
      type === "char" ||
      type === "number" ||
      type === "boolean" ||
      type === "constant" ||
      type === "null" ||
      type === "property" ||
      type === "template-string" ||
      type === "triple-quoted-string" ||
      type === "string-interpolation" ||
      type === "raw-string" ||
      type === "regex"
    ) {
      if (isPython) {
        if (type === "string" || (type === "string-interpolation" && !isClosedPyTripleInterp(text, offset, len))) {
          if (hasTripleQuoteAround(text, offset, len, '"') || hasTripleQuoteAround(text, offset, len, "'")) {
            dirty = true;
          }
        }
      } else if (isRust && type === "string") {
        if (isRustRawStringOpener(text, offset)) dirty = true;
      } else if (isCpp && type === "string") {
        if (offset > 0 && text.charCodeAt(offset - 1) === 82 /* R */) dirty = true;
      } else if (isJava && type === "string") {
        if (hasTripleQuoteAround(text, offset, len, '"')) dirty = true;
      }
      if (isJson) lineEnd = type === "string" ? "unsafe" : "safe";
      else lineEnd = isGo || isPython ? "safe" : "unsafe";
      prevChar = "";
    } else {
      lineEnd = "unsafe";
      prevChar = "";
    }
    offset += len;
  }
  return { lines, safeLine, safeOffset };
}

interface LimitState {
  exceeded: boolean;
  lineCount: number;
  lastLineLen: number;
}

function scanLimits(text: string, lineCount: number, lastLineLen: number): LimitState {
  let pos = 0;
  let rows = lineCount;
  let col = lastLineLen;
  while (pos < text.length) {
    const nl = text.indexOf("\n", pos);
    if (nl < 0) {
      col += text.length - pos;
      if (col > MAX_LINE) return { exceeded: true, lineCount: rows, lastLineLen: col };
      break;
    }
    col += nl - pos;
    if (col > MAX_LINE) return { exceeded: true, lineCount: rows, lastLineLen: col };
    rows++;
    if (rows > MAX_ROWS) return { exceeded: true, lineCount: rows, lastLineLen: 0 };
    col = 0;
    pos = nl + 1;
  }
  return { exceeded: false, lineCount: rows, lastLineLen: col };
}

interface HighlightCacheEntry {
  lang: string;
  text: string;
  lines: Seg[][] | null;
  safeLine: number;
  safeOffset: number;
  lineCount: number;
  lastLineLen: number;
}

const HL_CACHE_SIZE = 8;
const hlCache: HighlightCacheEntry[] = [];

function promoteHighlight(idx: number): void {
  if (idx <= 0) return;
  const entry = hlCache[idx];
  if (entry === undefined) return;
  if (idx === 1) {
    hlCache[1] = hlCache[0]!;
    hlCache[0] = entry;
    return;
  }
  hlCache.splice(idx, 1);
  hlCache.unshift(entry);
}

function rememberHighlight(entry: HighlightCacheEntry): void {
  if (hlCache.length >= HL_CACHE_SIZE) hlCache.pop();
  hlCache.unshift(entry);
}

function replaceHighlight(idx: number, entry: HighlightCacheEntry): void {
  hlCache[idx] = entry;
  promoteHighlight(idx);
}

function joinLines(prefix: readonly Seg[][], count: number, tail: readonly Seg[][]): Seg[][] {
  const out = new Array<Seg[]>(count + tail.length);
  for (let i = 0; i < count; i++) out[i] = prefix[i]!;
  for (let i = 0; i < tail.length; i++) out[count + i] = tail[i]!;
  return out;
}

// A fenced code block's lines, or null to show it plain.
export function highlightCode(text: string, lang: string | null): Seg[][] | null {
  const grammar = lang === null ? undefined : Prism.languages[lang];
  if (grammar === undefined || lang === null) return null;

  let prefixIdx = -1;
  let prefixLen = -1;
  for (let i = 0; i < hlCache.length; i++) {
    const e = hlCache[i]!;
    if (e.lang !== lang) continue;
    if (e.text === text) {
      promoteHighlight(i);
      return e.lines;
    }
    const len = e.text.length;
    if (
      text.length > len &&
      len > prefixLen &&
      (len === 0 || text.charCodeAt(len - 1) === e.text.charCodeAt(len - 1)) &&
      text.startsWith(e.text)
    ) {
      prefixIdx = i;
      prefixLen = len;
    }
  }

  if (prefixIdx >= 0) {
    const prefixMatch = hlCache[prefixIdx]!;
    if (prefixMatch.lines === null) {
      // Once limits are exceeded, appending more characters still exceeds them.
      replaceHighlight(prefixIdx, { ...prefixMatch, text, lines: null });
      return null;
    }
    const delta = text.slice(prefixMatch.text.length);
    const lim = scanLimits(delta, prefixMatch.lineCount, prefixMatch.lastLineLen);
    if (lim.exceeded) {
      replaceHighlight(prefixIdx, {
        lang,
        text,
        lines: null,
        safeLine: 0,
        safeOffset: 0,
        lineCount: lim.lineCount,
        lastLineLen: lim.lastLineLen,
      });
      return null;
    }
    if (INCR_LANGS.has(lang) && prefixMatch.safeOffset > 0 && (!isJsLike(lang) || isSafeJsSplit(text, prefixMatch.safeOffset))) {
      const tail = tokenizeTracked(text.slice(prefixMatch.safeOffset), grammar, lang);
      const lines = joinLines(prefixMatch.lines, prefixMatch.safeLine, tail.lines);
      replaceHighlight(prefixIdx, {
        lang,
        text,
        lines,
        safeLine: prefixMatch.safeLine + tail.safeLine,
        safeOffset: prefixMatch.safeOffset + tail.safeOffset,
        lineCount: lim.lineCount,
        lastLineLen: lim.lastLineLen,
      });
      return lines;
    }
    const full = INCR_LANGS.has(lang)
      ? tokenizeTracked(text, grammar, lang)
      : { lines: tokenLines(text, lang)!, safeLine: 0, safeOffset: 0 };
    replaceHighlight(prefixIdx, {
      lang,
      text,
      lines: full.lines,
      safeLine: full.safeLine,
      safeOffset: full.safeOffset,
      lineCount: lim.lineCount,
      lastLineLen: lim.lastLineLen,
    });
    return full.lines;
  }

  const lim = scanLimits(text, 1, 0);
  if (lim.exceeded) {
    rememberHighlight({
      lang,
      text,
      lines: null,
      safeLine: 0,
      safeOffset: 0,
      lineCount: lim.lineCount,
      lastLineLen: lim.lastLineLen,
    });
    return null;
  }
  const full = INCR_LANGS.has(lang)
    ? tokenizeTracked(text, grammar, lang)
    : { lines: tokenLines(text, lang)!, safeLine: 0, safeOffset: 0 };
  rememberHighlight({
    lang,
    text,
    lines: full.lines,
    safeLine: full.safeLine,
    safeOffset: full.safeOffset,
    lineCount: lim.lineCount,
    lastLineLen: lim.lastLineLen,
  });
  return full.lines;
}

// The coloured pieces of each line row of a diff (null for the rest). Each
// hunk's old text (context and removed lines) and new text (context and
// added lines) are tokenized whole, so the state of a comment or a string
// carries from line to line.
export function highlightRows(rows: readonly DiffRow[], lang: string | null): (Seg[] | null)[] {
  const out: (Seg[] | null)[] = rows.map(() => null);
  if (lang === null || rows.length > MAX_ROWS || Prism.languages[lang] === undefined) return out;
  let i = 0;
  while (i < rows.length) {
    if (rows[i]?.k === "hunk") i++;
    const oldRows: number[] = [];
    const newRows: number[] = [];
    for (; i < rows.length && rows[i]?.k !== "hunk"; i++) {
      const r = rows[i];
      if (r?.k !== "line") continue;
      if (r.kind !== "add") oldRows.push(i);
      if (r.kind !== "del") newRows.push(i);
    }
    side(rows, oldRows, lang, out, "del");
    side(rows, newRows, lang, out, "new");
  }
  return out;
}

function side(rows: readonly DiffRow[], ix: number[], lang: string, out: (Seg[] | null)[], take: "del" | "new"): void {
  if (ix.length === 0) return;
  const text = (i: number) => {
    const r = rows[i];
    return r?.k === "line" ? r.text : "";
  };
  // A line past the limit stays plain; an empty line keeps its place.
  const lines = tokenLines(ix.map((i) => (text(i).length > MAX_LINE ? "" : text(i))).join("\n"), lang);
  if (lines === null) return;
  ix.forEach((i, n) => {
    const r = rows[i];
    if (r?.k !== "line" || text(i).length > MAX_LINE) return;
    if ((take === "del") === (r.kind === "del")) out[i] = lines[n] ?? [];
  });
}

// The pieces of a line with the changed spans marked, cut where a span
// starts or ends inside a piece.
export function markSpans(segs: readonly Seg[], spans: readonly Span[]): Seg[] {
  if (spans.length === 0) return [...segs];
  const cuts = new Set<number>();
  for (const [a, b] of spans) {
    cuts.add(a);
    cuts.add(b);
  }
  const inSpan = (at: number) => spans.some(([a, b]) => at >= a && at < b);
  const out: Seg[] = [];
  let at = 0;
  for (const s of segs) {
    let start = 0;
    for (let k = 1; k <= s.text.length; k++) {
      if (k === s.text.length || cuts.has(at + k)) {
        out.push({ text: s.text.slice(start, k), cls: s.cls, mark: inSpan(at + start) });
        start = k;
      }
    }
    at += s.text.length;
  }
  return out;
}

// A line with no colour, as one piece.
export function plain(text: string): Seg[] {
  return text === "" ? [] : [{ text, cls: "", mark: false }];
}

// Tabs show as spaces to the next stop of four, counted from col.
export const TAB = 4;
export function expandTabs(text: string, col: number): [string, number] {
  if (!text.includes("\t")) return [text, col + text.length];
  let out = "";
  let c = col;
  for (const ch of text) {
    if (ch === "\t") {
      const n = TAB - (c % TAB);
      out += " ".repeat(n);
      c += n;
    } else {
      out += ch;
      c++;
    }
  }
  return [out, c];
}
