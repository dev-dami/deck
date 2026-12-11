import type { Session } from "@web/protocol";
import { Check, ChevronDown, ChevronRight, Folder, FolderPlus, Plus, SquarePen, Unplug, X } from "./icons";
import { type ReactElement, type ReactNode, type RefObject, useState } from "react";
import type { RoomStatus } from "../attention";
import type { TeamThread } from "../crew";
import { cn } from "../lib/cn";
import { Button } from "./kit/button";
import { MenuItem, MenuLabel, MenuSeparator, Popover } from "./kit/menu";
import { Fold as Reveal } from "./kit/motion";
import { VirtualList } from "./kit/virtual";
import { ProjectIcon } from "./ProjectIcon";
import type { ForeignThread, ProjectEntry } from "./Sidebar";

// One thread in the sidebar, with its project and its room state.
export interface SidebarItem {
  s: Session;
  source: string;
  project: string;
  foreign: ForeignThread | null;
  status: RoomStatus | undefined;
}

// A room a teammate shares with you (Team presence).
export interface SharedEntry {
  peer: string;
  thread: TeamThread;
}

const itemKey = (x: SidebarItem) => `${x.source}/${x.s.id}`;

// A row of the sidebar's navigation (Back, a Settings section, a recent
// project): plain grey type, a soft card of the selection while it is the
// page. Its radius is the rows' (--row-radius, styles.css).
export const navRow = (on: boolean) =>
  cn(
    "flex h-8 w-full min-w-0 cursor-pointer items-center gap-2 rounded-(--row-radius) px-3 text-left text-sm outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring [&_svg]:size-3.5 [&_svg]:shrink-0",
    on ? "bg-selected font-semibold text-foreground" : "text-muted-foreground hover:bg-hover hover:text-foreground",
  );

// A section's heading in the sidebar: small, faint and set apart by space.
const heading = "font-medium text-2xs text-faint";

// A fold of threads: its name and count, and a line to the chevron.
function FoldToggle({ name, count, shown, onToggle }: { name: string; count: number; shown: boolean; onToggle: () => void }) {
  return (
    <li className="list-none">
      <button
        type="button"
        data-nav="fold"
        className="mt-0.5 flex h-6 w-full cursor-pointer items-center gap-2 rounded-(--row-radius) px-2.5 text-2xs text-faint outline-none transition-colors hover:text-muted-foreground focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
        aria-expanded={shown}
        onClick={onToggle}
      >
        <span className="tabular-nums">{shown ? name : `${name} (${count})`}</span>
        <span className="h-px flex-1 bg-hairline" />
        <ChevronRight className={cn("size-3 transition-transform duration-200", shown && "rotate-90")} />
      </button>
    </li>
  );
}

// The live threads, then the settled ones behind a fold, then the archived
// ones behind another, closed at first. A list past VIRTUAL_AFTER rows
// renders the rows in view only.
export function ThreadList({
  live,
  settled,
  shown,
  onToggle,
  archived,
  archivedShown,
  onToggleArchived,
  row,
  scroller,
  estimate,
}: {
  live: SidebarItem[];
  settled: SidebarItem[];
  // The settled threads show.
  shown: boolean;
  onToggle: () => void;
  archived: SidebarItem[];
  archivedShown: boolean;
  onToggleArchived: () => void;
  row: (x: SidebarItem) => ReactElement;
  scroller: RefObject<HTMLElement | null>;
  // A row's height before it is measured.
  estimate: number;
}) {
  const list = (items: SidebarItem[]) => (
    <VirtualList items={items} keyOf={itemKey} render={row} scroller={scroller} estimate={estimate} gap={2} as="li" className="flex flex-col gap-0.5" />
  );
  // A fold's rows open and shut their height (kit/motion.tsx).
  const folded = (items: SidebarItem[], open: boolean) =>
    items.length > 0 && (
      <li className="list-none">
        <Reveal open={open}>
          <ul className="flex flex-col gap-px pt-px">{list(items)}</ul>
        </Reveal>
      </li>
    );
  return (
    <>
      {list(live)}
      {settled.length > 0 && <FoldToggle name="Settled" count={settled.length} shown={shown} onToggle={onToggle} />}
      {folded(settled, shown)}
      {archived.length > 0 && <FoldToggle name="Archived" count={archived.length} shown={archivedShown} onToggle={onToggleArchived} />}
      {folded(archived, archivedShown)}
    </>
  );
}

