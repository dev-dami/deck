import { Data, Effect } from "effect";
import {
  type AgentCli,
  type BrowserViewInput,
  type AgentClis,
  type AppIconImage,
  type AppIconResult,
  type AppInfo,
  type DeckHost,
  type HostMethod,
  LOG_LEVELS,
  type LogLevel,
  NOTIFY_LIMITS,
  type NotifyInput,
  type PairInput,
  ARTIFACT_SHOW_LIMITS,
  PREVIEW_LIMITS,
  type ArtifactShowInput,
  type ArtifactShowResult,
  type PreviewBounds,
  type PreviewNav,
  RPC_METHODS,
  type RpcMethod,
  type ThreadChoice,
  ARCHIVE_OFFERS,
  type ThreadMenuInput,
} from "../shared/bridge";
import { runPromise } from "../shared/effect";
import { isAppIcon } from "./appIcon";
import { findProjectIcon } from "./projectIcon";
import type { RpcDecks } from "./decks";
import type { LinkHost } from "./link";
import { codeError, type Connect, PairFailed, pairEffect } from "./pair";
import { connectPinned, normalizeFingerprint, targetError } from "./pin";
import type { PhoneService } from "./phone";
import type { Preview } from "./preview";
import type { RecentFolders } from "./recent";
import type { ServerStore } from "./servers";

export interface HostDeps {
  store: ServerStore;
  links: LinkHost;
  decks: RpcDecks;
  phone: PhoneService;
  recent: RecentFolders;
  // Null when deck is not on PATH.
  deckPath: string | null;
  pickFolder: () => Promise<string | null>;
  deviceName: string;
  connect?: Connect;
  appInfo: AppInfo;
  log: (level: LogLevel, message: string) => void;
  openLogs: () => Promise<void>;
  installUpdate: () => void;
  threadMenu: (thread: ThreadMenuInput) => Promise<ThreadChoice>;
  notify: (n: NotifyInput) => void;
  badge: (count: number) => void;
  focused: () => boolean;
  // Looks for the agent CLIs on the engine's PATH.
  agentClis: () => Promise<AgentCli[]>;
  preview: Pick<Preview, "probe" | "load" | "nav" | "bounds" | "hide" | "close">;
  browserView?: (input: BrowserViewInput) => Promise<void>;
  artifact?: ArtifactHost;
  // Shows the icon (checked by isAppIcon), keeps it and gives it to the
  // installed app's launchers (standard: their own icon).
  setAppIcon: (images: AppIconImage[], standard: boolean) => AppIconResult;
  // Finds a folder's own icon (projectIcon.ts); the tests stub it.
  findIcon?: (dir: string) => Promise<string | null>;
}

function artifact(d: HostDeps): ArtifactHost {
  if (d.artifact === undefined) throw new Error("No artifact view available.");
  return d.artifact;
}

// The longest renderer log line kept: a stack trace, not a flood.
const MAX_LOG = 4000;

// The artifact pane (main/artifact.ts) behind the checked host methods.
export interface ArtifactHost {
  show: (input: ArtifactShowInput) => Promise<ArtifactShowResult>;
  bounds: (b: PreviewBounds) => void;
  hide: () => void;
  close: () => void;
}

