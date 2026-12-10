import { describe, expect, test } from "bun:test";
import { parseBlocks, parseInline, safeHref, splitRow } from "./markdown";

describe("inline", () => {
  test("plain text stays text", () => {
    expect(parseInline("hello world")).toEqual([{ k: "text", text: "hello world" }]);
  });

  test("code, bold and emphasis", () => {
    expect(parseInline("a `b` **c** *d*")).toEqual([
      { k: "text", text: "a " },
      { k: "code", text: "b" },
      { k: "text", text: " " },
      { k: "strong", children: [{ k: "text", text: "c" }] },
      { k: "text", text: " " },
      { k: "em", children: [{ k: "text", text: "d" }] },
    ]);
  });

  test("snake_case is not emphasis", () => {
    expect(parseInline("use my_var_name here")).toEqual([
      { k: "text", text: "use my_var_name here" },
    ]);
  });

  test("markup characters inside code are literal", () => {
    expect(parseInline("`<b>*x*</b>`")).toEqual([{ k: "code", text: "<b>*x*</b>" }]);
  });

  test("https links become links, javascript links stay text", () => {
    expect(parseInline("[ok](https://example.com/a)")).toEqual([
      { k: "link", href: "https://example.com/a", text: "ok" },
    ]);
    const bad = parseInline("[x](javascript:alert(1))");
    expect(bad.some((n) => n.k === "link")).toBe(false);
  });

  test("html in agent output is just text", () => {
    const nodes = parseInline("<script>alert(1)</script><img src=x onerror=alert(1)>");
    expect(nodes).toEqual([
      { k: "text", text: "<script>alert(1)</script><img src=x onerror=alert(1)>" },
    ]);
  });

  test("unterminated markers do not swallow the rest", () => {
    expect(parseInline("a ** b")).toEqual([{ k: "text", text: "a ** b" }]);
    expect(parseInline("a `b")).toEqual([{ k: "text", text: "a `b" }]);
  });
});

describe("safeHref", () => {
  test("allows only http and https", () => {
    expect(safeHref("https://a.b/c")).toBe("https://a.b/c");
    expect(safeHref("http://a.b/")).toBe("http://a.b/");
    expect(safeHref("javascript:alert(1)")).toBeNull();
    expect(safeHref("data:text/html,x")).toBeNull();
    expect(safeHref("blob:https://a.b/x")).toBeNull();
    expect(safeHref("/relative")).toBeNull();
    expect(safeHref("")).toBeNull();
  });
});

