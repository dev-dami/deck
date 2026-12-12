import { kindColour } from "@web/theme";
import { AgentMark, ArrowLeft, ArrowRight, Check, CircleAlert, Copy, CornerDownLeft, ExternalLink, FolderPlus, Laptop, Loader2, RefreshCw, RotateCcw, ScrollText } from "./icons";
import { type ComponentProps, type CSSProperties, type ReactNode, useCallback, useEffect, useMemo, useState } from "react";
import type { AgentClis, DeckBridge } from "../../shared/bridge";
import { cn } from "../lib/cn";
import { Button } from "./kit/button";
import { Card } from "./kit/card";
import { ArtFigure } from "./ArtFigure";
import { ProjectIcon } from "./ProjectIcon";
import { isMac } from "./keys";
import { AGENT_HELP, type AgentHelp } from "./landing";

// The first screens are one studio (studio-start.css): an ink rail with
// Deck's identity on the left, the work on the right. The look lives in
// the stylesheet; this file holds the structure, the words and the
// behaviour.

// The last part of a folder path.
export function base(dir: string): string {
  return dir.replace(/[\\/]+$/, "").split(/[\\/]/).pop() || dir;
}

// An engine that did not start in a folder: its message, the last lines it
// wrote to stderr, and whether it found no agent CLI.
export interface StartFailure {
  dir: string;
  message: string;
  lines: string[];
  noAgents: boolean;
}

// Things that enter one after another: each rises 4px and fades in, 60ms
// after the one before it.
export const stagger = (i: number): CSSProperties => ({ animationDelay: `${i * 60}ms` });

// Deck's emblem, drawn from squares and one prompt: a hand of three cards
// on a baseline, the front one cobalt and carrying the chevron and cursor
// of the CLI. compact keeps the front card alone, for small sizes. The
// stylesheet colours it (--studio-*) and fans the cards out on entry.
export function DeckEmblem({ compact = false, className }: { compact?: boolean; className?: string }) {
  return (
    <svg aria-hidden viewBox={compact ? "56 32 128 164" : "0 0 240 240"} className={cn("deck-emblem shrink-0", compact ? "h-4 w-auto" : "size-full", className)} data-compact={compact || undefined}>
      {!compact && (
        <g className="de-frame">
          <path d="M20 208H220M40 200V216M80 200V216M120 200V216M160 200V216M200 200V216" />
          <path d="M120 12V40M12 120H36M204 120H228" />
        </g>
      )}
      {!compact && <rect className="de-card de-left" x="62" y="38" width="116" height="152" rx="12" />}
      {!compact && <rect className="de-card de-right" x="62" y="38" width="116" height="152" rx="12" />}
      <rect className="de-card de-front" x="62" y="38" width="116" height="152" rx="12" />
      <path className="de-chevron" d="M94 98L124 120L94 142" />
      <rect className="de-cursor" x="130" y="138" width="28" height="8" rx="2" />
    </svg>
  );
}

// An agent kind's glyph in its hue, as the room's lanes draw it: the same
// kind wears the same glyph and hue on every page.
export function AgentGlyph({ kind, mark, active, className }: { kind: string; mark: string; active?: boolean; className?: string }) {
  return (
    <span aria-hidden className={cn("inline-grid w-5 shrink-0 place-items-center font-mono text-sm leading-none", className)} style={{ color: kindColour(kind) }}>
      <AgentMark kind={kind} active={active} fallback={mark || kind.slice(0, 1)} className="size-[1em]" />
    </span>
  );
}

// A line the person should read before going on: an icon in the tone's
// colour and the text, set on a ruled strip.
export function Notice({ tone, className, children }: { tone: "error" | "warning"; className?: string; children: ReactNode }) {
  return (
    <p
      className={cn("studio-notice flex animate-enter items-start gap-2.5 text-pretty text-sm", tone === "error" ? "error" : "notice", className)}
      data-tone={tone}
      role={tone === "error" ? "alert" : undefined}
    >
      <CircleAlert
        aria-hidden
        weight="fill"
        className={cn("mt-0.5 size-4 shrink-0", tone === "error" ? "text-destructive-foreground" : "text-warning-foreground")}
      />
      <span className="min-w-0 flex-1">{children}</span>
    </p>
  );
}

