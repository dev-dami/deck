import type { SVGProps } from "react";

export const AGENT_KINDS = ["claude", "codex", "opencode", "antigravity", "pi"] as const;
export type KnownAgentKind = (typeof AGENT_KINDS)[number];

export function normalizeAgentKind(kind: string): KnownAgentKind | null {
  const k = kind.trim().toLowerCase();
  if (k === "claude" || k === "codex" || k === "opencode" || k === "antigravity" || k === "pi") return k;
  return null;
}

export function isKnownAgentKind(kind: string): kind is KnownAgentKind {
  return normalizeAgentKind(kind) !== null;
}

export interface AgentMarkProps extends Omit<SVGProps<SVGSVGElement>, "children"> {
  kind: string;
  size?: number | string | undefined;
  active?: boolean | undefined;
  className?: string | undefined;
  // Text fallback used only when kind is not one of the 5 built-in agent CLIs.
  fallback?: string | undefined;
}

function ClaudeMark({ size = "1em", active = false, className, ...rest }: Omit<AgentMarkProps, "kind" | "fallback">) {
  return (
    <svg
      viewBox="0 0 16 16"
      width={size}
      height={size}
      fill="none"
      aria-hidden="true"
      data-agent-mark="claude"
      className={className}
      {...rest}
    >
      <circle cx="8" cy="8" r="2.35" fill="currentColor" fillOpacity={active ? 0.24 : 0.16} />
      <g fill="currentColor">
        <path d="M7.35 5.8L7.62 2.05A0.38 0.38 0 0 1 8.38 2.05L8.65 5.8Z" />
        <path d="M7.35 5.8L7.62 2.05A0.38 0.38 0 0 1 8.38 2.05L8.65 5.8Z" transform="rotate(90 8 8)" />
        <path d="M7.35 5.8L7.62 2.05A0.38 0.38 0 0 1 8.38 2.05L8.65 5.8Z" transform="rotate(180 8 8)" />
        <path d="M7.35 5.8L7.62 2.05A0.38 0.38 0 0 1 8.38 2.05L8.65 5.8Z" transform="rotate(270 8 8)" />
        <path d="M7.45 5.95L7.68 2.85A0.32 0.32 0 0 1 8.32 2.85L8.55 5.95Z" transform="rotate(45 8 8)" opacity="0.88" />
        <path d="M7.45 5.95L7.68 2.85A0.32 0.32 0 0 1 8.32 2.85L8.55 5.95Z" transform="rotate(135 8 8)" opacity="0.88" />
        <path d="M7.45 5.95L7.68 2.85A0.32 0.32 0 0 1 8.32 2.85L8.55 5.95Z" transform="rotate(225 8 8)" opacity="0.88" />
        <path d="M7.45 5.95L7.68 2.85A0.32 0.32 0 0 1 8.32 2.85L8.55 5.95Z" transform="rotate(315 8 8)" opacity="0.88" />
      </g>
    </svg>
  );
}

function CodexMark({ size = "1em", active = false, className, ...rest }: Omit<AgentMarkProps, "kind" | "fallback">) {
  return (
    <svg
      viewBox="0 0 16 16"
      width={size}
      height={size}
      fill="none"
      aria-hidden="true"
      data-agent-mark="codex"
      className={className}
      {...rest}
    >
      <rect x="1.75" y="2.75" width="12.5" height="10.5" rx="2.5" fill="currentColor" fillOpacity={active ? 0.22 : 0.14} />
      <path
        d="M3.85 5.15L6.95 8L3.85 10.85"
        stroke="currentColor"
        strokeWidth="1.65"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <rect x="8.15" y="9.55" width="4.35" height="1.5" rx="0.75" fill="currentColor" />
    </svg>
  );
}

function OpenCodeMark({ size = "1em", active = false, className, ...rest }: Omit<AgentMarkProps, "kind" | "fallback">) {
  return (
    <svg
      viewBox="0 0 16 16"
      width={size}
      height={size}
      fill="none"
      aria-hidden="true"
      data-agent-mark="opencode"
      className={className}
      {...rest}
    >
      <rect x="5" y="3.9" width="6" height="8.2" rx="1.25" fill="currentColor" fillOpacity={active ? 0.26 : 0.18} />
      <rect x="3" y="1.85" width="10" height="12.3" rx="2.5" stroke="currentColor" strokeWidth="1.5" />
      <rect x="5.75" y="4.65" width="4.5" height="6.7" rx="0.9" stroke="currentColor" strokeWidth="1.1" strokeOpacity="0.5" />
    </svg>
  );
}

function AntigravityMark({ size = "1em", active = false, className, ...rest }: Omit<AgentMarkProps, "kind" | "fallback">) {
  return (
    <svg
      viewBox="0 0 16 16"
      width={size}
      height={size}
      fill="none"
      aria-hidden="true"
      data-agent-mark="antigravity"
      className={className}
      {...rest}
    >
      <circle cx="8" cy="8" r="5.75" fill="currentColor" fillOpacity={active ? 0.2 : 0.12} />
      <circle cx="8" cy="8" r="5.75" stroke="currentColor" strokeWidth="1.5" />
      <circle cx="8.65" cy="7.35" r="3.05" stroke="currentColor" strokeWidth="1.1" strokeOpacity="0.45" />
      <circle cx="9.1" cy="6.9" r="1.65" fill="currentColor" />
    </svg>
  );
}

function PiMark({ size = "1em", active = false, className, ...rest }: Omit<AgentMarkProps, "kind" | "fallback">) {
  return (
    <svg
      viewBox="0 0 16 16"
      width={size}
      height={size}
      fill="none"
      aria-hidden="true"
      data-agent-mark="pi"
      className={className}
      {...rest}
    >
      <rect x="5.85" y="4.65" width="4.4" height="7.6" rx="1" fill="currentColor" fillOpacity={active ? 0.2 : 0.12} />
      <path
        d="M2.5 5.65C3.6 4.45 5.45 4.35 8 4.45C10.55 4.55 12.25 4.5 13.5 3.85"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M5.85 4.55V10.55C5.85 11.7 5.35 12.45 4.4 13"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M10.25 4.5V11.2C10.25 12.25 10.95 12.9 11.95 12.8C12.45 12.75 12.85 12.5 13.1 12.2"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function AgentMark({ kind, size = "1em", active = false, className, fallback, ...rest }: AgentMarkProps) {
  switch (normalizeAgentKind(kind)) {
    case "claude":
      return <ClaudeMark size={size} active={active} className={className} {...rest} />;
    case "codex":
      return <CodexMark size={size} active={active} className={className} {...rest} />;
    case "opencode":
      return <OpenCodeMark size={size} active={active} className={className} {...rest} />;
    case "antigravity":
      return <AntigravityMark size={size} active={active} className={className} {...rest} />;
    case "pi":
      return <PiMark size={size} active={active} className={className} {...rest} />;
    default: {
      const glyph = fallback && fallback.trim() !== "" ? fallback : kind.trim().slice(0, 1) || "●";
      return (
        <span aria-hidden="true" data-agent-mark="custom" className={className}>
          {glyph}
        </span>
      );
    }
  }
}
