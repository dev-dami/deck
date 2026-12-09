import type { Store } from "@web/controller";
import type { ArtifactBuildInfo, ArtifactConflict, ArtifactDiagnostic, ArtifactRevisionFiles, ArtifactRevisionInfo, ArtifactSummary } from "../shared/artifacts";
import type { BrowserActionResponse, BrowserCommand, HighlightActionRequest } from "../shared/bridge";
import type { Outgoing } from "@web/images";
import type { ChangedFile, Decision, Mode, ModelChoice, QuestionAnswer, RaceEntrant, Session } from "@web/protocol";
import type { AppState } from "@web/state";
import type { Profile, ProfileScope } from "./profiles";
import type { ProjectApi } from "./project";
import type { LiveStore } from "./live";
import type { RoomMetaStore } from "./roomMeta";
import type { FileList, ImageBytes, SearchHit } from "./rpcMap";
import type { Level } from "./orchestration";

// What the window needs from a Deck, whatever the transport. The phone
// client's Controller (protocol v2 through main's socket) has this shape;
// RpcDeckClient (deck serve --rpc through main's gRPC client) implements it
// too. Both keep the same AppState, so the UI renders one state.
// One change to an artifact as the person: restore an earlier revision, or
// update with the whole new file set.
export type ArtifactActionRequest =
  | { action: "restore"; id: string; base_revision: number; restore_revision: number; note?: string }
  | { action: "update"; id: string; base_revision: number; title: string; entrypoint: string; files: { path: string; content: string }[]; note?: string };

// What the Deck answered: the artifact's new state, or why it refused. A
// stale revision carries the conflict, so the panel can offer a reload.
export type ArtifactActionOutcome =
  | { ok: true; summary: ArtifactSummary | null }
  | { ok: false; message: string; conflict: ArtifactConflict | null };

export interface DeckClient {
  readonly store: Store;
  readonly state: AppState;
  // Git, usage and terminals: a local Deck only.
  readonly project?: ProjectApi;
  openSession(id: string): Promise<void>;
  closeSession(): void;
  loadOlder(id: string): Promise<boolean>;
  // isolate starts the thread on a worktree and branch of its own (a local
  // Deck that serves IsolateSession); level is its orchestration level, the
  // one Settings gives new threads when unset (a local Deck only).
  createSession(title?: string, isolate?: boolean, level?: Level): Promise<Session | null>;
  renameSession(id: string, title: string): Promise<void>;
  deleteSession(id: string): Promise<boolean>;
  // A video among images is uploaded (or, to a local Deck, sent by path).
  send(sessionId: string, text: string, images: Outgoing[]): Promise<boolean>;
  // Replaces the person's message and runs the thread again from it.
  editMessage(sessionId: string, messageId: string, text: string): Promise<boolean>;
  // Asks the agents to go on from where they stopped.
  continueRun(sessionId: string): Promise<void>;
  cancel(sessionId: string): Promise<void>;
  interrupt(sessionId: string, agentId: string): Promise<void>;
  steer(sessionId: string, itemId: string): Promise<void>;
  cancelQueued(sessionId: string, itemId: string): Promise<void>;
  // A question (kind "question") takes "answer" with answers, or "deny" to
  // decline it.
  answerApproval(sessionId: string, id: string, decision: Decision, answers?: QuestionAnswer[]): Promise<void>;
  setMode(sessionId: string, mode: Mode): Promise<boolean>;
  // The models of kind; sessionId "" asks apart from any thread. refresh
  // asks the Deck to list them afresh (a Deck that cannot ignores it).
  listModels(sessionId: string, kind: string, refresh?: boolean): Promise<ModelChoice[] | null>;
  setModel(sessionId: string, kind: string, model: string, effort?: string): Promise<void>;
  changes(sessionId: string): Promise<ChangedFile[] | null>;
  // Stops the client and resets its state to "unpaired".
  forget(message?: string | null): void;
  // A local Deck only: starts its stopped engine again and resyncs.
  restart?(): Promise<void>;

