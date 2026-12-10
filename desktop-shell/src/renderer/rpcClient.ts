import { describeError, Store } from "@web/controller";
import { Effect } from "effect";
import { type Outgoing, readAsBase64 } from "@web/images";
import type { ChangedFile, Decision, Mode, ModelChoice, QuestionAnswer, RaceEntrant, ServerEvent, ServerInfo, Session } from "@web/protocol";
import type { AppState } from "@web/state";
import { applyTheme, type ThemeTarget } from "@web/theme";
import { LiveStore } from "./live";
import { ProjectApi } from "./project";
import type { ArtifactActionOutcome, ArtifactActionRequest } from "./client";
import { limitDiagnostics, utf8Bytes } from "../shared/artifacts";
import type { ArtifactBuildInfo, ArtifactDiagnostic, ArtifactRevisionFiles, ArtifactRevisionInfo, ArtifactSummary } from "../shared/artifacts";
import type { BrowserActionResponse, BrowserCommand, DeckBridge, EngineStop, HighlightActionRequest, LocalDeck, RpcMethod, RpcStreamEvent } from "../shared/bridge";
import { Backoff, type BridgeError, bridgeError, type RpcError, runPromise } from "../shared/effect";
import { callMessage, RESUBSCRIBE, rpcEffect } from "./rpcEffect";
import type { DeckClient } from "./client";
import type { Level } from "./orchestration";
import { getPrefs } from "./prefs";
import type { Profile, ProfileScope } from "./profiles";
import { RoomMetaStore } from "./roomMeta";
import {
  type FileList,
  type ImageBytes,
  type SearchHit,
  toApprovals,
  toBrowserActionResponse,
  toBrowserState,
  toCapabilities,
  toChanges,
  toEvent,
  toFileList,
  toFiles,
  toArtifactPage,
  toArtifactSummary,
  toArtifacts,
  toHighlightItem,
  toHighlights,
  toRevisions,
  toImage,
  toMessages,
  toModels,
  toProfiles,
  toQueue,
  toRoom,
  toRooms,
  toRoster,
  toSearchHits,
  toSession,
  toSessions,
  toTheme,
} from "./rpcMap";

const PAGE = 100;
// Lists and files are read page by page; this many pages is more than the engine keeps.
const ARTIFACT_PAGES = 200;
const ARTIFACT_READ_BYTES = 256 << 10;
// Names the React and esbuild the app builds with, for the build report.
const ARTIFACT_RUNTIME = "react-19.2.0+esbuild-wasm-0.28.2";

// What a local Deck can do: everything but device pairing. It allows yolo,
// because the caller is the person at this machine (pkg/rpc SetMode).
const FEATURES = ["images", "edit", "changes", "queue", "models"];

// A Deck on this machine over deck serve --rpc, through main's gRPC client.
// It keeps the same AppState as the v2 Controller with the shared reducer.
// Unlike v2, the event stream carries every session's events, so a thread
// in the background updates live, and it resumes by (epoch, seq).
export class RpcDeckClient implements DeckClient {
  readonly store = new Store();
  private openId: string | null = null;
  private epoch = "";
  private seq = 0;
  private stopped = false;
  private readonly instance = crypto.randomUUID();
  private reports = 0;
  // The engine stopped by itself; restart() starts it again.
  private halted = false;
  private restarting = false;
  // Asks for the event stream again after it ended (RESUBSCRIBE).
  private readonly resubscribe = new Backoff(RESUBSCRIBE);
  private themeVars: string[] = [];
  private readonly off: () => void;
  // The optional methods the Deck serves, from Info.
  private caps: readonly string[] = [];
  // Each image part asked for, by session, message and index; a failure is
  // forgotten so the next look asks again.
  private readonly images = new Map<string, Promise<ImageBytes | null>>();

  readonly project: ProjectApi;
  readonly rooms = new RoomMetaStore();
  readonly live = new LiveStore();

