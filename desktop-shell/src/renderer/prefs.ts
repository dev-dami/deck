import { useSyncExternalStore } from "react";
import { APP_ICON_IDS, type AppIconPref } from "./appIcon/catalog";
import { CUSTOM, PICTURES } from "./backdrop/pictures";
import { NOTIFY_KINDS, type NotifyKind } from "./notifications";
import { DEFAULT_LEVEL, LEVELS, type Level } from "./orchestration";
import {
  ACCENTS,
  type Aspects,
  CORNERS,
  DIFF_THEMES,
  DIRECTIONS,
  FACES,
  lookFromPalette,
  MATERIALS,
  PROCESSES,
  TEXTURES,
  THEMES,
  TRANSLUCENCIES,
} from "./themes";

// The window's own settings (the Settings page). They live in this
// renderer's localStorage: nothing here is secret and Deck never sees them.

export type ThemePref = "deck" | "system" | "light" | "dark";
export type RowStyle = "cards" | "compact";
export type Grouping = "projects" | "recent";
export type ClockPref = "12h" | "24h";
export type SendKey = "enter" | "mod-enter";
// "system" follows the operating system's reduced-motion setting.
export type MotionPref = "system" | "full" | "reduced";
export type DiffLayout = "unified" | "split";
// Where the sidebar sits (a column on the left or the right, or a bar of
// thread tabs across the top), and where the side panel docks: on the side
// opposite it, beside it (between it and the room), or floating over the
// room on the side opposite it. With the top bar, "opposite" is the right
// and "beside" the left.
export type SidebarSide = "left" | "right" | "top";
export const SIDEBAR_SIDES: readonly SidebarSide[] = ["left", "right", "top"];
export type PanelDock = "opposite" | "beside" | "float";
export type Density = "comfortable" | "compact";
// Where Settings, Usage, Team and the inbox open from the sidebar: in the
// room's place, or at the side of the conversation as a pane of the room's
// layout. Either can still go the other way from the page itself.
export type PagesPref = "full" | "side";
// The starter tour (tour.ts): "new" until it is finished or skipped.
export type TourPref = "new" | "done";

export const SIDEBAR_WIDTH = { min: 208, max: 420, default: 256 } as const;

// The look's aspects (themes.ts): palette is the theme whose colours the
// window takes, and the accent goes over it.
export interface Prefs extends Aspects {
  theme: ThemePref;
  accent: string;
  rows: RowStyle;
  grouping: Grouping;
  clock: ClockPref;
  sendKey: SendKey;
  confirmYolo: boolean;
  foldWork: boolean;
  // A plan card approves itself once when it appears.
  autoApprovePlans: boolean;
  // Notifications (notifications.ts): the master switch, each kind, the
  // sound, and whether they pop up only while the window is in the
  // background.
  notifications: boolean;
  notifyKinds: Record<NotifyKind, boolean>;
  sound: boolean;
  notifyUnfocusedOnly: boolean;
  // Plan limits (limits.ts): the percent used at which an agent's plan is
  // warned about, then warned harder (the quota chip turns amber, then
  // red), and whether a run-out projected before the reset is told.
  limitWarnPct: number;
  limitCritPct: number;
  limitProjection: boolean;
  // A new thread starts on a branch of its own (a Deck that can isolate).
  isolate: boolean;
  // The orchestration level a new thread starts at (orchestration.ts).
  orchestration: Level;
  motion: MotionPref;
  // The shockwave when the open room switches to Yolo.
  yoloEffect: boolean;
  // Diffs: the theme from themes.ts, unified or split, and whether long
  // lines wrap or scroll.
  diffTheme: string;
  diffView: DiffLayout;
  diffWrap: boolean;
  // The backdrop's picture: "theme" for the theme's own, a picture from
  // the library (backdrop/pictures.ts), or "custom" for the person's own,
  // whose bytes are in IndexedDB (backdrop/wallpaper.ts).
  wallpaper: string;
  // The app icon: "theme" wears the theme's (appIcon/catalog.ts), an icon
  // id wears that one.
  appIcon: AppIconPref;
  // The team and the named agents (teamGate.ts); off hides them.
  team: boolean;
  // The layout (Settings > Appearance > Layout): the sidebar's side (or the
  // top bar) and its width in pixels as a column, where the side panel docks, and how tight the window
  // is spaced.
  sidebarSide: SidebarSide;
  sidebarWidth: number;
  panelDock: PanelDock;
  density: Density;
  pages: PagesPref;
  // Whether the starter tour still starts by itself on a first run.
  tour: TourPref;
}

