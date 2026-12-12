import type { AgentLine, ChangedFile, Message, Mode, Theme } from "@web/protocol";
import { agentName, atName } from "../agentName";
import { kindMark } from "@web/theme";
import { type Chunk, groupParts, isNearBottom, type TurnEnd, turnEndBadge } from "@web/transcript";
import { toMillis } from "@web/time";
import {
  AgentMark as AgentMarkIcon,
  ArrowDown,
  Brain,
  Check,
  ChevronRight,
  CircleAlert,
  Copy,
  CornerDownRight,
  Eye,
  FileDiff,
  FilePen,
  FileText,
  FilmStrip,
  Flag,
  Globe,
  ImageIcon,
  type IconType,
  Loader2,
  Pencil,
  Package,
  Play,
  RotateCcw,
  Search,
  SquareTerminal,
  Wrench,
} from "./icons";
import { QuestionRow, questionLineOf } from "./QuestionRow";
import {
  createContext,
  type CSSProperties,
  memo,
  type ReactElement,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import {
  type ActionGroup,
  actionKind,
  actionStats,
  actionSummary,
  buildTurns,
  chunkOrigin,
  groupId,
  isTurn,
  type Piece,
  pieces,
  type Turn,
  type ToolChunk,
  toolName,
} from "../actions";
import { agentColour, agentKind, agentRole, agentTint } from "../agents";
import { firstLine, foldsBody, type Handoff, type HandoffState, handoffOf, subTasks } from "@web/handoff";
import { type Brief, briefOf } from "@web/subthreads";
import { CARD, Card } from "./kit/card";
import type { RoomNotice } from "../attention";
import { type AgentNode, subStanding } from "../crew";
import { askOf, type FileAsk } from "../fileWork";
import { shortId, subName, subParent } from "../lanes";
import { cn } from "../lib/cn";
import { messageText } from "../messages";
import { detectPlan, findPlan } from "../plans";
import { formatClock, usePrefs } from "../prefs";
import { tintOf } from "../teamGate";
import type { ImageBytes } from "../rpcMap";
import { capLines, formatDuration, splitWork } from "../work";
import { AgentRole } from "./AgentRole";
import { DiffView } from "./DiffView";
import { Button } from "./kit/button";
import { Dialog } from "./kit/dialog";
import { arrival, Fold, fadeIn, hasArrived, quiet, settle, Tick } from "./kit/motion";
import { VIRTUAL_AFTER, VirtualList } from "./kit/virtual";
import { Markdown } from "./Markdown";
import { type PlanActions, PlanCard, wasApproved } from "./PlanCard";
import type { ArtifactSummary } from "../../shared/artifacts";

const NO_ARTIFACTS: readonly ArtifactSummary[] = [];
const ArtifactLinks = createContext<{ items: readonly ArtifactSummary[]; open: (id: string) => void } | null>(null);

function ArtifactCards({ messages }: { messages: Message[] }) {
  const links = useContext(ArtifactLinks);
  if (links === null) return null;
  const ids = new Set(messages.map((m) => m.id));
  return links.items.filter((a) => a.source?.message_id && ids.has(a.source.message_id)).map((a) => (
    <button
      key={a.id}
      type="button"
      data-artifact-open={a.id}
      aria-label={`Open artifact: ${a.title}`}
      className={cn(CARD, "flex w-fit max-w-full items-center gap-3 px-3 py-2 text-left text-sm outline-none hover:bg-hover focus-visible:ring-2 focus-visible:ring-ring")}
      onClick={() => links.open(a.id)}
    >
      <Package className="size-4 shrink-0 text-muted-foreground" />
      <span className="min-w-0"><span className="block truncate font-medium">{a.title}</span><span className="block text-2xs text-muted-foreground">Open artifact · r{a.current_revision}</span></span>
    </button>
  ));
}

// A row of the timeline: a person's or a system message, an agent's turn
// (its run of messages, actions.ts), or the shell's own note in the room
// (a revert), in time order.
type Row = Message | RoomNotice | Turn;

const rowKey = (r: Row) => (isTurn(r) ? r.id : "role" in r ? r.id : `note:${r.at}:${r.text}`);

const isMessage = (r: Message | RoomNotice): r is Message => "role" in r;

function withNotes(messages: Message[], notes: readonly RoomNotice[]): (Message | RoomNotice)[] {
  if (notes.length === 0) return messages;
  const out: (Message | RoomNotice)[] = [];
  let i = 0;
  for (const m of messages) {
    const at = toMillis(m.created_at);
    while (i < notes.length && notes[i]!.at < at) out.push(notes[i++]!);
    out.push(m);
  }
  return [...out, ...notes.slice(i)];
}

// The last agent turn, the one that gets Retry and Continue: none once the
// person has written after it.
function lastTurnId(rows: readonly Row[]): string | null {
  for (let i = rows.length - 1; i >= 0; i--) {
    const r = rows[i]!;
    if (isTurn(r) && r.parent === null) return r.id;
    if ("role" in r && r.role === "user") return null;
  }
  return null;
}

// Whether the last user message is the person's, not a parent agent's
// brief: Retry sends it again.
function retryable(rows: readonly Row[]): boolean {
  for (let i = rows.length - 1; i >= 0; i--) {
    const r = rows[i]!;
    if (!isTurn(r) && "role" in r && r.role === "user") return briefOf(r) === null;
  }
  return true;
}

// What the open room lets a person do from its timeline. A read-only room
// gets none of it.
export interface RoomActions extends PlanActions {
  editMessage(m: Message): void;
  retry(replyId: string): void;
  continueRun(): void;
  // Pins the message to Highlights; absent when the Deck does not serve them.
  pinMessage?(m: Message): void;
}

type TextChunk = Extract<Chunk, { k: "text" }>;

const COMMAND = /bash|shell|exec|command|terminal|run/;

const KIND_ICON = { command: SquareTerminal, edit: FilePen, search: Search, read: Eye, web: Globe, other: Wrench } as const;

// Rows between the messages, so a reply reads as its own block. The list's
// class says the same (gap-6).
const ROW_GAP = 24;

// An icon for a tool by its name, as agents name them.
function toolIcon(name: string): IconType {
  return KIND_ICON[actionKind(name)];
}

// An agent's hue as a custom property, for the classes that tint with it.
const hue = (colour: string) => ({ "--hue": colour }) as CSSProperties;

// A tool's output shows this many lines until the person asks for all.
const OUTPUT_LINES = 40;

// A framed code panel: a slim head strip (what it is, its measure) over a
// mono body, as the work log shows a command's output or a call's diff.
function CodePanel({ label, meta, children }: { label: string; meta?: ReactNode; children: ReactNode }) {
  return (
    <div className="studio-code mt-1 mb-2 ml-6 overflow-hidden" data-code={label.toLowerCase()}>
      <div className="studio-code-head flex h-7 items-center gap-2 px-3 text-2xs">
        <span className="studio-code-label font-medium uppercase">{label}</span>
        {meta !== undefined && <span className="studio-code-meta ml-auto flex items-center gap-2 font-mono tabular-nums">{meta}</span>}
      </div>
      {children}
    </div>
  );
}

// +a −r of a unified diff's lines, for its panel's head.
function diffStat(diff: string): { added: number; removed: number } {
  let added = 0;
  let removed = 0;
  for (const line of diff.split("\n")) {
    if (line.startsWith("+") && !line.startsWith("+++")) added++;
    else if (line.startsWith("-") && !line.startsWith("---")) removed++;
  }
  return { added, removed };
}

function ToolOutput({ output }: { output: string }) {
  const [all, setAll] = useState(false);
  const capped = useMemo(() => capLines(output, OUTPUT_LINES), [output]);
  const cut = !all && capped.cut;
  return (
    <CodePanel label="Output" meta={<span>{capped.count} line{capped.count === 1 ? "" : "s"}</span>}>
      <pre className="tool-output max-h-72 overflow-auto px-3.5 py-2.5 font-mono text-(length:--text-code) text-foreground/85">{cut ? capped.text : output}</pre>
      {cut && (
        <button
          type="button"
          className="tool-more flex w-full cursor-pointer items-center gap-1.5 border-hairline border-t px-3.5 py-1.5 text-left text-2xs text-muted-foreground outline-none transition-colors hover:bg-hover hover:text-foreground focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
          onClick={() => setAll(true)}
        >
          Show all <span className="tabular-nums">{capped.count} lines</span>
        </button>
      )}
    </CodePanel>
  );
}

function DiffPanel({ diff, truncated }: { diff: string; truncated?: boolean | undefined }) {
  const s = useMemo(() => diffStat(diff), [diff]);
  return (
    <CodePanel
      label="Diff"
      meta={
        <>
          <span className="text-diff-addition-foreground">+{s.added}</span>
          <span className="text-diff-deletion-foreground">−{s.removed}</span>
        </>
      }
    >
      <DiffView diff={diff} truncated={truncated} />
    </CodePanel>
  );
}

// The quiet row a piece of work folds to: an icon, then mono text, with a
// caret that shows on hover and turns as it opens.
const WORK_ROW =
  "-mx-2 flex h-7 min-w-0 cursor-pointer list-none items-center gap-2.5 rounded-lg px-2 outline-none transition-colors hover:bg-hover focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden";

function Caret({ shown = true }: { shown?: boolean }) {
  return (
    <ChevronRight
      className={cn(
        "size-3 shrink-0 text-faint transition-[rotate,opacity] duration-200 group-open/fold:rotate-90",
        shown ? "opacity-0 group-hover/fold:opacity-100 group-open/fold:opacity-100" : "invisible",
      )}
    />
  );
}

// One line of the work log: thinking or a tool call, folded to a row.
function WorkRow({ c, running }: { c: Chunk; running: boolean }) {
  if (c.k === "reasoning") {
    return (
      <details className="fold reasoning group/fold">
        <summary className={cn(WORK_ROW, "text-muted-foreground text-sm")}>
          <Brain className="size-3.5 shrink-0 text-faint" />
          <span>Thought</span>
          <Caret />
        </summary>
        <p className="reasoning-text mt-0.5 mb-2 ml-[7px] whitespace-pre-wrap text-pretty border-hairline-strong border-l pl-[22px] text-muted-foreground text-xs leading-relaxed">
          {c.text}
        </p>
      </details>
    );
  }
  if (c.k !== "tool") return null;
  const name = c.call?.name ?? c.result?.name ?? "tool";
  const failed = c.result?.is_error === true;
  const pending = c.result === null && running;
  const Icon = failed ? CircleAlert : toolIcon(name);
  const output = c.result?.output ?? "";
  const diff = c.result?.diff ?? "";
  const summary = c.call?.summary ?? "";
  // A command reads as a shell line: a muted $, then the command.
  const command = COMMAND.test(name.toLowerCase()) && summary !== "";
  const opens = output !== "" || diff !== "";
  return (
    <details className={cn("fold tool group/fold", failed && "failed")}>
      <summary className={cn(WORK_ROW, "font-mono text-(length:--text-code)")}>
        <Icon className={cn("size-3.5 shrink-0", failed ? "text-destructive-foreground" : "text-faint")} />
        {command ? (
          <>
            <span className="tool-name sr-only">{name}</span>
            <span aria-hidden className="-mr-1 shrink-0 text-faint">
              $
            </span>
            <span className={cn("tool-summary min-w-0 truncate text-foreground/80", pending && "shimmer")}>{summary}</span>
          </>
        ) : (
          <>
            <span className={cn("tool-name shrink-0 text-foreground/80", pending && "shimmer")}>{name}</span>
            <span className="tool-summary min-w-0 truncate text-muted-foreground">{summary}</span>
          </>
        )}
        <span className="tool-state sr-only">{pending ? "running" : failed ? "failed" : "done"}</span>
        <span className="ml-auto" />
        {failed && <span className="shrink-0 font-sans text-2xs text-destructive-foreground">failed</span>}
        <Caret shown={opens} />
      </summary>
      {output !== "" && <ToolOutput output={output} />}
      {diff !== "" && <DiffPanel diff={diff} truncated={c.result?.diff_truncated} />}
    </details>
  );
}

// How the timeline reads an image part's bytes; without it, image parts
// show as their names.
export type ImageReader = (messageId: string, index: number) => Promise<ImageBytes | null>;
const Images = createContext<ImageReader | null>(null);

type ImageChunk = Extract<Chunk, { k: "image" }>;

// Each image chunk's message and its index among that message's image parts.
const imageRefs = new WeakMap<Chunk, { mid: string; index: number }>();

// A message's parts as chunks, with the place of each image noted.
function chunksOf(m: Message): Chunk[] {
  const chunks = groupParts(m.parts);
  let n = 0;
  for (const c of chunks) if (c.k === "image") imageRefs.set(c, { mid: m.id, index: n++ });
  return chunks;
}

// An image part as a thumbnail that opens larger, or as chip until (or
// unless) its bytes arrive; a video is always a chip (Deck keeps its file,
// not its bytes in the message). The label the person gave it shows
// under it. Its blob: URL lives as long as it shows.
function ImagePart({ c, chip }: { c: ImageChunk; chip: ReactElement }) {
  const read = useContext(Images);
  const ref = imageRefs.get(c);
  const mid = ref?.mid;
  const index = ref?.index;
  const [url, setUrl] = useState<string | null>(null);
  const [big, setBig] = useState(false);
  const video = c.mime.startsWith("video/");
  useEffect(() => {
    if (read === null || mid === undefined || index === undefined || video) return;
    let live = true;
    let made: string | null = null;
    void read(mid, index).then((img) => {
      if (!live || img === null) return;
      made = URL.createObjectURL(new Blob([img.data as Uint8Array<ArrayBuffer>], { type: img.mime }));
      setUrl(made);
    });
    return () => {
      live = false;
      if (made !== null) URL.revokeObjectURL(made);
    };
  }, [read, mid, index, video]);
  if (url === null) return chip;
  return (
    <>
      <figure className="image-figure flex w-fit flex-col gap-1">
        <button
          type="button"
          className="image-part w-fit cursor-zoom-in rounded-(--radius-card) outline-none focus-visible:ring-2 focus-visible:ring-ring"
          aria-label={`Open ${c.name}`}
          title={c.name}
          onClick={() => setBig(true)}
        >
          <img src={url} alt={c.label ?? c.name} className="block max-h-60 max-w-[240px] rounded-(--radius-card) ring-1 ring-hairline" />
        </button>
        {c.label !== undefined && <figcaption className="image-label max-w-[240px] truncate px-1 text-muted-foreground text-xs">{c.label}</figcaption>}
      </figure>
      {big &&
        createPortal(
          <Dialog title={c.label ?? c.name} onClose={() => setBig(false)} className="image-lightbox w-auto max-w-[min(90vw,1200px)]">
            <img src={url} alt={c.name} className="mb-3 max-h-[70vh] max-w-full rounded-(--radius-card) ring-1 ring-hairline object-contain" />
          </Dialog>,
          document.body,
        )}
    </>
  );
}

// Scrolls a message into view and lights its row once.
function reveal(el: HTMLElement): void {
  el.scrollIntoView({ block: "center" });
  if (document.documentElement.dataset["motion"] === "reduced") return;
  const selected = getComputedStyle(el).getPropertyValue("--selected").trim();
  if (selected !== "") el.animate([{ backgroundColor: selected }, { backgroundColor: "transparent" }], { duration: 1200, easing: "ease-out" });
}

// An image (or a video) part without its bytes: its name, and the label
// the person gave it.
function ImageChip({ c }: { c: ImageChunk }) {
  const video = c.mime.startsWith("video/");
  return (
    <span className="chip inline-flex w-fit items-center gap-1.5 text-muted-foreground text-xs" data-kind={video ? "video" : "image"}>
      {video ? <FilmStrip className="size-3.5 text-faint" /> : <ImageIcon className="size-3.5 text-faint" />}
      {c.label !== undefined && c.label !== c.name ? (
        <>
          <span className="image-label text-foreground">{c.label}</span>
          <span className="text-faint">{c.name}</span>
        </>
      ) : (
        c.name
      )}
    </span>
  );
}

function Prose({ chunks, text }: { chunks: Chunk[]; text?: (c: TextChunk, key: number) => ReactNode }) {
  return (
    <>
      {chunks.map((c, i) =>
        c.k === "text" ? (
          text !== undefined ? (
            text(c, i)
          ) : (
            <Markdown key={i} text={c.text} />
          )
        ) : c.k === "image" ? (
          <ImagePart key={i} c={c} chip={<ImageChip c={c} />} />
        ) : (
          <WorkRow key={i} c={c} running={false} />
        ),
      )}
    </>
  );
}

// Copy, and the room's verbs for one message, shown on hover. retry is
// false where the reply answers no message of the person's (a sub-thread's
// brief): there is nothing of theirs to send again.
function MessageActions({ m, actions, last, retry = true }: { m: Message; actions: RoomActions; last: boolean; retry?: boolean }) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(false), 1500);
    return () => clearTimeout(t);
  }, [copied]);
  const icon = "text-faint hover:text-foreground";
  const reply = m.role === "assistant" && last && m.finished;
  return (
    <span className="msg-actions flex items-center gap-0.5 font-sans opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100">
      <Button
        variant="ghost-muted"
        size="icon-xs"
        className={icon}
        aria-label={copied ? "Copied" : "Copy"}
        title="Copy"
        onClick={() => {
          void navigator.clipboard
            .writeText(messageText(m))
            .then(() => setCopied(true))
            .catch(() => {});
        }}
      >
        {copied ? <Check /> : <Copy />}
      </Button>
      {m.role === "user" && m.agent === undefined && m.editable !== false && (
        <Button
          variant="ghost-muted"
          size="icon-xs"
          className={icon}
          aria-label="Edit and resend"
          title="Edit and resend"
          onClick={() => actions.editMessage(m)}
        >
          <Pencil />
        </Button>
      )}
      {m.role === "assistant" && actions.pinMessage !== undefined && (
        <Button variant="ghost-muted" size="icon-xs" className={icon} aria-label="Pin to Highlights" title="Pin to Highlights" onClick={() => actions.pinMessage?.(m)}>
          <Flag />
        </Button>
      )}
      {reply && (
        <>
          {retry && (
            <Button
              variant="ghost-muted"
              size="icon-xs"
              className={icon}
              aria-label="Retry"
              title="Retry: send your message again"
              onClick={() => actions.retry(m.id)}
            >
              <RotateCcw />
            </Button>
          )}
          <Button variant="ghost-muted" size="icon-xs" className={icon} aria-label="Continue" title="Continue" onClick={() => actions.continueRun()}>
            <Play />
          </Button>
        </>
      )}
    </span>
  );
}