  constructor(
    private readonly bridge: DeckBridge,
    readonly deck: LocalDeck,
    private readonly theme: ThemeTarget | null,
    private readonly onEngine: (stop: EngineStop | null) => void = () => {},
  ) {
    this.project = new ProjectApi(bridge, deck.id, (id) => this.ensureLoaded(id));
    this.off = bridge.onRpc((id, ev) => {
      if (id === deck.id && !this.stopped) this.onStream(ev);
    });
  }

  get state(): AppState {
    return this.store.state;
  }

  start(): void {
    this.store.dispatch({ type: "auth", auth: "paired", message: null });
    void this.boot();
  }

  private toast(text: string): void {
    this.store.dispatch({ type: "toast.add", kind: "error", text });
  }

  private rpc(method: RpcMethod, request: Record<string, unknown>): Effect.Effect<unknown, RpcError | BridgeError> {
    return rpcEffect(this.bridge, this.deck.id, method, request);
  }

  // One unary call; a failure becomes a toast and null. A quiet call fails
  // with null alone.
  private call(method: RpcMethod, request: Record<string, unknown>, quiet = false): Promise<unknown> {
    return runPromise(
      this.rpc(method, request).pipe(
        Effect.catchAll((e) =>
          Effect.sync(() => {
            if (!quiet) this.toast(callMessage(e, `Deck refused ${method}.`));
            return null;
          }),
        ),
      ),
    );
  }

  private async boot(): Promise<void> {
    const info = await this.call("Info", {});
    if (info === null || this.stopped) return;
    this.caps = toCapabilities(info);
    const i = info as Record<string, unknown>;
    const server: ServerInfo = {
      version: typeof i["version"] === "string" ? i["version"] : this.deck.version,
      project: typeof i["project"] === "string" ? i["project"] : this.deck.project,
      kinds: Array.isArray(i["kinds"]) ? i["kinds"].filter((k): k is string => typeof k === "string") : [],
      allow_yolo: true,
      // Every local Deck takes video; one with ffmpeg also sends a video
      // as frames (Info.capabilities).
      features: [...FEATURES, ...(this.caps.includes("Video") ? ["video"] : []), ...(this.caps.includes("VideoFrames") ? ["video_frames"] : [])],
      server_id: this.deck.id,
      // Not a protocol v2 server.
      protocol: 0,
      headless: true,
      tunnel: "",
      theme: toTheme(i["theme"]) ?? { palette: {}, kinds: {} },
    };
    this.store.dispatch({
      type: "welcome",
      server,
      device: { id: "local", name: "This computer", expires_at: "9999-12-31T00:00:00Z" },
    });
    this.applyTheme();
    this.subscribe();
  }

  private subscribe(): void {
    void this.bridge.rpcSubscribe(this.deck.id, this.epoch, this.seq);
  }

  private onStream(ev: RpcStreamEvent): void {
    switch (ev.type) {
      case "event": {
        const e = toEvent(ev.event);
        if (e === null) return;
        if (e.k === "ready") {
          const fresh = this.epoch === "" || e.ready.resync;
          this.epoch = e.ready.epoch;
          this.seq = e.ready.seq;
          this.resubscribe.reset();
          this.store.dispatch({ type: "link", link: "online" });
          void (fresh ? this.refreshAll() : this.refreshOpen());
          return;
        }
        if (e.seq <= this.seq) return;
        this.seq = e.seq;
        if (e.k === "live") {
          this.live.apply(e.live);
          return;
        }
        if (e.room !== undefined) this.rooms.apply(e.room);
        if (e.k === "event") this.apply(e.event);
        return;
      }
      case "end": {
        // Resume from the last seq after a pause; the Deck still runs.
        this.store.dispatch({ type: "link", link: "offline" });
        this.resubscribe.after(() => this.subscribe());
        return;
      }
      case "stopped":
        // The project stays open with what it showed; the window offers a restart.
        this.halted = true;
        this.resubscribe.cancel();
        this.store.dispatch({ type: "link", link: "offline" });
        this.onEngine({ message: ev.message, stderr: ev.stderr });
        return;
      case "exit":
        this.stop();
        this.store.dispatch({ type: "reset", auth: "unpaired", message: ev.message });
        return;
    }
  }

