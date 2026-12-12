import { isTop, nest } from "@web/subthreads";
import type { Session, Theme } from "@web/protocol";
import type { Link } from "@web/state";
import { sessionTitle } from "@web/state";
import { toMillis } from "@web/time";
import { ChatCircle, FolderPlus, Settings, Palette, Users, Link2, Smartphone, Laptop, ArrowLeft, Inbox as InboxIcon, PanelLeft, PanelRight, Search, SquarePen } from "./icons";
import { type MutableRefObject, useEffect, useRef, useState } from "react";
import type { ArchiveOffer, ThreadChoice } from "../../shared/bridge";
import { useRooms } from "../appState";
import { ARCHIVE_UNDO_MS, archiving, useArchiving } from "../archive";
import { byAttention } from "../attention";
import { type DeckClient, serves } from "../client";
import type { TeamThread } from "../crew";
import { cn } from "../lib/cn";
import { clampSidebar, SIDEBAR_WIDTH, type SidebarSide, setPrefs, usePrefs } from "../prefs";
import { EMPTY_ROOM, useRoomMetas } from "../roomMeta";
import { kindsBySession, sameKinds, useAppSlice } from "../select";
import { SETTLE_AFTER_MS } from "../threads";
import { SETTINGS_SECTIONS, type SettingsSection } from "../ui";
import { Button } from "./kit/button";
import { Tick } from "./kit/motion";

import { modKey } from "./keys";
import { type BarGroup, ThreadBar, ThreadChip } from "./ThreadBar";
import { type GroupSignal, navRow, ProjectFilter, ProjectGroup, RecentProjects, SharedGroup, type SharedEntry, type SidebarItem, ThreadList } from "./ProjectGroup";
import { SidebarFooter } from "./SidebarFooter";
import { ThreadRow } from "./ThreadRow";
import { actionToast } from "./Toasts";

// A project the sidebar knows: a recent folder or a paired Deck. key is its
// source ("folder:<dir>", "paired:<id>").
export interface ProjectEntry {
  key: string;
  name: string;
  detail: string;
  kind: "folder" | "paired";
  // The current project: its thread is open.
  active: boolean;
  open: boolean;
}

// A thread of another open project, with that project's client.
export interface ForeignThread {
  source: string;
  project: string;
  s: Session;
  c: DeckClient;
}

// Where a row is in the sidebar, for Ctrl/Cmd+1 to 9.
export interface RowRef {
  source: string;
  id: string;
}

// What the sidebar shows.
export interface SidebarData {
  project: string;
  // The current project's source, and the threads of the other open ones.
  source: string;
  foreign: ForeignThread[];
  // The current project's client: the kinds that wrote in each thread.
  c: DeckClient;
  link: Link;
  sessions: Session[];
  openId: string | null;
  unread: Record<string, true>;
  mac: boolean;
  theme: Theme | null;
  projects: ProjectEntry[];
  settings: SettingsSection | null;
  // A downloaded update that waits for a restart.
  update: { version: string; onRestart: () => void } | null;
  usage: boolean;
  team: boolean;
  // The inbox page is open; how many items wait in it.
  inbox: boolean;
  inboxCount: number;
  // Ctrl/Cmd is held: rows show their digit.
  digits: boolean;
  // Rooms teammates share with you, the one open ("peer/thread"), and how
  // many teammates are online (null without a team link).
  shared: SharedEntry[];
  openShared: string | null;
  online: number | null;
}

// What the sidebar does. Rows call these through a ref, so a new handler
// does not render every row.
export interface SidebarActions {
  onOpen: (id: string) => void;
  onNew: () => void;
  onRename: (id: string, title: string) => void;
  onDelete: (id: string) => void;
  onThreadMenu: (id: string, title: string, archive: ArchiveOffer) => Promise<ThreadChoice>;
  onForeign: (source: string, id: string) => void;
  // A new thread in a project, by its source.
  onNewIn: (source: string) => void;
  onProject: (key: string) => void;
  onAddProject: () => void;
  onCloseProject: (source: string) => void;
  // The screen to add a folder or pair with a Deck.
  onConnect: () => void;
  onDisconnect: () => void;
  onPalette: () => void;
  onSettings: (s: SettingsSection | null) => void;
  onUsage: () => void;
  // null with the team off: no Team button and no teammates online.
  onTeam: (() => void) | null;
  onInbox: () => void;
  onShared: (peer: string, thread: TeamThread) => void;
  onCollapse: () => void;
}

