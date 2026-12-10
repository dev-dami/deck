// Minimal markdown for agent output. It produces a tree, never HTML: the view
// layer renders nodes as text, so nothing an agent emits can become markup.

export type Inline =
  | { k: "text"; text: string }
  | { k: "code"; text: string }
  | { k: "strong"; children: Inline[] }
  | { k: "em"; children: Inline[] }
  | { k: "link"; href: string; text: string };

export interface ListItem {
  depth: number;
  inline: Inline[];
}

export type Block =
  | { k: "p"; inline: Inline[] }
  | { k: "h"; level: number; inline: Inline[] }
  | { k: "code"; lang: string; text: string }
  | { k: "list"; ordered: boolean; items: ListItem[] }
  | { k: "quote"; blocks: Block[] }
  | { k: "table"; align: Align[]; head: Inline[][]; rows: Inline[][][] }
  | { k: "hr" };

export type Align = "" | "left" | "center" | "right";

// Only absolute http(s) links are clickable; javascript:, data: and friends
// stay inert text (§6).
export function safeHref(raw: string): string | null {
  try {
    const u = new URL(raw);
    return u.protocol === "https:" || u.protocol === "http:" ? u.href : null;
  } catch {
    return null;
  }
}

const MAX_DEPTH = 4;
const LINK_RE = /^\[([^\]\n]+)\]\(([^)\s]+)\)/;

function isWordChar(c: string | undefined): boolean {
  return c !== undefined && /[\p{L}\p{N}]/u.test(c);
}

export function parseInline(s: string, depth = 0): Inline[] {
  const out: Inline[] = [];
  let buf = "";
  const flush = () => {
    if (buf !== "") out.push({ k: "text", text: buf });
    buf = "";
  };
  let i = 0;
  while (i < s.length) {
    const c = s.charAt(i);
    if (c === "`") {
      const j = s.indexOf("`", i + 1);
      if (j > i + 1) {
        flush();
        out.push({ k: "code", text: s.slice(i + 1, j) });
        i = j + 1;
        continue;
      }
    } else if (c === "*" && s.startsWith("**", i) && depth < MAX_DEPTH) {
      const j = s.indexOf("**", i + 2);
      if (j > i + 2) {
        flush();
        out.push({ k: "strong", children: parseInline(s.slice(i + 2, j), depth + 1) });
        i = j + 2;
        continue;
      }
    } else if ((c === "*" || c === "_") && depth < MAX_DEPTH) {
      const j = s.indexOf(c, i + 1);
      const intraWord = c === "_" && (isWordChar(s[i - 1]) || isWordChar(s[j + 1]));
      if (j > i + 1 && !/\s/.test(s.charAt(i + 1)) && !/\s/.test(s.charAt(j - 1)) && !intraWord) {
        flush();
        out.push({ k: "em", children: parseInline(s.slice(i + 1, j), depth + 1) });
        i = j + 1;
        continue;
      }
    } else if (c === "[") {
      const m = LINK_RE.exec(s.slice(i));
      const href = m?.[2] === undefined ? null : safeHref(m[2]);
      if (m !== null && m[1] !== undefined && href !== null) {
        flush();
        out.push({ k: "link", href, text: m[1] });
        i += m[0].length;
        continue;
      }
    }
    buf += c;
    i++;
  }
  flush();
  return out;
}

const FENCE_RE = /^\s{0,3}(`{3,}|~{3,})\s*([^\s`]*)/;
const HEADING_RE = /^\s{0,3}(#{1,6})\s+(.*?)\s*#*\s*$/;
const HR_RE = /^\s{0,3}([-*_])(\s*\1){2,}\s*$/;
const ITEM_RE = /^(\s*)([-*+]|\d{1,9}[.)])\s+(.*)$/;
const QUOTE_RE = /^\s{0,3}>\s?(.*)$/;
// A GFM table's delimiter row: | --- | :-: | --: |, outer pipes optional.
const DELIM_RE = /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/;

