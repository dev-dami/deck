import { performance } from "node:perf_hooks";
import { Store } from "@web/controller";
import { parseBlocks } from "@web/markdown";
import type { Approval, Message, Session } from "@web/protocol";
import { initialState, reduce } from "@web/state";
import { test } from "vitest";
import { buildTurns, isTurn, type Turn } from "./actions";
import { addNotice, attachProject, dispatchUi, dropProject } from "./appState";
import { highlightCode, langOfFence } from "./highlight";
import { subParent } from "./lanes";

const isMessage = (r: unknown): r is Message => typeof r === "object" && r !== null && "role" in r;

// ---- fixtures ---------------------------------------------------------------

function makeSessions(n: number): Session[] {
  const base = Date.UTC(2026, 11, 9, 10, 0, 0);
  return Array.from({ length: n }, (_, i) => ({
    id: `s${i}`,
    title: `Session ${i}`,
    updated_at: new Date(base + i * 1000).toISOString(),
    busy: i === 0,
    pending: 0,
    mode: "ask",
    last_text: `latest in s${i}`,
  }));
}

function makeRoomMessages(sessionId: string, count: number): Message[] {
  const base = Date.UTC(2026, 11, 9, 10, 0, 0);
  const out: Message[] = [];
  for (let i = 0; i < count; i++) {
    const ts = new Date(base + i * 1000).toISOString();
    const isUser = i % 5 === 0;
    out.push({
      id: `m${String(i).padStart(4, "0")}`,
      session_id: sessionId,
      role: isUser ? "user" : "assistant",
      ...(isUser ? {} : { agent: "claude-1" }),
      created_at: ts,
      updated_at: ts,
      finished: true,
      parts: [{ type: "text", text: isUser ? `Prompt ${i}` : `Response paragraph ${i} with details.` }],
    });
  }
  return out;
}

function makeStreamingDeltas(baseMsg: Message, count: number): Message[] {
  const base = Date.parse(baseMsg.updated_at);
  let text = baseMsg.parts[0]?.text ?? "";
  return Array.from({ length: count }, (_, i) => {
    text += ` token_${i}`;
    return {
      ...baseMsg,
      updated_at: new Date(base + (i + 1) * 50).toISOString(),
      finished: i === count - 1,
      parts: [{ type: "text", text }],
    };
  });
}

// Scenario 1 fixtures: 20 sessions, 1000 messages in s0, 500 streaming deltas
const SESSIONS_20 = makeSessions(20);
const MSGS_1000 = makeRoomMessages("s0", 1000);
const APPROVALS_5: Approval[] = Array.from({ length: 5 }, (_, i) => ({
  id: `a${i}`,
  session_id: `s${(i % 4) + 1}`,
  agent: "claude-1",
  kind: "command",
  description: `Run step ${i}`,
  command: `go test ./pkg/${i}`,
  created_at: new Date(Date.UTC(2026, 11, 9, 10, 30, i)).toISOString(),
}));
const STREAM_500 = makeStreamingDeltas(
  {
    id: "m1000",
    session_id: "s0",
    role: "assistant",
    agent: "claude-1",
    created_at: new Date(Date.UTC(2026, 11, 9, 10, 20, 0)).toISOString(),
    updated_at: new Date(Date.UTC(2026, 11, 9, 10, 20, 0)).toISOString(),
    finished: false,
    parts: [{ type: "text", text: "Starting reply" }],
  },
  500,
);

const STATE_BASE = (() => {
  let st = reduce(initialState, { type: "sessions.loaded", sessions: SESSIONS_20 });
  st = reduce(st, {
    type: "messages.loaded",
    sessionId: "s0",
    messages: MSGS_1000,
    more: false,
    cursor: null,
    latest: true,
  });
  st = reduce(st, { type: "approvals.loaded", approvals: APPROVALS_5 });
  return st;
})();

// Scenario 2 fixtures: 20KB Markdown doc with open fenced TS code block, 200 streaming deltas
const MD_PREFIX = [
  "# Streaming Renderer Performance Notes",
  "",
  "This document tracks **hot paths** in `desktop-shell` and `pkg/remote/web` with [links](https://example.com/perf).",
  "",
  "- State reducer merges messages and updates room statuses on every delta",
  "- Markdown parser tokenizes blocks and inline spans on every keyframe",
  "  - Indented continuation line inside a list item",
  "- Syntax highlighter runs Prism over code fences",
  "",
  "| Path | Complexity | Notes |",
  "| :--- | :---: | ---: |",
  "| `state.ts` | O(N log N) | clones and sorts all messages |",
  "| `markdown.ts` | O(L) | reparses full document |",
  "| `highlight.ts` | O(C) | re-tokenizes full fence |",
  "",
  "> Incremental parsing keeps closed blocks intact while only re-parsing the active tail.",
  "",
  "```go",
  "package stream",
  "",
  "// Frame holds one incremental delta from the engine.",
  "type Frame struct {",
  '\tID   string `json:"id"`',
  '\tBody string `json:"body"`',
  "}",
  "",
  "func Apply(dst []Frame, f Frame) []Frame {",
  "\treturn append(dst, f)",
  "}",
  "```",
  "",
  "## Implementation",
  "",
  "Below is the streaming TypeScript module currently being generated:",
  "",
  "```typescript",
].join("\n");