describe("blocks", () => {
  test("paragraphs, headings and rules", () => {
    const b = parseBlocks("# Title\n\nsome text\nmore\n\n---\n");
    expect(b.map((x) => x.k)).toEqual(["h", "p", "hr"]);
    expect(b[0]).toMatchObject({ k: "h", level: 1 });
  });

  test("fenced code keeps its content verbatim", () => {
    const b = parseBlocks("```ts\nconst a = <b>1</b>;\n# not a heading\n```\nafter");
    expect(b[0]).toEqual({ k: "code", lang: "ts", text: "const a = <b>1</b>;\n# not a heading" });
    expect(b[1]?.k).toBe("p");
  });

  test("an unclosed fence while streaming is still code", () => {
    const b = parseBlocks("```\nstill writing");
    expect(b).toEqual([{ k: "code", lang: "", text: "still writing" }]);
  });

  test("lists, ordered and unordered", () => {
    const b = parseBlocks("- one\n- two\n  cont\n\n1. a\n2. b");
    expect(b).toHaveLength(2);
    expect(b[0]).toMatchObject({ k: "list", ordered: false });
    expect(b[1]).toMatchObject({ k: "list", ordered: true });
    expect(b[0]?.k === "list" && b[0].items).toHaveLength(2);
  });

  test("block quotes nest blocks", () => {
    const b = parseBlocks("> quoted\n> text");
    expect(b[0]?.k).toBe("quote");
  });

  test("handles CRLF and empty input", () => {
    expect(parseBlocks("")).toEqual([]);
    expect(parseBlocks("a\r\n\r\nb").map((x) => x.k)).toEqual(["p", "p"]);
  });

  test("GFM tables: header, alignment, rows padded to the header", () => {
    const b = parseBlocks(
      "intro\n| name | n |\n| :-- | --: |\n| `a|b` | 1 |\n| c \\| d |\n\nafter",
    );
    expect(b.map((x) => x.k)).toEqual(["p", "table", "p"]);
    const t = b[1];
    if (t?.k !== "table") throw new Error("no table");
    expect(t.align).toEqual(["left", "right"]);
    expect(t.head).toEqual([[{ k: "text", text: "name" }], [{ k: "text", text: "n" }]]);
    expect(t.rows).toEqual([
      [[{ k: "code", text: "a|b" }], [{ k: "text", text: "1" }]],
      [[{ k: "text", text: "c | d" }], []],
    ]);
  });

  test("a pipe without a delimiter row is no table", () => {
    expect(parseBlocks("a | b\nc | d").map((x) => x.k)).toEqual(["p"]);
    expect(parseBlocks("| a | b |\n| --- |").map((x) => x.k)).toEqual(["p"]);
  });

  test("splitRow keeps escaped pipes and code", () => {
    expect(splitRow("| a | `x|y` | b \\| c |")).toEqual(["a", "`x|y`", "b | c"]);
    expect(splitRow("a | b")).toEqual(["a", "b"]);
  });

  test("streaming incremental parse matches fresh parse across fences, tables, edits, and CRLF", () => {
    const doc = [
      "# Heading",
      "",
      "Intro **bold** and `code` with [link](https://example.com).",
      "",
      "hello",
      "| a | b |",
      "| --- | --- |",
      "| 1 | 2 |",
      "",
      "- item one",
      "  continuation",
      "- item two",
      "",
      "> quote line 1",
      "> quote line 2",
      "",
      "```go",
      'fmt.Println("closed")',
      "```",
      "",
      "```ts",
      "export function add(a: number, b: number) {",
      "  return a + b;",
      "}",
      "```",
      "",
      "~~~bash",
      "echo tilde",
      "~~~",
      "",
      "Final paragraph.",
    ].join("\n");

    // Helper: evict any small streaming cache by parsing distinct unrelated docs.
    const freshParse = (s: string) => {
      for (let k = 0; k < 16; k++) parseBlocks(`evict-${k}-${s.length}`);
      return parseBlocks(s);
    };

    // Stream forward in small steps covering mid-line, mid-table-delim, mid-fence, and fence close.
    const streamed: ReturnType<typeof parseBlocks>[] = [];
    for (let cut = 1; cut <= doc.length; cut += 5) {
      streamed.push(parseBlocks(doc.slice(0, cut)));
    }
    streamed.push(parseBlocks(doc));

    // Verify every single streamed snapshot equals an uncached fresh parse.
    let idx = 0;
    for (let cut = 1; cut <= doc.length; cut += 5) {
      expect(streamed[idx]).toEqual(freshParse(doc.slice(0, cut)));
      idx++;
    }
    expect(streamed[idx]).toEqual(freshParse(doc));

    // Edge case: table delimiter initially matches 2 cols, then extends to 3 cols (reverts table into paragraph!).
    const t1 = "hello\n| a | b |\n| - | -";
    const t2 = "hello\n| a | b |\n| - | - | - |";
    expect(parseBlocks(t1).map((b) => b.k)).toEqual(["p", "table"]);
    expect(parseBlocks(t2)).toEqual(freshParse(t2));
    expect(parseBlocks(t2).map((b) => b.k)).toEqual(["p"]);

    // Edge case: CRLF streaming and truncation/edit.
    const crlf1 = "# A\r\n\r\n```ts\r\nconst x = 1;\r";
    const crlf2 = "# A\r\n\r\n```ts\r\nconst x = 1;\r\nconst y = 2;\r\n```";
    expect(parseBlocks(crlf1)).toEqual(freshParse(crlf1));
    expect(parseBlocks(crlf2)).toEqual(freshParse(crlf2));
    expect(parseBlocks("# A\n\nshort")).toEqual(freshParse("# A\n\nshort"));

    // Reference stability: finalized prefix blocks keep the same object reference while an open fence streams.
    const open1 = "# Title\n\nParagraph.\n\n```ts\nconst a = 1;\n";
    const open2 = `${open1}const b = 2;\n`;
    const b1 = parseBlocks(open1);
    const b2 = parseBlocks(open2);
    expect(b2[0]).toBe(b1[0]);
    expect(b2[1]).toBe(b1[1]);
    expect(b2[2]).toEqual({ k: "code", lang: "ts", text: "const a = 1;\nconst b = 2;\n" });
  });
});