function UserMessage({ m, actions }: { m: Message; actions: RoomActions | null }) {
  const prefs = usePrefs();
  const chunks = chunksOf(m);
  return (
    <article className="msg msg-user studio-request group flex flex-col" data-role="user" data-mid={m.id} data-arrive={arrival(`msg:${m.id}`)}>
      {/* The person's turn: a request panel across the log, its head strip
          naming who asked and when, the words under it. Each one opens a
          run of the agents' work below it. */}
      <div className="user-card studio-request-panel text-message-foreground">
        <header className="msg-head studio-request-head flex h-8 min-w-0 items-center gap-2 px-3 text-2xs">
          <span aria-hidden className="studio-request-node" />
          <span className="msg-who studio-eyebrow font-semibold uppercase">You</span>
          <span aria-hidden className="studio-sep" />
          <span className="studio-request-kind text-faint">Request</span>
          {m.edited === true && <span className="text-faint">· edited</span>}
          <span className="ml-auto flex items-center gap-1.5">
            {actions !== null && <MessageActions m={m} actions={actions} last={false} />}
            <time className="text-faint tabular-nums">{formatClock(m.created_at, prefs.clock)}</time>
          </span>
        </header>
        <div className="studio-request-body flex flex-col gap-2 px-4 pt-1 pb-3.5">
          {chunks.map((c, i) =>
            c.k === "text" ? (
              <p key={i} className="user-text whitespace-pre-wrap text-pretty break-words text-prose">
                {c.text}
              </p>
            ) : c.k === "image" ? (
              <ImagePart key={i} c={c} chip={<ImageChip c={c} />} />
            ) : null,
          )}
        </div>
      </div>
    </article>
  );
}