// Any start error but a missing agent CLI: what the engine said last, the
// logs, and another try.
export function StartFailed({
  failure,
  onLogs,
  onRetry,
}: {
  failure: StartFailure;
  onLogs: () => void;
  onRetry: () => void;
}) {
  return (
    <section aria-label="Deck did not start" className="start-failed studio-failed flex animate-enter flex-col gap-3" role="alert">
      <p className="flex items-center gap-2.5 text-sm">
        <CircleAlert aria-hidden weight="fill" className="size-4 shrink-0 text-destructive-foreground" />
        <span>
          Deck did not start in <span className="font-mono">{base(failure.dir)}</span>.
        </span>
      </p>
      <pre className="studio-start-log max-h-48 overflow-auto whitespace-pre-wrap break-words font-mono text-2xs text-muted-foreground">
        {failure.lines.length > 0 ? failure.lines.join("\n") : failure.message}
      </pre>
      <div className="flex gap-2">
        <Button variant="outline" size="sm" className="studio-btn" onClick={onRetry}>
          <RotateCcw />
          Try again
        </Button>
        <Button variant="ghost-muted" size="sm" className="studio-btn" onClick={onLogs}>
          <ScrollText />
          Open logs
        </Button>
      </div>
    </section>
  );
}

// An install command in mono, with a button that copies it.
function Install({ command }: { command: string }) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(false), 1600);
    return () => clearTimeout(t);
  }, [copied]);
  return (
    <span className="flex min-w-0 items-center gap-1">
      <code className="min-w-0 truncate font-mono text-2xs text-muted-foreground" title={command}>
        {command}
      </code>
      <Button
        variant="ghost-muted"
        size="icon-xs"
        className="studio-btn size-5 [&_svg]:size-3"
        aria-label={copied ? "Copied" : `Copy ${command}`}
        title={copied ? "Copied" : "Copy"}
        onClick={() => void navigator.clipboard?.writeText(command).then(() => setCopied(true))}
      >
        {copied ? <Check className="text-success-foreground" /> : <Copy />}
      </Button>
    </span>
  );
}

// One agent CLI on the roster: its glyph on a square in its hue, its name,
// found or not in plain words behind a status mark, then the path Deck
// found or the command that installs it, and its guide.
function AgentRow({ a, path, looking }: { a: AgentHelp; path: string | null; looking: boolean }) {
  const found = path !== null;
  const missing = !found && !looking;
  return (
    <li className="studio-agent" data-kind={a.kind} data-found={found}>
      <span className="sa-glyph" style={{ "--hue": kindColour(a.kind) } as CSSProperties}>
        <AgentGlyph kind={a.kind} mark={a.mark} className={cn("text-[15px]", missing && "opacity-45")} />
      </span>
      <span className={cn("sa-name truncate font-medium text-sm", missing && "text-muted-foreground")}>{a.name}</span>
      <span className="sa-state" data-state={looking ? "looking" : found ? "found" : "missing"}>
        <i aria-hidden className="sa-dot" />
        {looking ? "looking…" : found ? "found" : "not found"}
      </span>
      {found ? (
        <code className="sa-detail min-w-0 truncate font-mono text-2xs text-faint" title={path}>
          {path}
        </code>
      ) : (
        <span className="sa-detail min-w-0">{!looking && a.install !== null && <Install command={a.install} />}</span>
      )}
      {missing && a.url !== null ? (
        <a
          href={a.url}
          target="_blank"
          rel="noopener noreferrer"
          className="sa-guide flex shrink-0 items-center gap-1 rounded text-2xs text-muted-foreground underline-offset-2 outline-none hover:text-foreground hover:underline focus-visible:ring-2 focus-visible:ring-ring"
        >
          Install guide
          <ExternalLink aria-hidden className="size-3" />
        </a>
      ) : (
        <span className="sa-guide" />
      )}
    </li>
  );
}