const TS_LINES: string[] = [];
for (let i = 0; i < 340; i++) {
  if (i % 17 === 0) {
    TS_LINES.push(`// Handler ${i}: computes cached metrics for bucket ${i}`);
  } else if (i % 17 === 1) {
    TS_LINES.push(`export function computeMetric${i}(input: readonly number[], scale = ${i + 1}): number {`);
  } else if (i % 17 === 2) {
    TS_LINES.push(`  const label = \`bucket-${i}-\${input.length}\`;`);
  } else if (i % 17 === 16) {
    TS_LINES.push("  return total + label.length;\n}");
  } else {
    TS_LINES.push(`  const total = input.reduce((acc, v) => acc + v * ${(i % 7) + 1}, ${i});`);
  }
}
const TS_FULL = TS_LINES.join("\n");

function sliceDeltas(prefix: string, body: string, steps: number): string[] {
  const out: string[] = [];
  for (let i = 1; i <= steps; i++) {
    const cut = Math.floor((body.length * i) / steps);
    out.push(prefix + body.slice(0, cut));
  }
  return out;
}

const MD_DELTAS_200 = sliceDeltas(`${MD_PREFIX}\n`, TS_FULL, 200);
const CODE_DELTAS_200 = sliceDeltas("", TS_FULL, 200);

// Scenario 3 fixtures: 500-message timeline with turns, tool calls/results, subagents; 200 streaming tail updates
function makeTimelineMessages(count: number): Message[] {
  const base = Date.UTC(2026, 11, 9, 11, 0, 0);
  const out: Message[] = [];
  let seq = 0;
  while (out.length < count) {
    const ts = () => new Date(base + seq++ * 1000).toISOString();
    const turn = Math.floor(out.length / 10);
    out.push({
      id: `tm_${seq}`,
      session_id: "s0",
      role: "user",
      created_at: ts(),
      updated_at: ts(),
      finished: true,
      parts: [{ type: "text", text: `User request ${turn}` }],
    });
    if (out.length >= count) break;
    const callId1 = `call_${turn}_1`;
    const callId2 = `call_${turn}_2`;
    out.push({
      id: `tm_${seq}`,
      session_id: "s0",
      role: "assistant",
      agent: "claude-1",
      created_at: ts(),
      updated_at: ts(),
      finished: true,
      parts: [
        { type: "text", text: `Inspecting files for request ${turn}.` },
        { type: "tool_call", id: callId1, name: "Read", summary: `src/file_${turn}.ts` },
        { type: "tool_call", id: callId2, name: "Bash", summary: "npm test" },
      ],
    });
    if (out.length >= count) break;
    out.push({
      id: `tm_${seq}`,
      session_id: "s0",
      role: "assistant",
      created_at: ts(),
      updated_at: ts(),
      finished: true,
      parts: [{ type: "tool_result", tool_call_id: callId1, name: "Read", output: "file contents..." }],
    });
    if (out.length >= count) break;
    out.push({
      id: `tm_${seq}`,
      session_id: "s0",
      role: "assistant",
      created_at: ts(),
      updated_at: ts(),
      finished: true,
      parts: [{ type: "tool_result", tool_call_id: callId2, name: "Bash", output: "PASS" }],
    });
    if (out.length >= count) break;
    const subCallId = `sub_${turn}_1`;
    out.push({
      id: `tm_${seq}`,
      session_id: "s0",
      role: "assistant",
      agent: `claude-1/worker-${turn % 3}`,
      created_at: ts(),
      updated_at: ts(),
      finished: true,
      parts: [{ type: "tool_call", id: subCallId, name: "Grep", summary: "pattern" }],
    });
    if (out.length >= count) break;
    out.push({
      id: `tm_${seq}`,
      session_id: "s0",
      role: "assistant",
      created_at: ts(),
      updated_at: ts(),
      finished: true,
      parts: [{ type: "tool_result", tool_call_id: subCallId, name: "Grep", output: "3 matches" }],
    });
    if (out.length >= count) break;
    out.push({
      id: `tm_${seq}`,
      session_id: "s0",
      role: "assistant",
      agent: `claude-1/worker-${turn % 3}`,
      created_at: ts(),
      updated_at: ts(),
      finished: true,
      parts: [{ type: "text", text: `Subagent finished ${turn}.` }],
    });
    if (out.length >= count) break;
    out.push({
      id: `tm_${seq}`,
      session_id: "s0",
      role: "assistant",
      agent: "claude-1",
      created_at: ts(),
      updated_at: ts(),
      finished: true,
      parts: [{ type: "text", text: `Completed turn ${turn} with summary.` }],
    });
  }
  return out.slice(0, count);
}