// What waits under a shut project, as a dot by its name: a thread that
// needs the person outranks one at work.
export type GroupSignal = "needs-you" | "working" | null;

const SIGNAL: Record<Exclude<GroupSignal, null>, { dot: string; say: string }> = {
  "needs-you": { dot: "bg-warning", say: "a thread needs you" },
  working: { dot: "bg-signal animate-deck-pulse", say: "agents at work" },
};

// An open project's heading over its threads, as a tree's folder: the
// disclosure chevron first, under which the rows' status dots line up,
// then the project's tile and name. Its thread count sits at the end and
// gives way, on hover or focus, to New thread and Close. A shut project
// keeps a dot for what waits in it.
export function ProjectGroup({
  group,
  count,
  current,
  shut,
  signal = null,
  shortcut,
  onToggle,
  onNew,
  onClose,
  children,
}: {
  group: ProjectEntry;
  count: number;
  // The project whose thread is open.
  current: boolean;
  shut: boolean;
  signal?: GroupSignal;
  // New thread's shortcut, for the current project ("Ctrl N").
  shortcut?: string | undefined;
  onToggle: () => void;
  onNew: () => void;
  onClose: () => void;
  // The thread list.
  children: ReactNode;
}) {
  const waits = shut && signal !== null ? SIGNAL[signal] : null;
  const threads = `${count} ${count === 1 ? "thread" : "threads"}`;
  return (
    <li className="project-group list-none" data-project={group.name} data-current={current || undefined}>
      <div className="group/proj relative flex h-7 items-center rounded-(--row-radius) transition-colors hover:bg-hover">
        <button
          type="button"
          data-nav="group"
          className="flex h-7 min-w-0 flex-1 cursor-pointer items-center gap-1.5 rounded-(--row-radius) pr-2 pl-1.5 text-left outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
          aria-expanded={!shut}
          aria-label={`${group.name}: ${threads}${waits === null ? "" : `, ${waits.say}`}`}
          title={group.detail || group.name}
          onClick={onToggle}
        >
          <span aria-hidden className="grid size-3 shrink-0 place-items-center text-faint transition-colors group-hover/proj:text-muted-foreground">
            <ChevronRight weight="bold" className={cn("size-2.5 transition-transform duration-200", !shut && "rotate-90")} />
          </span>
          <ProjectIcon source={group.key} name={group.name} size={14} className="shrink-0" />
          <span
            className={cn(
              "min-w-0 truncate font-medium text-xs transition-colors",
              current ? "text-foreground/90" : "text-muted-foreground group-hover/proj:text-foreground/90",
            )}
          >
            {group.name}
          </span>
          {waits !== null && <span aria-hidden className={cn("size-1.5 shrink-0 rounded-full", waits.dot)} />}
          <span
            aria-hidden
            className="ml-auto shrink-0 pl-1 text-2xs text-faint tabular-nums transition-opacity group-focus-within/proj:opacity-0 group-hover/proj:opacity-0"
          >
            {count}
          </span>
        </button>
        <span className="pointer-events-none absolute inset-y-0 right-0.5 flex items-center gap-px opacity-0 transition-opacity group-focus-within/proj:pointer-events-auto group-focus-within/proj:opacity-100 group-hover/proj:pointer-events-auto group-hover/proj:opacity-100">
          <Button variant="ghost-muted" size="icon-xs" aria-label={`New thread in ${group.name}`} title={shortcut === undefined ? "New thread" : `New thread (${shortcut})`} onClick={onNew}>
            <SquarePen />
          </Button>
          <Button variant="ghost-muted" size="icon-xs" className="rounded-(--radius-control)" aria-label={`Close ${group.name}`} title="Close project" onClick={onClose}>
            <X />
          </Button>
        </span>
      </div>
      <Reveal open={!shut}>
        <ul className="flex flex-col gap-px pt-px pb-2" aria-label={`${group.name} threads`}>
          {children}
          {count === 0 && (
            <li className="list-none">
              <button
                type="button"
                data-nav="item"
                className="group/start flex h-7.5 w-full cursor-pointer items-center gap-1.5 rounded-(--row-radius) pr-2 pl-1.5 text-left text-faint text-xs outline-none transition-colors hover:bg-hover hover:text-foreground focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                onClick={onNew}
              >
                <span aria-hidden className="grid size-3 shrink-0 place-items-center">
                  <Plus weight="bold" className="size-2.5" />
                </span>
                <span className="flex-1">Start a thread</span>
                {shortcut !== undefined && (
                  <kbd aria-hidden className="font-sans text-2xs opacity-0 transition-opacity group-hover/start:opacity-100 group-focus-visible/start:opacity-100">
                    {shortcut}
                  </kbd>
                )}
              </button>
            </li>
          )}
        </ul>
      </Reveal>
    </li>
  );
}