export const defaultPrefs: Prefs = {
  theme: "deck",
  ...DIRECTIONS.horizon.look,
  accent: "theme",
  rows: "compact",
  grouping: "projects",
  clock: "12h",
  sendKey: "enter",
  // Yolo is where a thread starts (pkg/rpc StartMode), so switching back to
  // it does not ask unless the person turns this on.
  confirmYolo: false,
  foldWork: true,
  autoApprovePlans: false,
  notifications: true,
  notifyKinds: { approval: true, error: true, limit: true, mention: true, task: true, finished: true },
  sound: true,
  notifyUnfocusedOnly: true,
  limitWarnPct: 75,
  limitCritPct: 90,
  limitProjection: true,
  isolate: true,
  orchestration: DEFAULT_LEVEL,
  motion: "system",
  yoloEffect: true,
  diffTheme: "match",
  diffView: "unified",
  diffWrap: false,
  wallpaper: "theme",
  appIcon: "theme",
  team: true,
  sidebarSide: "left",
  sidebarWidth: SIDEBAR_WIDTH.default,
  panelDock: "opposite",
  density: "comfortable",
  pages: "full",
  tour: "new",
};

const KEY = "deck.desktop.prefs";

function load(): Prefs {
  try {
    const raw = window.localStorage.getItem(KEY);
    if (raw === null) return defaultPrefs;
    const v: unknown = JSON.parse(raw);
    return typeof v === "object" && v !== null ? merge(v as Record<string, unknown>) : defaultPrefs;
  } catch {
    return defaultPrefs;
  }
}

// Only known keys with values of the right kind survive a load. Prefs saved
// before the look had aspects name one theme; it becomes the aspects it
// stood for (themes.ts lookFromPalette).
export function merge(v: Record<string, unknown>): Prefs {
  const pick = <T extends string>(k: string, allowed: readonly T[], d: T): T =>
    allowed.includes(v[k] as T) ? (v[k] as T) : d;
  const ids = <T extends string>(xs: readonly { id: T }[]) => xs.map((x) => x.id);
  const bool = (k: string, d: boolean): boolean => (typeof v[k] === "boolean" ? (v[k] as boolean) : d);
  const size = (k: string, d: number): number => {
    const n = v[k];
    return typeof n === "number" && Number.isFinite(n) && n > 0 ? n : d;
  };
  const palette = pick("palette", ids(THEMES), defaultPrefs.palette);
  const look = "material" in v ? { ...defaultPrefs, palette } : lookFromPalette(palette);
  return {
    theme: pick("theme", ["deck", "system", "light", "dark"] as const, defaultPrefs.theme),
    palette,
    material: pick("material", ids(MATERIALS), look.material),
    process: pick("process", ids(PROCESSES), look.process),
    face: pick("face", ids(FACES), look.face),
    texture: pick("texture", ids(TEXTURES), look.texture),
    corners: pick("corners", ids(CORNERS), look.corners),
    translucency: pick("translucency", ids(TRANSLUCENCIES), look.translucency),
    accent: pick("accent", ACCENTS.map((a) => a.id), defaultPrefs.accent),
    rows: pick("rows", ["cards", "compact"] as const, defaultPrefs.rows),
    grouping: pick("grouping", ["projects", "recent"] as const, defaultPrefs.grouping),
    clock: pick("clock", ["12h", "24h"] as const, defaultPrefs.clock),
    sendKey: pick("sendKey", ["enter", "mod-enter"] as const, defaultPrefs.sendKey),
    confirmYolo: bool("confirmYolo", defaultPrefs.confirmYolo),
    foldWork: bool("foldWork", defaultPrefs.foldWork),
    autoApprovePlans: bool("autoApprovePlans", defaultPrefs.autoApprovePlans),
    // Before the kinds, notifications was "all", "needs-you" or "none".
    notifications: v["notifications"] === "none" ? false : bool("notifications", defaultPrefs.notifications),
    notifyKinds: kinds(v["notifyKinds"], v["notifications"] === "needs-you"),
    sound: bool("sound", defaultPrefs.sound),
    notifyUnfocusedOnly: bool("notifyUnfocusedOnly", defaultPrefs.notifyUnfocusedOnly),
    limitWarnPct: pctOf(v["limitWarnPct"], defaultPrefs.limitWarnPct),
    limitCritPct: pctOf(v["limitCritPct"], defaultPrefs.limitCritPct),
    limitProjection: bool("limitProjection", defaultPrefs.limitProjection),
    isolate: bool("isolate", defaultPrefs.isolate),
    orchestration: pick("orchestration", LEVELS.map((l) => l.level), defaultPrefs.orchestration),
    motion: pick("motion", ["system", "full", "reduced"] as const, defaultPrefs.motion),
    yoloEffect: bool("yoloEffect", defaultPrefs.yoloEffect),
    diffTheme: pick("diffTheme", DIFF_THEMES.map((t) => t.id), defaultPrefs.diffTheme),
    diffView: pick("diffView", ["unified", "split"] as const, defaultPrefs.diffView),
    diffWrap: bool("diffWrap", defaultPrefs.diffWrap),
    wallpaper: pick("wallpaper", ["theme", CUSTOM, ...PICTURES.map((x) => x.id)], defaultPrefs.wallpaper),
    appIcon: pick("appIcon", ["theme", ...APP_ICON_IDS], defaultPrefs.appIcon),
    team: bool("team", defaultPrefs.team),
    sidebarSide: pick("sidebarSide", SIDEBAR_SIDES, defaultPrefs.sidebarSide),
    sidebarWidth: clampSidebar(size("sidebarWidth", defaultPrefs.sidebarWidth)),
    panelDock: pick("panelDock", ["opposite", "beside", "float"] as const, defaultPrefs.panelDock),
    density: pick("density", ["comfortable", "compact"] as const, defaultPrefs.density),
    pages: pick("pages", ["full", "side"] as const, defaultPrefs.pages),
    // Prefs saved before the tour existed belong to someone who knows the
    // window already: the tour waits for the palette or Settings.
    tour: pick("tour", ["new", "done"] as const, "done"),
  };
}

