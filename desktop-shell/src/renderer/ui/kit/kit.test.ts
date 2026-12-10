import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, test } from "vitest";
import { Button } from "./button";
import { CARD, Card } from "./card";
import { fieldClass as dialogFieldClass } from "./dialog";
import { fieldClass, Input, Select, selectClass, Textarea } from "./field";
import { PanelBar, SectionHeading } from "./panel";
import { Segmented, segmentItem, segmentTrack } from "./segmented";
import { Row, Section } from "./settings";

const css = readFileSync(join(__dirname, "../../styles.css"), "utf8");

describe("kit/field", () => {
  test("exports fieldClass and selectClass and preserves dialog re-export", () => {
    expect(dialogFieldClass).toBe(fieldClass);
    expect(fieldClass).toContain("field");
    expect(fieldClass).toContain("rounded-(--radius-control)");
    expect(fieldClass).toContain("border-hairline");
    expect(fieldClass).toContain("focus-visible:ring-2");
    expect(fieldClass).toContain("focus-visible:ring-ring");
    expect(selectClass).toContain("field");
    expect(selectClass).toContain("cursor-pointer");
  });

  test("Input renders semantic classes, data-slot, and ARIA attributes", () => {
    const html = renderToStaticMarkup(
      createElement(Input, {
        "aria-label": "Branch name",
        placeholder: "main",
        className: "font-mono",
      }),
    );
    expect(html).toContain("<input");
    expect(html).toContain('data-slot="input"');
    expect(html).toContain('aria-label="Branch name"');
    expect(html).toContain("field");
    expect(html).toContain("rounded-(--radius-control)");
    expect(html).toContain("h-8");
    expect(html).toContain("font-mono");
  });

  test("Select renders semantic classes, data-slot, and options", () => {
    const html = renderToStaticMarkup(
      createElement(
        Select,
        { "aria-label": "Agent", defaultValue: "claude" },
        createElement("option", { value: "claude" }, "Claude"),
        createElement("option", { value: "codex" }, "Codex"),
      ),
    );
    expect(html).toContain("<select");
    expect(html).toContain('data-slot="select"');
    expect(html).toContain('aria-label="Agent"');
    expect(html).toContain("field");
    expect(html).toContain("rounded-(--radius-control)");
    expect(html).toContain("Claude");
  });

  test("Textarea renders semantic classes, data-slot, and ARIA attributes", () => {
    const html = renderToStaticMarkup(
      createElement(Textarea, {
        "aria-label": "Brief",
        rows: 4,
        placeholder: "Describe the task",
      }),
    );
    expect(html).toContain("<textarea");
    expect(html).toContain('data-slot="textarea"');
    expect(html).toContain('aria-label="Brief"');
    expect(html).toContain("field");
    expect(html).toContain("rounded-(--radius-control)");
    expect(html).toContain("min-h-20");
  });
});

describe("kit/panel", () => {
  test("PanelBar renders standard 40px hairline sub-toolbar", () => {
    const html = renderToStaticMarkup(
      createElement(
        PanelBar,
        { "aria-label": "Changes toolbar" },
        createElement("span", null, "All changes"),
        createElement("button", { type: "button" }, "Refresh"),
      ),
    );
    expect(html).toContain('data-slot="panel-bar"');
    expect(html).toContain("h-10");
    expect(html).toContain("shrink-0");
    expect(html).toContain("border-b");
    expect(html).toContain("border-hairline");
    expect(html).toContain("px-3.5");
    expect(html).toContain("justify-between");
    expect(html).toContain("All changes");
  });

  test("SectionHeading supports section and page variants with meta and right slots", () => {
    const sectionHtml = renderToStaticMarkup(
      createElement(SectionHeading, {
        meta: "3",
        right: createElement("button", { type: "button" }, "Add"),
        children: "Worktrees",
      }),
    );
    expect(sectionHtml).toContain('data-slot="section-heading"');
    expect(sectionHtml).toContain("<h2");
    expect(sectionHtml).toContain("text-xs");
    expect(sectionHtml).toContain("font-medium");
    expect(sectionHtml).toContain("text-muted-foreground");
    expect(sectionHtml).toContain("Worktrees");
    expect(sectionHtml).toContain(">3<");
    expect(sectionHtml).toContain("Add");

    const pageHtml = renderToStaticMarkup(
      createElement(SectionHeading, {
        variant: "page",
        as: "h3",
        children: "Appearance",
      }),
    );
    expect(pageHtml).toContain("<h3");
    expect(pageHtml).toContain("text-sm");
    expect(pageHtml).toContain("font-semibold");
    expect(pageHtml).toContain("text-foreground");
    expect(pageHtml).toContain("Appearance");
  });
});

