import { afterEach, describe, expect, test } from "bun:test";
import { type ComponentChild, render } from "preact";
import type { Controller } from "../controller";
import { ChatTranscript } from "../hosted/ChatTranscript";
import type { AgentLine, Message } from "../protocol";
import { initialState } from "../state";
import { ControllerContext } from "./hooks";
import { MessageView } from "./MessageView";

interface FakeNode {
  nodeType: number;
  tagName?: string;
  data?: string;
  attrs: Record<string, string>;
  style: Record<string, string>;
  className: string;
  parentNode: FakeNode | null;
  childNodes: FakeNode[];
  readonly firstChild: FakeNode | null;
  readonly nextSibling: FakeNode | null;
  appendChild(child: FakeNode): FakeNode;
  insertBefore(child: FakeNode, ref: FakeNode | null): FakeNode;
  removeChild(child: FakeNode): FakeNode;
  setAttribute(name: string, value: string): void;
  removeAttribute(name: string): void;
  addEventListener(): void;
  removeEventListener(): void;
}

function makeNode(nodeType: number, tagOrData: string): FakeNode {
  const node: FakeNode = {
    nodeType,
    ...(nodeType === 1 ? { tagName: tagOrData.toUpperCase() } : { data: tagOrData }),
    attrs: {},
    style: {},
    className: "",
    parentNode: null,
    childNodes: [],
    get firstChild() {
      return this.childNodes[0] ?? null;
    },
    get nextSibling() {
      if (this.parentNode === null) return null;
      const idx = this.parentNode.childNodes.indexOf(this);
      return idx >= 0 ? (this.parentNode.childNodes[idx + 1] ?? null) : null;
    },
    appendChild(child) {
      return this.insertBefore(child, null);
    },
    insertBefore(child, ref) {
      if (child.parentNode !== null) child.parentNode.removeChild(child);
      child.parentNode = this;
      const idx = ref === null ? -1 : this.childNodes.indexOf(ref);
      if (idx === -1) this.childNodes.push(child);
      else this.childNodes.splice(idx, 0, child);
      return child;
    },
    removeChild(child) {
      const idx = this.childNodes.indexOf(child);
      if (idx >= 0) this.childNodes.splice(idx, 1);
      child.parentNode = null;
      return child;
    },
    setAttribute(name, value) {
      if (name === "class") this.className = value;
      this.attrs[name] = value;
    },
    removeAttribute(name) {
      if (name === "class") this.className = "";
      delete this.attrs[name];
    },
    addEventListener() {},
    removeEventListener() {},
  };
  return node;
}

function textOf(node: FakeNode): string {
  if (node.nodeType === 3) return node.data ?? "";
  return node.childNodes.map(textOf).join("");
}

function findAll(node: FakeNode, pred: (n: FakeNode) => boolean): FakeNode[] {
  const out: FakeNode[] = [];
  if (pred(node)) out.push(node);
  for (const child of node.childNodes) out.push(...findAll(child, pred));
  return out;
}

const origDocument = globalThis.document;

function renderTree(vnode: ComponentChild): FakeNode {
  const doc = {
    createElement: (tag: string) => makeNode(1, tag),
    createElementNS: (_ns: string, tag: string) => makeNode(1, tag),
    createTextNode: (text: string) => makeNode(3, text),
  };
  Object.defineProperty(globalThis, "document", {
    value: doc,
    configurable: true,
    writable: true,
  });
  const root = makeNode(1, "div");
  render(vnode, root as unknown as Element);
  return root;
}

afterEach(() => {
  Object.defineProperty(globalThis, "document", {
    value: origDocument,
    configurable: true,
    writable: true,
  });
});

const stubController = {
  state: initialState,
  store: { subscribe: () => () => {} },
} as unknown as Controller;

const roster: AgentLine[] = [
  { id: "claude", name: "claude", kind: "claude", role: "Lead", busy: false },
];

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

describe("MessageView turn_end state rendering", () => {
  for (const end of ["done", "handoff", "blocked"] as const) {
    test(`renders ${end} badge on finished assistant messages`, () => {
      const root = renderTree(
        <ControllerContext.Provider value={stubController}>
          <MessageView message={assistantMsg({ turn_end: end })} roster={roster} online={true} />
        </ControllerContext.Provider>,
      );
      const badges = findAll(root, (n) => n.attrs["data-turn-end"] !== undefined);
      expect(badges).toHaveLength(1);
      const badge = badges[0];
      expect(badge?.attrs["data-turn-end"]).toBe(end);
      expect(badge?.className).toContain(`state-${end}`);
      expect(textOf(badge as FakeNode)).toBe(end);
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
      const root = renderTree(
        <ControllerContext.Provider value={stubController}>
          <MessageView message={assistantMsg(tc.overrides)} roster={roster} online={true} />
        </ControllerContext.Provider>,
      );
      const badges = findAll(root, (n) => n.attrs["data-turn-end"] !== undefined);
      expect(badges).toHaveLength(0);
    });
  }

  test("renders badge even when agent is omitted on a finished assistant message", () => {
    const msg = assistantMsg({ turn_end: "blocked" });
    delete msg.agent;
    const root = renderTree(
      <ControllerContext.Provider value={stubController}>
        <MessageView message={msg} roster={roster} online={true} />
      </ControllerContext.Provider>,
    );
    const badges = findAll(root, (n) => n.attrs["data-turn-end"] === "blocked");
    expect(badges).toHaveLength(1);
  });
});

describe("ChatTranscript (hosted) turn_end state rendering", () => {
  for (const end of ["done", "handoff", "blocked"] as const) {
    test(`renders ${end} badge on finished assistant messages`, () => {
      const root = renderTree(<ChatTranscript messages={[assistantMsg({ turn_end: end })]} />);
      const badges = findAll(root, (n) => n.attrs["data-turn-end"] !== undefined);
      expect(badges).toHaveLength(1);
      expect(badges[0]?.attrs["data-turn-end"]).toBe(end);
      expect(badges[0]?.className).toContain(`state-${end}`);
      expect(textOf(badges[0] as FakeNode)).toBe(end);
    });
  }

  test("omits badge for continue, empty, or unfinished messages", () => {
    const root = renderTree(
      <ChatTranscript
        messages={[
          assistantMsg({ id: "m1", turn_end: "continue" }),
          assistantMsg({ id: "m2", turn_end: "" }),
          assistantMsg({ id: "m3", finished: false, turn_end: "done" }),
        ]}
      />,
    );
    const badges = findAll(root, (n) => n.attrs["data-turn-end"] !== undefined);
    expect(badges).toHaveLength(0);
  });
});