// "Shared with you", under the projects: one row per room, with the
// teammate and your role in it.
export function SharedGroup({ shared, open, onOpen }: { shared: SharedEntry[]; open: string | null; onOpen: (peer: string, t: TeamThread) => void }) {
  return (
    <li className="shared-group list-none pt-0.5 pb-2">
      <div className={cn(heading, "flex h-6 items-center gap-1.5 pl-2.5")}>Shared with you</div>
      <ul className="flex flex-col gap-px">
        {shared.map(({ peer, thread }) => {
          const active = open === `${peer}/${thread.id}`;
          return (
            <li key={`${peer}/${thread.id}`} className="list-none" data-shared={`${peer}/${thread.id}`}>
              <button
                type="button"
                data-nav="item"
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex h-7.5 w-full cursor-pointer items-center gap-2 rounded-(--row-radius) px-2.5 text-left outline-none transition-colors focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
                  active ? "bg-selected text-foreground" : "text-foreground/90 hover:bg-hover",
                )}
                onClick={() => onOpen(peer, thread)}
              >
                <span className="min-w-0 flex-1 truncate text-sm">{thread.title || thread.id}</span>
                <span className="shrink-0 text-2xs text-faint">
                  {peer} · {thread.role}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </li>
  );
}

// The recent folders that are not open, to open again.
export function RecentProjects({ projects, onProject }: { projects: ProjectEntry[]; onProject: (key: string) => void }) {
  return (
    <li className="list-none pt-1">
      <div className={cn(heading, "flex h-6 items-center pl-2.5")}>Recent projects</div>
      <ul className="flex flex-col gap-px">
        {projects.slice(0, 6).map((p) => (
          <li key={p.key} className="list-none">
            <button type="button" data-nav="item" className={cn(navRow(false), "recent-project group/recent pl-1.5")} title={p.detail} onClick={() => onProject(p.key)}>
              <span aria-hidden className="size-3 shrink-0" />
              <ProjectIcon source={p.key} name={p.name} size={14} className="shrink-0 opacity-60 transition-opacity group-hover/recent:opacity-100" />
              <span className="min-w-0 flex-1 truncate text-xs">{p.name}</span>
              <span aria-hidden className="shrink-0 text-2xs text-faint opacity-0 transition-opacity group-hover/recent:opacity-100 group-focus-visible/recent:opacity-100">
                Open
              </span>
            </button>
          </li>
        ))}
      </ul>
    </li>
  );
}

// The project filter, after T3 Code's "All projects" control: the threads
// of every open project or of one, the projects to open and close, and the
// ways to add one.
export function ProjectFilter({
  filter,
  projects,
  onFilter,
  onProject,
  onCloseProject,
  onAddProject,
  onPair,
  variant = "heading",
}: {
  // In the sidebar a quiet heading over the threads; in the threads' top
  // bar a compact switcher at its start.
  variant?: "heading" | "bar";
  filter: string | null;
  projects: ProjectEntry[];
  onFilter: (source: string | null) => void;
  onProject: (source: string) => void;
  onCloseProject: (source: string) => void;
  onAddProject: () => void;
  onPair: () => void;
}) {
  const [open, setOpen] = useState(false);
  const openOnes = projects.filter((p) => p.open);
  const rest = projects.filter((p) => !p.open);
  const shown = projects.find((p) => p.key === filter);
  const icon = (p: ProjectEntry) => <ProjectIcon source={p.key} name={p.name} size={20} className="mt-0.5" />;
  const run = (f: () => void) => () => {
    setOpen(false);
    f();
  };
  const detail = (p: ProjectEntry) => (
    <span className="flex min-w-0 flex-1 flex-col">
      <span className="truncate">{p.name}</span>
      <span className="truncate text-2xs text-muted-foreground">{p.detail}</span>
    </span>
  );
  return (
    <div className={cn("group/filter flex min-w-0 items-center gap-0.5", variant === "bar" && "shrink-0")}>
      <Popover
        open={open}
        onClose={() => setOpen(false)}
        label="Projects"
        className="w-72"
        trigger={
          <button
            type="button"
            className={cn(
              "project-filter flex min-w-0 cursor-pointer items-center gap-1.5 outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring",
              variant === "heading"
                ? "h-7 flex-1 rounded-(--radius-control) px-2 font-medium text-xs text-muted-foreground hover:bg-hover hover:text-foreground aria-expanded:bg-hover aria-expanded:text-foreground"
                : "h-7 max-w-44 rounded-(--radius-control) px-2 text-(length:--text-code) text-muted-foreground hover:bg-hover hover:text-foreground aria-expanded:bg-hover",
              filter !== null && "text-foreground",
            )}
            aria-expanded={open}
            aria-label="Projects"
            onClick={() => setOpen((o) => !o)}
          >
            <Folder className="size-3.5 shrink-0 text-faint" />
            <span className="min-w-0 truncate">{shown === undefined ? "All projects" : shown.name}</span>
            <ChevronDown className="ml-auto size-3 shrink-0 opacity-60" />
          </button>
        }
      >
        <MenuItem onClick={run(() => onFilter(null))}>
          <Folder />
          <span className="flex-1">All projects</span>
          {filter === null && <Check />}
        </MenuItem>
        {openOnes.length > 0 && <MenuLabel>Open</MenuLabel>}
        {openOnes.map((p) => (
          <div key={p.key} className="group flex items-center">
            <MenuItem className="flex-1 items-start" onClick={run(() => onFilter(p.key))}>
              {icon(p)}
              {detail(p)}
              {filter === p.key && <Check className="mt-0.5" />}
            </MenuItem>
            <Button
              variant="ghost-muted"
              size="icon-xs"
              aria-label={`Close ${p.name}`}
              title="Close project"
              className="mr-1 opacity-0 focus-visible:opacity-100 group-focus-within:opacity-100 group-hover:opacity-100"
              onClick={run(() => {
                if (filter === p.key) onFilter(null);
                onCloseProject(p.key);
              })}
            >
              <X />
            </Button>
          </div>
        ))}
        {rest.length > 0 && (
          <>
            <MenuSeparator />
            <MenuLabel>Recent</MenuLabel>
            {rest.map((p) => (
              <MenuItem key={p.key} className="items-start" onClick={run(() => onProject(p.key))}>
                {icon(p)}
                {detail(p)}
              </MenuItem>
            ))}
          </>
        )}
        <MenuSeparator />
        <MenuItem onClick={run(onAddProject)}>
          <FolderPlus /> Add project…
        </MenuItem>
        <MenuItem onClick={run(onPair)}>
          <Unplug /> Pair with a Deck…
        </MenuItem>
      </Popover>
      <Button
        variant="ghost-muted"
        size={variant === "heading" ? "icon-xs" : "icon-sm"}
        className={cn("shrink-0 opacity-0 transition-opacity group-focus-within/filter:opacity-100 group-hover/filter:opacity-100", variant === "heading" && "mr-1")}
        aria-label="Add project"
        title="Add project"
        onClick={onAddProject}
      >
        <FolderPlus />
      </Button>
    </div>
  );
}
