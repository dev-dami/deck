import type { AgentLine, Message } from "@web/protocol";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, test } from "vitest";
import { MessageView, Timeline } from "./Timeline";

const roster: AgentLine[] = [{ id: "claude", name: "claude", kind: "claude", role: "Lead", busy: false }];

function assistantMsg(overrides: Partial<Message> = {}): Message {
  return {
    id: "m1",
    session_id: "s1",
    role: "assistant",
    agent: "claude",
    created_at: "2026-12-09T12:00:00Z",
    updated_at: "2026-12-09T12:00:05Z",
    finished: true,
    parts: [{ type: "text", text: "All checks passed." }],
    ...overrides,
  };
}

describe("Timeline turn_end state rendering", () => {
  for (const tc of [
    { end: "done", tone: "text-success-foreground" },
    { end: "handoff", tone: "text-muted-foreground" },
    { end: "blocked", tone: "text-warning-foreground" },
  ] as const) {
    test(`renders ${tc.end} badge in AgentTurn header`, () => {
      const html = renderToStaticMarkup(createElement(MessageView, { m: assistantMsg({ turn_end: tc.end }), roster, theme: null }));
      expect(html).toContain(`data-turn-end="${tc.end}"`);
      expect(html).toContain(tc.tone);
      expect(html).toMatch(new RegExp(`data-turn-end="${tc.end}"[^>]*>${tc.end}<`));
    });
  }

  for (const tc of [
    { name: "continue", overrides: { turn_end: "continue" } },
    { name: "empty", overrides: { turn_end: "" } },
    { name: "absent", overrides: {} },
    { name: "unfinished", overrides: { finished: false, turn_end: "done" } },
    { name: "user message", overrides: { role: "user" as const, turn_end: "done" } },
  ]) {
    test(`omits badge when ${tc.name}`, () => {
      const html = renderToStaticMarkup(createElement(MessageView, { m: assistantMsg(tc.overrides), roster, theme: null }));
      expect(html).not.toContain("data-turn-end=");
    });
  }

  test("uses the final message turn_end across a multi-message turn", () => {
    const messages: Message[] = [
      assistantMsg({ id: "m1", parts: [{ type: "tool_call", id: "c1", name: "bash", summary: "go test" }] }),
      assistantMsg({ id: "m2", parts: [{ type: "tool_result", tool_call_id: "c1", name: "bash", output: "ok" }] }),
      assistantMsg({ id: "m3", parts: [{ type: "text", text: "Handed off to codex." }], turn_end: "handoff" }),
    ];
    const html = renderToStaticMarkup(
      createElement(Timeline, {
        messages,
        roster,
        theme: null,
        more: false,
        onOlder: async () => {},
        changes: null,
        onOpenDiff: () => {},
      }),
    );
    expect(html).toContain('data-turn-end="handoff"');
  });

  test("does not leak an earlier done badge when a later message in the turn ended with continue", () => {
    const messages: Message[] = [
      assistantMsg({ id: "m1", parts: [{ type: "text", text: "Step one." }], turn_end: "done" }),
      assistantMsg({ id: "m2", parts: [{ type: "text", text: "Continuing." }], turn_end: "continue" }),
    ];
    const html = renderToStaticMarkup(
      createElement(Timeline, {
        messages,
        roster,
        theme: null,
        more: false,
        onOlder: async () => {},
        changes: null,
        onOpenDiff: () => {},
      }),
    );
    expect(html).not.toContain("data-turn-end=");
  });
});

describe("Timeline container metadata", () => {
  test("exposes data-message-count on the timeline scroll container", () => {
    const messages: Message[] = [
      assistantMsg({ id: "m1", parts: [{ type: "text", text: "One." }] }),
      assistantMsg({ id: "m2", parts: [{ type: "text", text: "Two." }] }),
    ];
    const html = renderToStaticMarkup(
      createElement(Timeline, {
        messages,
        roster,
        theme: null,
        more: false,
        onOlder: async () => {},
        changes: null,
        onOpenDiff: () => {},
      }),
    );
    expect(html).toContain('data-message-count="2"');
  });
});
