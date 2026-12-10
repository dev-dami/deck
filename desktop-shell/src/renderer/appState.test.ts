import { Store } from "@web/controller";
import type { Approval, Message, Session } from "@web/protocol";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import {
  addLocalNotice,
  addNotice,
  attachProject,
  dispatchUi,
  draftOf,
  dropProject,
  projectState,
  roomsBySource,
  setDraft,
  setEngine,
  showProject,
  subscribe,
} from "./appState";
import { loadDraft } from "./drafts";
import { RoomMetaStore } from "./roomMeta";

const s = (id: string, last_text = ""): Session => ({
  id,
  title: id,
  updated_at: "2026-10-19T09:00:00Z",
  busy: false,
  pending: 0,
  mode: "ask",
  last_text,
});

const msg = (id: string, session_id: string, text: string): Message => ({
  id,
  session_id,
  role: "assistant",
  agent: "claude-1",
  created_at: "2026-10-19T09:00:00Z",
  updated_at: "2026-10-19T09:00:00Z",
  finished: false,
  parts: [{ type: "text", text }],
});

function memoryStorage(): Storage {
  const m = new Map<string, string>();
  return {
    get length() {
      return m.size;
    },
    key: (i) => [...m.keys()][i] ?? null,
    getItem: (k) => m.get(k) ?? null,
    setItem: (k, v) => {
      m.set(k, String(v));
    },
    removeItem: (k) => {
      m.delete(k);
    },
    clear: () => m.clear(),
  };
}

// A Deck's store with two threads loaded.
function deck(): Store {
  const store = new Store();
  store.dispatch({ type: "sessions.loaded", sessions: [s("a"), s("b")] });
  return store;
}