  // Starts the stopped engine in the same folder, then resyncs from scratch:
  // the new process has a new epoch.
  async restart(): Promise<void> {
    if (!this.halted || this.stopped || this.restarting) return;
    this.restarting = true;
    const out = await runPromise(
      Effect.tryPromise({ try: () => this.bridge.restartFolder(this.deck.id), catch: bridgeError }).pipe(
        Effect.catchAll((e) => Effect.succeed({ ok: false as const, message: describeError(e.cause) })),
      ),
    );
    this.restarting = false;
    if (this.stopped) return;
    if (!out.ok) {
      this.onEngine({ message: out.message, stderr: [] });
      return;
    }
    this.halted = false;
    this.epoch = "";
    this.seq = 0;
    this.resubscribe.reset();
    this.onEngine(null);
    await this.boot();
  }

  private apply(ev: ServerEvent): void {
    this.store.dispatch({ type: "event", event: ev });
    if (ev.e === "theme.changed") this.applyTheme();
    if (ev.e === "roster.changed" && ev.p.session_id === this.openId) void this.loadRoster(ev.p.session_id);
  }

  private applyTheme(): void {
    const theme = this.state.theme;
    if (this.theme !== null && theme !== null) this.themeVars = applyTheme(this.theme, theme, this.themeVars);
  }

  private async refreshAll(): Promise<void> {
    const open = this.openId;
    await Promise.all([this.loadSessions(), this.loadApprovals(), open === null ? null : this.loadSession(open)]);
  }

  private async refreshOpen(): Promise<void> {
    if (this.openId !== null) await this.loadSession(this.openId);
  }

  private async loadSessions(): Promise<void> {
    const r = await this.call("ListSessions", {});
    if (r === null) return;
    this.rooms.load(toRooms(r));
    this.store.dispatch({ type: "sessions.loaded", sessions: toSessions(r) });
  }

  private async loadApprovals(): Promise<void> {
    const r = await this.call("Approvals", { session_id: "" });
    if (r !== null) this.store.dispatch({ type: "approvals.loaded", approvals: toApprovals(r) });
  }

  private async loadRoster(sessionId: string): Promise<void> {
    const r = await this.call("Roster", { session_id: sessionId });
    if (r !== null) this.store.dispatch({ type: "roster.loaded", sessionId, roster: toRoster(r) });
  }

  private async loadSession(sessionId: string): Promise<void> {
    const [msgs, queue] = await Promise.all([
      this.call("ListMessages", { session_id: sessionId, limit: PAGE }),
      this.call("Queue", { session_id: sessionId }),
      this.loadRoster(sessionId),
    ]);
    if (msgs !== null) this.loadedPage(sessionId, msgs, true);
    if (queue !== null) this.store.dispatch({ type: "queue.loaded", sessionId, items: toQueue(queue) });
    await this.loadLive(sessionId);
  }

  async loadLive(sessionId: string): Promise<void> {
    const stamp = this.live.browserStamp(sessionId);
    const [hl, br] = await Promise.all([
      this.serves("Highlights") ? this.call("Highlights", { session_id: sessionId }, true) : null,
      this.serves("BrowserState") ? this.call("BrowserState", { session_id: sessionId }, true) : null,
    ]);
    if (hl !== null) this.live.loadHighlights(sessionId, toHighlights(hl));
    if (this.serves("Artifacts")) {
      const list = await this.artifactList(sessionId);
      if (list !== null) this.live.loadArtifacts(sessionId, list);
    }
    const state = br === null ? null : toBrowserState(br);
    if (state !== null) this.live.loadBrowser(sessionId, state.tabs, state.available, stamp);
  }

