import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, test } from "vitest";
import { MessageView } from "../Timeline";
import { AgentGlyph } from "../Welcome";
import * as Icons from "./index";

const RENDERER_ROOT = resolve(import.meta.dirname, "../..");

function walkSourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...walkSourceFiles(full));
    } else if (/\.(ts|tsx)$/.test(entry.name) && !entry.name.endsWith(".test.ts") && !entry.name.endsWith(".test.tsx")) {
      out.push(full);
    }
  }
  return out;
}

const EXPECTED_ICONS = [
  "Archive",
  "ArchiveRestore",
  "ArrowDown",
  "ArrowDownToLine",
  "ArrowLeft",
  "ArrowRight",
  "ArrowUp",
  "At",
  "BarChart3",
  "Bell",
  "BellSlash",
  "Brain",
  "Calendar",
  "ChatCircle",
  "Check",
  "Checks",
  "ChevronDown",
  "ChevronRight",
  "ChevronsDownUp",
  "ChevronsUpDown",
  "Circle",
  "CircleAlert",
  "CircleCheck",
  "CircleDashed",
  "CircleDot",
  "Clock",
  "Coins",
  "Columns2",
  "ColumnsPlusRight",
  "Copy",
  "CornerDownLeft",
  "CornerDownRight",
  "CornersIn",
  "CornersOut",
  "Ellipsis",
  "ExternalLink",
  "Eye",
  "FileDiff",
  "FilePen",
  "FileText",
  "Files",
  "FilmStrip",
  "Flag",
  "Flame",
  "Folder",
  "FolderPlus",
  "FrameCorners",
  "Gauge",
  "GitBranch",
  "GitCommitHorizontal",
  "GitCompareArrows",
  "GitMerge",
  "GitPullRequest",
  "Globe",
  "Graph",
  "Handshake",
  "Hourglass",
  "ImageIcon",
  "Inbox",
  "Info",
  "Laptop",
  "Link2",
  "ListChecks",
  "Loader2",
  "Lock",
  "Maximize2",
  "MessageCircleQuestion",
  "MessageSquarePlus",
  "Minimize2",
  "Minus",
  "Monitor",
  "MonitorPlay",
  "Moon",
  "Network",
  "Package",
  "Palette",
  "PanelLeft",
  "PanelRight",
  "PanesIcon",
  "Paperclip",
  "Pencil",
  "Play",
  "Plus",
  "RefreshCw",
  "RotateCcw",
  "Rows2",
  "RowsPlusBottom",
  "ScrollText",
  "Search",
  "Send",
  "Settings",
  "ShieldQuestion",
  "Smartphone",
  "Square",
  "SquarePen",
  "SquareTerminal",
  "Sun",
  "Table2",
  "TerminalIcon",
  "Trash2",
  "Trophy",
  "Undo2",
  "Unplug",
  "Upload",
  "User",
  "Users",
  "WrapText",
  "Wrench",
  "X",
  "XCircle",
] as const;