// splitRow splits a table row into its cells: an escaped \| and a pipe
// inside `code` stay in the cell; outer pipes are optional.
export function splitRow(line: string): string[] {
  const cells: string[] = [];
  let cur = "";
  let code = false;
  const t = line.trim();
  for (let i = 0; i < t.length; i++) {
    const ch = t[i];
    if (ch === "\\" && t[i + 1] === "|") {
      cur += "|";
      i++;
    } else if (ch === "`") {
      code = !code;
      cur += ch;
    } else if (ch === "|" && !code) {
      cells.push(cur);
      cur = "";
    } else {
      cur += ch;
    }
  }
  cells.push(cur);
  if (t.startsWith("|")) cells.shift();
  if (t.endsWith("|") && !t.endsWith("\\|") && cells.length > 0) cells.pop();
  return cells.map((c) => c.trim());
}

// tableAt reports whether a table starts at lines[i]: a row with a pipe,
// then a delimiter row with as many cells.
function tableAt(lines: string[], i: number): boolean {
  const head = lines[i] ?? "";
  const delim = lines[i + 1] ?? "";
  if (!head.includes("|") || !delim.includes("-") || !DELIM_RE.test(delim)) return false;
  return splitRow(head).length === splitRow(delim).length;
}

function alignOf(cell: string): Align {
  const l = cell.startsWith(":");
  const r = cell.endsWith(":");
  return l && r ? "center" : r ? "right" : l ? "left" : "";
}

interface OpenFence {
  marker: string;
  lang: string;
  bodyOffset: number;
  lastLineOffset: number;
}

interface ParseResult {
  blocks: Block[];
  safeCount: number;
  safeOffset: number;
  openFence: OpenFence | null;
}

interface ParseCacheEntry extends ParseResult {
  src: string;
}

const PARSE_CACHE_SIZE = 4;
const parseCache: ParseCacheEntry[] = [];

function promoteParse(idx: number): void {
  if (idx <= 0) return;
  const entry = parseCache[idx];
  if (entry === undefined) return;
  parseCache.splice(idx, 1);
  parseCache.unshift(entry);
}

function rememberParse(entry: ParseCacheEntry): void {
  if (parseCache.length >= PARSE_CACHE_SIZE) parseCache.pop();
  parseCache.unshift(entry);
}

function replaceParse(idx: number, entry: ParseCacheEntry): void {
  parseCache[idx] = entry;
  promoteParse(idx);
}