// The main process's half of the bridge. Every argument comes from the
// renderer, so callHost checks its type before a method sees it.
export function createHost(d: HostDeps): DeckHost {
  const connect = d.connect ?? connectPinned;
  const findIcon = d.findIcon ?? findProjectIcon;
  let clis: Promise<AgentClis> | null = null;
  // Each folder's icon, looked for once a run.
  const icons = new Map<string, Promise<string | null>>();
  return {
    listServers: async () => d.store.list(),
    // Checks the target and the code before it connects; keeps the server
    // once Deck paired this app.
    pair: (input: PairInput) => {
      const refuse = (message: string) => new PairFailed({ message, retryAfterMs: null });
      const pairing = Effect.gen(function* () {
        const fingerprint = input.fingerprint === null ? null : normalizeFingerprint(input.fingerprint);
        if (input.fingerprint !== null && fingerprint === null) return yield* refuse("The fingerprint is not a SHA-256 fingerprint.");
        const t = { host: input.host, port: input.port, tls: input.tls, fingerprint };
        const bad = targetError(t) ?? codeError(input.code);
        if (bad !== null) return yield* refuse(bad);
        const paired = yield* pairEffect(t, input.code, d.deviceName, connect);
        const server = d.store.save(
          {
            id: paired.serverId,
            host: t.host,
            port: t.port,
            tls: t.tls,
            fingerprint: t.fingerprint,
            deviceId: paired.deviceId,
            expiresAt: paired.expiresAt,
          },
          paired.token,
        );
        return { ok: true as const, server };
      });
      return runPromise(
        pairing.pipe(Effect.catchTag("PairFailed", (e) => Effect.succeed({ ok: false as const, message: e.message, retryAfterMs: e.retryAfterMs }))),
      );
    },
    forgetServer: async (id: string) => d.store.remove(id),
    findDeck: async () => d.deckPath,
    pickFolder: () => d.pickFolder(),
    socketOpen: async (serverId: string) => d.links.open(serverId),
    socketSend: async (id: number, data: string) => d.links.send(id, data),
    socketClose: async (id: number, code: number, reason: string) => d.links.close(id, code, reason),
    openFolder: async (dir: string) => {
      const out = await d.decks.open(dir);
      if (out.ok) d.recent.add(dir);
      return out;
    },
    closeFolder: async (id: string) => d.decks.close(id),
    restartFolder: (id: string) => d.decks.restart(id),
    recentFolders: async () => d.recent.list(),
    rpcCall: (id: string, method: RpcMethod, request: Record<string, unknown>) =>
      d.decks.call(id, method, request),
    rpcSubscribe: async (id: string, epoch: string, seq: number) => d.decks.subscribe(id, epoch, seq),
    termSubscribe: async (id: string, term: string) => d.decks.termSubscribe(id, term),
    termUnsubscribe: async (id: string, term: string) => d.decks.termUnsubscribe(id, term),
    phoneStatus: () => d.phone.status(),
    // Only a folder this app has open is shared, whatever the renderer asks.
    phoneLink: (folder: string | null, relayDir: string | null) =>
      d.phone.link(folder !== null && d.decks.isOpenDir(folder) ? folder : null, relayDir),
    phoneNewCode: () => d.phone.newCode(),
    phoneRevoke: (deviceId: string) => d.phone.revoke(deviceId),
    phoneStop: () => d.phone.stop(),
    appInfo: async () => d.appInfo,
    openLogs: () => d.openLogs(),
    logFromRenderer: async (level: LogLevel, message: string) => d.log(level, `renderer: ${message.slice(0, MAX_LOG)}`),
    installUpdate: async () => d.installUpdate(),
    threadMenu: (thread: ThreadMenuInput) => d.threadMenu({ id: thread.id, title: thread.title, archive: thread.archive }),
    notify: async (n: NotifyInput) => {
      d.notify({ title: n.title, body: n.body, tag: n.tag, silent: n.silent });
    },
    badge: async (count: number) => {
      d.badge(count);
    },
    focused: async () => d.focused(),
    agentClis: (refresh: boolean) => {
      if (refresh || clis === null) clis = d.agentClis().then((list) => ({ engine: d.deckPath !== null, clis: list }));
      return clis;
    },
    probePorts: (ports: number[]) => d.preview.probe(ports),
    previewOpen: async (input: { url: string }) => d.preview.load(input.url),
    previewNav: async (nav: PreviewNav) => d.preview.nav(nav.action === "path" ? { action: "path", path: nav.path } : { action: nav.action }),
    previewBounds: async (b: PreviewBounds) => d.preview.bounds({ x: b.x, y: b.y, w: b.w, h: b.h, zoom: b.zoom }),
    previewHide: async () => d.preview.hide(),
    previewClose: async () => d.preview.close(),
    artifactShow: async (input: ArtifactShowInput) => artifact(d).show(input),
    artifactBounds: async (b: PreviewBounds) => artifact(d).bounds({ x: b.x, y: b.y, w: b.w, h: b.h, zoom: b.zoom }),
    artifactHide: async () => artifact(d).hide(),
    artifactClose: async () => artifact(d).close(),
    browserView: async (input: BrowserViewInput) => {
      if (d.browserView === undefined) throw new Error("No desktop browser available.");
      await d.browserView(input);
    },
    setAppIcon: async (images: AppIconImage[], standard: boolean) =>
      d.setAppIcon(
        images.map((i) => ({ size: i.size, png: i.png })),
        standard,
      ),
    // Only a folder the app knows is read, whatever the renderer asks.
    projectIcon: async (dir: string) => {
      if (!d.decks.isOpenDir(dir) && !d.recent.list().includes(dir)) return null;
      let icon = icons.get(dir);
      if (icon === undefined) {
        icon = findIcon(dir).catch(() => null);
        icons.set(dir, icon);
      }
      return icon;
    },
  };
}

