import type { Message, Part } from "@web/protocol";
import { type Chunk, groupParts } from "@web/transcript";
import { subParent } from "./lanes";

// Tool calls fold into "actions" (docs/design-glass.md, section 5): an
// agent's turn reads as its words, with the run of calls between them as
// one row per run ("@ada · 14 actions — read 6 files, ran 3 commands"),
// which opens to the calls. Pure, so the tests drive it directly; the
// Timeline renders it and the Work Graph draws a run as one node.
//
// Deck stores a turn as several messages: a step's text and calls in one,
// each result in a message of its own with no agent, and the text after a
// call in the next. A turn here is the run of one agent's messages, with
// each result paired back to its call and the result messages dropped.

export type ActionKind = "command" | "edit" | "search" | "read" | "web" | "other";

const COMMAND = /bash|shell|exec|command|terminal|run/;

// What a tool does, by its name as agents name them.
export function actionKind(name: string): ActionKind {
  const n = name.toLowerCase();
  if (COMMAND.test(n)) return "command";
  if (/edit|write|patch|apply|create|multiedit/.test(n)) return "edit";
  if (/grep|glob|search|find|ls/.test(n)) return "search";
  if (/read|view|cat|open/.test(n)) return "read";
  if (/fetch|web|http|browse/.test(n)) return "web";
  return "other";
}

export type ToolChunk = Extract<Chunk, { k: "tool" }>;
export type TextChunk = Extract<Chunk, { k: "text" }>;

export const toolName = (c: ToolChunk): string => c.call?.name ?? c.result?.name ?? "tool";

// One run of calls: its id (stable while the run grows), the agent's, and
// its items in order: the calls, the thinking between them, and the short
// notes an agent writes between two calls ("Now the tests.").
export interface ActionGroup {
  id: string;
  agent: string;
  items: Chunk[];
}

export type Piece = { k: "chunk"; c: Chunk } | { k: "actions"; g: ActionGroup };

// Narration between two calls this short, in one paragraph, folds into the
// run; longer text, or text with a fence, a list or a heading, stays out.
export const NOTE_MAX = 160;

const isWork = (c: Chunk): boolean => c.k === "tool" || c.k === "reasoning";