describe("kit/segmented", () => {
  test("renders generic radiogroup with aria-checked and active segment class", () => {
    const html = renderToStaticMarkup(
      createElement(Segmented<"light" | "dark">, {
        label: "Appearance",
        value: "dark",
        onChange: () => {},
        options: [
          { value: "light", label: "Light" },
          { value: "dark", label: "Dark" },
        ],
      }),
    );
    expect(html).toContain('data-slot="segmented"');
    expect(html).toContain('role="radiogroup"');
    expect(html).toContain('aria-label="Appearance"');
    expect(html).toContain('role="radio"');
    expect(html).toContain('aria-checked="true"');
    expect(html).toContain('aria-checked="false"');
    expect(html).toContain("seg-track");
    expect(html).toContain("seg-on");
  });

  test("supports tablist role, sm size, and preserves segmentTrack/segmentItem exports", () => {
    const html = renderToStaticMarkup(
      createElement(Segmented<"now" | "history">, {
        label: "Scope",
        role: "tablist",
        size: "sm",
        value: "now",
        onChange: () => {},
        options: [
          { value: "now", label: "Now" },
          { value: "history", label: "History" },
        ],
      }),
    );
    expect(html).toContain('role="tablist"');
    expect(html).toContain('role="tab"');
    expect(html).toContain('aria-selected="true"');
    expect(html).toContain('aria-selected="false"');
    expect(html).toContain("text-2xs");
    expect(segmentTrack()).toContain("seg-track");
    expect(segmentItem({ on: true })).toContain("seg-on");
  });

  test("disabled Segmented marks track aria-disabled and buttons disabled without double-dimming opacity", () => {
    const html = renderToStaticMarkup(
      createElement(Segmented<"light" | "dark">, {
        label: "Appearance",
        value: "light",
        disabled: true,
        onChange: () => {},
        options: [
          { value: "light", label: "Light" },
          { value: "dark", label: "Dark" },
        ],
      }),
    );
    const trackMatch = html.match(/<div[^>]*data-slot="segmented"[^>]*>/);
    expect(trackMatch).not.toBeNull();
    expect(trackMatch?.[0]).toContain('aria-disabled="true"');
    expect(trackMatch?.[0]).not.toMatch(/\bopacity-50\b/);
    expect(html).toContain('disabled=""');
    expect(html).toContain("disabled:opacity-50");
  });

  test("applies roving tabIndex and handles ArrowLeft, ArrowRight, Home, End keyboard navigation", () => {
    const html = renderToStaticMarkup(
      createElement(Segmented<"preview" | "source" | "errors">, {
        label: "Artifact view",
        role: "tablist",
        value: "source",
        onChange: () => {},
        options: [
          { value: "preview", label: "Preview" },
          { value: "source", label: "Source" },
          { value: "errors", label: "Errors (1)" },
        ],
      }),
    );
    const buttons = [...html.matchAll(/<button[^>]*>/g)].map((m) => m[0]);
    expect(buttons).toHaveLength(3);
    expect(buttons[0]).toContain('tabindex="-1"');
    expect(buttons[1]).toContain('tabindex="0"');
    expect(buttons[2]).toContain('tabindex="-1"');

    // Interactive onKeyDown verification: wraps, skips disabled options, moves focus,
    // and leaves Enter/Space unhandled for native button activation.
    const selected: string[] = [];
    const focused: number[] = [];
    const stubButtons = [0, 1, 2, 3].map((idx) => ({
      focus: () => focused.push(idx),
    }));
    const tree = Segmented<"a" | "b" | "c" | "d">({
      label: "Modes",
      role: "tablist",
      value: "a",
      onChange: (v) => selected.push(v),
      options: [
        { value: "a", label: "A" },
        { value: "b", label: "B", disabled: true },
        { value: "c", label: "C" },
        { value: "d", label: "D" },
      ],
    });
    const children = tree.props.children as Array<{
      props: {
        tabIndex?: number;
        onKeyDown?: (e: {
          key: string;
          preventDefault: () => void;
          currentTarget: { parentElement: { children: Array<{ focus: () => void }> } };
        }) => void;
      };
    }>;
    expect(children.map((c) => c.props.tabIndex)).toEqual([0, -1, -1, -1]);

    const fire = (index: number, key: string) => {
      let prevented = false;
      children[index]?.props.onKeyDown?.({
        key,
        preventDefault: () => {
          prevented = true;
        },
        currentTarget: { parentElement: { children: stubButtons } },
      });
      return prevented;
    };

    // ArrowRight from index 0 skips disabled index 1 -> index 2 ("c")
    expect(fire(0, "ArrowRight")).toBe(true);
    expect(selected.at(-1)).toBe("c");
    expect(focused.at(-1)).toBe(2);

    // ArrowLeft from index 0 wraps to last enabled index 3 ("d")
    expect(fire(0, "ArrowLeft")).toBe(true);
    expect(selected.at(-1)).toBe("d");
    expect(focused.at(-1)).toBe(3);

    // End from index 0 jumps to last enabled index 3 ("d")
    expect(fire(0, "End")).toBe(true);
    expect(selected.at(-1)).toBe("d");
    expect(focused.at(-1)).toBe(3);

    // Home from index 3 jumps to first enabled index 0 ("a")
    expect(fire(3, "Home")).toBe(true);
    expect(focused.at(-1)).toBe(0);

    // Enter and Space are preserved for native button activation (not prevented)
    expect(fire(0, "Enter")).toBe(false);
    expect(fire(0, " ")).toBe(false);
  });
});

