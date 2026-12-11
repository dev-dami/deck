import type { Approval } from "@web/protocol";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, test } from "vitest";
import type { HighlightItem } from "../../shared/bridge";
import { HighlightsPanel } from "./HighlightsPanel";

const item: HighlightItem = {
  id: "h1",
  key: "blocker-1",
  session_id: "s1",
  kind: "blocker",
  title: "Migration needs approval",
  detail: "Confirm the schema diff before continuing.",
  agent: "claude",
  state: "open",
  unread: true,
  source: null,
  created_at: 1,
  updated_at: 1,
};

const approval: Approval = {
  id: "ap1",
  session_id: "s1",
  agent: "codex",
  kind: "command",
  command: "go test ./...",
  description: "Run tests",
  created_at: "2026-12-10T12:00:00Z",
};

describe("HighlightsPanel kit cohesiveness", () => {
  test("uses PanelBar, Segmented tablist, calm SectionHeading, and Card rows", () => {
    const html = renderToStaticMarkup(
      createElement(HighlightsPanel, {
        items: [item],
        summaries: [],
        approvals: [approval],
        attention: "Build failed",
        onResolve: () => {},
        onDismiss: () => {},
        onSeen: () => {},
        onOpenSource: () => {},
      }),
    );
    expect(html).toContain('data-slot="panel-bar"');
    expect(html).toContain('data-slot="segmented"');
    expect(html).toContain('role="tablist"');
    expect(html).toContain('aria-label="Highlights views"');
    expect(html).toContain('data-slot="section-heading"');
    expect(html).not.toContain("uppercase");
    expect(html).not.toContain("tracking-wide");
    expect(html).toContain('data-slot="card"');
    expect(html).toContain("rounded-(--radius-card)");
    expect(html).toContain('data-attention=""');
    expect(html).toContain('data-approval-row="ap1"');
    expect(html).toContain('data-kind="blocker"');
  });
});