// The thread a sub-thread was opened from, for its briefs; null elsewhere.
export const ParentThread = createContext<{ id: string; title: string } | null>(null);

// A parent agent's brief or follow-up to this sub-thread (briefOf): the
// agent's words in a card on the sheet, not the person's bubble, under who
// sent them from which thread. Deck's own line to the agent folds away.
function BriefMessage({ m, b, roster, theme, actions }: { m: Message; b: Brief; roster: AgentLine[]; theme: Theme | null; actions: RoomActions | null }) {
  const prefs = usePrefs();
  const parent = useContext(ParentThread);
  const openThread = useContext(OpenThread);
  const kind = agentKind(b.from, roster);
  const colour = agentColour(b.from, kind, tintOf(agentTint(b.from, roster), prefs.team));
  const title = parent?.title || b.thread;
  return (
    <article className="msg msg-brief studio-request studio-brief group flex min-w-0 flex-col gap-1" data-role="user" data-from={b.from} data-mid={m.id} data-arrive={arrival(`msg:${m.id}`)} style={hue(colour)}>
      <div className={cn(CARD, "brief studio-request-panel flex flex-col gap-1.5 px-3 py-2.5")}>
        <header className="brief-head flex min-w-0 items-center gap-1.5 text-xs">
          <CornerDownRight aria-hidden className="size-3.5 shrink-0 text-faint" />
          <span className="shrink-0 text-faint">From</span>
          <span className="brief-from inline-flex min-w-0 shrink-0 items-center gap-1 font-medium text-(--hue)">
            <AgentMarkIcon kind={kind} fallback={kindMark(theme, kind) || "●"} className="size-3 shrink-0" />
            {b.from}
          </span>
          {title !== "" && (
            <>
              <span aria-hidden className="shrink-0 text-faint">
                ·
              </span>
              {parent !== null && openThread !== null ? (
                <button
                  type="button"
                  className="brief-thread min-w-0 cursor-pointer truncate rounded-md text-muted-foreground outline-none hover:text-foreground hover:underline focus-visible:ring-2 focus-visible:ring-ring"
                  title={`Open ${title}`}
                  onClick={() => openThread(parent.id)}
                >
                  {title}
                </button>
              ) : (
                <span className="brief-thread min-w-0 truncate text-muted-foreground">{title}</span>
              )}
            </>
          )}
          <span className="ml-auto shrink-0 text-faint">{b.first ? "brief" : "follow-up"}</span>
        </header>
        {b.body !== "" && (
          <div className="brief-body text-foreground text-sm [&_.md]:text-sm">
            <Markdown text={b.body} />
          </div>
        )}
      </div>
      <footer className="msg-head flex h-6 items-center gap-1.5 ps-1 text-2xs text-faint opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100">
        {actions !== null && <MessageActions m={m} actions={actions} last={false} />}
        <time className="tabular-nums">{formatClock(m.created_at, prefs.clock)}</time>
      </footer>
    </article>
  );
}

// The agent's glyph in a subtle tinted emblem. While the agent works, the
// glyph's brightness steps.
function AgentMark({ kind, mark, working }: { kind: string; mark: string; working: boolean }) {
  return (
    <span
      aria-hidden
      className={cn(
        "msg-mark inline-grid size-5 shrink-0 place-items-center rounded-(--control-radius) bg-[color-mix(in_srgb,var(--hue)_14%,transparent)] font-mono text-(--hue) text-2xs leading-none ring-1 ring-[color-mix(in_srgb,var(--hue)_24%,transparent)]",
        working && "animate-deck-pulse",
      )}
    >
      <AgentMarkIcon kind={kind} active={working} fallback={mark} className="size-3.5" />
    </span>
  );
}

// "Worked for 12s · 3 steps ›": a finished reply's work as a calm inline
// disclosure pill.
// The most step ticks a fold's strip draws; a longer run shows its count.
const TICKS = 18;

// What kind of step a chunk is, for its tick in the fold's strip.
const stepKind = (c: Chunk): string => (c.k === "reasoning" ? "think" : c.k === "tool" ? actionKind(c.call?.name ?? c.result?.name ?? "tool") : "note");