  // Every artifact of the room, page by page; null when a page fails.
  private async artifactList(sessionId: string): Promise<ArtifactSummary[] | null> {
    const all: ArtifactSummary[] = [];
    let cursor = "";
    for (let page = 0; page < ARTIFACT_PAGES; page++) {
      const r = await this.call("Artifacts", { session_id: sessionId, cursor, limit: 0 }, true);
      if (r === null) return null;
      const got = toArtifacts(r);
      all.push(...got.items);
      if (got.next === "") return all;
      cursor = got.next;
    }
    return all;
  }

  async artifactRevisions(sessionId: string, id: string): Promise<ArtifactRevisionInfo[] | null> {
    const all: ArtifactRevisionInfo[] = [];
    let cursor = "";
    for (let page = 0; page < ARTIFACT_PAGES; page++) {
      const r = await this.optional("ArtifactRevisions", { session_id: sessionId, id, cursor, limit: 0 });
      if (r === null) return null;
      const got = toRevisions(r);
      all.push(...got.items);
      if (got.next === "") return all;
      cursor = got.next;
    }
    return all;
  }

  // The manifest of a revision, then each file whole. revision 0 is the
  // current one; the answer pins the number, and every file is read at it.
  async artifactFiles(sessionId: string, id: string, revision: number): Promise<ArtifactRevisionFiles | null> {
    const head = toArtifactPage(await this.optional("ArtifactRead", { session_id: sessionId, id, revision, path: "", offset: 0, limit: 0 }));
    if (head === null || head.info === null) return null;
    if (head.files.length > 32 || new Set(head.files).size !== head.files.length) return null;
    const files: ArtifactRevisionFiles["files"] = [];
    let total = 0;
    for (const path of head.files) {
      let content = "";
      let offset = 0;
      let complete = false;
      for (let page = 0; page < ARTIFACT_PAGES; page++) {
        const got = toArtifactPage(
          await this.optional("ArtifactRead", { session_id: sessionId, id, revision: head.revision, path, offset, limit: ARTIFACT_READ_BYTES }),
        );
        if (got === null || got.revision !== head.revision || got.path !== path) return null;
        const bytes = utf8Bytes(got.content);
        if (got.next_offset !== offset + bytes || got.next_offset > ARTIFACT_READ_BYTES || (!got.eof && bytes === 0)) return null;
        content += got.content;
        total += bytes;
        if (total > 1 << 20) return null;
        if (got.eof) { complete = true; break; }
        offset = got.next_offset;
      }
      if (!complete) return null;
      files.push({ path, content });
    }
    return { revision: head.revision, info: head.info, files };
  }

  // The build reports the engine holds for a revision, for the Errors tab.
  async artifactBuilds(sessionId: string, id: string, revision: number): Promise<ArtifactBuildInfo[] | null> {
    const head = toArtifactPage(await this.optional("ArtifactRead", { session_id: sessionId, id, revision, path: "", offset: 0, limit: 0 }));
    return head === null ? null : head.builds;
  }

  // One create, update or restore as the person. A refusal comes back as a
  // value, with the conflict when the revision was stale, not as a toast.
  async artifactAction(sessionId: string, action: ArtifactActionRequest): Promise<ArtifactActionOutcome> {
    if (!this.serves("ArtifactAction")) return { ok: false, message: "This Deck does not keep artifacts.", conflict: null };
    let r: Awaited<ReturnType<DeckBridge["rpcCall"]>>;
    try {
      r = await this.bridge.rpcCall(this.deck.id, "ArtifactAction", { session_id: sessionId, ...action });
    } catch (e) {
      return { ok: false, message: describeError(e), conflict: null };
    }
    if (!r.ok) return { ok: false, message: r.message || "Deck refused the change.", conflict: r.artifact_conflict ?? null };
    const summary = toArtifactSummary((r.value as Record<string, unknown> | null)?.["artifact"]);
    if (summary !== null) this.live.apply({ k: "artifact", artifact: summary });
    return { ok: true, summary };
  }

