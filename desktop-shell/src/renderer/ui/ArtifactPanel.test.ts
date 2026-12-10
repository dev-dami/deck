import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, test, vi } from "vitest";
import type { ArtifactSummary } from "../../shared/artifacts";
import type { DeckBridge } from "../../shared/bridge";
import type { DeckClient } from "../client";
import type { LiveStore } from "../live";
import { ArtifactPanel } from "./ArtifactPanel";

vi.mock("../live", async (orig) => {
  const actual = await orig<typeof import("../live")>();
  return {
    ...actual,
    useRoomLive: (c: DeckClient, sessionId: string | null) =>
      c.live === undefined || sessionId === null ? actual.EMPTY_LIVE : c.live.get(sessionId),
  };
});

vi.mock("../artifactSelection", () => ({
  selectArtifact: () => {},
  useSelectedArtifact: () => null,
}));

const { LiveStore: Store } = await import("../live");

function makeClient(artifacts: ArtifactSummary[]): DeckClient {
  const live: LiveStore = new Store();
  live.loadArtifacts("s1", artifacts);
  return { live } as unknown as DeckClient;
}

const fakeBridge = {
  artifactShow: async () => ({ ok: true, diagnostics: [] }),
  artifactBounds: async () => {},
  artifactHide: async () => {},
  artifactClose: async () => {},
  onArtifact: () => () => {},
} as unknown as DeckBridge;

const art = (id: string, title: string): ArtifactSummary => ({
  id,
  session_id: "s1",
  title,
  kind: "markdown",
  current_revision: 2,
  created_at: 1,
  updated_at: 2,
  agent: "claude",
  source: null,
  state_version: 1,
  build_status: "ok",
});

describe("ArtifactPanel", () => {
  test("renders EmptyState when a room has no artifacts", () => {
    const html = renderToStaticMarkup(
      createElement(ArtifactPanel, {
        c: makeClient([]),
        bridge: fakeBridge,
        sid: "s1",
        onError: () => {},
        onInfo: () => {},
      }),
    );
    expect(html).toContain("empty");
    expect(html).toContain("No artifacts yet.");
  });

  test("renders PanelBar, kit Select pickers, and sm Segmented view switcher", () => {
    const html = renderToStaticMarkup(
      createElement(ArtifactPanel, {
        c: makeClient([art("a1", "Architecture doc"), art("a2", "Sequence diagram")]),
        bridge: fakeBridge,
        sid: "s1",
        onError: () => {},
        onInfo: () => {},
      }),
    );
    expect(html).toContain('data-artifact="a1"');
    expect(html).toContain('data-slot="panel-bar"');
    expect(html).toContain("h-auto");
    expect(html).toContain("min-h-10");
    expect(html).toContain("flex-wrap");
    expect(html).toContain("py-1.5");
    expect(html).toContain("border-b");
    expect(html).toContain("px-3.5");

    expect(html).toContain('data-slot="select"');
    expect(html).toContain('aria-label="Artifact"');
    expect(html).toContain('aria-label="Revision"');
    expect(html).not.toContain("rounded-full border bg-transparent");

    expect(html).toContain('data-slot="segmented"');
    expect(html).toContain('role="tablist"');
    expect(html).toContain('role="tab"');
    expect(html).toContain("Preview");
    expect(html).toContain("Source");
    expect(html).toContain("Download source");
    expect(html).toContain("text-2xs");
  });
});