// "Worked for 12s · 3 steps ▮▮▮ Show steps ›": a finished reply's work as one
// summary bar across the turn, a tick per step in the hue of its kind.
function WorkFold({ work, took, open, onToggle }: { work: Chunk[]; took: string; open: boolean; onToggle: () => void }) {
  const done = work.filter((c) => c.k !== "text");
  const steps = done.length;
  const failed = done.some((c) => c.k === "tool" && c.result?.is_error === true);
  return (
    <button
      type="button"
      className="worked studio-worked group/worked flex h-8 w-full min-w-0 cursor-pointer select-none items-center gap-2 rounded-full border border-hairline px-2.5 text-left text-muted-foreground text-xs outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring aria-expanded:text-foreground"
      aria-expanded={open}
      onClick={onToggle}
      data-failed={failed ? "" : undefined}
    >
      <ChevronRight className={cn("size-3 shrink-0 text-faint transition-transform duration-200", open && "rotate-90")} />
      <span className="shrink-0 font-medium text-foreground">{took}</span>
      <span aria-hidden className="studio-sep" />
      <span className="shrink-0 text-muted-foreground tabular-nums">
        <Tick value={steps} /> step{steps === 1 ? "" : "s"}
      </span>
      <span aria-hidden className="studio-ticks flex min-w-0 items-center gap-[3px] overflow-hidden">
        {done.slice(0, TICKS).map((c, i) => (
          <span key={i} className="studio-tick" data-kind={c.k === "tool" && c.result?.is_error === true ? "failed" : stepKind(c)} />
        ))}
      </span>
      <span className="studio-worked-hint ml-auto shrink-0 text-faint">{open ? "Hide steps" : "Show steps"}</span>
    </button>
  );
}