  // Tells the Deck how a revision built or ran, so the agents can read it.
  async reportArtifactBuild(
    sessionId: string,
    id: string,
    revision: number,
    phase: "build" | "runtime",
    ok: boolean,
    diagnostics: readonly ArtifactDiagnostic[],
  ): Promise<void> {
    this.reports += 1;
    await this.optional("ReportArtifactBuild", {
      session_id: sessionId,
      id,
      revision,
      report_id: `${this.instance}-${this.reports}`,
      runtime_version: ARTIFACT_RUNTIME,
      client_instance: this.instance,
      attempt: this.reports,
      phase,
      ok,
      diagnostics: limitDiagnostics(diagnostics),
    });
  }

  async highlightAction(sessionId: string, action: Omit<HighlightActionRequest, "session_id">): Promise<boolean> {
    const r = await this.optional("HighlightAction", { session_id: sessionId, ...action });
    if (r === null) return false;
    const item = toHighlightItem(r);
    if (item !== null) this.live.applyItem(item);
    return true;
  }

  async browserAction(sessionId: string, command: BrowserCommand): Promise<BrowserActionResponse | null> {
    const stamp = this.live.browserStamp(sessionId);
    const r = await this.optional("BrowserAction", { session_id: sessionId, command });
    const res = r === null ? null : toBrowserActionResponse(r);
    // A closed tab is gone; its delta says so, and a late answer must not bring it back.
    if (res?.tab != null && command.action !== "close") this.live.applyTab(res.tab, stamp);
    return res;
  }

  private loadedPage(sessionId: string, r: unknown, latest: boolean): boolean {
    const page = r as Record<string, unknown>;
    const more = page["more"] === true;
    const cursor = typeof page["cursor"] === "string" && page["cursor"] !== "" ? page["cursor"] : null;
    this.store.dispatch({ type: "messages.loaded", sessionId, messages: toMessages(r), more, cursor, latest });
    return more;
  }

  // ---- DeckClient -----------------------------------------------------------

  async openSession(id: string): Promise<void> {
    if (this.openId === id) return;
    this.openId = id;
    // No focus call: the stream already carries every session's events.
    await this.loadSession(id);
  }

  // Loads a session's latest messages once, without opening it (the side
  // chat reads its own thread beside the open one).
  async ensureLoaded(id: string): Promise<void> {
    if (this.state.pages[id] === undefined) await this.loadSession(id);
  }

  closeSession(): void {
    this.openId = null;
  }

  async loadOlder(sessionId: string): Promise<boolean> {
    const page = this.state.pages[sessionId];
    if (page === undefined || !page.more || page.cursor === null) return false;
    const r = await this.call("ListMessages", { session_id: sessionId, before: page.cursor, limit: PAGE });
    return r === null ? false : this.loadedPage(sessionId, r, false);
  }

  async createSession(title?: string, isolate = false, level?: Level): Promise<Session | null> {
    if (isolate && !this.serves("IsolateSession")) return null;
    // The workflow's level, else the one Settings › Agents gives new
    // threads; a Deck from before levels ignores it.
    const r = await this.call("CreateSession", { title: title ?? "", isolate, level: level ?? getPrefs().orchestration });
    const s = toSession(r);
    if (s === null) return null;
    const room = toRoom(r);
    if (room !== null) this.rooms.apply(room);
    this.store.dispatch({ type: "event", event: { e: "session.created", p: s } });
    return s;
  }

  async renameSession(id: string, title: string): Promise<void> {
    await this.call("RenameSession", { session_id: id, title });
  }

  async deleteSession(id: string): Promise<boolean> {
    if ((await this.call("DeleteSession", { session_id: id })) === null) return false;
    const s = this.state.sessions.find((x) => x.id === id);
    if (s !== undefined) this.store.dispatch({ type: "event", event: { e: "session.deleted", p: s } });
    this.live.drop(id);
    return true;
  }