// Whether an IPC message comes from the app's page in its window. Any other
// sender is refused: the preview's page has a webContents of its own, and a
// frame of another origin is not the app.
export function fromApp(sender: unknown, frameUrl: string | undefined, window: unknown, origin: string): boolean {
  return window !== null && sender === window && frameUrl !== undefined && frameUrl.startsWith(origin);
}

type Check = (v: unknown) => boolean;
const isStr: Check = (v) => typeof v === "string";
const isInt: Check = (v) => Number.isInteger(v);
const isNat: Check = (v) => Number.isSafeInteger(v) && (v as number) >= 0;
const isObject: Check = (v) =>
  typeof v === "object" && v !== null && !Array.isArray(v) && Object.getPrototypeOf(v) === Object.prototype;
const isRpcMethod: Check = (v) => (RPC_METHODS as readonly unknown[]).includes(v);
const isStrOrNull: Check = (v) => v === null || typeof v === "string";
const isPairInput: Check = (v) => {
  if (!isObject(v)) return false;
  const p = v as Record<string, unknown>;
  return (
    isStr(p["host"]) &&
    isInt(p["port"]) &&
    typeof p["tls"] === "boolean" &&
    (p["fingerprint"] === null || isStr(p["fingerprint"])) &&
    isStr(p["code"])
  );
};

const isLogLevel: Check = (v) => (LOG_LEVELS as readonly unknown[]).includes(v);
const isThread: Check = (v) => {
  if (!isObject(v)) return false;
  const t = v as Record<string, unknown>;
  return Object.keys(t).length === 3 && isStr(t["id"]) && isStr(t["title"]) && (ARCHIVE_OFFERS as readonly unknown[]).includes(t["archive"]);
};
const isText = (max: number): Check => (v) => typeof v === "string" && v.length <= max;
const isNotify: Check = (v) => {
  if (!isObject(v)) return false;
  const n = v as Record<string, unknown>;
  return (
    Object.keys(n).length === 4 &&
    isText(NOTIFY_LIMITS.title)(n["title"]) &&
    isText(NOTIFY_LIMITS.body)(n["body"]) &&
    isText(NOTIFY_LIMITS.tag)(n["tag"]) &&
    typeof n["silent"] === "boolean"
  );
};
const isBadge: Check = (v) => isNat(v) && (v as number) <= NOTIFY_LIMITS.badge;
const isPorts: Check = (v) =>
  Array.isArray(v) &&
  v.length <= PREVIEW_LIMITS.ports &&
  v.every((p) => Number.isInteger(p) && (p as number) >= 1 && (p as number) <= 65535);
const isKeys = (v: unknown, keys: string[]): v is Record<string, unknown> =>
  isObject(v) && Object.keys(v as object).length === keys.length && keys.every((k) => k in (v as object));
const isPreviewOpen: Check = (v) => isKeys(v, ["url"]) && isText(PREVIEW_LIMITS.url)(v["url"]);
const isPreviewNav: Check = (v) => {
  if (isKeys(v, ["action"])) return ["back", "forward", "reload"].includes(v["action"] as string);
  return (
    isKeys(v, ["action", "path"]) &&
    v["action"] === "path" &&
    isText(PREVIEW_LIMITS.url)(v["path"]) &&
    (v["path"] as string).startsWith("/")
  );
};
const isCoord = (v: unknown) => typeof v === "number" && Number.isFinite(v) && Math.abs(v) <= 100_000;
const isPreviewBounds: Check = (v) =>
  isKeys(v, ["x", "y", "w", "h", "zoom"]) &&
  ["x", "y", "w", "h"].every((k) => isCoord(v[k])) &&
  (v["w"] as number) >= 0 &&
  (v["h"] as number) >= 0 &&
  typeof v["zoom"] === "number" &&
  v["zoom"] >= 0.25 &&
  v["zoom"] <= 1;