// "Working 12s": the word shimmers in the agent's hue.
function Working({ since }: { since: string }) {
  const [tick, setTick] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setTick(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  return (
    <div className="streaming studio-live flex h-6 items-center gap-2 text-sm" aria-label="writing">
      <span aria-hidden className="studio-live-dot" />
      <span className="shimmer shimmer-hue">Working</span>
      <span className="text-faint text-xs tabular-nums">{formatDuration(tick - toMillis(since))}</span>
    </div>
  );
}

// Whether each group of actions is open, by its id, for as long as the
// window lives: a row that scrolls out of a long list and back, or a room
// left and opened again, keeps it.
const openGroups = new Map<string, boolean>();
// And each turn's "Worked for …" fold, by the turn's id.
const openFolds = new Set<string>();

// One step of a group's list: a call or thinking as its work row, a note
// as a muted line.
function GroupItem({ c, running }: { c: Chunk; running: boolean }) {
  if (c.k === "text") {
    return <p className="action-note py-1 pl-6 text-pretty text-muted-foreground text-xs leading-relaxed">{c.text}</p>;
  }
  return <WorkRow c={c} running={running} />;
}

// "◆ @ada · 14 actions — read 6 files, ran 3 commands ›": a run of tool
// calls folded to one row in the agent's hue. While it runs, the glyph
// turns to a spinner and the row names the call at work; a failed call
// marks it. It opens to the calls, each of which opens to its output.
const ActionsRow = memo(function ActionsRow({ g, running, mark }: { g: ActionGroup; running: boolean; mark: string }) {
  const [open, setOpen] = useState(() => openGroups.get(g.id) ?? false);
  const s = useMemo(() => actionStats(g.items, running), [g.items, running]);
  // The calls there when it opens unfold with it; one that comes while it
  // is open rises in.
  const itemKey = (i: number) => `${g.id}:${i}`;
  const toggle = () => {
    if (!open) settle(g.items.map((_, i) => itemKey(i)));
    openGroups.set(g.id, !open);
    setOpen(!open);
  };
  const live = running && s.pending > 0;
  const cur: ToolChunk | null = live ? s.current : null;
  const CurIcon = cur === null ? null : toolIcon(toolName(cur));
  return (
    <div
      className="actions-group studio-group flex flex-col"
      data-actions={g.id}
      data-state={live ? "running" : s.failed > 0 ? "failed" : "done"}
      data-arrive={running ? arrival(`group:${g.id}`) : undefined}
    >
      <button
        type="button"
        className="actions-head -mx-2 flex h-7 min-w-0 cursor-pointer items-center gap-2 rounded-lg px-2 text-left text-sm outline-none transition-colors hover:bg-hover focus-visible:ring-2 focus-visible:ring-ring"
        aria-expanded={open}
        onClick={toggle}
      >
        {live ? (
          <Loader2 aria-hidden className="size-3.5 shrink-0 animate-spin text-(--hue)" weight="bold" />
        ) : (
          <span aria-hidden className="w-3.5 shrink-0 text-center font-mono text-(--hue) text-xs">
            {mark}
          </span>
        )}
        <span className="actions-who shrink-0 font-medium text-(--hue)">{atName(g.agent)}</span>
        <span aria-hidden className="shrink-0 text-faint">
          ·
        </span>
        <span className="actions-count shrink-0 text-muted-foreground tabular-nums">
          <Tick value={s.actions} /> action{s.actions === 1 ? "" : "s"}
        </span>
        {cur !== null && CurIcon !== null ? (
          <span className="actions-now flex min-w-0 items-center gap-1.5 font-mono text-(length:--text-code)">
            <CurIcon aria-hidden className="size-3.5 shrink-0 text-faint" />
            <span className="shimmer min-w-0 truncate text-foreground/80">{cur.call?.summary || toolName(cur)}</span>
          </span>
        ) : (
          <span className="actions-summary min-w-0 truncate text-faint">— {actionSummary(s)}</span>
        )}
        <span className="ml-auto" />
        {s.failed > 0 && (
          <span className="actions-failed flex shrink-0 items-center gap-1 text-2xs text-destructive-foreground">
            <CircleAlert aria-hidden className="size-3.5" />
            {s.failed} failed
          </span>
        )}
        <ChevronRight className={cn("size-3 shrink-0 text-faint transition-transform duration-200", open && "rotate-90")} />
      </button>
      <Fold open={open} className="actions-list ml-[5px] flex flex-col gap-px border-hairline-strong border-l py-1 pl-[18px]">
        {g.items.map((c, i) => (
          <div key={i} data-arrive={running && open ? arrival(itemKey(i)) : undefined}>
            <GroupItem c={c} running={running} />
          </div>
        ))}
      </Fold>
    </div>
  );
});

// A turn's pieces (actions.ts): text through text(), images as images,
// lone thinking as a work row, and each run of calls as one ActionsRow.
// Each piece is a step of the log: work (a run of calls, a lone call or
// thinking) takes a numbered node on the turn's rail; words and images sit
// on the rail unnumbered (studio-log.css counts the work).
function Pieces({ ps, running, mark, text }: { ps: Piece[]; running: boolean; mark: string; text: (c: TextChunk, key: number) => ReactNode }) {
  return (
    <>
      {ps.map((p, i) =>
        p.k === "actions" ? (
          <div key={p.g.id} className="studio-step" data-step="work">
            <ActionsRow g={p.g} running={running} mark={mark} />
          </div>
        ) : p.c.k === "text" ? (
          <div key={i} className="studio-step" data-step="text">
            {text(p.c, i)}
          </div>
        ) : p.c.k === "image" ? (
          <div key={i} className="studio-step" data-step="text">
            <Prose chunks={[p.c]} />
          </div>
        ) : (
          <div key={i} className="studio-step" data-step="work">
            <WorkRow c={p.c} running={running} />
          </div>
        ),
      )}
    </>
  );
}

const TURN_END: Record<TurnEnd, { label: string; tone: string }> = {
  done: { label: "done", tone: "text-success-foreground" },
  handoff: { label: "handoff", tone: "text-muted-foreground" },
  blocked: { label: "blocked", tone: "text-warning-foreground" },
};

function turnEndOf(t: Turn): TurnEnd | null {
  if (!t.finished) return null;
  for (let i = t.msgs.length - 1; i >= 0; i--) {
    const end = t.msgs[i]!.turn_end;
    if (end !== undefined && end !== "") return turnEndBadge({ finished: true, turn_end: end });
  }
  return null;
}

// A turn as one message, for its copy and its verbs: the first message's
// id, every message's parts.
const asMessage = (t: Turn): Message =>
  t.msgs.length === 1
    ? t.msgs[0]!
    : { ...t.msgs[0]!, parts: t.msgs.flatMap((m) => m.parts), finished: t.finished, updated_at: t.msgs.at(-1)!.updated_at };

function AgentTurn({
  t,
  roster,
  theme,
  mode,
  actions,
  last,
  retry = true,
}: {
  t: Turn;
  roster: AgentLine[];
  theme: Theme | null;
  mode: Mode | null;
  actions: RoomActions | null;
  last: boolean;
  retry?: boolean;
}) {
  const prefs = usePrefs();
  const agent = t.agent;
  const kind = agentKind(agent, roster);
  const colour = agentColour(agent, kind, tintOf(agentTint(agent, roster), prefs.team));
  const mark = kindMark(theme, kind) || "●";
  const m = useMemo(() => asMessage(t), [t]);
  const chunks = t.chunks;
  const { work, answer } = useMemo(() => splitWork(chunks), [chunks]);
  const [open, setOpen] = useState(() => openFolds.has(t.id));
  const fold = () => {
    if (!openFolds.delete(t.id)) openFolds.add(t.id);
    setOpen((o) => !o);
  };
  const folds = t.finished && prefs.foldWork && work.length > 0;
  const running = !t.finished;
  const all = useMemo(() => pieces(chunks, agent, (i) => groupId(t, i)), [chunks, agent, t]);
  const worked = useMemo(() => pieces(work, agent, (i) => groupId(t, i)), [work, agent, t]);
  // A finished reply in plan mode whose last text holds a step list is a
  // plan: that text renders as a card.
  const planChunk = t.finished ? [...answer].reverse().find((c): c is TextChunk => c.k === "text") : undefined;
  const planMid = (planChunk === undefined ? undefined : chunkOrigin(planChunk)?.mid) ?? t.id;
  const plan = useMemo(() => {
    if (planChunk === undefined) return null;
    return detectPlan(planChunk.text, { mode }) ?? (wasApproved(planMid) ? findPlan(planChunk.text) : null);
  }, [planChunk, mode, planMid]);
  const text = (c: TextChunk, key: number): ReactNode => {
    const h = handoffOf(c.text);
    if (h !== null) return <HandoffCard key={key} from={agent} h={h} roster={roster} theme={theme} />;
    return plan !== null && c === planChunk ? (
      <div key={key} className="flex flex-col gap-3">
        {plan.before !== "" && <Markdown text={plan.before} />}
        <PlanCard
          id={planMid}
          plan={plan}
          agent={agent}
          colour={colour}
          index={
            <span className="inline-flex items-center gap-1">
              <AgentMarkIcon kind={kind} fallback={mark} className="size-3 shrink-0" />
              <span>{shortId(m.session_id)}</span>
            </span>
          }
          actions={last ? actions : null}
        />
        {plan.after !== "" && <Markdown text={plan.after} />}
      </div>
    ) : (
      <Markdown key={key} text={c.text} />
    );
  };
  // Narration inside the fold reads quieter than the answer.
  const muted = (c: TextChunk, key: number): ReactNode => (
    <div key={key} className="py-1 text-muted-foreground [&_.md]:text-sm">
      <Markdown text={c.text} />
    </div>
  );
  const ms = toMillis(m.updated_at) - toMillis(m.created_at);
  const took = ms >= 1000 ? `Worked for ${formatDuration(ms)}` : "Worked";
  const turnEnd = turnEndOf(t);
  return (
    <article
      className="msg msg-agent studio-turn group flex min-w-0 flex-col gap-2"
      data-role="assistant"
      data-agent={agent}
      data-mid={t.id}
      data-arrive={arrival(`msg:${t.id}`)}
      data-mids={t.msgs.length > 1 ? t.msgs.map((x) => x.id).join(" ") : undefined}
      data-live={running ? "" : undefined}
      style={hue(colour)}
    >
      {/* The agent's glyph is its node on the log's rail; its name, role
          and how the turn ended run along the head line, the reply under
          it as prose. */}
      <header className="msg-head studio-turn-head flex h-7 min-w-0 items-center gap-2">
        <span className="msg-index inline-flex min-w-0 items-center gap-2">
          <AgentMark kind={kind} mark={mark} working={running} />
          <span className="msg-who truncate font-semibold text-(--hue) text-sm">{agentName(agent)}</span>
          <AgentRole role={agentRole(agent, roster)} className="text-xs" />
        </span>
        {turnEnd !== null && (
          <span className={cn("msg-turn-end studio-badge shrink-0 rounded-full bg-surface-1 px-2 py-0.5 font-medium text-2xs ring-1 ring-hairline", TURN_END[turnEnd].tone)} data-turn-end={turnEnd}>
            {TURN_END[turnEnd].label}
          </span>
        )}
        <time className="text-2xs text-faint tabular-nums opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100">
          {formatClock(m.created_at, prefs.clock)}
        </time>
        {/* Copy, retry and continue show on hover at the line's end, so a
            reply leaves no empty row under it. */}
        {t.finished && actions !== null && (
          <span className="-my-1 ml-auto flex items-center">
            <MessageActions m={m} actions={actions} last={last} retry={retry} />
          </span>
        )}
      </header>
      <div className="studio-turn-body flex min-w-0 flex-col gap-2">
        {folds ? (
          <>
            <WorkFold work={work} took={took} open={open} onToggle={fold} />
            <Fold open={open} className="work-log studio-steps flex flex-col gap-1 py-1">
              <Pieces ps={worked} running={false} mark={mark} text={muted} />
            </Fold>
            {answer.length > 0 && (
              <div className="studio-answer flex flex-col gap-3 text-foreground text-prose">
                <Prose chunks={answer} text={text} />
              </div>
            )}
          </>
        ) : (
          <div className="studio-steps studio-steps-live flex flex-col gap-2 text-foreground text-prose">
            <Pieces ps={all} running={running} mark={mark} text={text} />
          </div>
        )}
        <ArtifactCards messages={t.msgs} />
        {running && <Working since={m.created_at} />}
      </div>
    </article>
  );
}

// A turn renders again only when it changes (buildTurns keeps one that did
// not): a token re-renders the row it lands in, not the whole timeline.
const TurnView = memo(AgentTurn);

const SUB_WORD: Record<string, string> = { running: "running", done: "done", failed: "failed", stopped: "stopped" };

// What a subagent's work came to, as one line: its report's result, else
// its last words.
function resultLine(t: Turn): string {
  const last = [...t.chunks].reverse().find((c): c is TextChunk => c.k === "text");
  if (last === undefined) return "";
  const h = handoffOf(last.text);
  return firstLine(h === null ? last.text : (h.task?.result ?? h.body));
}

// "↳ review-pr-296 · Review PR #296 · 12 actions · done ›": the work of a
// subagent folded to one line under its parent's reply. One its member's
// CLI started with its own tool (Claude Code's Task) wears the member's hue
// and its task; one an agent started with agent.spawn wears its own, names
// its kind, and says what it was asked while it runs and what it found once
// it ended. While it runs the line names its call at work; it opens to its
// words and calls. node is the agents tree's account of it, when the Deck
// serves one; task what its parent asked of it (subTasks).
function SubTurn({
  t,
  roster,
  theme,
  node,
  task = "",
  alone,
}: {
  t: Turn;
  roster: AgentLine[];
  theme: Theme | null;
  node: AgentNode | undefined;
  task?: string;
  // The timeline shows its lane alone: it opens unless closed.
  alone: boolean;
}) {
  const prefs = usePrefs();
  const parent = t.parent ?? t.agent;
  // A spawned subagent is an agent of its own kind; a CLI-native one is its
  // member's.
  const spawned = subParent(t.agent) === null;
  const who = spawned ? t.agent : parent;
  const kind = (spawned ? node?.kind : "") || agentKind(who, roster);
  const colour = agentColour(who, kind, tintOf(agentTint(who, roster), prefs.team));
  const mark = kindMark(theme, kind) || "●";
  const status = subStanding(node, t.finished);
  const running = status === "running";
  const line = spawned ? (running ? task : resultLine(t)) || task : (node?.description ?? "");
  const s = useMemo(() => actionStats(t.chunks, running), [t.chunks, running]);
  const key = `sub:${t.id}`;
  const [set, setOpen] = useState(() => openGroups.get(key));
  const open = set ?? alone;
  const toggle = () => {
    openGroups.set(key, !open);
    setOpen(!open);
  };
  const name = subName(t.agent);
  const ps = useMemo(() => pieces(t.chunks, name, (i) => groupId(t, i)), [t, name]);
  const cur: ToolChunk | null = running && s.pending > 0 ? s.current : null;
  const CurIcon = cur === null ? null : toolIcon(toolName(cur));
  const muted = (c: TextChunk, k: number): ReactNode => {
    const h = spawned ? handoffOf(c.text) : null;
    if (h !== null) return <HandoffCard key={k} from={t.agent} h={h} roster={roster} theme={theme} />;
    return (
      <div key={k} className="py-1 text-muted-foreground [&_.md]:text-sm">
        <Markdown text={c.text} />
      </div>
    );
  };
  return (
    <article
      className="msg msg-sub studio-sub -mt-3 ml-[5px] flex min-w-0 flex-col border-hairline-strong border-l pl-3"
      data-role="assistant"
      data-agent={t.agent}
      data-parent={parent}
      data-mid={t.id}
      data-arrive={arrival(`msg:${t.id}`)}
      data-mids={t.msgs.length > 1 ? t.msgs.map((x) => x.id).join(" ") : undefined}
      data-state={status}
      data-spawned={spawned ? "" : undefined}
      style={hue(colour)}
    >
      <button
        type="button"
        className="sub-head -mx-2 flex h-7 min-w-0 cursor-pointer items-center gap-2 rounded-lg px-2 text-left text-sm outline-none transition-colors hover:bg-hover focus-visible:ring-2 focus-visible:ring-ring"
        aria-expanded={open}
        aria-label={`${name}, ${parent}'s subagent, ${s.actions} actions, ${SUB_WORD[status] ?? status}`}
        onClick={toggle}
      >
        <CornerDownRight aria-hidden className="size-3.5 shrink-0 text-faint" />
        {running ? (
          <Loader2 aria-hidden className="size-3.5 shrink-0 animate-spin text-(--hue)" weight="bold" />
        ) : (
          <span aria-hidden className={cn("grid size-3.5 shrink-0 place-items-center font-mono text-(--hue) text-xs", "opacity-60")}>
            <AgentMarkIcon kind={kind} fallback={mark} className="size-3" />
          </span>
        )}
        <span className="sub-who shrink-0 font-medium font-mono text-(--hue) text-sm">{agentName(name)}</span>
        {spawned && <span className="sub-kind shrink-0 text-faint text-xs">{kind}</span>}
        {line !== "" && (
          <span className="sub-task min-w-0 shrink truncate text-muted-foreground" title={line}>
            {line}
          </span>
        )}
        <span aria-hidden className="shrink-0 text-faint">
          ·
        </span>
        <span className="sub-count shrink-0 text-muted-foreground tabular-nums">
          <Tick value={s.actions} /> action{s.actions === 1 ? "" : "s"}
        </span>
        {cur !== null && CurIcon !== null && (
          <span className="sub-now flex min-w-0 items-center gap-1.5 font-mono text-(length:--text-code)">
            <CurIcon aria-hidden className="size-3.5 shrink-0 text-faint" />
            <span className="shimmer min-w-0 truncate text-foreground/80">{cur.call?.summary || toolName(cur)}</span>
          </span>
        )}
        <span className="ml-auto" />
        <span
          className={cn(
            "sub-status flex shrink-0 items-center gap-1 text-2xs",
            status === "failed" ? "text-destructive-foreground" : running ? "text-foreground" : "text-faint",
          )}
        >
          {status === "failed" && <CircleAlert aria-hidden className="size-3.5" />}
          {SUB_WORD[status] ?? status}
        </span>
        <ChevronRight className={cn("size-3 shrink-0 text-faint transition-transform duration-200", open && "rotate-90")} />
      </button>
      <Fold open={open} className="sub-log studio-steps flex flex-col gap-1 py-1">
        {node !== undefined && node.error !== "" && <p className="sub-error text-destructive-foreground text-xs">{node.error}</p>}
        <Pieces ps={ps} running={running} mark={mark} text={muted} />
      </Fold>
    </article>
  );
}

const SubTurnView = memo(SubTurn);

// One message alone as a turn of its own (the side chat).
const lone = new WeakMap<Message, Turn>();
const onlyMessages = (_r: Message): _r is Message => true;
function turnOf(m: Message): Turn {
  let t = lone.get(m);
  if (t === undefined) {
    t = buildTurns<never>([m], onlyMessages).find(isTurn) ?? {
      k: "turn",
      id: m.id,
      agent: m.agent ?? "agent",
      parent: null,
      msgs: [m],
      paired: [],
      chunks: [],
      finished: m.finished,
    };
    lone.set(m, t);
  }
  return t;
}

// A message renders again only when it changes: a token re-renders the row
// it lands in, not the whole timeline.
export const MessageView = memo(function MessageView({
  m,
  roster,
  theme,
  mode = null,
  actions = null,
  last = false,
}: {
  m: Message;
  roster: AgentLine[];
  theme: Theme | null;
  mode?: Mode | null;
  actions?: RoomActions | null;
  last?: boolean;
}) {
  if (m.role === "user") {
    const b = briefOf(m);
    return b === null ? <UserMessage m={m} actions={actions} /> : <BriefMessage m={m} b={b} roster={roster} theme={theme} actions={actions} />;
  }
  if (m.role === "system") {
    const ask = askOf(m);
    if (ask !== null) return <AskRow m={m} ask={ask} roster={roster} theme={theme} />;
    const question = questionLineOf(m);
    if (question !== null) return <QuestionRow m={m} q={question} />;
    return (
      <article className="msg msg-system studio-divider-text mx-auto max-w-[90%] text-pretty text-center text-muted-foreground text-xs" data-role="system" data-mid={m.id}>
        <Prose chunks={chunksOf(m)} />
      </article>
    );
  }
  return <TurnView t={turnOf(m)} roster={roster} theme={theme} mode={mode} actions={actions} last={last} />;
});

// An ask between agents over a file (fileWork.ts) as one quiet line: who
// asked whom about which file, and what came of it; it waits in the
// warning hue until the answer rewrites it.
function AskRow({ m, ask, roster, theme }: { m: Message; ask: FileAsk; roster: AgentLine[]; theme: Theme | null }) {
  const prefs = usePrefs();
  const Who = ({ name }: { name: string }) => {
    const kind = agentKind(name, roster);
    return (
      <span className="inline-flex items-center gap-1 font-medium text-(--hue)" style={hue(agentColour(name, kind, tintOf(agentTint(name, roster), prefs.team)))}>
        <AgentMarkIcon kind={kind} fallback={kindMark(theme, kind) || "●"} className="size-3 shrink-0" />
        {atName(name)}
      </span>
    );
  };
  const file = ask.path.slice(ask.path.lastIndexOf("/") + 1);
  return (
    <p
      className="msg msg-ask mx-auto flex max-w-[90%] flex-wrap items-baseline justify-center gap-x-1 text-muted-foreground text-xs"
      data-role="system"
      data-mid={m.id}
      data-ask={ask.state}
    >
      <Who name={ask.from} />
      <span>asked</span>
      <Who name={ask.to} />
      <span>
        about{" "}
        <span className="font-mono text-foreground" title={ask.path}>
          {file}
        </span>
      </span>
      {ask.state === "pending" ? (
        <span className="text-warning-foreground">· waiting for an answer</span>
      ) : (
        <span className="min-w-0">
          → <span className={ask.by === null ? "text-faint" : "text-foreground"}>{ask.by ?? "deck"}</span>
          {ask.state === "held" ? " (wait)" : ""}: {ask.answer}
        </span>
      )}
    </p>
  );
}

// A path as its folder, faint, and its name.
function PathName({ path }: { path: string }) {
  const cut = path.lastIndexOf("/") + 1;
  return (
    <span className="min-w-0 flex-1 truncate font-mono text-(length:--text-code)">
      <span className="text-faint">{path.slice(0, cut)}</span>
      <span className="text-foreground">{path.slice(cut)}</span>
    </span>
  );
}

// "N changed files +a −r … Open diff", under the last reply, as T3 Code
// shows a run's changes.
export function ChangedFilesCard({ files, onOpen }: { files: ChangedFile[]; onOpen: (path?: string) => void }) {
  const [open, setOpen] = useState(false);
  const added = files.reduce((n, f) => n + f.added, 0);
  const removed = files.reduce((n, f) => n + f.removed, 0);
  return (
    <Card className="changed-files studio-changes animate-enter overflow-hidden" data-changed-files="">
      <div className="flex h-11 items-center gap-2.5 pr-2.5 pl-3">
        <button
          type="button"
          className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 rounded-(--radius-control) py-1 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring"
          aria-expanded={open}
          onClick={() => setOpen((o) => !o)}
        >
          <ChevronRight className={cn("size-3.5 shrink-0 text-faint transition-transform duration-200", open && "rotate-90")} />
          <FileDiff aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
          <span className="truncate font-medium text-foreground text-sm tabular-nums">
            {files.length} changed file{files.length === 1 ? "" : "s"}
          </span>
          <span className="shrink-0 rounded-full bg-hover px-2 py-0.5 font-mono text-2xs tabular-nums">
            <span className="text-diff-addition-foreground">+{added}</span>{" "}
            <span className="text-diff-deletion-foreground">−{removed}</span>
          </span>
          <span className="shrink-0 text-faint text-xs">{open ? "Hide files" : "Show files"}</span>
        </button>
        <Button size="xs" variant="outline" className="ml-auto shrink-0" aria-label="Open diff" onClick={() => onOpen(files[0]?.path)}>
          Open diff
        </Button>
      </div>
      <Fold open={open} className="border-hairline border-t">
        <ul className="flex flex-col gap-0.5 p-1.5">
          {files.map((f) => (
            <li key={f.path}>
              <button
                type="button"
                className="flex h-7.5 w-full cursor-pointer items-center gap-2.5 rounded-(--radius-control) px-2.5 text-left text-xs outline-none transition-colors hover:bg-hover focus-visible:bg-selected"
                onClick={() => onOpen(f.path)}
              >
                <FileText className="size-3.5 shrink-0 text-faint" />
                <PathName path={f.path} />
                <span className="font-mono text-2xs text-diff-addition-foreground tabular-nums">+{f.added}</span>
                <span className="font-mono text-2xs text-diff-deletion-foreground tabular-nums">−{f.removed}</span>
              </button>
            </li>
          ))}
        </ul>
      </Fold>
    </Card>
  );
}

// How a hand-off card opens the sub-thread a report came from: the room's
// way to open a thread, or null where there is none (a shared room).
export const OpenThread = createContext<((id: string) => void) | null>(null);

const HANDOFF_STATE: Record<HandoffState, { label: string; tone: string }> = {
  done: { label: "done", tone: "text-success-foreground" },
  failed: { label: "failed", tone: "text-destructive-foreground" },
  blocked: { label: "blocked", tone: "text-warning-foreground" },
};

// One agent's message to others, or a task's report to whoever handed it
// over, as a card under the sender: who it went to, the task and how it
// ended, and the words, folded when long. It is a card (kit/card.tsx), so
// no path or command in it runs out of it.
export function HandoffCard({ from, h, roster, theme }: { from: string; h: Handoff; roster: AgentLine[]; theme: Theme | null }) {
  const prefs = usePrefs();
  const openThread = useContext(OpenThread);
  const [all, setAll] = useState(false);
  const body = h.task === null ? h.body : h.task.result;
  const folds = foldsBody(body);
  const state = h.task === null ? null : HANDOFF_STATE[h.task.state];
  return (
    <div className={cn(CARD, "handoff flex flex-col gap-1.5 px-3 py-2.5")} data-handoff={h.sub !== null ? "subthread" : (h.task?.state ?? "message")} aria-label={`${from} to ${h.to.join(", ")}`}>
      <div className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs">
        <span className="shrink-0 text-faint">{h.sub !== null ? "sub-thread answer to" : h.task === null ? "to" : "report to"}</span>
        {h.to.map((name) => {
          const kind = agentKind(name, roster);
          return (
            <span key={name} className="inline-flex min-w-0 max-w-full items-center gap-1 font-medium" style={{ color: agentColour(name, kind, tintOf(agentTint(name, roster), prefs.team)) }}>
              <AgentMarkIcon kind={kind} fallback={kindMark(theme, kind) || "●"} className="size-3 shrink-0" />
              <span className="truncate">{agentName(name)}</span>
            </span>
          );
        })}
        {h.task !== null && state !== null && (
          <span className="ml-auto inline-flex min-w-0 items-baseline gap-1.5">
            <span className="shrink-0 font-mono text-2xs text-faint">{h.task.id}</span>
            <span className="min-w-0 truncate text-foreground" title={h.task.title}>
              {h.task.title}
            </span>
            <span className={cn("shrink-0 font-medium", state.tone)}>{state.label}</span>
          </span>
        )}
      </div>
      {body !== "" && (
        <div className={cn("text-muted-foreground text-sm [&_.md]:text-sm", folds && !all && "line-clamp-6")}>
          <Markdown text={body} />
        </div>
      )}
      {(folds || (h.sub !== null && h.sub.id !== "" && openThread !== null)) && (
        <div className="flex min-w-0 flex-wrap items-center gap-3">
          {folds && (
            <button type="button" className="cursor-pointer rounded-md text-faint text-xs outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring" aria-expanded={all} onClick={() => setAll((v) => !v)}>
              {all ? "Show less" : "Show all"}
            </button>
          )}
          {h.sub !== null && h.sub.id !== "" && openThread !== null && (
            <button
              type="button"
              className="sub-open inline-flex min-w-0 cursor-pointer items-center gap-1 rounded-md text-primary text-xs outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
              onClick={() => h.sub !== null && openThread(h.sub.id)}
            >
              <CornerDownRight aria-hidden className="size-3 shrink-0" />
              <span className="truncate">Open {h.sub.title !== "" ? h.sub.title : "sub-thread"}</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
}

// A thread with no messages yet, in type: who is on it, and how to write
// to them.
function EmptyRoom({ roster, theme }: { roster: AgentLine[]; theme: Theme | null }) {
  return (
    <div className="empty studio-empty flex animate-enter flex-col gap-2 pt-[8vh]">
      <p className="font-medium text-foreground text-sm">Nothing said here yet.</p>
      {roster.length > 0 && (
        <p className="flex flex-wrap items-baseline gap-x-4 gap-y-1 text-sm">
          {roster.map((l) => (
            <span key={l.id} className="inline-flex items-center gap-1.5" style={hue(agentColour(l.id, l.kind, tintOf(l.color)))}>
              <AgentMarkIcon kind={l.kind} fallback={kindMark(theme, l.kind) || "●"} className="size-3.5 shrink-0 text-(--hue)" />
              <span className="text-(--hue)">{agentName(l.name)}</span>
              <AgentRole role={l.role ?? ""} className="text-xs" />
            </span>
          ))}
        </p>
      )}
      <p className="text-pretty text-faint text-xs leading-relaxed">
        Send a message to start the conversation; it goes to the agent in the menu below, which calls subagents and opens sub-threads
        itself. <span className="font-mono text-muted-foreground">#</span> adds a file, <span className="font-mono text-muted-foreground">/</span> runs a
        command.
      </p>
    </div>
  );
}

export function Timeline({
  messages,
  roster,
  theme,
  more,
  onOlder,
  changes,
  onOpenDiff,
  mode = null,
  readOnly = false,
  actions,
  notes = [],
  readImage,
  focusMessage = null,
  onFocused,
  subs,
  subAlone = false,
  parentThread = null,
  artifacts = NO_ARTIFACTS,
  onOpenArtifact,
}: {
  messages: Message[];
  roster: AgentLine[];
  theme: Theme | null;
  more: boolean;
  onOlder: () => Promise<unknown>;
  changes: ChangedFile[] | null;
  onOpenDiff: (path?: string) => void;
  // The room's mode, for plan cards.
  mode?: Mode | null;
  readOnly?: boolean;
  actions?: RoomActions;
  // The shell's own notes in the room, oldest first.
  notes?: readonly RoomNotice[];
  // Image parts show as thumbnails when the Deck hands over their bytes.
  readImage?: ImageReader;
  // A message to open the room at (a palette hit): older pages load until
  // it is there; onFocused says it showed or cannot.
  focusMessage?: string | null;
  onFocused?: () => void;
  // The agents tree's subagents by name (crew.ts subsOf), for whose each is
  // and how it stands: their work folds under their parent's reply. subAlone
  // says the timeline shows one of them alone (its lane).
  subs?: ReadonlyMap<string, AgentNode>;
  subAlone?: boolean;
  // The thread a sub-thread was opened from, which its briefs name.
  parentThread?: { id: string; title: string } | null;
  artifacts?: readonly ArtifactSummary[];
  onOpenArtifact?: (id: string) => void;
}) {
  const artifactLinks = useMemo(() => onOpenArtifact === undefined ? null : { items: artifacts, open: onOpenArtifact }, [artifacts, onOpenArtifact]);
  const ref = useRef<HTMLDivElement>(null);
  // Each agent's run of messages as one turn, its tool calls grouped; a
  // turn that did not change stays the same object, so its row keeps. A
  // subagent's run is a turn of its own under its parent's: a CLI-native
  // one's name says its parent, a spawned one's the tree.
  const turns = useRef(new Map<string, Turn>());
  const parentOf = useMemo(
    () => (agent: string) => subParent(agent) ?? (subs?.get(agent)?.parent || null),
    [subs],
  );
  const rows = useMemo(() => {
    const out: Row[] = buildTurns(withNotes(messages, notes), isMessage, turns.current, parentOf);
    const map = turns.current;
    map.clear();
    const fresh: string[] = [];
    for (const r of out) {
      if (isTurn(r)) map.set(r.id, r);
      // Rows that come in one go (a thread opened, an older page) were there
      // all along: only a row that comes after rises in (kit/motion.tsx).
      const k = `msg:${rowKey(r)}`;
      if (!hasArrived(k)) fresh.push(k);
    }
    if (fresh.length > 3) {
      settle(fresh);
      quiet(300);
    }
    return out;
  }, [messages, notes, parentOf]);
  // What the parents asked of their spawned subagents, for their folded line.
  const tasks = useMemo(() => subTasks(messages, (name) => subs?.get(name)?.native === false), [messages, subs]);
  const lastId = useMemo(() => lastTurnId(rows), [rows]);
  const retry = useMemo(() => retryable(rows), [rows]);
  const pid = parentThread?.id ?? "";
  const ptitle = parentThread?.title ?? "";
  const parent = useMemo(() => (pid === "" ? null : { id: pid, title: ptitle }), [pid, ptitle]);
  const verbs = readOnly || actions === undefined ? null : actions;
  const stick = useRef(true);
  // Distance from the bottom before an older page loads, so the view stays put.
  const keep = useRef<number | null>(null);
  const [loading, setLoading] = useState(false);
  const [away, setAway] = useState(false);
  // Another thread cross-fades in.
  const sid = messages[0]?.session_id ?? "";
  useLayoutEffect(() => {
    if (sid !== "") fadeIn(ref.current);
  }, [sid]);

  useLayoutEffect(() => {
    const el = ref.current;
    if (el === null) return;
    if (keep.current !== null) {
      el.scrollTop = el.scrollHeight - keep.current;
      keep.current = null;
    } else if (stick.current) {
      el.scrollTop = el.scrollHeight;
    }
  }, [rows, changes]);

  const older = async () => {
    const el = ref.current;
    if (el === null || loading) return;
    setLoading(true);
    keep.current = el.scrollHeight - el.scrollTop;
    await onOlder();
    setLoading(false);
  };

  // The row of focusMessage, once it is loaded, for the virtual list.
  const [shown, setShown] = useState<number | null>(null);
  useEffect(() => {
    if (focusMessage === null) return;
    const i = rows.findIndex((r) => (isTurn(r) ? r.msgs.some((m) => m.id === focusMessage) : "role" in r && r.id === focusMessage));
    if (i >= 0) {
      stick.current = false;
      setShown(i);
    } else if (more) {
      if (!loading) void older();
    } else if (rows.length > 0) {
      onFocused?.();
    }
    // older and onFocused change with each render; the rows say when to look again.
  }, [focusMessage, rows, more, loading]);
  useEffect(() => {
    if (shown === null || focusMessage === null) return;
    // A virtual row renders a frame or two after the list scrolls to it.
    let frames = 0;
    let raf = 0;
    const find = () => {
      const id = CSS.escape(focusMessage);
      const el = ref.current?.querySelector<HTMLElement>(`[data-mid="${id}"], [data-mids~="${id}"]`);
      if (el === null || el === undefined) {
        if (frames++ < 30) raf = requestAnimationFrame(find);
        return;
      }
      reveal(el);
      setShown(null);
      onFocused?.();
    };
    raf = requestAnimationFrame(find);
    return () => cancelAnimationFrame(raf);
  }, [shown, focusMessage]);

  const toBottom = () => {
    const el = ref.current;
    if (el === null) return;
    stick.current = true;
    setAway(false);
    // A long list measures its rows on the way down, so it jumps there.
    el.scrollTo({ top: el.scrollHeight, behavior: messages.length > VIRTUAL_AFTER ? "instant" : "smooth" });
  };
  // Rows measured after a render change the height: stay at the bottom.
  const pin = useCallback(() => {
    const el = ref.current;
    if (el !== null && stick.current && keep.current === null) el.scrollTop = el.scrollHeight;
  }, []);

  return (
    <ParentThread.Provider value={parent}>
      <Images.Provider value={readImage ?? null}>
        <ArtifactLinks.Provider value={artifactLinks}>
          <div className="relative min-h-0 flex-1" data-yolo-region="">
            <div
              className="timeline studio-log h-full overflow-y-auto"
              data-message-count={messages.length}
              ref={ref}
              onScroll={(e) => {
                const near = isNearBottom(e.currentTarget);
                stick.current = near;
                setAway(!near);
              }}
            >
              {/* The end pads past the floating composer (--composer-h, set by
                  the room), so the last line rests above it. */}
              <div className="timeline-inner mx-auto flex w-full max-w-(--chat-max) flex-col gap-6 px-6 pt-6 pb-[calc(var(--composer-h,0px)+1.5rem)]">
                {more && (
                  <button
                    type="button"
                    className="older studio-older mx-auto h-7 px-3 text-faint text-xs outline-none transition-colors hover:bg-hover hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-default"
                    onClick={() => void older()}
                    disabled={loading}
                  >
                    {loading ? "Loading…" : "Load older messages"}
                  </button>
                )}
                {messages.length === 0 && <EmptyRoom roster={roster} theme={theme} />}
                <VirtualList
                  items={rows}
                  keyOf={rowKey}
                  scroller={ref}
                  estimate={120}
                  gap={ROW_GAP}
                  className="flex flex-col gap-6"
                  onResize={pin}
                  reveal={shown}
                  render={(m) =>
                    isTurn(m) && m.parent !== null ? (
                      <SubTurnView t={m} roster={roster} theme={theme} node={subs?.get(m.agent)} task={tasks.get(m.agent) ?? ""} alone={subAlone} />
                    ) : isTurn(m) ? (
                      <TurnView t={m} roster={roster} theme={theme} mode={mode} actions={verbs} last={m.id === lastId} retry={retry} />
                    ) : "role" in m ? (
                      <MessageView m={m} roster={roster} theme={theme} mode={mode} actions={verbs} last={m.id === lastId} />
                    ) : (
                      <p className="room-note studio-divider flex items-center gap-3 text-faint text-xs before:h-px before:flex-1 before:bg-hairline after:h-px after:flex-1 after:bg-hairline">
                        {m.text}
                      </p>
                    )
                  }
                />
                {changes !== null && changes.length > 0 && <ChangedFilesCard files={changes} onOpen={onOpenDiff} />}
              </div>
            </div>
            {away && (
              <button
                type="button"
                className="jump studio-jump absolute inset-x-0 bottom-[calc(var(--composer-h,0px)+0.75rem)] z-10 mx-auto flex w-fit h-8 cursor-pointer items-center gap-1.5 pr-3.5 pl-3 text-foreground text-xs outline-none focus-visible:ring-2 focus-visible:ring-ring"
                onClick={toBottom}
              >
                <ArrowDown className="size-3.5" weight="bold" />
                Jump to latest
              </button>
            )}
          </div>
        </ArtifactLinks.Provider>
      </Images.Provider>
    </ParentThread.Provider>
  );
}