// How a crew is addressed in Deck: one message that names two agents, as
// the composer would hold it, each mention in its agent's hue.
function Example() {
  return (
    <p className="first-example studio-example flex max-w-full items-center gap-2 truncate font-mono text-xs">
      <span className="text-faint">›</span>
      <span>
        <span style={{ color: kindColour("claude") }}>$claude</span> <span style={{ color: kindColour("codex") }}>$codex</span>{" "}
        <span className="text-muted-foreground">split the lockout fix</span>
      </span>
    </p>
  );
}

// The roster as a line of squares joined by a rule, a square lit for each
// agent CLI found. Decorative: the list on the right says the same in words.
function CrewLine({ clis }: { clis: AgentClis | null }) {
  return (
    <div aria-hidden className="studio-crewline">
      {AGENT_HELP.map((a) => (
        <span key={a.kind} className="cl-node" data-lit={clis?.clis.some((c) => c.kind === a.kind && c.path !== null) === true || undefined}>
          <AgentGlyph kind={a.kind} mark={a.mark} className="text-[14px]" />
        </span>
      ))}
    </div>
  );
}

// Your agents: the agent CLIs on the engine's PATH, found with their path or
// with how to install them. A meter of one tick per agent, then the roster
// as a ruled table.
function Crew({
  clis,
  checking,
  failure,
  onCheck,
  onRetry,
}: {
  clis: AgentClis | null;
  checking: boolean;
  failure: StartFailure | null;
  onCheck: () => void;
  onRetry: () => void;
}) {
  const on = (kind: string) => clis?.clis.some((c) => c.kind === kind && c.path !== null) === true;
  const found = AGENT_HELP.filter((a) => on(a.kind)).length;
  return (
    <section aria-label="Your agents" className="studio-block studio-crew animate-enter" style={stagger(3)}>
      <header className="studio-block-head">
        <h2>Your agents</h2>
        <span className="studio-count tabular-nums">{clis === null ? "" : `${found} of ${AGENT_HELP.length} on your PATH`}</span>
        <Button variant="ghost-muted" size="xs" className="studio-btn ml-auto" disabled={checking} onClick={onCheck}>
          {checking ? <Loader2 className="animate-spin" /> : <RefreshCw />}
          Check again
        </Button>
      </header>
      <div aria-hidden className="studio-meter">
        {AGENT_HELP.map((a) => (
          <i key={a.kind} data-on={on(a.kind) || undefined} style={{ "--hue": kindColour(a.kind) } as CSSProperties} />
        ))}
      </div>
      {failure?.noAgents === true && (
        <div className="studio-warn flex items-center gap-3">
          <p className="flex-1 text-pretty text-warning-foreground text-xs leading-relaxed">
            Deck found no agent CLI, so it did not open <span className="font-mono">{base(failure.dir)}</span>. Install one, then try
            again.
          </p>
          <Button variant="outline" size="xs" className="studio-btn" onClick={onRetry}>
            <RotateCcw />
            Try again
          </Button>
        </div>
      )}
      <ul className="agent-clis studio-agents" aria-label="Agent CLIs">
        {AGENT_HELP.map((a) => (
          <AgentRow key={a.kind} a={a} path={clis?.clis.find((c) => c.kind === a.kind)?.path ?? null} looking={clis === null} />
        ))}
      </ul>
    </section>
  );
}