  // A local Deck only: what it says of each room beyond the shared Session.
  readonly rooms?: RoomMetaStore;
  // A local Deck only: each room's Highlights and browser tabs. Empty until
  // the Deck serves Highlights or BrowserState (Info.capabilities).
  readonly live?: LiveStore;
  // Reads the room's Highlights and tabs afresh into live.
  loadLive?(sessionId: string): Promise<void>;
  // One Highlights action of the person's (resolve, dismiss, seen, pin);
  // whether the Deck took it. Quiet when it does not serve Highlights.
  highlightAction?(sessionId: string, action: Omit<HighlightActionRequest, "session_id">): Promise<boolean>;
  // Artifacts the room keeps (Info.capabilities lists Artifacts). Each is a
  // no-op that answers null when the Deck does not serve them.
  artifactRevisions?(sessionId: string, id: string): Promise<ArtifactRevisionInfo[] | null>;
  artifactFiles?(sessionId: string, id: string, revision: number): Promise<ArtifactRevisionFiles | null>;
  artifactBuilds?(sessionId: string, id: string, revision: number): Promise<ArtifactBuildInfo[] | null>;
  artifactAction?(sessionId: string, action: ArtifactActionRequest): Promise<ArtifactActionOutcome>;
  reportArtifactBuild?(
    sessionId: string,
    id: string,
    revision: number,
    phase: "build" | "runtime",
    ok: boolean,
    diagnostics: readonly ArtifactDiagnostic[],
  ): Promise<void>;
  // A browser command as the person (the address bar, Take control); null
  // when the Deck does not serve BrowserAction.
  browserAction?(sessionId: string, command: BrowserCommand): Promise<BrowserActionResponse | null>;
  // The optional deck.v1 methods the Deck serves (Info.capabilities). Each
  // call below is a no-op that answers null or false, without a toast, when
  // its method is not listed, so the shell works against an older engine.
  capabilities?(): readonly string[];
  isolateSession?(sessionId: string): Promise<boolean>;
  // Writes what the isolated thread changed into the shared tree; the files.
  applyIsolated?(sessionId: string): Promise<string[] | null>;
  // Takes the shared tree back to before the last apply; the files.
  undoApply?(sessionId: string): Promise<string[] | null>;
  // Moves the thread back to the shared tree and discards its worktree.
  unisolate?(sessionId: string): Promise<boolean>;
  // Puts paths back as they were before the first message at or after since
  // (Unix ms; 0 or none: the checkpoint changes() measures from).
  revertFiles?(sessionId: string, paths: string[], since?: number): Promise<string[] | null>;
  undoRevert?(sessionId: string): Promise<boolean>;
  archiveSession?(sessionId: string): Promise<boolean>;
  unarchiveSession?(sessionId: string): Promise<boolean>;
  // The entrants (kinds mixed and repeated as the race builder made them)
  // do brief, each on a worktree of its own; with judge, one more ranks
  // them. The race's task id. A local Deck that serves StartRace, or a
  // paired one through race.start.
  startRace?(sessionId: string, brief: string, entrants: RaceEntrant[], judge?: boolean): Promise<string | null>;
  listFiles?(sessionId: string, query: string, limit?: number): Promise<FileList | null>;
  // The bytes of a message's index'th image part. Quiet: no toast.
  readImage?(sessionId: string, messageId: string, index: number): Promise<ImageBytes | null>;
  // Messages of every room that is not archived that hold query, newest
  // first. Quiet: no toast.
  searchMessages?(query: string, limit?: number): Promise<SearchHit[] | null>;
  // Named agents: the profiles of the global and the project deck.json,
  // project over global. Quiet: no toast.
  listProfiles?(): Promise<Profile[] | null>;
  // Writes p to its scope's deck.json; the Deck's reason when it refuses.
  saveProfile?(p: Profile): Promise<{ ok: true } | { ok: false; message: string }>;
  deleteProfile?(name: string, scope: ProfileScope): Promise<boolean>;
}

// Whether the Deck serves the optional method (Info.capabilities).
export const serves = (c: Pick<DeckClient, "capabilities">, method: string): boolean => c.capabilities?.().includes(method) === true;