function parseLines(lines: string[], lineStarts: number[] | null): ParseResult {
  const blocks: Block[] = [];
  let safeCount = 0;
  let safeOffset = 0;
  let openFence: OpenFence | null = null;
  let i = 0;
  while (i < lines.length) {
    const line = lines[i] ?? "";
    if (line.trim() === "") {
      i++;
      continue;
    }
    const blockStart = i;
    const fence = FENCE_RE.exec(line);
    if (fence?.[1] !== undefined) {
      const marker = fence[1];
      const lang = fence[2] ?? "";
      const body: string[] = [];
      i++;
      // An unclosed fence is normal while a reply is still streaming.
      while (i < lines.length && !(lines[i] ?? "").trim().startsWith(marker)) {
        body.push(lines[i] ?? "");
        i++;
      }
      const closed = i < lines.length;
      i++;
      blocks.push({ k: "code", lang, text: body.join("\n") });
      if (lineStarts !== null) {
        if (!closed) {
          const bodyOff = lineStarts[blockStart + 1];
          const lastOff = lineStarts[lines.length - 1];
          const startOff = lineStarts[blockStart];
          if (bodyOff !== undefined && lastOff !== undefined && startOff !== undefined) {
            safeCount = blocks.length - 1;
            safeOffset = startOff;
            openFence = { marker, lang, bodyOffset: bodyOff, lastLineOffset: lastOff };
          }
        } else {
          const nextOff = lineStarts[i];
          if (nextOff !== undefined) {
            safeCount = blocks.length;
            safeOffset = nextOff;
          }
        }
      }
      continue;
    }
    const heading = HEADING_RE.exec(line);
    if (heading?.[1] !== undefined) {
      blocks.push({ k: "h", level: heading[1].length, inline: parseInline(heading[2] ?? "") });
      i++;
      if (lineStarts !== null) {
        const nextOff = lineStarts[i];
        if (nextOff !== undefined) {
          safeCount = blocks.length;
          safeOffset = nextOff;
        }
      }
      continue;
    }
    if (HR_RE.test(line)) {
      blocks.push({ k: "hr" });
      i++;
      if (lineStarts !== null) {
        const nextOff = lineStarts[i];
        if (nextOff !== undefined) {
          safeCount = blocks.length;
          safeOffset = nextOff;
        }
      }
      continue;
    }
    if (tableAt(lines, i)) {
      const head = splitRow(line);
      const align = splitRow(lines[i + 1] ?? "").map(alignOf);
      const rows: Inline[][][] = [];
      i += 2;
      while (i < lines.length && (lines[i] ?? "").trim() !== "" && (lines[i] ?? "").includes("|")) {
        const cells = splitRow(lines[i] ?? "");
        // Short rows are padded and long ones cut, as GFM does.
        rows.push(head.map((_, j) => parseInline(cells[j] ?? "")));
        i++;
      }
      blocks.push({ k: "table", align, head: head.map((c) => parseInline(c)), rows });
      if (lineStarts !== null && i < lines.length && (lines[i] ?? "").trim() === "") {
        const afterBlank = lineStarts[i + 1];
        if (afterBlank !== undefined) {
          safeCount = blocks.length;
          safeOffset = afterBlank;
        }
      }
      continue;
    }
    if (QUOTE_RE.test(line)) {
      const inner: string[] = [];
      while (i < lines.length) {
        const q = QUOTE_RE.exec(lines[i] ?? "");
        if (q === null) break;
        inner.push(q[1] ?? "");
        i++;
      }
      blocks.push({ k: "quote", blocks: parseLines(inner, null).blocks });
      if (lineStarts !== null && i < lines.length && (lines[i] ?? "").trim() === "") {
        const afterBlank = lineStarts[i + 1];
        if (afterBlank !== undefined) {
          safeCount = blocks.length;
          safeOffset = afterBlank;
        }
      }
      continue;
    }
    const item = ITEM_RE.exec(line);
    if (item?.[2] !== undefined) {
      const ordered = /\d/.test(item[2]);
      const items: ListItem[] = [];
      while (i < lines.length) {
        const m = ITEM_RE.exec(lines[i] ?? "");
        if (m?.[2] === undefined || /\d/.test(m[2]) !== ordered) break;
        const depth = Math.min(3, Math.floor((m[1] ?? "").replace(/\t/g, "  ").length / 2));
        let text = m[3] ?? "";
        i++;
        // Indented, non-item lines continue the previous item.
        while (i < lines.length) {
          const next = lines[i] ?? "";
          if (next.trim() === "" || ITEM_RE.test(next) || !/^\s{2,}/.test(next)) break;
          text += `\n${next.trim()}`;
          i++;
        }
        items.push({ depth, inline: parseInline(text) });
      }
      blocks.push({ k: "list", ordered, items });
      if (lineStarts !== null && i < lines.length && (lines[i] ?? "").trim() === "") {
        const afterBlank = lineStarts[i + 1];
        if (afterBlank !== undefined) {
          safeCount = blocks.length;
          safeOffset = afterBlank;
        }
      }
      continue;
    }
    const para: string[] = [];
    while (i < lines.length) {
      const l = lines[i] ?? "";
      if (
        l.trim() === "" ||
        FENCE_RE.test(l) ||
        HEADING_RE.test(l) ||
        QUOTE_RE.test(l) ||
        ITEM_RE.test(l) ||
        tableAt(lines, i)
      ) {
        break;
      }
      para.push(l);
      i++;
    }
    blocks.push({ k: "p", inline: parseInline(para.join("\n")) });
    if (lineStarts !== null && i < lines.length && (lines[i] ?? "").trim() === "") {
      const afterBlank = lineStarts[i + 1];
      if (afterBlank !== undefined) {
        safeCount = blocks.length;
        safeOffset = afterBlank;
      }
    }
  }
  return { blocks, safeCount, safeOffset, openFence };
}

function parseTracked(src: string): ParseResult {
  const lines = src.split("\n");
  const starts: number[] = new Array<number>(lines.length);
  let off = 0;
  for (let i = 0; i < lines.length; i++) {
    starts[i] = off;
    off += (lines[i]?.length ?? 0) + 1;
  }
  return parseLines(lines, starts);
}