describe("kit polish (card, button, settings)", () => {
  test("Card and CARD use semantic --radius-card while preserving .card hook", () => {
    expect(CARD).toContain("card");
    expect(CARD).toContain("rounded-(--radius-card)");
    const html = renderToStaticMarkup(createElement(Card, { as: "section", "aria-label": "Summary" }, "Body"));
    expect(html).toContain("<section");
    expect(html).toContain('data-slot="card"');
    expect(html).toContain("card");
    expect(html).toContain("rounded-(--radius-card)");
  });

  test("Button destructive variant uses semantic --destructive-fg token instead of text-white", () => {
    const html = renderToStaticMarkup(createElement(Button, { variant: "destructive" }, "Delete"));
    expect(html).toContain("text-(--destructive-fg)");
    expect(html).not.toContain("text-white");
  });

  test("settings Section and Row render grouped card container with inset padding", () => {
    const html = renderToStaticMarkup(
      createElement(Section, {
        title: "General",
        children: createElement(Row, { title: "Theme", description: "Choose a look" }),
      }),
    );
    expect(html).toContain("text-sm");
    expect(html).not.toContain("text-[13px]");
    expect(html).toContain("rounded-(--radius-card)");
    expect(html).toContain("divide-y");
    expect(html).toContain("overflow-hidden");
    expect(html).toContain("px-4");
  });
});

describe("styles.css design tokens and square corners", () => {
  test("defines semantic tokens for merged, destructive-fg, radius-card, and radius-control", () => {
    expect(css).toContain("--merged:");
    expect(css).toContain("--color-merged: var(--merged);");
    expect(css).toContain("--destructive-fg:");
    expect(css).toContain("--radius-card:");
    expect(css).toContain("--radius-control:");
  });

  test("preserves .card overflow protection and flattens surfaces under square corners", () => {
    expect(css).toMatch(/\.card\s*\{[^}]*min-width:\s*0;[^}]*max-width:\s*100%;[^}]*overflow-wrap:\s*anywhere;/s);
    expect(css).toMatch(/\[data-corners="square"\][^{]*\.card/);
    expect(css).toMatch(/\[data-corners="square"\][^{]*\.field/);
    expect(css).toMatch(/\[data-corners="square"\][^{]*\.seg-track/);
    expect(css).not.toMatch(/:is\([^)]*\.seg-track\[data-seg\]::before/);
    expect(css).toMatch(
      /:root:is\(\[data-material="paper"\],\s*\[data-corners="square"\]\)\s+\.seg-track\[data-seg\]::before\s*\{\s*border-radius:\s*var\(--radius-control\);/,
    );
  });

  test("defines a reduced-motion-safe focus-within treatment for paper composer-box", () => {
    expect(css).toMatch(/:root\[data-material="paper"\]\s+\.composer-box:focus-within\s*\{[^}]*(outline|border-color):/s);
  });
});