const sectionIcons = { general: Settings, appearance: Palette, agents: Users, connection: Link2, phone: Smartphone, keybindings: Laptop };

const NO_KINDS: string[] = [];

function HeaderButton({ label, hint, onClick, children }: { label: string; hint?: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <Button variant="ghost-muted" size="icon-sm" aria-label={label} title={hint === undefined ? label : `${label} (${hint})`} onClick={onClick}>
      {children}
    </Button>
  );
}

function SectionIcon({ section }: { section: SettingsSection }) {
  const Icon = sectionIcons[section];
  return <Icon className="size-4 shrink-0" />;
}

export function Sidebar({ data, actions, order }: { data: SidebarData; actions: SidebarActions; order: MutableRefObject<RowRef[]> }) {
  const { project, source, sessions, openId, unread, settings, inbox, projects, theme } = data;
  // Threads under their project folders (T3 Code's projects), or one list
  // across projects, newest first; card or compact rows. On the left or the
  // right of the window, as wide as the person dragged it, or as a bar of
  // chips across the top (ThreadBar.tsx).
  const { grouping, rows, sidebarSide, sidebarWidth } = usePrefs();
  const bar = sidebarSide === "top";
  // On a Mac the traffic lights sit in the window's top left corner.
  const lights = data.mac && sidebarSide !== "right";
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);
  // The kinds that wrote in each thread, for the row's index.
  const kinds = useAppSlice(data.c.store, kindsBySession, sameKinds);
  const [showSettled, setShowSettled] = useState<Record<string, boolean>>({});
  const [showArchived, setShowArchived] = useState<Record<string, boolean>>({});
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const [activity, setActivity] = useState<"all" | "running" | "waiting">("all");
  const [filter, setFilter] = useState<string | null>(null);
  const latest = useRef(actions);
  latest.current = actions;
  const scroller = useRef<HTMLUListElement>(null);
  const typed = useRef({ text: "", at: 0 });
  // The list walks as a file tree does: Up and Down, Home and End move
  // between its rows, headings and folds; Right opens a shut heading or
  // goes into an open one, Left shuts an open one or goes up to the parent
  // thread or the project; a letter jumps to the next row it begins. Rows
  // keep their own keys (Enter, F2, Delete: ThreadRow.tsx).
  const onTreeKey = (e: React.KeyboardEvent<HTMLElement>) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const at = e.target as HTMLElement;
    if (!at.hasAttribute("data-nav")) return;
    const nodes = [...e.currentTarget.querySelectorAll<HTMLElement>("[data-nav]")].filter((n) => n.getClientRects().length > 0);
    const i = nodes.indexOf(at);
    if (i < 0) return;
    const expanded = at.getAttribute("aria-expanded");
    let next: HTMLElement | undefined;
    if (e.key === "ArrowDown") next = nodes[i + 1];
    else if (e.key === "ArrowUp") next = nodes[i - 1];
    else if (e.key === "Home") next = nodes[0];
    else if (e.key === "End") next = nodes[nodes.length - 1];
    else if (e.key === "ArrowRight") {
      if (expanded === "false") at.click();
      else if (expanded === "true") next = nodes[i + 1];
    } else if (e.key === "ArrowLeft") {
      if (expanded === "true") at.click();
      else next = parentNav(at, nodes, i);
    } else if (e.key.length === 1 && e.key !== " ") {
      // Letters typed close together read as one word.
      const t = typed.current;
      const now = performance.now();
      t.text = now - t.at < 700 ? t.text + e.key.toLowerCase() : e.key.toLowerCase();
      t.at = now;
      const from = t.text.length === 1 ? i + 1 : i;
      next = [...nodes.slice(from), ...nodes.slice(0, from)].find((n) => navName(n).startsWith(t.text));
      if (next === undefined) return;
    } else return;
    e.preventDefault();
    next?.focus();
  };
  const rooms = useRooms();
  // What each room's Deck says of it beyond the session (branch, archived),
  // and the rooms that wait out their archive Undo.
  const metas = useRoomMetas(data.c.rooms);
  const waiting = useArchiving();
  const clientOf = (x: SidebarItem) => x.foreign?.c ?? data.c;
  const metaOf = (x: SidebarItem) => (x.foreign === null ? metas.get(x.s.id) : x.foreign.c.rooms?.get(x.s.id)) ?? EMPTY_ROOM;
  const isArchived = (x: SidebarItem) => metaOf(x).archived || waiting.has(`${x.source}/${x.s.id}`);
  // Never for a room whose agents work.
  const archiveOffer = (x: SidebarItem): ArchiveOffer =>
    isArchived(x) || !serves(clientOf(x), "ArchiveSession") ? "none" : x.s.busy || x.status?.state === "working" ? "busy" : "on";
  const archive = (x: SidebarItem) => {
    const c = clientOf(x);
    const key = `${x.source}/${x.s.id}`;
    const unarchive = serves(c, "UnarchiveSession") ? () => c.unarchiveSession?.(x.s.id) ?? Promise.resolve(false) : undefined;
    archiving.schedule(key, () => c.archiveSession?.(x.s.id) ?? Promise.resolve(false), unarchive);
    actionToast(data.c.store, `Archived "${sessionTitle(x.s)}".`, { label: "Undo", ms: ARCHIVE_UNDO_MS, run: () => archiving.undo(key) });
  };
  // An archived room comes back from the fold, when its Deck can do it.
  const unarchiveOf = (x: SidebarItem) => {
    const c = clientOf(x);
    return metaOf(x).archived && serves(c, "UnarchiveSession") ? () => void c.unarchiveSession?.(x.s.id) : undefined;
  };
  // Every open project's threads, as T3 Code lists them: a room that needs
  // the person, finished or overlaps comes first, then the newest.
  const items: SidebarItem[] = [
    ...sessions.map((s) => ({ s, source, project: project || "Deck", foreign: null })),
    ...data.foreign.map((f) => ({ s: f.s, source: f.source, project: f.project, foreign: f })),
  ]
    .filter((x) => filter === null || x.source === filter)
    .map((x) => ({ ...x, status: rooms[x.source]?.[x.s.id] }))
    .sort(byAttention);
  const split = (list: SidebarItem[]) => {
    const live: SidebarItem[] = [];
    const settled: SidebarItem[] = [];
    const archived: SidebarItem[] = [];
    for (const x of list) {
      if (isArchived(x)) {
        archived.push(x);
        continue;
      }
      const mine = x.foreign === null;
      const holds = (x.status !== undefined && x.status.state !== "idle") || x.s.busy || x.s.pending > 0 || (mine && (unread[x.s.id] === true || x.s.id === openId));
      (now - toMillis(x.s.updated_at) > SETTLE_AFTER_MS && !holds ? settled : live).push(x);
    }
    return { live, settled, archived };
  };
  const grouped = grouping === "projects";
  const depthOf = new Map<string, number>();
  // The open projects, the current one first, then the others by name.
  const current = projects.find((p) => p.key === source);
  const groups = [
    ...(current === undefined ? [{ key: source, name: project || "Deck", detail: "", kind: "folder" as const, active: true, open: true }] : [current]),
    ...projects.filter((p) => p.open && p.key !== source).sort((a, b) => a.name.localeCompare(b.name)),
  ].filter((p) => filter === null || p.key === filter);
  // Sub-threads sit under their parent (subthreads.ts): the lists hold the
  // threads that lead, and each parent's sub-threads follow it.
  const parentOf = (x: SidebarItem) => (x.foreign === null ? metaOf(x).parent : "");
  const visible = bar || activity === "all" ? items : items.filter((x) =>
    !isArchived(x) && (activity === "running" ? x.s.busy || x.status?.state === "working"
      : x.s.pending > 0 || x.status?.state === "needs-you" || x.status?.state === "overlap"));
  const lists = (grouped ? groups.map((g) => g.key) : ["all"]).map((key) => {
    const mine = grouped ? visible.filter((x) => x.source === key) : visible;
    const ids = new Set(mine.map((x) => x.s.id));
    // An archived sub-thread of a thread that is not leaves it for the fold.
    const shelved = new Set(mine.filter(isArchived).map((x) => x.s.id));
    const kept = mine.filter((x) => !shelved.has(x.s.id));
    const parts = split(mine.filter((x) => isTop(x, ids, parentOf) || (shelved.has(x.s.id) && !shelved.has(parentOf(x)))));
    const under = (list: SidebarItem[], all: SidebarItem[]) =>
      nest(list, all, (x) => x.s.id, parentOf, (a, b) => toMillis(b.s.updated_at) - toMillis(a.s.updated_at)).map((n) => {
        depthOf.set(`${n.item.source}/${n.item.s.id}`, n.depth);
        return n.item;
      });
    // What waits in it, for the dot a shut project keeps.
    const waiting = kept.filter((x) => !isArchived(x));
    const signal: GroupSignal = waiting.some((x) => x.status?.state === "needs-you" || x.status?.state === "overlap")
      ? "needs-you"
      : waiting.some((x) => x.status?.state === "working" || x.s.busy)
        ? "working"
        : null;
    return {
      key,
      signal,
      count: mine.length - parts.archived.length,
      live: under(parts.live, kept),
      settled: under(parts.settled, kept),
      archived: under(parts.archived, mine),
    };
  });
  // The rows in the order they show, for Ctrl/Cmd+1 to 9: a virtual list
  // leaves rows out of the page, so the order comes from the lists.
  const shownRows: RowRef[] = [];
  // The bar shows every project's live and settled threads.
  for (const l of lists) {
    if (!bar && grouped && collapsed[l.key] === true) continue;
    for (const x of [...l.live, ...(bar || showSettled[l.key] === true ? l.settled : [])]) shownRows.push({ source: x.source, id: x.s.id });
  }
  const digitOf = new Map(shownRows.slice(0, 9).map((r, i) => [`${r.source}/${r.id}`, i + 1]));
  const row = (x: SidebarItem) => {
    const s = x.s;
    const f = x.foreign;
    const offer: ArchiveOffer = unarchiveOf(x) !== undefined ? "archived" : archiveOffer(x);
    return (
      <ThreadRow
        key={`${x.source}/${s.id}`}
        s={s}
        project={x.project}
        active={f === null && s.id === openId && settings === null && !inbox}
        unread={f === null && unread[s.id] === true}
        status={x.status}
        showLabel={f === null}
        digit={data.digits ? (digitOf.get(`${x.source}/${s.id}`) ?? null) : null}
        now={now}
        variant={rows}
        kinds={f === null ? (kinds[s.id] ?? NO_KINDS) : NO_KINDS}
        theme={theme}
        hideProject={grouped}
        branch={metaOf(x).branch}
        depth={depthOf.get(`${x.source}/${s.id}`) ?? 0}
        archive={offer}
        onUnarchive={unarchiveOf(x)}
        onOpen={() => (f === null ? latest.current.onOpen(s.id) : latest.current.onForeign(f.source, s.id))}
        onRename={(t) => void (f === null ? latest.current.onRename(s.id, t) : f.c.renameSession(s.id, t))}
        onDelete={() => void (f === null ? latest.current.onDelete(s.id) : f.c.deleteSession(s.id))}
        onArchive={() => archive(x)}
        onMenu={() => latest.current.onThreadMenu(s.id, sessionTitle(s), offer)}
      />
    );
  };
  const threads = (l: (typeof lists)[number]) => (
    <ThreadList
      live={l.live}
      settled={l.settled}
      shown={showSettled[l.key] === true}
      onToggle={() => setShowSettled((v) => ({ ...v, [l.key]: v[l.key] !== true }))}
      archived={l.archived}
      archivedShown={showArchived[l.key] === true}
      onToggleArchived={() => setShowArchived((v) => ({ ...v, [l.key]: v[l.key] !== true }))}
      row={row}
      scroller={scroller}
      estimate={rows === "compact" ? 31 : grouped ? 53 : 71}
    />
  );
  const recentClosed = projects.filter((p) => !p.open && p.kind === "folder");
  useEffect(() => {
    if (settings === null) order.current = shownRows;
  });
  const mod = modKey(data.mac);
  // The header's glyphs: what waits on you (its count in the warning's
  // colour, no badge), Search and New thread. Faint, on no ground.
  const inboxButton = (
    <button
      type="button"
      aria-label={data.inboxCount > 0 ? `Inbox, ${data.inboxCount} waiting` : "Inbox"}
      title="Inbox"
      aria-current={inbox ? "page" : undefined}
      className={cn("inbox-entry", glyph(inbox), data.inboxCount > 0 && "gap-1.5 px-2")}
      onClick={actions.onInbox}
    >
      <InboxIcon weight={inbox ? "fill" : "regular"} />
      {data.inboxCount > 0 && (
        <Tick value={data.inboxCount} className="inbox-count rounded-full bg-warning/15 px-1.5 py-px font-medium text-2xs text-warning-foreground tabular-nums leading-none" />
      )}
    </button>
  );
  const searchButton = (
    <button type="button" aria-label="Search" title={`Search (${mod}K)`} className={glyph(false)} onClick={actions.onPalette}>
      <Search />
    </button>
  );
  const hideButton = (
    <HeaderButton label="Hide the sidebar" hint={`${mod}B`} onClick={actions.onCollapse}>
      {sidebarSide === "right" ? <PanelRight /> : sidebarSide === "top" ? <PanelLeft className="rotate-90" /> : <PanelLeft />}
    </HeaderButton>
  );
  const foot = (
    <SidebarFooter
      rail={
        <>
          <button type="button" className="studio-mark" title="Open a folder or pair a Deck" aria-label="Project launcher" onClick={actions.onConnect}>
            <svg viewBox="0 0 24 24" fill="none" aria-hidden>
              <path d="m5 7 6 5-6 5M13 17h6" stroke="currentColor" strokeWidth="2.6" strokeLinejoin="round" />
            </svg>
          </button>
          <button type="button" title="Threads" aria-label="Show threads" aria-pressed={settings === null && !data.usage && !inbox && !data.team}
            onClick={() => {
              setActivity("all");
              if (settings !== null) actions.onSettings(null);
              else if (data.usage) actions.onUsage();
              else if (data.team) actions.onTeam?.();
              else if (inbox) actions.onInbox();
              else scroller.current?.querySelector<HTMLElement>('[aria-current="page"]')?.focus();
            }}>
            <ChatCircle />
          </button>
          {searchButton}
          {inboxButton}
          <button type="button" title="Open a project folder" aria-label="Open a project folder" onClick={actions.onAddProject}><FolderPlus /></button>
        </>
      }
      bar={bar}
      link={data.link}
      settings={settings}
      usage={data.usage}
      team={data.team}
      online={data.online}
      update={data.update}
      mod={mod}
      onSettings={actions.onSettings}
      onUsage={actions.onUsage}
      onTeam={actions.onTeam}
      onDisconnect={actions.onDisconnect}
    />
  );
  const filterControl = (variant: "heading" | "bar") => (
    <ProjectFilter
      variant={variant}
      filter={filter}
      projects={projects}
      onFilter={setFilter}
      onProject={actions.onProject}
      onCloseProject={actions.onCloseProject}
      onAddProject={actions.onAddProject}
      onPair={actions.onConnect}
    />
  );

  if (bar) {
    const openItem = (x: SidebarItem) => (x.foreign === null ? latest.current.onOpen(x.s.id) : latest.current.onForeign(x.foreign.source, x.s.id));
    const chip = (x: SidebarItem, settledChip: boolean) => {
      const s = x.s;
      const f = x.foreign;
      const offer: ArchiveOffer = unarchiveOf(x) !== undefined ? "archived" : archiveOffer(x);
      return (
        <ThreadChip
          key={`${x.source}/${s.id}`}
          s={s}
          active={f === null && s.id === openId && settings === null && !inbox}
          unread={f === null && unread[s.id] === true}
          status={x.status}
          settled={settledChip}
          digit={data.digits ? (digitOf.get(`${x.source}/${s.id}`) ?? null) : null}
          archive={offer}
          onOpen={() => openItem(x)}
          onRename={(t) => void (f === null ? latest.current.onRename(s.id, t) : f.c.renameSession(s.id, t))}
          onDelete={() => void (f === null ? latest.current.onDelete(s.id) : f.c.deleteSession(s.id))}
          onArchive={() => archive(x)}
          onUnarchive={unarchiveOf(x)}
          onMenu={() => latest.current.onThreadMenu(s.id, sessionTitle(s), offer)}
        />
      );
    };
    const barGroups: BarGroup[] = grouped
      ? groups.map((g, i) => ({ project: g, live: lists[i]!.live, settled: lists[i]!.settled, archived: lists[i]!.archived }))
      : [{ project: { key: "all", name: "Threads", detail: "", kind: "folder", active: true, open: true }, ...lists[0]! }];
    return (
      <nav className="sidebar thread-bar relative z-10 flex w-full shrink-0 flex-col rounded-(--panel-radius)" aria-label="Threads" data-yolo-region="">
        <div aria-hidden className="liquid absolute inset-0 rounded-(--panel-radius)" />
        <ThreadBar
          lights={lights}
          openId={openId}
          groups={barGroups}
          chip={chip}
          settings={settings}
          onSettings={actions.onSettings}
          onOpenItem={openItem}
          onNew={actions.onNew}
          newTitle={`New thread (${mod}N)`}
          left={filterControl("bar")}
          right={
            <span className="flex shrink-0 items-center gap-px">
              {searchButton}
              {inboxButton}
              <span aria-hidden className="bar-rule" />
              {foot}
              <span aria-hidden className="bar-rule" />
              {hideButton}
            </span>
          }
        />
      </nav>
    );
  }

  return (
    // Above the room's sheet, so the project menu can open over it.
    <nav className="sidebar relative z-10 flex w-(--sidebar-w) shrink-0 flex-col rounded-(--panel-radius)" aria-label="Threads" data-yolo-region="">
      <header className={cn("side-head drag studio-heading", lights && "studio-lights")}>
        <strong>Deck</strong>
        <span>{settings === null ? "Workspace" : "Preferences"}</span>
        {hideButton}
      </header>
      {settings !== null ? (
        <div className="side-nav relative flex min-h-0 flex-1 flex-col gap-0.5 px-2 pt-2">
          <button type="button" className={navRow(false)} onClick={() => actions.onSettings(null)}>
            <ArrowLeft />
            Back to threads
          </button>
          <button type="button" className={navRow(false)} onClick={actions.onNew}>
            <SquarePen />
            New thread
          </button>
          <div className="px-3 pt-3.5 pb-1 font-semibold text-2xs text-faint tracking-wide">Settings</div>
          <ul className="flex flex-col gap-0.5" aria-label="Settings sections">
            {SETTINGS_SECTIONS.map((x) => (
              <li key={x.section}>
                <button
                  type="button"
                  aria-current={settings === x.section ? "page" : undefined}
                  className={navRow(settings === x.section)}
                  onClick={() => actions.onSettings(x.section)}
                >
                  <SectionIcon section={x.section} />
                  {x.label}
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <>
          {/* The projects' heading, after T3 Code's: the filter, and Add
              project on hover. */}
          <div className="studio-controls relative z-10 shrink-0">
            <button type="button" aria-label="New thread" title={`New thread (${mod}N)`} className="new-thread"
              onClick={() => {
                setActivity("all");
                if (filter !== null && filter !== source) actions.onNewIn(filter);
                else actions.onNew();
              }}>
              <SquarePen /> New thread <kbd>{mod}N</kbd>
            </button>
            {filterControl("heading")}
            <div className="studio-filters" role="group" aria-label="Filter threads">
              {(["all", "running", "waiting"] as const).map((id) => (
                <button key={id} type="button" aria-pressed={activity === id} onClick={() => setActivity(id)}>
                  {{ all: "All", running: "Working", waiting: "Waiting" }[id]}
                </button>
              ))}
            </div>
          </div>
          <ul ref={scroller} className="sessions relative flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto px-2 pt-0.5 pb-2" onKeyDown={onTreeKey}>
            {activity !== "all" && visible.length === 0 && (
              <li className="studio-no-match">
                {activity === "running" ? "No threads running" : "Nothing waiting for you"}
                <button type="button" onClick={() => setActivity("all")}>Show all threads</button>
              </li>
            )}
            {grouped
              ? groups.map((g, i) => activity !== "all" && lists[i]!.count === 0 ? null : (
                  <ProjectGroup
                    key={g.key}
                    group={g}
                    count={lists[i]!.count}
                    current={g.key === source}
                    shut={collapsed[g.key] === true}
                    signal={lists[i]!.signal}
                    shortcut={g.key === source ? `${mod}N` : undefined}
                    onToggle={() => setCollapsed((c) => ({ ...c, [g.key]: c[g.key] !== true }))}
                    onNew={() => actions.onNewIn(g.key)}
                    onClose={() => actions.onCloseProject(g.key)}
                  >
                    {threads(lists[i]!)}
                  </ProjectGroup>
                ))
              : threads(lists[0]!)}
            {activity === "all" && data.shared.length > 0 && <SharedGroup shared={data.shared} open={data.openShared} onOpen={actions.onShared} />}
            {activity === "all" && grouped && filter === null && recentClosed.length > 0 && <RecentProjects projects={recentClosed} onProject={actions.onProject} />}
            {!grouped && items.length === 0 && (
              <li className="flex list-none flex-col items-center gap-2.5 px-2 py-8 text-center">
                <span className="text-muted-foreground/60 text-xs">No threads yet</span>
                <button
                  type="button"
                  data-nav="item"
                  className="flex h-7 cursor-pointer items-center gap-2 rounded-full px-3 text-muted-foreground text-xs outline-none transition-colors hover:bg-hover hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
                  onClick={actions.onNew}
                >
                  <SquarePen className="size-3.5" />
                  Start a thread
                  <kbd className="font-sans text-2xs text-faint">{mod}N</kbd>
                </button>
              </li>
            )}
          </ul>
        </>
      )}
      {foot}
      <Grip side={sidebarSide} width={sidebarWidth} />
    </nav>
  );
}

// What a node of the list is called, for the letters that jump to it.
const navName = (n: HTMLElement) => (n.getAttribute("aria-label") ?? n.textContent ?? "").trim().toLowerCase();

// Where Left goes from a node: a sub-thread's parent row, else its
// project's heading.
function parentNav(at: HTMLElement, nodes: HTMLElement[], i: number): HTMLElement | undefined {
  const depth = Number(at.getAttribute("data-depth") ?? 0);
  if (depth > 0) {
    for (let j = i - 1; j >= 0; j--) {
      const n = nodes[j]!;
      if (n.getAttribute("data-nav") === "row" && Number(n.getAttribute("data-depth") ?? 0) < depth) return n;
    }
  }
  const head = at.closest(".project-group")?.querySelector<HTMLElement>('[data-nav="group"]') ?? undefined;
  return head === at ? undefined : head;
}

// A glyph of the header: faint, brighter on hover, a soft card while its
// page is open.
const glyph = (on: boolean) =>
  cn(
    "relative flex h-7 min-w-7 shrink-0 cursor-pointer items-center justify-center rounded-(--radius-control) outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring [&_svg]:size-4 [&_svg]:shrink-0",
    on ? "bg-selected text-foreground" : "text-muted-foreground hover:bg-hover hover:text-foreground",
  );

// How far across the window the grip goes before the sidebar moves to the
// other side, as a share of the window's width.
const ACROSS = 0.6;
const STEP = 16;

// The sidebar's inner edge, in the gutter beside the room: drag it to
// resize the sidebar, or across most of the window to move the sidebar to
// the other side (a dashed outline shows where it lands). The arrow keys
// resize it too, and a double click gives back the default width.
function Grip({ side, width }: { side: SidebarSide; width: number }) {
  const [across, setAcross] = useState(false);
  const grow = side === "left" ? "ArrowRight" : "ArrowLeft";
  const shrink = side === "left" ? "ArrowLeft" : "ArrowRight";
  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const nav = e.currentTarget.closest("nav");
    if (e.button !== 0 || nav === null) return;
    e.preventDefault();
    const grip = e.currentTarget;
    grip.setPointerCapture(e.pointerId);
    // The sidebar's outer edge stays put; the width follows the pointer.
    const box = nav.getBoundingClientRect();
    const root = document.documentElement;
    let w = width;
    let over = false;
    const move = (ev: PointerEvent) => {
      const x = side === "left" ? ev.clientX : window.innerWidth - ev.clientX;
      over = x > window.innerWidth * ACROSS;
      setAcross(over);
      // Past the widest it goes, the drag is a move: the width it had stays.
      const to = side === "left" ? ev.clientX - box.left : box.right - ev.clientX;
      w = to > SIDEBAR_WIDTH.max + STEP * 3 ? width : clampSidebar(to);
      root.style.setProperty("--sidebar-w", `${w}px`);
    };
    const up = () => {
      grip.removeEventListener("pointermove", move);
      grip.removeEventListener("pointerup", up);
      grip.removeEventListener("pointercancel", up);
      setAcross(false);
      setPrefs(over ? { sidebarSide: side === "left" ? "right" : "left", sidebarWidth: width } : { sidebarWidth: w });
      root.style.setProperty("--sidebar-w", `${over ? width : w}px`);
    };
    grip.addEventListener("pointermove", move);
    grip.addEventListener("pointerup", up);
    grip.addEventListener("pointercancel", up);
  };
  return (
    <>
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label="Resize the sidebar"
        aria-valuemin={SIDEBAR_WIDTH.min}
        aria-valuemax={SIDEBAR_WIDTH.max}
        aria-valuenow={width}
        tabIndex={0}
        title="Drag to resize, or across the window to move the sidebar"
        className={cn(
          "no-drag group/grip absolute inset-y-4 z-20 flex w-2.5 cursor-col-resize justify-center outline-none",
          side === "left" ? "-right-[7px]" : "-left-[7px]",
        )}
        onPointerDown={onPointerDown}
        onDoubleClick={() => setPrefs({ sidebarWidth: SIDEBAR_WIDTH.default })}
        onKeyDown={(e) => {
          if (e.key !== grow && e.key !== shrink) return;
          e.preventDefault();
          setPrefs({ sidebarWidth: clampSidebar(width + (e.key === grow ? STEP : -STEP)) });
        }}
      >
        <span
          aria-hidden
          className="h-full w-0.5 rounded-full bg-primary opacity-0 transition-opacity duration-150 group-hover/grip:opacity-60 group-focus-visible/grip:opacity-100 group-active/grip:opacity-100"
        />
      </div>
      {across && (
        <div
          aria-hidden
          className={cn(
            "pointer-events-none fixed inset-y-2 z-50 grid w-(--sidebar-w) place-items-center rounded-(--panel-radius) border-2 border-primary/70 border-dashed bg-primary/10 text-primary text-xs",
            side === "left" ? "right-2" : "left-2",
          )}
        >
          Move the sidebar here
        </div>
      )}
    </>
  );
}