function extendOpenFence(src: string, entry: ParseCacheEntry, fence: OpenFence): ParseCacheEntry {
  const { marker, lang, bodyOffset } = fence;
  let pos = fence.lastLineOffset;
  let lastLineOffset = pos;
  while (pos <= src.length) {
    const nl = src.indexOf("\n", pos);
    const end = nl < 0 ? src.length : nl;
    if (src.slice(pos, end).trim().startsWith(marker)) {
      const closedText = pos > bodyOffset ? src.slice(bodyOffset, pos - 1) : "";
      const prefix = entry.blocks.slice(0, -1);
      prefix.push({ k: "code", lang, text: closedText });
      if (nl < 0) {
        return {
          src,
          blocks: prefix,
          safeCount: entry.safeCount,
          safeOffset: entry.safeOffset,
          openFence: null,
        };
      }
      const restOffset = nl + 1;
      const rest = parseTracked(src.slice(restOffset));
      const blocks = prefix.concat(rest.blocks);
      return {
        src,
        blocks,
        safeCount: prefix.length + rest.safeCount,
        safeOffset: restOffset + rest.safeOffset,
        openFence:
          rest.openFence === null
            ? null
            : {
                marker: rest.openFence.marker,
                lang: rest.openFence.lang,
                bodyOffset: restOffset + rest.openFence.bodyOffset,
                lastLineOffset: restOffset + rest.openFence.lastLineOffset,
              },
      };
    }
    lastLineOffset = pos;
    if (nl < 0) break;
    pos = nl + 1;
    if (pos === src.length) {
      lastLineOffset = pos;
      break;
    }
  }
  const blocks = entry.blocks.slice(0, -1);
  blocks.push({ k: "code", lang, text: src.slice(bodyOffset) });
  return {
    src,
    blocks,
    safeCount: entry.safeCount,
    safeOffset: entry.safeOffset,
    openFence: { marker, lang, bodyOffset, lastLineOffset },
  };
}

export function parseBlocks(src: string): Block[] {
  if (src === "") return [];
  let prefixIdx = -1;
  let prefixLen = -1;
  for (let i = 0; i < parseCache.length; i++) {
    const e = parseCache[i];
    if (e === undefined) continue;
    if (e.src === src) {
      promoteParse(i);
      return e.blocks;
    }
    const len = e.src.length;
    if (
      src.length > len &&
      len > prefixLen &&
      src.charCodeAt(len - 1) === e.src.charCodeAt(len - 1) &&
      src.startsWith(e.src)
    ) {
      prefixIdx = i;
      prefixLen = len;
    }
  }
  if (prefixIdx >= 0) {
    const prefixMatch = parseCache[prefixIdx];
    if (prefixMatch !== undefined && src.indexOf("\r", prefixMatch.src.length) < 0) {
      if (prefixMatch.openFence !== null) {
        const next = extendOpenFence(src, prefixMatch, prefixMatch.openFence);
        replaceParse(prefixIdx, next);
        return next.blocks;
      }
      if (prefixMatch.safeOffset > 0 && prefixMatch.safeOffset <= src.length) {
        const baseOff = prefixMatch.safeOffset;
        const tail = parseTracked(src.slice(baseOff));
        const prefix = prefixMatch.blocks.slice(0, prefixMatch.safeCount);
        const blocks = prefix.concat(tail.blocks);
        const next: ParseCacheEntry = {
          src,
          blocks,
          safeCount: prefix.length + tail.safeCount,
          safeOffset: baseOff + tail.safeOffset,
          openFence:
            tail.openFence === null
              ? null
              : {
                  marker: tail.openFence.marker,
                  lang: tail.openFence.lang,
                  bodyOffset: baseOff + tail.openFence.bodyOffset,
                  lastLineOffset: baseOff + tail.openFence.lastLineOffset,
                },
        };
        replaceParse(prefixIdx, next);
        return blocks;
      }
    }
  }
  if (src.includes("\r")) {
    return parseLines(src.replace(/\r\n?/g, "\n").split("\n"), null).blocks;
  }
  const res = parseTracked(src);
  rememberParse({ src, ...res });
  return res.blocks;
}