describe("Clean-room Apple SF-grade SVG icon library", () => {
  test("exports all 110 icons and renders crisp 16x16 aria-hidden SVGs", () => {
    for (const name of EXPECTED_ICONS) {
      const Icon = Icons[name];
      expect(typeof Icon, `missing export ${name}`).toBe("function");
      const html = renderToStaticMarkup(createElement(Icon));
      expect(html, `${name} should render <svg>`).toMatch(/^<svg /);
      expect(html, `${name} should use 16x16 optical viewBox`).toContain('viewBox="0 0 16 16"');
      expect(html, `${name} should set aria-hidden`).toContain('aria-hidden="true"');
      expect(html, `${name} should use round caps`).toContain('stroke-linecap="round"');
      expect(html, `${name} should use round joins`).toContain('stroke-linejoin="round"');
      expect(html, `${name} should default to 1.5px stroke`).toContain('stroke-width="1.5"');
    }
  });

  test("supports SF Symbols hierarchical depth via active, tone='hierarchical', and weight='duotone'", () => {
    const enclosable = [
      Icons.Bell,
      Icons.CircleAlert,
      Icons.CircleCheck,
      Icons.Folder,
      Icons.Inbox,
      Icons.PanelLeft,
      Icons.PanelRight,
      Icons.Settings,
      Icons.ShieldQuestion,
      Icons.SquareTerminal,
    ];
    for (const Icon of enclosable) {
      const outline = renderToStaticMarkup(createElement(Icon));
      expect(outline).not.toContain('fill-opacity="0.16"');

      const activeHtml = renderToStaticMarkup(createElement(Icon, { active: true }));
      expect(activeHtml).toContain('fill-opacity="0.16"');

      const hierHtml = renderToStaticMarkup(createElement(Icon, { tone: "hierarchical" }));
      expect(hierHtml).toContain('fill-opacity="0.16"');

      const duotoneHtml = renderToStaticMarkup(createElement(Icon, { weight: "duotone" }));
      expect(duotoneHtml).toContain('fill-opacity="0.16"');

      const solidHtml = renderToStaticMarkup(createElement(Icon, { tone: "solid" }));
      expect(solidHtml).toContain('fill-opacity="0.95"');

      const fillWeightHtml = renderToStaticMarkup(createElement(Icon, { weight: "fill" }));
      expect(fillWeightHtml).toContain('fill-opacity="0.95"');
    }
  });

  test("supports size, strokeWidth, bold weight, and explicit aria-label", () => {
    const sized = renderToStaticMarkup(createElement(Icons.Search, { size: 20, strokeWidth: 2 }));
    expect(sized).toContain('width="20"');
    expect(sized).toContain('height="20"');
    expect(sized).toContain('stroke-width="2"');

    const bold = renderToStaticMarkup(createElement(Icons.Check, { weight: "bold" }));
    expect(bold).toContain('stroke-width="1.85"');

    const labelled = renderToStaticMarkup(createElement(Icons.Bell, { "aria-label": "Notifications" }));
    expect(labelled).toContain('aria-label="Notifications"');
    expect(labelled).not.toContain('aria-hidden="true"');
  });

  test("has zero @phosphor-icons/react imports anywhere in src/renderer/", () => {
    const files = walkSourceFiles(RENDERER_ROOT);
    expect(files.length).toBeGreaterThan(20);
    const offenders: string[] = [];
    for (const file of files) {
      const src = readFileSync(file, "utf8");
      if (src.includes("@phosphor-icons/react")) offenders.push(file);
    }
    expect(offenders).toEqual([]);
  });
});

describe("Sculptural AgentMark SVG glyphs", () => {
  const kinds = ["claude", "codex", "opencode", "antigravity", "pi"] as const;

  test("renders bespoke 16x16 SVG marks for all 5 known agent kinds", () => {
    for (const kind of kinds) {
      const html = renderToStaticMarkup(createElement(Icons.AgentMark, { kind }));
      expect(html, `${kind} should render an SVG`).toMatch(/^<svg /);
      expect(html, `${kind} should use 16x16 viewBox`).toContain('viewBox="0 0 16 16"');
      expect(html, `${kind} should be aria-hidden`).toContain('aria-hidden="true"');
      expect(html, `${kind} should expose data-agent-mark`).toContain(`data-agent-mark="${kind}"`);

      const activeHtml = renderToStaticMarkup(createElement(Icons.AgentMark, { kind, active: true, size: 18 }));
      expect(activeHtml).toContain('width="18"');
      expect(activeHtml).toContain('height="18"');
    }
  });

  test("normalizes case/whitespace and falls back cleanly for unknown custom kinds", () => {
    const upper = renderToStaticMarkup(createElement(Icons.AgentMark, { kind: "Claude" }));
    expect(upper).toContain('data-agent-mark="claude"');

    const custom = renderToStaticMarkup(createElement(Icons.AgentMark, { kind: "custom-bot", fallback: "◆" }));
    expect(custom).not.toContain("<svg");
    expect(custom).toContain("◆");
    expect(custom).toContain('aria-hidden="true"');

    const customDefault = renderToStaticMarkup(createElement(Icons.AgentMark, { kind: "custom-bot" }));
    expect(customDefault).toContain("c");
  });

  test("AgentGlyph and Timeline MessageView render sculptural AgentMark SVGs instead of Unicode glyphs", () => {
    const glyphHtml = renderToStaticMarkup(createElement(AgentGlyph, { kind: "claude", mark: "✻" }));
    expect(glyphHtml).toContain("<svg");
    expect(glyphHtml).toContain('data-agent-mark="claude"');
    expect(glyphHtml).not.toContain("✻");

    const customGlyphHtml = renderToStaticMarkup(createElement(AgentGlyph, { kind: "my-cli", mark: "◆" }));
    expect(customGlyphHtml).not.toContain("<svg");
    expect(customGlyphHtml).toContain("◆");

    const msgHtml = renderToStaticMarkup(
      createElement(MessageView, {
        m: {
          id: "m1",
          session_id: "s1",
          role: "assistant",
          agent: "claude",
          created_at: "2026-12-09T12:00:00Z",
          updated_at: "2026-12-09T12:00:05Z",
          finished: true,
          parts: [{ type: "text", text: "Done." }],
        },
        roster: [{ id: "claude", name: "claude", kind: "claude", role: "Lead", busy: false }],
        theme: null,
      }),
    );
    expect(msgHtml).toContain('data-agent-mark="claude"');
  });
});