describe("the per-project app state", () => {
  beforeEach(() => {
    vi.stubGlobal("window", { localStorage: memoryStorage() });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  test("each project keeps its own open thread and panel", () => {
    attachProject("p1", "folder:/one", deck());
    attachProject("p2", "folder:/two", deck());
    dispatchUi("p1", { type: "open", id: "a" });
    dispatchUi("p1", { type: "panel", panel: "changes" });
    dispatchUi("p2", { type: "open", id: "b" });
    expect(projectState("p1").ui).toMatchObject({ openId: "a", panel: "changes" });
    expect(projectState("p2").ui).toMatchObject({ openId: "b", panel: null });
    dropProject("p1");
    dropProject("p2");
  });

  test("a background thread's tokens mark it unread, with or without a Shell", () => {
    const store = deck();
    attachProject("p3", "folder:/three", store);
    dispatchUi("p3", { type: "open", id: "a" });
    store.dispatch({ type: "event", event: { e: "message.created", p: msg("m1", "b", "hel") } });
    store.dispatch({ type: "event", event: { e: "message.created", p: msg("m2", "a", "lo") } });
    expect(projectState("p3").ui.unread).toEqual({ b: true });
    // The marks stay while the project is open; opening the thread reads it.
    dispatchUi("p3", { type: "open", id: "b" });
    expect(projectState("p3").ui.unread).toEqual({});
    dropProject("p3");
  });

  test("a closed project is forgotten and its Deck no longer feeds it", () => {
    const store = deck();
    attachProject("p4", "folder:/four", store);
    dispatchUi("p4", { type: "open", id: "a" });
    dropProject("p4");
    store.dispatch({ type: "event", event: { e: "message.created", p: msg("m1", "b", "x") } });
    expect(projectState("p4").ui.openId).toBeNull();
    expect(projectState("p4").ui.unread).toEqual({});
  });

  test("an unchanged state notifies nobody", () => {
    attachProject("p5", "folder:/five", deck());
    let calls = 0;
    const off = subscribe(() => calls++);
    const before = projectState("p5");
    dispatchUi("p5", { type: "palette", open: false });
    setEngine("p5", null);
    setDraft("p5", "a", "");
    expect(calls).toBe(0);
    expect(projectState("p5")).toBe(before);
    dispatchUi("p5", { type: "palette", open: true });
    expect(calls).toBe(1);
    off();
    dropProject("p5");
  });

  test("drafts are kept per thread and persist under the project's source", () => {
    attachProject("p6", "folder:/six", deck());
    setDraft("p6", "a", "fix the limiter");
    setDraft("p6", "", "a new thread");
    expect(draftOf("p6", "a")).toBe("fix the limiter");
    expect(draftOf("p6", "b")).toBe("");
    expect(loadDraft("folder:/six", "a")).toBe("fix the limiter");
    dropProject("p6");
    // The same folder opened again, under a new key, finds its drafts.
    attachProject("p7", "folder:/six", deck());
    expect(draftOf("p7", "a")).toBe("fix the limiter");
    expect(draftOf("p7", "")).toBe("a new thread");
    dropProject("p7");
  });

  test("each room's status is kept with the project, and the sidebar reads it by source", () => {
    const store = deck();
    attachProject("r1", "folder:/r1", store);
    expect(projectState("r1").rooms["a"]?.state).toBe("idle");
    store.dispatch({ type: "event", event: { e: "busy", p: { session_id: "a", busy: true } } });
    expect(projectState("r1").rooms["a"]?.state).toBe("working");
    const working = projectState("r1").rooms["a"];
    // A token elsewhere keeps the room's status object.
    store.dispatch({ type: "event", event: { e: "message.created", p: msg("m1", "b", "x") } });
    expect(projectState("r1").rooms["a"]).toBe(working);
    expect(roomsBySource()["folder:/r1"]).toBe(projectState("r1").rooms);
    dropProject("r1");
    expect(roomsBySource()["folder:/r1"]).toBeUndefined();
  });

  test("needs-you stays when the room is opened; done goes", () => {
    const store = deck();
    attachProject("r2", "folder:/r2", store);
    const a: Approval = {
      id: "p1",
      session_id: "a",
      agent: "claude-1",
      kind: "command",
      description: "Run a command",
      command: "go test",
      created_at: "2026-10-19T09:00:00Z",
    };
    store.dispatch({ type: "event", event: { e: "approval.requested", p: a } });
    expect(projectState("r2").rooms["a"]).toMatchObject({ state: "needs-you", label: "Approve command" });
    dispatchUi("r2", { type: "open", id: "a" });
    expect(projectState("r2").rooms["a"]?.state).toBe("needs-you");
    store.dispatch({ type: "event", event: { e: "approval.resolved", p: { id: "p1", session_id: "a", granted: true } } });
    expect(projectState("r2").rooms["a"]?.state).toBe("idle");
    // b finishes out of sight: done until the person opens it.
    store.dispatch({ type: "event", event: { e: "session.updated", p: s("b", "all done") } });
    expect(projectState("r2").rooms["b"]).toMatchObject({ state: "done", label: "Finished" });
    dispatchUi("r2", { type: "open", id: "b" });
    expect(projectState("r2").rooms["b"]?.state).toBe("idle");
    dropProject("r2");
  });

  test("a room open in a project off screen gathers news", () => {
    const store = deck();
    attachProject("r3", "folder:/r3", store);
    attachProject("r4", "folder:/r4", deck());
    dispatchUi("r3", { type: "open", id: "a" });
    showProject("r4");
    store.dispatch({ type: "event", event: { e: "session.updated", p: s("a", "finished") } });
    expect(projectState("r3").rooms["a"]?.state).toBe("done");
    // Back on screen, the open room is read.
    showProject("r3");
    expect(projectState("r3").rooms["a"]?.state).toBe("idle");
    dropProject("r3");
    dropProject("r4");
  });

  test("a notice toasts only for the room on screen; the others wait in the inbox", () => {
    const store = deck();
    attachProject("r5", "folder:/r5", store);
    dispatchUi("r5", { type: "open", id: "a" });
    const overlap = "codex-2 and claude-1 both changed auth.go in the last few minutes; one may undo the other";
    store.dispatch({ type: "event", event: { e: "notice", p: { session_id: "a", text: "on screen" } } });
    store.dispatch({ type: "event", event: { e: "notice", p: { session_id: "b", text: overlap } } });
    store.dispatch({ type: "event", event: { e: "notice", p: { session_id: "", text: "for everyone" } } });
    expect(store.state.toasts.map((t) => t.text)).toEqual(["on screen", "for everyone"]);
    expect(projectState("r5").notices.map((n) => [n.session, n.seen])).toEqual([
      ["a", true],
      ["b", false],
    ]);
    expect(projectState("r5").rooms["b"]).toMatchObject({ state: "overlap", label: "codex-2 and claude-1 both changed auth.go" });
    // Opening the room sees the notice.
    dispatchUi("r5", { type: "open", id: "b" });
    expect(projectState("r5").rooms["b"]?.state).toBe("idle");
    expect(addNotice("r5", { session_id: "b", text: "seen at once" })).toBe(true);
    dropProject("r5");
    // A dropped project's store toasts every notice again.
    store.dispatch({ type: "event", event: { e: "notice", p: { session_id: "b", text: "late" } } });
    expect(store.state.toasts.at(-1)?.text).toBe("late");
  });

  test("a Deck that marks its rooms: its attention and its overlap marks feed the status", () => {
    const store = deck();
    const rooms = new RoomMetaStore();
    attachProject("r6", "folder:/r6", store, { changes: async () => [], rooms, capabilities: () => ["ArchiveSession"] });
    rooms.apply({ k: "session", id: "a", attention: "question", branch: "", archived: false, parent: "", lead: null });
    expect(projectState("r6").rooms["a"]).toMatchObject({ state: "needs-you", label: "Answer a question" });
    rooms.apply({ k: "session", id: "a", attention: "", branch: "", archived: false, parent: "", lead: null });
    expect(projectState("r6").rooms["a"]?.state).toBe("idle");
    // The rpc client keeps the mark just before the notice reaches the store.
    rooms.apply({ k: "note", session: "b", note: { text: "codex-2 touches auth.go too", via: "overlap" } });
    store.dispatch({ type: "event", event: { e: "notice", p: { session_id: "b", text: "codex-2 touches auth.go too" } } });
    expect(projectState("r6").rooms["b"]).toMatchObject({ state: "overlap", label: "codex-2 touches auth.go too" });
    // Overlap words without the mark are a plain notice.
    const words = "claude-1 and codex-2 both changed a.go in the last few minutes; one may undo the other";
    store.dispatch({ type: "event", event: { e: "notice", p: { session_id: "a", text: words } } });
    expect(projectState("r6").rooms["a"]?.state).toBe("idle");
    expect(projectState("r6").notices.map((n) => n.via)).toEqual(["overlap", ""]);
    // The shell's own note shows in the room and never toasts.
    addLocalNotice("r6", "a", "You reverted a.go");
    expect(projectState("r6").notices.at(-1)).toMatchObject({ session: "a", text: "You reverted a.go", via: "local" });
    expect(store.state.toasts).toEqual([]);
    dropProject("r6");
  });

  test("the engine state is the project's", () => {
    attachProject("p8", "folder:/eight", deck());
    const stop = { message: "Deck stopped (exit 3).", stderr: ["panic: boom"] };
    setEngine("p8", stop);
    expect(projectState("p8").engine).toBe(stop);
    expect(projectState("p9").engine).toBeNull();
    setEngine("p8", null);
    expect(projectState("p8").engine).toBeNull();
    dropProject("p8");
  });

  test("streaming assistant deltas in the open room preserve room status without spurious notify, while user messages and background messages update status", () => {
    const store = deck();
    const rooms = new RoomMetaStore();
    attachProject("stream1", "folder:/stream1", store, { changes: async () => [], rooms, capabilities: () => ["ArchiveSession"] });
    dispatchUi("stream1", { type: "open", id: "a" });
    store.dispatch({ type: "event", event: { e: "message.created", p: msg("m1", "a", "hi") } });
    // Put room a into engine error state at 09:00:00Z.
    rooms.apply({ k: "session", id: "a", attention: "error", branch: "", archived: false, parent: "", lead: null });
    expect(projectState("stream1").rooms["a"]?.state).toBe("needs-you");
    const statusBefore = projectState("stream1").rooms["a"];
    let calls = 0;
    const off = subscribe(() => calls++);
    // Streaming assistant updates to open room do not change unread or room status, so subscribers are not spammed.
    for (let i = 0; i < 5; i++) {
      store.dispatch({
        type: "event",
        event: {
          e: "message.updated",
          p: { ...msg("m1", "a", `hi ${i}`), updated_at: `2026-10-19T09:00:0${i + 1}Z` },
        },
      });
    }
    expect(projectState("stream1").rooms["a"]).toBe(statusBefore);
    expect(calls).toBe(0);
    // A user message newer than 09:00:00Z advances actedAt and clears the engine error status.
    store.dispatch({
      type: "event",
      event: {
        e: "message.created",
        p: {
          id: "u1",
          session_id: "a",
          role: "user",
          created_at: "2026-10-19T09:01:00Z",
          updated_at: "2026-10-19T09:01:00Z",
          finished: true,
          parts: [{ type: "text", text: "try again" }],
        },
      },
    });
    expect(projectState("stream1").rooms["a"]?.state).toBe("idle");
    expect(calls).toBe(1);
    // A background room message still marks it unread and notifies.
    store.dispatch({ type: "event", event: { e: "message.created", p: msg("mb1", "b", "done") } });
    expect(projectState("stream1").ui.unread).toEqual({ b: true });
    expect(projectState("stream1").rooms["b"]?.state).toBe("done");
    expect(calls).toBe(2);
    off();
    dropProject("stream1");
  });

  test("nested synchronous dispatches restore outer lastMsg cleanly", () => {
    const store = deck();
    const rooms = new RoomMetaStore();
    // Subscribe BEFORE attachProject so the nested dispatch runs before appState's feed listener sees outer lastMsg.
    let nested = false;
    const offStore = store.subscribe(() => {
      if (!nested && store.state.messages["a"]?.some((m) => m.id === "u-outer")) {
        nested = true;
        store.dispatch({ type: "event", event: { e: "message.created", p: msg("m-inner", "b", "side") } });
      }
    });
    attachProject("nest1", "folder:/nest1", store, { changes: async () => [], rooms, capabilities: () => ["ArchiveSession"] });
    dispatchUi("nest1", { type: "open", id: "a" });
    store.dispatch({ type: "event", event: { e: "message.created", p: msg("m1", "a", "hi") } });
    rooms.apply({ k: "session", id: "a", attention: "error", branch: "", archived: false, parent: "", lead: null });
    expect(projectState("nest1").rooms["a"]?.state).toBe("needs-you");

    store.dispatch({
      type: "event",
      event: {
        e: "message.created",
        p: {
          id: "u-outer",
          session_id: "a",
          role: "user",
          created_at: "2026-10-19T09:05:00Z",
          updated_at: "2026-10-19T09:05:00Z",
          finished: true,
          parts: [{ type: "text", text: "go" }],
        },
      },
    });
    expect(nested).toBe(true);
    expect(projectState("nest1").rooms["a"]?.state).toBe("idle");
    expect(projectState("nest1").rooms["b"]?.state).toBe("done");
    offStore();
    dropProject("nest1");
  });

  test("onMessages updates room status even before sessionsLoaded is true", () => {
    const store = new Store();
    attachProject("preload1", "folder:/preload1", store);
    // Session arrives via event before sessions.loaded has been dispatched.
    store.dispatch({ type: "event", event: { e: "session.created", p: s("early") } });
    expect(store.state.sessionsLoaded).toBe(false);
    store.dispatch({ type: "event", event: { e: "message.created", p: msg("m1", "early", "hello") } });
    expect(projectState("preload1").ui.unread).toEqual({ early: true });
    expect(projectState("preload1").rooms["early"]?.state).toBe("done");
    dropProject("preload1");
  });
});
