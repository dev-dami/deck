import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, test, vi } from "vitest";
vi.mock("./ProjectIcon", () => ({ ProjectIcon: () => null }));
import { EngineStopped } from "./EngineStopped";
import { Home } from "./Home";
import { Inbox } from "./Inbox";
import { Toasts, actionToast } from "./Toasts";
import type { DeckClient } from "../client";
import type { InboxItem } from "../attention";

const UI_DIR = __dirname;
const readUi = (name: string) => readFileSync(join(UI_DIR, name), "utf8");

const WAVE2_FILES = [
  "Shell.tsx",
  "Sidebar.tsx",
  "SidebarFooter.tsx",
  "ThreadRow.tsx",
  "ThreadBar.tsx",
  "ProjectGroup.tsx",
  "RoomHeader.tsx",
  "Git.tsx",
  "Home.tsx",
  "Welcome.tsx",
  "ConnectScreen.tsx",
  "Settings.tsx",
  "LookEditor.tsx",
  "ProfilesEditor.tsx",
  "Phone.tsx",
  "Palette.tsx",
  "Toasts.tsx",
  "NotificationBell.tsx",
  "Inbox.tsx",
  "Usage.tsx",
  "Analytics.tsx",
  "EngineStopped.tsx",
] as const;

describe("Wave 2 chrome & navigation UI cohesiveness", () => {
  test("EngineStopped renders stderr log inside kit Card preserving .engine-log and .card", () => {
    const html = renderToStaticMarkup(
      createElement(EngineStopped, {
        stop: { message: "Engine exited", stderr: ["fatal: boom"] },
        onRestart: async () => {},
      }),
    );
    expect(html).toContain('data-slot="card"');
    expect(html).toContain("engine-log");
    expect(html).toContain("card");
    expect(html).toContain("rounded-(--radius-card)");
    expect(html).toContain("fatal: boom");
  });

  test("Toasts renders kit Buttons for action and dismiss while preserving .toast hooks", () => {
    const store = {
      state: { nextToastId: 1 },
      dispatch: () => {},
    } as unknown as DeckClient["store"];
    actionToast(store, "Archived thread.", { label: "Undo", run: () => {}, ms: 5000 });
    const fakeClient = { store } as unknown as DeckClient;
    const html = renderToStaticMarkup(
      createElement(Toasts, {
        c: fakeClient,
        toasts: [{ id: 1, kind: "info", text: "Archived thread." }],
      }),
    );
    expect(html).toContain("toast-info");
    expect(html).toContain("toast-action");
    expect(html).toContain('aria-label="Dismiss"');
    expect(html.match(/data-slot="button"/g)?.length).toBe(2);
  });

  test("Inbox renders items inside kit Card preserving .inbox-item and .card", () => {
    const item: InboxItem = {
      id: "i1",
      source: "folder:/repo",
      project: "folder:/repo",
      projectName: "repo",
      room: "ses_1",
      title: "Fix bug",
      label: "Run tests",
      state: "needs-you",
      action: "open",
      at: Date.now(),
      approval: {
        id: "a1",
        session_id: "ses_1",
        agent: "claude",
        tool: "Bash",
        command: "go test ./...",
      } as unknown as NonNullable<InboxItem["approval"]>,
    };
    const html = renderToStaticMarkup(
      createElement(Inbox, {
        items: [item],
        mac: true,
        onAnswer: () => {},
        onContract: () => {},
        onOpen: () => {},
      }),
    );
    expect(html).toContain('data-slot="card"');
    expect(html).toContain("inbox-item");
    expect(html).toContain("card");
    expect(html).toContain("rounded-(--radius-card)");
    expect(html).toContain("rounded-(--radius-control)");
    expect(html).not.toContain("text-[13px]");
  });

  test("Home renders HomeCard via kit Card while preserving .home-card and .liquid glass", () => {
    const html = renderToStaticMarkup(
      createElement(Home, {
        api: undefined,
        sessions: [],
        onOpen: () => {},
      }),
    );
    expect(html).toContain('data-slot="card"');
    expect(html).toContain("home-card");
    expect(html).toContain("liquid");
    expect(html).toContain("card");
    expect(html).toContain("rounded-(--radius-card)");
  });

  test("Settings uses kit Segmented and avoids inline rgb() swatch styles", () => {
    const src = readUi("Settings.tsx");
    expect(src).toContain('from "./kit/segmented"');
    expect(src).toContain("Segmented");
    expect(src).not.toMatch(/function Segmented\b/);
    expect(src).not.toMatch(/\brgb\(/);
  });

  test("Shell side-Settings tabs use kit Segmented without ad-hoc rounded-md tabs", () => {
    const src = readUi("Shell.tsx");
    expect(src).toContain('from "./kit/segmented"');
    expect(src).toContain("page-sections");
    expect(src).toContain('label="Settings sections"');
    expect(src).not.toContain("rounded-md");
  });

  test("Git uses semantic text-merged instead of hardcoded #a371f7", () => {
    const src = readUi("Git.tsx");
    expect(src).toContain("text-merged");
    expect(src).not.toContain("#a371f7");
  });

  test("ProfilesEditor, ConnectScreen, and LookEditor use kit field and segmented primitives", () => {
    const profiles = readUi("ProfilesEditor.tsx");
    expect(profiles).toContain('from "./kit/field"');
    expect(profiles).not.toMatch(/<(input|select|textarea)\b/);
    expect(profiles).toContain("<Segmented");

    const connect = readUi("ConnectScreen.tsx");
    expect(connect).toContain('from "./kit/field"');
    expect(connect).toContain('from "./kit/card"');
    expect(connect).not.toMatch(/<(input|select|textarea)\b/);

    const look = readUi("LookEditor.tsx");
    expect(look).toContain("<Segmented");
  });

  test("Card views migrate onto kit/card and Phone preserves bg-white for QR contrast", () => {
    for (const file of ["Inbox.tsx", "Analytics.tsx", "EngineStopped.tsx", "Usage.tsx", "Home.tsx", "Welcome.tsx", "Phone.tsx"]) {
      expect(readUi(file), file).toContain('from "./kit/card"');
    }
    const phone = readUi("Phone.tsx");
    expect(phone).toContain("bg-white");
  });

  test("no arbitrary legacy font sizes or radii remain across Wave 2 files", () => {
    const forbidden = /\b(?:text-\[(?:13px|11px|12\.5px|12px)\]|rounded-\[(?:12px|14px|10px|8px)\])/;
    for (const file of WAVE2_FILES) {
      const match = readUi(file).match(forbidden);
      expect(match, `${file} matched ${match?.[0]}`).toBeNull();
    }
  });

  test("Wave 2 files use text-(length:--text-code) instead of bare text-code", () => {
    const bareTextCode = /(?<!-)\btext-code\b/;
    for (const file of WAVE2_FILES) {
      const match = readUi(file).match(bareTextCode);
      expect(match, `${file} matched bare text-code`).toBeNull();
    }
    for (const file of ["ThreadBar.tsx", "ProfilesEditor.tsx", "ProjectGroup.tsx", "EngineStopped.tsx"]) {
      expect(readUi(file), file).toContain("text-(length:--text-code)");
    }
  });

  test("Wave 4: zero bare text-code remains anywhere in desktop-shell/src/renderer/", () => {
    const rendererDir = join(UI_DIR, "..");
    const walk = (dir: string): string[] => {
      const out: string[] = [];
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const full = join(dir, entry.name);
        if (entry.isDirectory()) out.push(...walk(full));
        else if (entry.name.endsWith(".tsx") || (entry.name.endsWith(".ts") && !entry.name.endsWith(".test.ts"))) out.push(full);
      }
      return out;
    };
    const bareTextCode = /(?<!-)\btext-code\b/;
    const hits: string[] = [];
    for (const file of walk(rendererDir)) {
      const lines = readFileSync(file, "utf8").split("\n");
      for (let i = 0; i < lines.length; i++) {
        const line = lines[i]!;
        if (line.trimStart().startsWith("//")) continue;
        if (bareTextCode.test(line)) hits.push(`${file.slice(rendererDir.length + 1)}:${i + 1}`);
      }
    }
    expect(hits).toEqual([]);
  });

  test("Wave 4: SidebarFooter, ProjectGroup, RightPanel, Palette, and styles.css elevation hooks", () => {
    const footerSrc = readUi("SidebarFooter.tsx");
    expect(footerSrc).toContain("border-t");
    expect(footerSrc).toContain("rounded-full");

    const groupSrc = readUi("ProjectGroup.tsx");
    expect(groupSrc).toContain("rounded-full");

    const rightSrc = readUi("RightPanel.tsx");
    expect(rightSrc).toContain("rounded-(--radius-card)");
    expect(rightSrc).toContain("border-hairline");

    const paletteSrc = readUi("Palette.tsx");
    expect(paletteSrc).toContain('from "./kit/badge"');
    expect(paletteSrc).toContain("<Kbd");

    const css = readFileSync(join(UI_DIR, "../styles.css"), "utf8");
    expect(css).not.toContain("--sidebar: color-mix(in oklab, var(--canvas) 45%, #000)");
  });

  test("PR #111 review fixes: sticky diff overflow-clip, narrow sidebar chip, lanes GAP, layout picker wrap", () => {
    const rightSrc = readUi("RightPanel.tsx");
    expect(rightSrc).toMatch(/className="file [^"]*overflow-clip/);
    expect(rightSrc).not.toMatch(/className="file [^"]*overflow-hidden/);

    const footerSrc = readUi("SidebarFooter.tsx");
    expect(footerSrc).toMatch(/showLinkLabel\s*\?\s*"flex h-6 min-w-0/);
    expect(footerSrc).toMatch(/showLinkLabel\s*\?\s*"truncate"\s*:\s*"sr-only"/);

    const lanesSrc = readUi("Lanes.tsx");
    expect(lanesSrc).toContain("const GAP = 4;");
    expect(lanesSrc).toContain("gap-1");

    const layoutSrc = readUi("LayoutPicker.tsx");
    expect(layoutSrc).toMatch(/className="flex flex-wrap gap-2" role="radiogroup"/);
  });
});