const isArtifactShow: Check = (v) => {
  if (!isKeys(v, ["request", "kind", "entrypoint", "files"])) return false;
  const files = v["files"];
  if (typeof v["request"] !== "string" || v["request"] === "" || v["request"].length > 64) return false;
  if (!["html", "svg", "react"].includes(v["kind"] as string) || !isText(256)(v["entrypoint"])) return false;
  if (!Array.isArray(files) || files.length > ARTIFACT_SHOW_LIMITS.files) return false;
  let total = 0;
  for (const f of files) {
    if (!isKeys(f, ["path", "content"]) || !isText(256)(f["path"]) || typeof f["content"] !== "string") return false;
    const bytes = Buffer.byteLength(f["content"] as string, "utf8");
    total += bytes;
    if (bytes > ARTIFACT_SHOW_LIMITS.file || total > ARTIFACT_SHOW_LIMITS.total) return false;
  }
  return true;
};

const ARGS: Record<HostMethod, Check[]> = {
  listServers: [],
  pair: [isPairInput],
  forgetServer: [isStr],
  findDeck: [],
  pickFolder: [],
  socketOpen: [isStr],
  socketSend: [isInt, isStr],
  socketClose: [isInt, isInt, isStr],
  openFolder: [isStr],
  closeFolder: [isStr],
  restartFolder: [isStr],
  recentFolders: [],
  // The request's fields are checked by the proto encoder.
  rpcCall: [isStr, isRpcMethod, isObject],
  rpcSubscribe: [isStr, isStr, isNat],
  termSubscribe: [isStr, isStr],
  termUnsubscribe: [isStr, isStr],
  phoneStatus: [],
  phoneLink: [isStrOrNull, isStrOrNull],
  phoneNewCode: [],
  phoneRevoke: [isStr],
  phoneStop: [],
  appInfo: [],
  openLogs: [],
  logFromRenderer: [isLogLevel, isStr],
  installUpdate: [],
  threadMenu: [isThread],
  notify: [isNotify],
  badge: [isBadge],
  focused: [],
  agentClis: [(v) => typeof v === "boolean"],
  probePorts: [isPorts],
  previewOpen: [isPreviewOpen],
  previewNav: [isPreviewNav],
  previewBounds: [isPreviewBounds],
  previewHide: [],
  previewClose: [],
  artifactShow: [isArtifactShow],
  artifactBounds: [isPreviewBounds],
  artifactHide: [],
  artifactClose: [],
  browserView: [(v) => isKeys(v, ["deck_id", "session_id", "tab_id", "bounds"]) && isText(256)(v["deck_id"]) && isText(256)(v["session_id"]) && isText(256)(v["tab_id"]) && (v["bounds"] === null || isPreviewBounds(v["bounds"]))],
  setAppIcon: [isAppIcon, (v) => typeof v === "boolean"],
  projectIcon: [isStr],
};

// Arguments from the renderer that are not the types the method takes.
export class BadArguments extends Data.TaggedError("BadArguments")<{ readonly message: string }> {}

// Calls method m with args from the renderer, or rejects with BadArguments
// when they are not the types the method takes. The method's own failure
// rejects as it is.
export function callHost(host: DeckHost, m: HostMethod, args: unknown[]): Promise<unknown> {
  const checks = ARGS[m];
  const call = Effect.suspend(() => {
    if (args.length !== checks.length || !checks.every((c, i) => c(args[i]))) return Effect.fail(new BadArguments({ message: `bad arguments for ${m}` }));
    const fn = host[m] as (...a: unknown[]) => Promise<unknown>;
    return Effect.tryPromise({ try: () => fn(...args), catch: (e) => e });
  });
  return runPromise(call);
}