  // Sent once: deck.v1 Send has no idempotency key, so a retry could post
  // the prompt twice. The draft stays in the composer on failure. A video
  // goes by its path when the window knows it (the engine reads the file
  // on this machine), else as its bytes.
  async send(sessionId: string, text: string, images: Outgoing[]): Promise<boolean> {
    const out: Record<string, unknown>[] = [];
    for (const im of images) {
      const one: Record<string, unknown> = { name: im.name, mime: im.mime, label: im.label ?? "", frames: im.frames === true };
      if (im.path !== undefined && im.path !== "") one["path"] = im.path;
      // Base64 in a bytes field; the proto encoder in main decodes it.
      else one["data"] = im.data_b64 ?? (im.file !== undefined ? await readAsBase64(im.file) : "");
      out.push(one);
    }
    const r = await this.call("Send", { session_id: sessionId, text, images: out });
    return r !== null;
  }

  async editMessage(sessionId: string, messageId: string, text: string): Promise<boolean> {
    return (await this.call("EditMessage", { session_id: sessionId, message_id: messageId, text })) !== null;
  }

  async continueRun(sessionId: string): Promise<void> {
    await this.call("Continue", { session_id: sessionId });
  }

  async cancel(sessionId: string): Promise<void> {
    await this.call("Cancel", { session_id: sessionId });
  }

  async interrupt(sessionId: string, agentId: string): Promise<void> {
    await this.call("Interrupt", { session_id: sessionId, agent: agentId });
  }

  async steer(sessionId: string, itemId: string): Promise<void> {
    await this.call("Steer", { session_id: sessionId, item_id: itemId });
  }

  async cancelQueued(sessionId: string, itemId: string): Promise<void> {
    await this.call("CancelQueued", { session_id: sessionId, item_id: itemId });
  }

  async answerApproval(sessionId: string, id: string, decision: Decision, answers?: QuestionAnswer[]): Promise<void> {
    const r = await this.call("Answer", { session_id: sessionId, id, decision, answers: answers ?? [] });
    if (r !== null) this.store.dispatch({ type: "approval.dropped", id });
  }

  async setMode(sessionId: string, mode: Mode): Promise<boolean> {
    if ((await this.call("SetMode", { session_id: sessionId, mode })) === null) return false;
    this.store.dispatch({ type: "mode.loaded", sessionId, mode });
    return true;
  }

  // Quiet: the pickers say themselves when a kind could not be listed.
  async listModels(sessionId: string, kind: string, refresh = false): Promise<ModelChoice[] | null> {
    const r = await this.call("Models", { session_id: sessionId, kind, refresh }, true);
    return r === null ? null : toModels(r);
  }

  async setModel(sessionId: string, kind: string, model: string, effort?: string): Promise<void> {
    await this.call("SetModel", { session_id: sessionId, kind, model, effort: effort ?? "" });
    await this.loadRoster(sessionId);
  }

  async changes(sessionId: string): Promise<ChangedFile[] | null> {
    const r = await this.call("Changes", { session_id: sessionId });
    return r === null ? null : toChanges(r);
  }

  // ---- the room calls: each a no-op when the Deck lacks its method -------

  capabilities(): readonly string[] {
    return this.caps;
  }

  private serves(method: RpcMethod): boolean {
    return this.caps.includes(method);
  }

  // One optional call: null when the Deck does not serve it, as when it fails.
  private optional(method: RpcMethod, request: Record<string, unknown>): Promise<unknown> {
    return this.serves(method) ? this.call(method, request) : Promise.resolve(null);
  }

  async isolateSession(sessionId: string): Promise<boolean> {
    return (await this.optional("IsolateSession", { session_id: sessionId })) !== null;
  }

  async applyIsolated(sessionId: string): Promise<string[] | null> {
    const r = await this.optional("ApplyIsolated", { session_id: sessionId });
    return r === null ? null : toFiles(r);
  }

  async undoApply(sessionId: string): Promise<string[] | null> {
    const r = await this.optional("UndoApply", { session_id: sessionId });
    return r === null ? null : toFiles(r);
  }

  async unisolate(sessionId: string): Promise<boolean> {
    return (await this.optional("UnisolateSession", { session_id: sessionId })) !== null;
  }

  async revertFiles(sessionId: string, paths: string[], since = 0): Promise<string[] | null> {
    const r = await this.optional("RevertFiles", { session_id: sessionId, since, paths });
    return r === null ? null : toFiles(r);
  }