const TIMELINE_500 = makeTimelineMessages(500);
const TAIL_UPDATES_200: Message[][] = (() => {
  const last = TIMELINE_500[TIMELINE_500.length - 1]!;
  const base = TIMELINE_500.slice(0, -1);
  let text = last.parts[0]?.text ?? "";
  return Array.from({ length: 200 }, (_, i) => {
    text += ` delta_${i}`;
    return [
      ...base,
      {
        ...last,
        updated_at: new Date(Date.parse(last.updated_at) + (i + 1) * 50).toISOString(),
        finished: i === 199,
        parts: [{ type: "text", text }],
      },
    ];
  });
})();

// ---- harness ----------------------------------------------------------------

function measure(name: string, fn: () => void, minTimeMs = 400): void {
  // Warmup
  fn();
  const samples: number[] = [];
  const startAll = performance.now();
  while (samples.length < 3 || performance.now() - startAll < minTimeMs) {
    const t0 = performance.now();
    fn();
    samples.push(performance.now() - t0);
    if (samples.length >= 200) break;
  }
  samples.sort((a, b) => a - b);
  const median = samples[Math.floor(samples.length / 2)]!;
  const mean = samples.reduce((a, b) => a + b, 0) / samples.length;
  const ops = 1000 / median;
  console.log(
    `${name.padEnd(64)} median=${median.toFixed(3).padStart(9)} ms  mean=${mean.toFixed(3).padStart(9)} ms  ops/s=${ops.toFixed(1).padStart(9)}  (n=${samples.length})`,
  );
}

test("desktop renderer hot paths", () => {
  console.log(`MD_DELTAS_200 final size: ${MD_DELTAS_200[MD_DELTAS_200.length - 1]!.length} bytes, TS_FULL: ${TS_FULL.length} bytes`);

  measure("1a. state.reduce (500 streaming deltas, 1000-msg room)", () => {
    let st = STATE_BASE;
    for (const m of STREAM_500) {
      st = reduce(st, { type: "event", event: { e: "message.updated", p: m } });
    }
    if (st.messages["s0"]?.length !== 1001) throw new Error("unexpected length");
  });

  measure("1b. appState+store (500 streaming deltas, 20 sessions)", () => {
    const store = new Store();
    store.dispatch({ type: "sessions.loaded", sessions: SESSIONS_20 });
    store.dispatch({
      type: "messages.loaded",
      sessionId: "s0",
      messages: MSGS_1000,
      more: false,
      cursor: null,
      latest: true,
    });
    store.dispatch({ type: "approvals.loaded", approvals: APPROVALS_5 });
    const key = "bench-proj";
    attachProject(key, "folder:/bench", store);
    dispatchUi(key, { type: "open", id: "s0" });
    for (let i = 0; i < 10; i++) {
      addNotice(key, { session_id: `s${(i % 5) + 1}`, text: `Notice ${i}` }, 1000 + i);
    }
    for (const m of STREAM_500) {
      store.dispatch({ type: "event", event: { e: "message.updated", p: m } });
    }
    dropProject(key);
  });

  measure("2a. parseBlocks (200 streaming deltas -> 20KB Markdown)", () => {
    let blocks = 0;
    for (const doc of MD_DELTAS_200) {
      blocks = parseBlocks(doc).length;
    }
    if (blocks === 0) throw new Error("unexpected blocks");
  });

  measure("2b. highlightCode (200 streaming deltas -> 18.5KB TS)", () => {
    let lines = 0;
    for (const code of CODE_DELTAS_200) {
      lines = highlightCode(code, "typescript")?.length ?? 0;
    }
    if (lines === 0) throw new Error("unexpected lines");
  });

  measure("2c. markdown+prism (200 streaming deltas -> parse+highlight)", () => {
    let lines = 0;
    for (const doc of MD_DELTAS_200) {
      const blocks = parseBlocks(doc);
      for (const b of blocks) {
        if (b.k === "code") {
          lines += highlightCode(b.text, langOfFence(b.lang))?.length ?? 0;
        }
      }
    }
    if (lines === 0) throw new Error("unexpected lines");
  });

  measure("3. buildTurns (200 streaming tail updates, 500-msg timeline)", () => {
    let prev = new Map<string, Turn>();
    let count = 0;
    for (const msgs of TAIL_UPDATES_200) {
      const out = buildTurns(msgs, isMessage, prev, subParent);
      prev = new Map(out.filter(isTurn).map((t) => [t.id, t]));
      count = out.length;
    }
    if (count === 0) throw new Error("unexpected rows");
  });
}, 30_000);
