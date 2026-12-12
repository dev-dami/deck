import type { ReactNode } from "react";
import type { Link } from "@web/state";
import { BarChart3, Settings, Unplug, Users } from "./icons";
import { cn } from "../lib/cn";
import type { SettingsSection } from "../ui";
import { Button } from "./kit/button";
import { NotificationBell } from "./NotificationBell";

const LINK_LABEL: Record<Link, string> = { online: "Connected", connecting: "Connecting…", offline: "Offline" };

// The connection's dot: green while it is live, amber and pulsing while it
// connects, red when it is gone.
const linkDot: Record<Link, string> = {
  online: "bg-success",
  connecting: "bg-warning animate-deck-pulse",
  offline: "bg-destructive",
};

// The connection and the teammates: a dot or a glyph and a word, with no
// container; the word brightens on hover.
const quiet =
  "flex h-6 shrink-0 cursor-pointer items-center gap-1.5 rounded-(--radius-control) px-1 text-2xs text-faint outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring";

// The sidebar's foot: Settings, Usage, Team, the notifications' bell and
// Close project as faint glyphs on no ground (Search, the inbox and New
// thread sit in the header), then an update that waits, the teammates
// online and the connection, a live dot alone. In the threads' top bar
// (bar) the same controls sit in a row at the bar's end, the bell opening
// down.
export function SidebarFooter({
  rail,
  bar = false,
  link,
  settings,
  usage,
  team,
  online,
  update,
  mod = "Ctrl ",
  onSettings,
  onUsage,
  onTeam,
  onDisconnect,
}: {
  rail?: ReactNode;
  bar?: boolean;
  link: Link;
  settings: SettingsSection | null;
  usage: boolean;
  team: boolean;
  // Teammates online, or null without a team link.
  online: number | null;
  update: { version: string; onRestart: () => void } | null;
  // The shortcut modifier's label (keys.ts modKey).
  mod?: string;
  onSettings: (s: SettingsSection | null) => void;
  onUsage: () => void;
  // null with the team off (teamGate.ts): no Team button and no presence.
  onTeam: (() => void) | null;
  onDisconnect: () => void;
}) {
  const Box = bar ? "div" : "footer";
  const showLinkLabel = !bar && update === null && !(online !== null && onTeam !== null);
  const footBtn = "rounded-(--radius-control)";
  const tools = (
    <>
      <Button
        variant="ghost-muted"
        size="icon-sm"
        className={footBtn}
        aria-label="Settings"
        title={`Settings (${mod},)`}
        aria-pressed={settings !== null}
        onClick={() => onSettings(settings === null ? "general" : null)}
      >
        <Settings weight={settings !== null ? "fill" : "regular"} />
      </Button>
      <Button variant="ghost-muted" size="icon-sm" className={footBtn} aria-label="Usage" title="Usage" aria-pressed={usage} onClick={onUsage}>
        <BarChart3 weight={usage ? "fill" : "regular"} />
      </Button>
      {onTeam !== null && (
        <Button variant="ghost-muted" size="icon-sm" className={footBtn} aria-label="Team" title="Team" aria-pressed={team} onClick={onTeam}>
          <Users weight={team ? "fill" : "regular"} />
        </Button>
      )}
      <NotificationBell onSettings={() => onSettings("general")} side={bar ? "bottom" : "top"} />
    </>
  );
  return (
    <>
      {!bar && (
        <div className="studio-toolrail" role="group" aria-label="Workspace tools">
          {rail}
          <div className="rail-spacer" />
          {tools}
        </div>
      )}
      <Box className={cn("relative flex shrink-0 items-center", bar ? "bar-tools gap-px" : "side-foot h-11 gap-0.5 border-hairline border-t px-2")}>
        {bar && tools}
        <Button variant="ghost-muted" size="icon-sm" className={footBtn} aria-label="Close project" title="Close project" onClick={onDisconnect}>
          <Unplug />
        </Button>
        {update !== null && (
          <button
            type="button"
            className={cn("update h-6 min-w-0 cursor-pointer truncate rounded-(--radius-control) px-1 font-medium text-2xs text-info-foreground hover:underline", bar ? "ml-1" : "ml-auto")}
            title={`Deck ${update.version} is downloaded. Restart to install it.`}
            onClick={update.onRestart}
          >
            Update ready · Restart
          </button>
        )}
        <span className={cn("flex items-center gap-1", showLinkLabel ? "min-w-0" : "shrink-0", update === null && !bar ? "ml-auto" : "ml-1")}>
          {online !== null && onTeam !== null && (
            <button
              type="button"
              className={cn("presence", quiet)}
              aria-label={`${online} ${online === 1 ? "teammate" : "teammates"} online`}
              title="Open the team"
              onClick={onTeam}
            >
              <Users aria-hidden className="size-3" />
              <span className="tabular-nums">{online}</span>
            </button>
          )}
          <button
            type="button"
            className={cn(
              "link",
              showLinkLabel
                ? "flex h-6 min-w-0 cursor-pointer items-center gap-1.5 rounded-full border border-hairline bg-hover/65 px-2 font-medium text-2xs text-muted-foreground outline-none transition-colors hover:border-hairline-strong hover:bg-hover hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
                : quiet,
            )}
            title={`${LINK_LABEL[link]}. Open the connection settings.`}
            onClick={() => onSettings("connection")}
          >
            <span aria-hidden className={cn("dot size-1.5 shrink-0 rounded-full", linkDot[link])} />
            <span className={showLinkLabel ? "truncate" : "sr-only"}>{LINK_LABEL[link]}</span>
          </button>
        </span>
      </Box>
    </>
  );
}