  async undoRevert(sessionId: string): Promise<boolean> {
    return (await this.optional("UndoRevert", { session_id: sessionId })) !== null;
  }

  async archiveSession(sessionId: string): Promise<boolean> {
    return this.markArchived(sessionId, true, await this.optional("ArchiveSession", { session_id: sessionId }));
  }

  async unarchiveSession(sessionId: string): Promise<boolean> {
    return this.markArchived(sessionId, false, await this.optional("UnarchiveSession", { session_id: sessionId }));
  }

  // The room shows its new state at once; session_updated may come later.
  private markArchived(id: string, archived: boolean, answer: unknown): boolean {
    if (answer === null) return false;
    const m = this.rooms.get(id);
    this.rooms.apply({ k: "session", id, attention: m.attention, branch: m.branch, archived, parent: m.parent, lead: m.lead });
    return true;
  }

  async startRace(sessionId: string, brief: string, entrants: RaceEntrant[], judge = false): Promise<string | null> {
    // An engine from before entrants reads kind and count: they say the
    // same race when every entrant is one plain kind.
    const first = entrants[0]?.agent ?? "";
    const plain = entrants.every((e) => e.agent === first && e.model === undefined && e.effort === undefined);
    const old = plain ? { kind: first, count: entrants.length } : {};
    const r = await this.optional("StartRace", { session_id: sessionId, brief, entrants, judge, ...old });
    if (r === null) return null;
    const id = (r as Record<string, unknown>)["task_id"];
    return typeof id === "string" ? id : null;
  }

  async listFiles(sessionId: string, query: string, limit = 0): Promise<FileList | null> {
    const r = await this.optional("ListFiles", { session_id: sessionId, query, limit });
    return r === null ? null : toFileList(r);
  }

  readImage(sessionId: string, messageId: string, index: number): Promise<ImageBytes | null> {
    if (!this.serves("ReadImage")) return Promise.resolve(null);
    const key = `${sessionId}/${messageId}/${index}`;
    let p = this.images.get(key);
    if (p === undefined) {
      p = this.call("ReadImage", { session_id: sessionId, message_id: messageId, index }, true).then((r) => {
        const img = r === null ? null : toImage(r);
        if (img === null) this.images.delete(key);
        return img;
      });
      this.images.set(key, p);
    }
    return p;
  }

  async searchMessages(query: string, limit = 0): Promise<SearchHit[] | null> {
    if (!this.serves("SearchMessages")) return null;
    const r = await this.call("SearchMessages", { query, limit }, true);
    return r === null ? null : toSearchHits(r);
  }

  async listProfiles(): Promise<Profile[] | null> {
    if (!this.serves("ListProfiles")) return null;
    const r = await this.call("ListProfiles", {}, true);
    return r === null ? null : toProfiles(r);
  }

  // The Deck checks the profile (SaveProfile); its reason comes back for
  // the editor to show by the fields, not as a toast.
  async saveProfile(p: Profile): Promise<{ ok: true } | { ok: false; message: string }> {
    if (!this.serves("SaveProfile")) return { ok: false, message: "This Deck does not keep profiles." };
    return runPromise(
      Effect.match(this.rpc("SaveProfile", { profile: { ...p } }), {
        onFailure: (e) => ({ ok: false as const, message: callMessage(e, "Deck refused the profile.") }),
        onSuccess: () => ({ ok: true as const }),
      }),
    );
  }

  async deleteProfile(name: string, scope: ProfileScope): Promise<boolean> {
    return (await this.optional("DeleteProfile", { name, scope })) !== null;
  }

  // Closes the folder: main closes the Deck's stdin and it stops.
  forget(message: string | null = null): void {
    this.project.dispose();
    if (!this.stopped) void this.bridge.closeFolder(this.deck.id);
    this.stop();
    this.store.dispatch({ type: "reset", auth: "unpaired", message });
  }

  private stop(): void {
    this.stopped = true;
    this.resubscribe.cancel();
    this.off();
  }
}
