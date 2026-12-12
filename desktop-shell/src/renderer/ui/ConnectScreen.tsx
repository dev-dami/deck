import { CornerDownLeft, FolderPlus, Laptop, Loader2, Lock, X } from "./icons";
import { type ReactNode, useEffect, useMemo, useState } from "react";
import type { DeckBridge, PairOutcome, SavedServer } from "../../shared/bridge";
import { parsePairText } from "../connect";
import { cn } from "../lib/cn";
import { Button } from "./kit/button";
import { Card } from "./kit/card";
import { Input } from "./kit/field";
import { isMac } from "./keys";
import { ProjectIcon } from "./ProjectIcon";
import { ActionCard, base, FirstFrame, FirstHero, FirstNotes, Notice, StartFailed, type StartFailure, stagger } from "./Welcome";

// A list row on a card of glass: a name and its path; the return key shows
// on the row under the pointer.
const rowClass =
  "group flex w-full cursor-pointer items-center gap-3 rounded-(--radius-control) px-3 py-2 text-left outline-none transition-colors hover:bg-hover focus-visible:bg-selected disabled:cursor-default disabled:opacity-50";

// The recent folders: a click starts Deck in one.
function Recent({
  recent,
  opening,
  onFolder,
  setError,
}: {
  recent: string[];
  opening: string | null;
  onFolder: (dir: string) => Promise<string | null>;
  setError: (e: string | null) => void;
}) {
  const open = async (dir: string) => {
    setError(null);
    setError(await onFolder(dir));
  };
  return (
    <Card as="section" aria-label="Open a folder" className="first-card liquid flex animate-enter flex-col gap-1.5 bg-(--glass-fill) px-4 py-3 ring-0" style={stagger(2)}>
      <h2 className="font-medium text-faint text-xs">Recent projects</h2>
      {recent.length > 0 ? (
        <ul className="servers recent -mx-3 flex flex-col" aria-label="Recent folders">
          {recent.map((dir) => (
            <li key={dir}>
              <button type="button" className={cn("server-open", rowClass)} disabled={opening !== null} onClick={() => void open(dir)}>
                <ProjectIcon source={`folder:${dir}`} name={base(dir)} size={20} />
                <span className="flex min-w-0 flex-1 items-baseline gap-3">
                  <span className="shrink-0 font-medium text-sm">{base(dir)}</span>
                  <span className="min-w-0 truncate font-mono text-2xs text-faint">{dir}</span>
                </span>
                {opening === dir ? (
                  <Loader2 className="size-3.5 shrink-0 animate-spin text-muted-foreground" />
                ) : (
                  <CornerDownLeft className="size-3.5 shrink-0 text-faint opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100" />
                )}
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-pretty text-muted-foreground text-xs leading-relaxed">
          None yet. Add a folder and Deck opens it; agents work there until you close it or quit.
        </p>
      )}
    </Card>
  );
}

// One step of the pairing recipe, its number in the margin.
function Step({ n, children }: { n: number; children: ReactNode }) {
  return (
    <li className="flex items-baseline gap-3">
      <span aria-hidden className="w-2 shrink-0 text-faint tabular-nums">
        {n}
      </span>
      <span className="text-pretty">{children}</span>
    </li>
  );
}

const cmd = "font-mono text-[11.5px] text-foreground";

function Pair({
  bridge,
  servers,
  invite,
  primary,
  onPaired,
  onOpen,
  onForget,
  setError,
}: {
  bridge: DeckBridge;
  servers: SavedServer[];
  invite: string;
  // Whether Pair is the window's one prominent action: the person came here to pair.
  primary: boolean;
  onPaired: (s: SavedServer) => void;
  onOpen: (s: SavedServer) => void;
  onForget: (s: SavedServer) => void;
  setError: (e: string | null) => void;
}) {
  const [text, setText] = useState(invite);
  const [fp, setFp] = useState("");
  const [busy, setBusy] = useState(false);

  const finish = (out: PairOutcome) => {
    if (out.ok) {
      setText("");
      setFp("");
      onPaired(out.server);
    } else {
      setError(out.message);
    }
  };

  const pair = async () => {
    const parsed = parsePairText(text, fp);
    if (!parsed.ok) {
      setError(parsed.message);
      return;
    }
    setError(null);
    setBusy(true);
    finish(await bridge.pair(parsed.input));
    setBusy(false);
  };

  const https = text.trim().toLowerCase().startsWith("https:");

  return (
    <Card as="section" aria-label="Pair" className="first-card liquid flex animate-enter flex-col gap-1.5 bg-(--glass-fill) p-4 ring-0">
      <h2 className="font-medium text-faint text-xs">Pair with a Deck</h2>
      {servers.length > 0 && (
        <ul className="servers -mx-3 flex flex-col" aria-label="Paired servers">
          {servers.map((s) => (
            <li key={s.id} className="group relative flex items-center">
              <button type="button" className={cn("server-open pr-24", rowClass)} onClick={() => onOpen(s)}>
                {s.tls ? <Lock className="size-4 shrink-0 text-faint" /> : <Laptop className="size-4 shrink-0 text-faint" />}
                <span className="flex min-w-0 flex-1 items-baseline gap-2">
                  <span className="shrink-0 font-medium text-sm">Paired Deck</span>
                  <span className="truncate text-2xs text-faint">
                    {s.tls ? "Another computer" : "This computer"}
                    {s.persisted ? "" : " · until the app quits"}
                  </span>
                </span>
              </button>
              <Button
                variant="ghost-muted"
                size="xs"
                className="absolute right-2 opacity-0 focus-visible:opacity-100 group-focus-within:opacity-100 group-hover:opacity-100"
                onClick={() => onForget(s)}
              >
                <X />
                Forget
              </Button>
            </li>
          ))}
        </ul>
      )}
      <div className={cn("flex flex-col gap-4 pt-1", servers.length > 0 && "mt-1.5 border-hairline border-t pt-3.5")}>
        <ol className="steps flex flex-col gap-1.5 text-muted-foreground text-xs leading-relaxed">
          <Step n={1}>
            In the project, run <code className={cmd}>deck remote</code>, with <code className={cmd}>--lan</code> for another computer.
          </Step>
          <Step n={2}>
            In another terminal, run <code className={cmd}>deck remote pair</code>.
          </Step>
          <Step n={3}>Paste the link or the invite line it prints.</Step>
        </ol>
        <label className="flex flex-col gap-1.5">
          <span className="font-medium text-xs">Pairing link or invite line</span>
          <Input
            id="pair-input"
            className="h-9 font-mono text-xs placeholder:font-sans"
            value={text}
            placeholder="http://127.0.0.1:7878/#pair=…  or  deck://pair?…"
            spellCheck={false}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") void pair();
            }}
          />
        </label>
        {https && (
          <label className="flex animate-enter flex-col gap-1.5">
            <span className="font-medium text-xs">Certificate fingerprint (SHA-256, as deck remote prints it)</span>
            <Input
              className="h-9 font-mono text-xs"
              value={fp}
              placeholder="AB:CD:…"
              spellCheck={false}
              onChange={(e) => setFp(e.target.value)}
            />
          </label>
        )}
        <Button variant={primary ? "default" : "outline"} className="self-end" onClick={() => void pair()} disabled={busy || text.trim() === ""}>
          {busy && <Loader2 className="animate-spin" />}
          {busy ? "Pairing…" : "Pair"}
        </Button>
      </div>
    </Card>
  );
}

// Two ways in: a folder on this computer, which the app's own engine opens
// (the default), or a Deck on another computer to pair with. The Welcome's
// frame and picture: the question, the two ways in as cards of glass, and
// under them the pairing form and the recent folders, each a card.
export function ConnectScreen({
  bridge,
  deck,
  servers,
  recent,
  opening,
  message,
  failure,
  invite,
  onAdd,
  onFolder,
  onRetry,
  onPaired,
  onOpen,
  onForget,
  onBack,
}: {
  bridge: DeckBridge;
  deck: string | null;
  servers: SavedServer[];
  recent: string[];
  opening: string | null;
  message: string | null;
  // The engine's last start error, when it is not a missing agent CLI.
  failure: StartFailure | null;
  // The invite line of a deck://pair link, put in the pairing form for the
  // person to confirm. "" opens the form empty (Pair on the Welcome).
  invite: string | null;
  // Picks a folder and opens it: the error text, or null.
  onAdd: () => Promise<string | null>;
  onFolder: (dir: string) => Promise<string | null>;
  // Opens the folder of the failure again.
  onRetry: () => Promise<string | null>;
  onPaired: (s: SavedServer) => void;
  onOpen: (s: SavedServer) => void;
  onForget: (s: SavedServer) => void;
  // Back to the open projects, when there are some.
  onBack?: () => void;
}) {
  const [error, setError] = useState<string | null>(null);
  const mac = useMemo(isMac, []);
  // Pairing is the way in for a Deck on another computer; folders on this
  // one come first.
  const [pairing, setPairing] = useState(deck === null || servers.length > 0 || invite !== null);
  // The accent goes to why the person came: Pair when a link or the
  // Welcome's Pair brought them, or when there is no engine; else Add project.
  const pairFirst = invite !== null || deck === null;
  useEffect(() => {
    if (invite !== null) document.getElementById("pair-input")?.focus();
  }, [invite]);
  const addProject = async () => {
    setError(null);
    setError(await onAdd());
  };
  return (
    <FirstFrame name="connect" onBack={onBack}>
      <FirstHero
        loud="What should we"
        quiet="work on?"
        lede={
          deck === null
            ? "This install of Deck is missing its engine. Reinstall Deck, or pair with a Deck on another computer."
            : "Add a project folder, or pair with a Deck that runs in a terminal or on another computer."
        }
      />
      {(message !== null || error !== null || (failure !== null && !failure.noAgents)) && (
        <FirstNotes>
          {message !== null && <Notice tone="warning">{message}</Notice>}
          {error !== null && <Notice tone="error">{error}</Notice>}
          {failure !== null && !failure.noAgents && (
            <StartFailed
              failure={failure}
              onLogs={() => void bridge.openLogs()}
              onRetry={() => {
                setError(null);
                void onRetry().then(setError);
              }}
            />
          )}
        </FirstNotes>
      )}
      <div className="grid animate-enter gap-3 sm:grid-cols-2" style={stagger(1)}>
        <ActionCard
          primary={!pairFirst}
          className="primary"
          icon={<FolderPlus />}
          label={opening === null ? "Open a folder…" : `Starting Deck in ${base(opening)}…`}
          hint="A folder on this computer."
          keys={opening === null ? [mac ? "⌘" : "Ctrl", "O"] : undefined}
          disabled={deck === null || opening !== null}
          onClick={() => void addProject()}
        />
        <ActionCard
          primary={pairFirst && !pairing}
          icon={<Laptop />}
          label="Pair with a Deck…"
          hint={pairing ? "Paste its link or invite line below." : "One in a terminal, or on another computer."}
          aria-expanded={pairing}
          onClick={() => {
            setPairing(true);
            requestAnimationFrame(() => document.getElementById("pair-input")?.focus());
          }}
        />
      </div>
      {pairing && (
        <Pair
          bridge={bridge}
          servers={servers}
          invite={invite ?? ""}
          primary={pairFirst}
          onPaired={onPaired}
          onOpen={onOpen}
          onForget={onForget}
          setError={setError}
        />
      )}
      {deck !== null && <Recent recent={recent} opening={opening} onFolder={onFolder} setError={setError} />}
    </FirstFrame>
  );
}