// Each kind's switch; one that is missing keeps its default, and "needs-you
// only" from before turns the finishes off.
function kinds(v: unknown, needsYouOnly: boolean): Record<NotifyKind, boolean> {
  const o = typeof v === "object" && v !== null ? (v as Record<string, unknown>) : {};
  const out = { ...defaultPrefs.notifyKinds };
  if (needsYouOnly) out.finished = out.task = false;
  for (const k of NOTIFY_KINDS) if (typeof o[k.id] === "boolean") out[k.id] = o[k.id] as boolean;
  return out;
}


// A threshold in percent: a whole number from 1 to 99.
function pctOf(v: unknown, d: number): number {
  return typeof v === "number" && Number.isFinite(v) && v >= 1 && v <= 99 ? Math.round(v) : d;
}

// The limit thresholds the prefs set: crit is never below warn.
export function limitThresholds(p: Prefs): { warn: number; crit: number; projection: boolean } {
  return { warn: p.limitWarnPct, crit: Math.max(p.limitWarnPct, p.limitCritPct), projection: p.limitProjection };
}

export function clampSidebar(w: number): number {
  return Math.round(Math.min(SIDEBAR_WIDTH.max, Math.max(SIDEBAR_WIDTH.min, w)));
}

let current: Prefs | null = null;
const listeners = new Set<() => void>();

export function getPrefs(): Prefs {
  current ??= load();
  return current;
}

export function setPrefs(patch: Partial<Prefs>): void {
  current = { ...getPrefs(), ...patch };
  try {
    window.localStorage.setItem(KEY, JSON.stringify(current));
  } catch {
    // A private or locked storage keeps the change for this window only.
  }
  for (const l of listeners) l();
}

export function subscribePrefs(l: () => void): () => void {
  listeners.add(l);
  return () => listeners.delete(l);
}

export function usePrefs(): Prefs {
  return useSyncExternalStore(subscribePrefs, getPrefs, getPrefs);
}

export function formatClock(t: string, clock: ClockPref): string {
  const d = new Date(t);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit", hour12: clock === "12h" });
}