// Recent projects: the folders Deck opened before, one press to reopen.
function Recent({ dirs, opening, onFolder, setError }: { dirs: string[]; opening: string | null; onFolder: (dir: string) => Promise<string | null>; setError: (e: string | null) => void }) {
  return (
    <section aria-label="Recent projects" className="studio-block animate-enter" style={stagger(2)}>
      <header className="studio-block-head">
        <h2>Recent projects</h2>
      </header>
      <ul className="studio-recent" aria-label="Recent folders">
        {dirs.slice(0, 5).map((dir) => (
          <li key={dir}>
            <button
              type="button"
              className="studio-recent-row"
              disabled={opening !== null}
              onClick={() => {
                setError(null);
                void onFolder(dir).then(setError);
              }}
            >
              <ProjectIcon source={`folder:${dir}`} name={base(dir)} size={20} />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium text-sm">{base(dir)}</span>
                <span className="block truncate font-mono text-2xs text-faint" title={dir}>
                  {dir}
                </span>
              </span>
              {opening === dir ? <Loader2 aria-hidden className="size-3.5 shrink-0 animate-spin text-muted-foreground" /> : <CornerDownLeft aria-hidden className="sr-arrow size-3.5 shrink-0" />}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

// The window's top strip on the first screens: Deck's emblem and name where
// a title bar would put them (after the traffic lights on a Mac), and the
// way back to the open projects.
export function FirstStrip({ onBack, className }: { onBack?: (() => void) | undefined; className?: string }) {
  const mac = useMemo(isMac, []);
  return (
    <div className={cn("drag studio-strip flex shrink-0 items-center gap-2 pr-3", mac ? "h-9 pl-[4.75rem]" : "h-11 pl-5", className)}>
      <span className="flex items-center gap-2 font-semibold text-sm tracking-tight">
        <DeckEmblem compact />
        Deck
      </span>
      {onBack !== undefined && (
        <Button variant="ghost-muted" size="sm" className="studio-btn ml-auto" onClick={onBack}>
          <ArrowLeft />
          Back to threads
        </Button>
      )}
    </div>
  );
}

// One of the first screens' actions as a row on a plate: an icon square,
// what it does, a line on when, and on the right its keys over the arrow.
// The primary one is solid cobalt.
export function ActionCard({
  icon,
  label,
  hint,
  keys,
  primary = false,
  className,
  ...props
}: { icon: ReactNode; label: ReactNode; hint?: ReactNode | undefined; keys?: string[] | undefined; primary?: boolean } & ComponentProps<"button">) {
  return (
    <button type="button" className={cn("first-action studio-action group/act", primary && "first-primary", className)} {...props}>
      <span aria-hidden className="sx-icon [&>svg]:size-4">
        {icon}
      </span>
      <span className="sx-text">
        <span className="sx-label">{label}</span>
        {hint !== undefined && <span className="sx-hint">{hint}</span>}
      </span>
      <span className="sx-side">
        {keys !== undefined ? (
          <span className="sx-keys">
            {keys.map((k) => (
              <kbd key={k} className="font-sans">
                {k}
              </kbd>
            ))}
          </span>
        ) : (
          <span />
        )}
        <ArrowRight aria-hidden className="sx-arrow size-4" />
      </span>
    </button>
  );
}

// The first screens' frame: the strip along the top, then two columns. The
// rail on the left is Deck's identity on opaque ink: the emblem, whatever
// the screen leads with (lead), the roster as a line, and the theme's
// picture framed as one more plate. The work sits on the right and scrolls
// when the window is short; on a narrow window the rail stacks above it.
export function FirstFrame({
  name,
  onBack,
  lead,
  crew,
  children,
}: {
  name: "welcome" | "connect";
  onBack?: (() => void) | undefined;
  lead?: ReactNode;
  crew?: ReactNode;
  children: ReactNode;
}) {
  return (
    <main className={cn("first-screen studio-start relative isolate flex h-full flex-col overflow-hidden", name === "welcome" ? "welcome-screen" : "connect")} data-screen={name}>
      <FirstStrip onBack={onBack} className="relative" />
      <div className="studio-scroll">
        <div className="studio-grid">
          <div className="studio-rail">
            <div className="studio-emblem animate-enter">
              <DeckEmblem />
            </div>
            {lead ?? (
              <p className="studio-tag animate-enter" style={stagger(1)}>
                One studio for every coding agent.
              </p>
            )}
            {crew ?? <CrewLine clis={null} />}
            <ArtFigure className="first-art studio-plate" creditClassName="first-credit" />
          </div>
          <div className="studio-main">{children}</div>
        </div>
      </div>
    </main>
  );
}

// The head of a first screen: the question in two tones (the claim, then
// quieter, the rest of the line), a line on what it is, and what goes
// under it.
export function FirstHero({ loud, quiet, lede, children }: { loud: string; quiet: string; lede: ReactNode; children?: ReactNode }) {
  return (
    <div className="first-hero studio-hero animate-enter">
      <h1 className="headline text-balance [font-family:var(--font-display,inherit)]">
        {loud} <span className="headline-quiet">{quiet}</span>
      </h1>
      <p className="studio-lede text-pretty">{lede}</p>
      {children}
    </div>
  );
}

// What went wrong, on a ruled plate.
export function FirstNotes({ children }: { children: ReactNode }) {
  return <Card className="first-card studio-notes animate-enter flex flex-col gap-3">{children}</Card>;
}

export function Welcome({
  bridge,
  opening,
  failure,
  onAdd,
  onPair,
  onRetry,
  onBack,
  recent,
  onFolder,
}: {
  bridge: DeckBridge;
  opening: string | null;
  failure: StartFailure | null;
  // Picks a folder and opens it: the error text, or null.
  onAdd: () => Promise<string | null>;
  // To the pairing form of the connect screen.
  onPair: () => void;
  // Opens the folder that failed again: the error text, or null.
  onRetry: () => Promise<string | null>;
  // Back to the open projects, when there are some.
  onBack?: () => void;
  // The folders opened before (read from the host when not given), and the
  // way to open one: the error text, or null. Without onFolder the list is
  // not shown, as it could not open anything.
  recent?: string[];
  onFolder?: (dir: string) => Promise<string | null>;
}) {
  const [clis, setClis] = useState<AgentClis | null>(null);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [seen, setSeen] = useState<string[]>([]);
  const mac = useMemo(isMac, []);
  const check = useCallback(
    async (refresh: boolean) => {
      setChecking(true);
      setClis(await bridge.agentClis(refresh));
      setChecking(false);
    },
    [bridge],
  );
  useEffect(() => {
    void check(false);
  }, [check]);
  useEffect(() => {
    if (recent !== undefined || onFolder === undefined) return;
    let live = true;
    void bridge
      .recentFolders()
      .then((r) => live && setSeen(r))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [bridge, recent, onFolder]);
  const dirs = recent ?? seen;
  const engine = clis?.engine !== false;
  const retry = () => {
    setError(null);
    void onRetry().then(setError);
  };
  return (
    <FirstFrame
      name="welcome"
      onBack={onBack}
      crew={<CrewLine clis={clis} />}
      lead={
        <FirstHero
          loud="One deck"
          quiet="for all your agents"
          lede="Claude Code, Codex, OpenCode, Antigravity and Pi in one thread. Hand a task to one, split it between two, or race three on the same bug."
        >
          <Example />
        </FirstHero>
      }
    >
      {(!engine || error !== null || (failure !== null && !failure.noAgents)) && (
        <FirstNotes>
          {!engine && (
            <Notice tone="warning">
              Deck did not find its engine. Run <code className="font-mono text-foreground/80">npm run build:deck</code>, or set{" "}
              <code className="font-mono text-foreground/80">DECK_BIN</code>.
            </Notice>
          )}
          {error !== null && <Notice tone="error">{error}</Notice>}
          {failure !== null && !failure.noAgents && <StartFailed failure={failure} onLogs={() => void bridge.openLogs()} onRetry={retry} />}
        </FirstNotes>
      )}
      <section aria-label="Start" className="studio-block animate-enter" style={stagger(1)}>
        <header className="studio-block-head">
          <h2>Start</h2>
          <span className="studio-count">Open a project, or join a Deck that is running</span>
        </header>
        <div className="studio-actions">
          <ActionCard
            primary
            className="primary"
            icon={<FolderPlus />}
            label={opening === null ? "Open a folder…" : `Starting Deck in ${base(opening)}…`}
            hint="Work on a project on this computer. Deck runs its own engine there."
            keys={opening === null ? [mac ? "⌘" : "Ctrl", "O"] : undefined}
            disabled={!engine || opening !== null}
            onClick={() => {
              setError(null);
              void onAdd().then(setError);
            }}
          />
          <ActionCard icon={<Laptop />} label="Pair with a Deck…" hint="One you run in a terminal, or on another computer." onClick={onPair} />
        </div>
      </section>
      {onFolder !== undefined && dirs.length > 0 && <Recent dirs={dirs} opening={opening} onFolder={onFolder} setError={setError} />}
      <Crew clis={clis} checking={checking} failure={failure} onCheck={() => void check(true)} onRetry={retry} />
    </FirstFrame>
  );
}