export function isNote(c: Chunk): boolean {
  if (c.k !== "text") return false;
  const t = c.text.trim();
  return t.length <= NOTE_MAX && !t.includes("\n\n") && !/^\s*(```|[-*+] |#|\d+\. )/m.test(t);
}

// A turn's chunks as pieces: each run of work with at least one call is a
// group; text, images and thinking with no call around it stay as they are.
// A short note between two calls joins the run. idOf names a group by the
// index of its first chunk.
export function pieces(chunks: readonly Chunk[], agent: string, idOf: (i: number) => string = String): Piece[] {
  const out: Piece[] = [];
  let i = 0;
  while (i < chunks.length) {
    if (!isWork(chunks[i]!)) {
      out.push({ k: "chunk", c: chunks[i]! });
      i++;
      continue;
    }
    // The run: work, and notes that have work after them.
    let end = i;
    let j = i;
    while (j < chunks.length) {
      const c = chunks[j]!;
      if (isWork(c)) end = j;
      else if (!isNote(c)) break;
      j++;
    }
    const run = chunks.slice(i, end + 1);
    if (run.some((c) => c.k === "tool")) out.push({ k: "actions", g: { id: idOf(i), agent, items: run } });
    else for (const c of run) out.push({ k: "chunk", c });
    i = end + 1;
  }
  return out;
}

export interface ActionStats {
  // Calls, those that failed, and those still waiting on a result.
  actions: number;
  failed: number;
  pending: number;
  byKind: Record<ActionKind, number>;
  // The files read and edited, each once, by the call's summary.
  read: string[];
  edited: string[];
  // The call that runs now (the last without a result), else the last one.
  current: ToolChunk | null;
}

export function actionStats(items: readonly Chunk[], running: boolean): ActionStats {
  const s: ActionStats = {
    actions: 0,
    failed: 0,
    pending: 0,
    byKind: { command: 0, edit: 0, search: 0, read: 0, web: 0, other: 0 },
    read: [],
    edited: [],
    current: null,
  };
  let waiting: ToolChunk | null = null;
  for (const c of items) {
    if (c.k !== "tool") continue;
    s.actions++;
    s.current = c;
    if (c.result?.is_error === true) s.failed++;
    if (c.result === null && running) {
      s.pending++;
      waiting = c;
    }
    const kind = actionKind(toolName(c));
    s.byKind[kind]++;
    const file = (c.call?.summary ?? "").trim();
    const list = kind === "read" ? s.read : kind === "edit" ? s.edited : null;
    if (list !== null && file !== "" && !list.includes(file)) list.push(file);
  }
  if (waiting !== null) s.current = waiting;
  return s;
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

// "read 6 files, ran 3 commands, edited 2 files": what a run did, the most
// common first, ties in a fixed order.
export function actionSummary(s: ActionStats): string {
  // Files when the calls name them, else the calls.
  const files = (list: string[], calls: number) => (list.length > 0 ? list.length : calls);
  const parts: { n: number; text: string }[] = [
    { n: s.byKind.read, text: `read ${plural(files(s.read, s.byKind.read), "file")}` },
    { n: s.byKind.command, text: `ran ${plural(s.byKind.command, "command")}` },
    { n: s.byKind.edit, text: `edited ${plural(files(s.edited, s.byKind.edit), "file")}` },
    { n: s.byKind.search, text: `searched ${plural(s.byKind.search, "time")}` },
    { n: s.byKind.web, text: `fetched ${plural(s.byKind.web, "page")}` },
    { n: s.byKind.other, text: `used ${plural(s.byKind.other, "other tool")}` },
  ];
  return parts
    .map((p, i) => ({ ...p, i }))
    .filter((p) => p.n > 0)
    .sort((a, b) => b.n - a.n || a.i - b.i)
    .map((p) => p.text)
    .join(", ");
}

// ---- turns ------------------------------------------------------------------

// One agent's run of messages as one row of the timeline.
export interface Turn {
  k: "turn";
  // The first message's id: the row's key.
  id: string;
  agent: string;
  // For the work of a subagent, the agent that started it: the member whose
  // CLI started it with its own tool (agent "<member>/<name>"), or the one
  // that started it with agent.spawn; else null.
  parent: string | null;
  msgs: Message[];
  // The results paired from other messages, in the order they were used:
  // the row changes when one arrives.
  paired: Part[];
  chunks: Chunk[];
  finished: boolean;
}

// The chunks of a message, kept while the message object is the same.
const chunkMemo = new WeakMap<Message, Chunk[]>();
// The message each chunk of a turn came from, and its index in it.
const origin = new WeakMap<Chunk, { mid: string; index: number }>();

export function chunkOrigin(c: Chunk): { mid: string; index: number } | undefined {
  return origin.get(c);
}

function chunksOfMessage(m: Message): Chunk[] {
  let got = chunkMemo.get(m);
  if (got === undefined) {
    got = groupParts(m.parts);
    got.forEach((c, index) => origin.set(c, { mid: m.id, index }));
    chunkMemo.set(m, got);
  }
  return got;
}

// A result that belongs to a call in another message: Deck stores each in
// a message of its own.
interface Pairing {
  // Call id to its result, from another message.
  results: Map<string, Part>;
  // Messages whose every part is such a result: nothing of their own to show.
  consumed: Set<string>;
  // The agent of each call, for a result that stays on its own.
  callAgent: Map<string, string>;
}

export function pairResults(messages: readonly Message[]): Pairing {
  const home = new Map<string, string>();
  const callAgent = new Map<string, string>();
  for (const m of messages) {
    for (const p of m.parts) {
      if (p.type === "tool_call" && p.id !== undefined) {
        home.set(p.id, m.id);
        if (m.agent !== undefined) callAgent.set(p.id, m.agent);
      }
    }
  }
  const results = new Map<string, Part>();
  const consumed = new Set<string>();
  for (const m of messages) {
    if (m.role !== "assistant") continue;
    let own = 0;
    for (const p of m.parts) {
      const call = p.type === "tool_result" ? p.tool_call_id : undefined;
      const at = call === undefined ? undefined : home.get(call);
      if (call !== undefined && at !== undefined && at !== m.id) results.set(call, p);
      else own++;
    }
    if (own === 0 && m.parts.length > 0) consumed.add(m.id);
  }
  return { results, consumed, callAgent };
}

// A message's agent: its own, else the agent whose call its first result
// answers, else the agent before it.
function agentOf(m: Message, pairing: Pairing, before: string | null): string {
  if (m.agent !== undefined && m.agent !== "") return m.agent;
  for (const p of m.parts) {
    const a = p.type === "tool_result" && p.tool_call_id !== undefined ? pairing.callAgent.get(p.tool_call_id) : undefined;
    if (a !== undefined) return a;
  }
  return before ?? "agent";
}

function turnChunks(msgs: readonly Message[], pairing: Pairing): { chunks: Chunk[]; paired: Part[] } {
  const chunks: Chunk[] = [];
  const paired: Part[] = [];
  for (const m of msgs) {
    for (const c of chunksOfMessage(m)) {
      // A lone result paired to its call elsewhere shows there.
      if (c.k === "tool" && c.call === null && c.result?.tool_call_id !== undefined && pairing.results.get(c.result.tool_call_id) === c.result) continue;
      const id = c.k === "tool" && c.result === null ? c.call?.id : undefined;
      const result = id === undefined ? undefined : pairing.results.get(id);
      if (c.k !== "tool" || result === undefined) {
        chunks.push(c);
        continue;
      }
      const joined: Chunk = { ...c, result };
      const o = origin.get(c);
      if (o !== undefined) origin.set(joined, o);
      chunks.push(joined);
      paired.push(result);
    }
  }
  return { chunks, paired };
}

const sameList = <T>(a: readonly T[], b: readonly T[]) => a.length === b.length && a.every((x, i) => x === b[i]);

// A row that is not an agent's turn: a person's or a system message, or
// anything else the timeline puts between them (a room note).
export type TurnRow<R> = R | Message | Turn;

interface TurnsCacheEntry {
  rows: readonly unknown[];
  isMessage: (r: never) => boolean;
  parentOf: (agent: string) => string | null;
  out: unknown[];
  pairing: Pairing;
  lastRowTurnIdx: number;
  lastAgent: string | null;
  subs: Map<string, number>;
  turnIndices: number[];
}

const TURNS_CACHE_SIZE = 4;
const turnsCache: TurnsCacheEntry[] = [];

function rememberTurns(entry: TurnsCacheEntry): void {
  const idx = turnsCache.indexOf(entry);
  if (idx >= 0) turnsCache.splice(idx, 1);
  else if (turnsCache.length >= TURNS_CACHE_SIZE) turnsCache.pop();
  turnsCache.unshift(entry);
}

function hasToolParts(m: Message): boolean {
  for (const p of m.parts) {
    if (p.type === "tool_call" || p.type === "tool_result") return true;
  }
  return false;
}

function sameCallsNoResults(a: Message, b: Message): boolean {
  let ai = 0;
  let bi = 0;
  const ap = a.parts;
  const bp = b.parts;
  while (true) {
    while (ai < ap.length && ap[ai]!.type !== "tool_call") {
      if (ap[ai]!.type === "tool_result") return false;
      ai++;
    }
    while (bi < bp.length && bp[bi]!.type !== "tool_call") {
      if (bp[bi]!.type === "tool_result") return false;
      bi++;
    }
    if (ai >= ap.length && bi >= bp.length) return true;
    if (ai >= ap.length || bi >= bp.length) return false;
    if (ap[ai]!.id !== bp[bi]!.id) return false;
    ai++;
    bi++;
  }
}

function prevMatchesCache(prev: ReadonlyMap<string, Turn>, entry: TurnsCacheEntry): boolean {
  const tis = entry.turnIndices;
  if (prev.size < tis.length) return false;
  for (let i = 0; i < tis.length; i++) {
    const t = entry.out[tis[i]!] as Turn;
    if (prev.get(t.id) !== t) return false;
  }
  return true;
}

function tryIncrementalTurns<R>(
  rows: readonly (Message | R)[],
  isMessage: (r: Message | R) => r is Message,
  prev: ReadonlyMap<string, Turn> | undefined,
  parentOf: (agent: string) => string | null,
): TurnRow<R>[] | null {
  if (prev === undefined || rows.length === 0) return null;
  for (const entry of turnsCache) {
    if (entry.isMessage !== (isMessage as unknown) || entry.parentOf !== parentOf) continue;
    const oldLen = entry.rows.length;
    if (oldLen === 0) continue;

    // Fast path 1: in-place tail message update (streaming token delta).
    if (rows.length === oldLen && entry.lastRowTurnIdx >= 0) {
      let prefixSame = true;
      for (let i = 0; i < oldLen - 1; i++) {
        if (rows[i] !== entry.rows[i]) {
          prefixSame = false;
          break;
        }
      }
      if (!prefixSame) continue;
      if (!prevMatchesCache(prev, entry)) continue;
      const oldTail = entry.rows[oldLen - 1] as Message | R;
      const newTail = rows[oldLen - 1]!;
      if (newTail === oldTail) {
        rememberTurns(entry);
        return entry.out.slice() as TurnRow<R>[];
      }
      if (!isMessage(oldTail) || !isMessage(newTail)) continue;
      if (
        oldTail.role !== "assistant" ||
        newTail.role !== "assistant" ||
        oldTail.id !== newTail.id ||
        oldTail.agent !== newTail.agent ||
        !sameCallsNoResults(oldTail, newTail)
      ) {
        continue;
      }
      const oldTurn = entry.out[entry.lastRowTurnIdx] as Turn;
      const nextMsgs = oldTurn.msgs.slice();
      nextMsgs[nextMsgs.length - 1] = newTail;
      let chunks: Chunk[];
      let paired: Part[];
      if (!hasToolParts(oldTail) && !hasToolParts(newTail)) {
        const oldTailLen = chunksOfMessage(oldTail).length;
        const prefixLen = oldTurn.chunks.length - oldTailLen;
        const tailChunks = chunksOfMessage(newTail);
        chunks = new Array<Chunk>(prefixLen + tailChunks.length);
        for (let i = 0; i < prefixLen; i++) chunks[i] = oldTurn.chunks[i]!;
        for (let i = 0; i < tailChunks.length; i++) chunks[prefixLen + i] = tailChunks[i]!;
        paired = oldTurn.paired;
      } else {
        const rebuilt = turnChunks(nextMsgs, entry.pairing);
        chunks = rebuilt.chunks;
        paired = rebuilt.paired;
      }
      const nextTurn: Turn = {
        k: "turn",
        id: oldTurn.id,
        agent: oldTurn.agent,
        parent: oldTurn.parent,
        msgs: nextMsgs,
        paired,
        chunks,
        finished: !newTail.finished ? false : oldTurn.finished ? true : nextMsgs.every((m) => m.finished),
      };
      const nextOut = entry.out.slice();
      nextOut[entry.lastRowTurnIdx] = nextTurn;
      entry.rows = rows;
      entry.out = nextOut;
      rememberTurns(entry);
      return nextOut as TurnRow<R>[];
    }

    // Fast path 2: single row appended at tail without tool_call/tool_result pairing changes.
    if (rows.length === oldLen + 1) {
      let prefixSame = true;
      for (let i = 0; i < oldLen; i++) {
        if (rows[i] !== entry.rows[i]) {
          prefixSame = false;
          break;
        }
      }
      if (!prefixSame) continue;
      if (!prevMatchesCache(prev, entry)) continue;
      const newTail = rows[oldLen]!;
      if (!isMessage(newTail) || newTail.role !== "assistant") {
        const nextOut = entry.out.slice();
        nextOut.push(newTail);
        const nextSubs = isMessage(newTail) && newTail.role === "user" ? new Map<string, number>() : new Map(entry.subs);
        entry.rows = rows;
        entry.out = nextOut;
        entry.lastRowTurnIdx = -1;
        entry.subs = nextSubs;
        rememberTurns(entry);
        return nextOut as TurnRow<R>[];
      }
      if (hasToolParts(newTail)) continue;
      const agent = agentOf(newTail, entry.pairing, entry.lastAgent);
      const parent = parentOf(agent);
      const nextOut = entry.out.slice();
      const nextSubs = new Map(entry.subs);
      let targetIdx = -1;
      if (parent !== null) {
        const existingIdx = nextSubs.get(agent);
        if (existingIdx !== undefined) targetIdx = existingIdx;
      } else {
        let at = nextOut.length - 1;
        while (at >= 0 && isTurn(nextOut[at]) && parentOf((nextOut[at] as Turn).agent) === agent) at--;
        const tail = nextOut[at];
        if (isTurn(tail) && tail.agent === agent) targetIdx = at;
      }
      if (targetIdx >= 0) {
        const oldTurn = nextOut[targetIdx] as Turn;
        const nextMsgs = [...oldTurn.msgs, newTail];
        const { chunks, paired } = turnChunks(nextMsgs, entry.pairing);
        nextOut[targetIdx] = {
          k: "turn",
          id: oldTurn.id,
          agent: oldTurn.agent,
          parent: oldTurn.parent,
          msgs: nextMsgs,
          paired,
          chunks,
          finished: nextMsgs.every((m) => m.finished),
        } satisfies Turn;
      } else {
        targetIdx = nextOut.length;
        const nextMsgs = [newTail];
        const { chunks, paired } = turnChunks(nextMsgs, entry.pairing);
        nextOut.push({
          k: "turn",
          id: newTail.id,
          agent,
          parent,
          msgs: nextMsgs,
          paired,
          chunks,
          finished: newTail.finished,
        } satisfies Turn);
        entry.turnIndices = [...entry.turnIndices, targetIdx];
        if (parent !== null) nextSubs.set(agent, targetIdx);
      }
      entry.rows = rows;
      entry.out = nextOut;
      entry.lastRowTurnIdx = targetIdx;
      if (parent === null) entry.lastAgent = agent;
      entry.subs = nextSubs;
      rememberTurns(entry);
      return nextOut as TurnRow<R>[];
    }
  }
  return null;
}

// The rows of a timeline: each run of one agent's messages as one Turn,
// the result messages folded into the calls they answer; everything else
// as it was. prev, the last call's turns by id, keeps a turn that did not
// change the same object, so its row does not render again.
//
// The work of a subagent (parentOf names its parent: a CLI-native one's
// agent is "<member>/<name>"; one agent.spawn started is known from the
// agents tree) is one Turn per subagent from its first message until the
// person speaks again, its parallel siblings' messages in between or not;
// and its parent's run goes on past the blocks of its own subagents, so
// they read as its children, under it.
export function buildTurns<R>(
  rows: readonly (Message | R)[],
  isMessage: (r: Message | R) => r is Message,
  prev?: ReadonlyMap<string, Turn>,
  parentOf: (agent: string) => string | null = subParent,
): TurnRow<R>[] {
  const fast = tryIncrementalTurns(rows, isMessage, prev, parentOf);
  if (fast !== null) return fast;

  const messages: Message[] = [];
  for (const r of rows) if (isMessage(r)) messages.push(r);
  const pairing = pairResults(messages);
  type Open = { k: "open"; agent: string; msgs: Message[] };
  const out: (Message | R | Open)[] = [];
  const subs = new Map<string, { open: Open; idx: number }>();
  const asOpen = (r: unknown) => r as Partial<Open> | undefined;
  let lastAgent: string | null = null;
  let lastRowTurnIdx = -1;
  for (let ri = 0; ri < rows.length; ri++) {
    const r = rows[ri]!;
    const isLast = ri === rows.length - 1;
    if (!isMessage(r)) {
      out.push(r);
      if (isLast) lastRowTurnIdx = -1;
      continue;
    }
    if (r.role !== "assistant") {
      if (r.role === "user") subs.clear();
      out.push(r);
      if (isLast) lastRowTurnIdx = -1;
      continue;
    }
    if (pairing.consumed.has(r.id)) {
      if (isLast) lastRowTurnIdx = -1;
      continue;
    }
    const agent = agentOf(r, pairing, lastAgent);
    if (parentOf(agent) !== null) {
      const open = subs.get(agent);
      if (open !== undefined) {
        open.open.msgs.push(r);
        if (isLast) lastRowTurnIdx = open.idx;
      } else {
        const o: Open = { k: "open", agent, msgs: [r] };
        const idx = out.length;
        subs.set(agent, { open: o, idx });
        out.push(o);
        if (isLast) lastRowTurnIdx = idx;
      }
      continue;
    }
    lastAgent = agent;
    // The tail, past the blocks of this agent's own subagents.
    let at = out.length - 1;
    while (at >= 0 && asOpen(out[at])?.k === "open" && parentOf(asOpen(out[at])!.agent!) === agent) at--;
    const tail = asOpen(out[at]);
    if (tail?.k === "open" && tail.agent === agent) {
      tail.msgs!.push(r);
      if (isLast) lastRowTurnIdx = at;
    } else {
      const idx = out.length;
      out.push({ k: "open", agent, msgs: [r] });
      if (isLast) lastRowTurnIdx = idx;
    }
  }
  const turnIndices: number[] = [];
  const built = out.map((r, idx) => {
    const o = r as { k?: string; agent?: string; msgs?: Message[] };
    if (o.k !== "open") return r as TurnRow<R>;
    turnIndices.push(idx);
    const msgs = o.msgs!;
    const { chunks, paired } = turnChunks(msgs, pairing);
    const id = msgs[0]!.id;
    const parent = parentOf(o.agent!);
    const old = prev?.get(id);
    if (old !== undefined && old.agent === o.agent && old.parent === parent && sameList(old.msgs, msgs) && sameList(old.paired, paired)) return old;
    return { k: "turn", id, agent: o.agent!, parent, msgs, paired, chunks, finished: msgs.every((m) => m.finished) } satisfies Turn;
  });
  const subIndices = new Map<string, number>();
  for (const [k, v] of subs) subIndices.set(k, v.idx);
  rememberTurns({
    rows,
    isMessage: isMessage as unknown as (r: never) => boolean,
    parentOf,
    out: built,
    pairing,
    lastRowTurnIdx,
    lastAgent,
    subs: subIndices,
    turnIndices,
  });
  return built;
}

export const isTurn = (r: unknown): r is Turn => typeof r === "object" && r !== null && (r as { k?: unknown }).k === "turn";

// A group's id from a turn's chunk index: the message it starts in and the
// chunk's index there, so it stays put as the turn grows.
export function groupId(t: Turn, i: number): string {
  const c = t.chunks[i];
  const o = c === undefined ? undefined : origin.get(c);
  return o === undefined ? `${t.id}:${i}` : `${o.mid}:${o.index}`;
}
