import { describe, expect, test } from "vitest";
import { diffRows } from "./diffRows";
import { expandTabs, highlightCode, highlightRows, langName, langOf, langOfFence, markSpans, type Seg, tokenLines } from "./highlight";

const classes = (segs: Seg[] | null | undefined) => (segs ?? []).filter((s) => s.cls !== "").map((s) => [s.text, s.cls]);
const text = (segs: Seg[] | null | undefined) => (segs ?? []).map((s) => s.text).join("");

describe("langOf", () => {
  test("names a file's language by its extension or its name", () => {
    expect(langOf("pkg/remote/auth/limit.go")).toBe("go");
    expect(langOf("src/App.tsx")).toBe("tsx");
    expect(langOf("a/b.mts")).toBe("typescript");
    expect(langOf("x.jsx")).toBe("jsx");
    expect(langOf("setup.py")).toBe("python");
    expect(langOf("main.rs")).toBe("rust");
    expect(langOf(".github/workflows/ci.yml")).toBe("yaml");
    expect(langOf("Cargo.toml")).toBe("toml");
    expect(langOf("README.md")).toBe("markdown");
    expect(langOf("deploy/Dockerfile")).toBe("docker");
    expect(langOf("Dockerfile.dev")).toBe("docker");
    expect(langOf("lib/x.hpp")).toBe("cpp");
    expect(langOf("Gemfile")).toBe("ruby");
    expect(langOf("App.kt")).toBe("kotlin");
    expect(langOf("C:\\code\\Main.java")).toBe("java");
    expect(langOf("index.HTML")).toBe("html");
  });

  test("is null for what Deck does not colour", () => {
    expect(langOf("LICENSE")).toBeNull();
    expect(langOf("photo.png")).toBeNull();
    expect(langOf(".gitignore")).toBeNull();
    expect(langOf("")).toBeNull();
  });

  test("fences and names", () => {
    expect(langOfFence("go")).toBe("go");
    expect(langOfFence("golang")).toBe("go");
    expect(langOfFence("TS title=x.ts")).toBe("typescript");
    expect(langOfFence("sh")).toBe("bash");
    expect(langOfFence("c++")).toBe("cpp");
    expect(langOfFence("")).toBeNull();
    expect(langOfFence("brainfuck")).toBeNull();
    expect(langName("go")).toBe("Go");
    expect(langName("cpp")).toBe("C++");
    expect(langName("docker")).toBe("Dockerfile");
  });

  test("every language Deck names has a grammar", () => {
    for (const p of ["a.ts", "a.tsx", "a.js", "a.jsx", "a.go", "a.py", "a.rs", "a.json", "a.yaml", "a.toml", "a.css", "a.html", "a.xml", "a.sh", "a.md", "a.sql", "a.diff", "Dockerfile", "a.java", "a.c", "a.cpp", "a.rb", "a.swift", "a.kt"]) {
      expect(tokenLines("x", langOf(p)), p).not.toBeNull();
    }
  });
});

describe("tokenLines", () => {
  test("colours Go", () => {
    const [l] = tokenLines('func f() string { return "x" }', "go") ?? [];
    expect(classes(l)).toContainEqual(["func", "syn-keyword"]);
    expect(classes(l)).toContainEqual(['"x"', "syn-string"]);
    expect(classes(l)).toContainEqual(["f", "syn-function"]);
  });

  test("a line inside a block comment stays a comment", () => {
    const lines = tokenLines("/* one\ntwo\nthree */\nlet x = 1;", "typescript") ?? [];
    expect(lines).toHaveLength(4);
    expect(classes(lines[1])).toEqual([["two", "syn-comment"]]);
    expect(classes(lines[3])).toContainEqual(["let", "syn-keyword"]);
  });

  test("code inside a template string is code again", () => {
    const [l] = tokenLines("const s = `a ${n + 1} b`;", "typescript") ?? [];
    expect(classes(l)).toContainEqual(["1", "syn-number"]);
    expect(classes(l)).toContainEqual(["a ", "syn-string"]);
  });

  test("keeps the text and empty lines", () => {
    const src = "a = 1\n\nb = 2";
    const lines = tokenLines(src, "python") ?? [];
    expect(lines.map(text)).toEqual(["a = 1", "", "b = 2"]);
  });

  test("is null without a grammar", () => {
    expect(tokenLines("x", null)).toBeNull();
    expect(tokenLines("x", "cobol")).toBeNull();
  });

  test("a code block over the limits goes plain", () => {
    expect(highlightCode("x".repeat(1001), "go")).toBeNull();
    expect(highlightCode("x = 1", "python")).not.toBeNull();
  });

  test("streaming incremental highlightCode matches naive tokenLines across tricky constructs and keeps prefix line refs", () => {
    const cases: Array<{ lang: string; code: string }> = [
      {
        lang: "typescript",
        code: [
          "import { x } from 'mod';",
          "// line comment",
          "const re = /\\/\\*|`|\";/g;",
          "export function compute(a: Array<number>): string {",
          "  /* block comment",
          "     spanning multiple lines",
          "  */",
          "  const s = `head ${a.map((v) => {",
          "    return v + 1;",
          "  }).join(',')} tail`;",
          "  try {",
          "    return s;",
          "  }",
          "  catch (err) {",
          '    return "line1 \\',
          'line2";',
          "  }",
          "}",
          "a < b;",
          "c > ()",
          "foo",
          "()",
        ].join("\n"),
      },
      {
        lang: "go",
        code: [
          "package main",
          "// comment",
          "func main() {",
          "\traw := `multi",
          "line raw`",
          "\t/* block",
          "\tcomment */",
          "\tx := 42",
          "\t_ = raw",
          "\t_ = x",
          "}",
        ].join("\n"),
      },
      {
        lang: "python",
        code: [
          "def greet(name):",
          '    """multi',
          "    line doc",
          '    """',
          "    x = 1 + \\",
          "        2",
          "    # comment",
          '    return f"hi {name} {x}"',
        ].join("\n"),
      },
      {
        lang: "rust",
        code: [
          "fn main() {",
          "    /* outer /* nested */ still comment */",
          '    let s = r#"raw',
          'string"#;',
          "    let n = 10;",
          "}",
        ].join("\n"),
      },
      {
        lang: "json",
        code: '{\n  "a": 1,\n  "b": [true, "x", null]\n}',
      },
    ];

    for (const { lang, code } of cases) {
      // Stream in small chunks so we hit inside comments, strings, templates, parens, and line endings.
      for (let cut = 1; cut <= code.length; cut += 7) {
        const prefix = code.slice(0, cut);
        expect(highlightCode(prefix, lang), `${lang}@${cut}`).toEqual(tokenLines(prefix, lang));
      }
      expect(highlightCode(code, lang), `${lang}@full`).toEqual(tokenLines(code, lang));
    }

    // Edits, deletions, and language switch on the same text still match tokenLines.
    const edited = "const y = 2;\nexport const z = 3;";
    expect(highlightCode(edited, "typescript")).toEqual(tokenLines(edited, "typescript"));
    expect(highlightCode(edited, "javascript")).toEqual(tokenLines(edited, "javascript"));

    // Reference stability: finalized prefix lines reuse exact Seg[] references while streaming.
    const s1 = "const a = 1;\nconst b = 2;\nconst c = ";
    const s2 = "const a = 1;\nconst b = 2;\nconst c = 3;\nconst d = 4;";
    const l1 = highlightCode(s1, "typescript")!;
    const l2 = highlightCode(s2, "typescript")!;
    expect(l2[0]).toBe(l1[0]);
    expect(l2[1]).toBe(l1[1]);
    expect(l2).toEqual(tokenLines(s2, "typescript"));

    // Exceeding MAX_LINE mid-stream returns null.
    const ok = "const a = 1;\n";
    expect(highlightCode(ok, "typescript")).not.toBeNull();
    expect(highlightCode(`${ok}${"x".repeat(1001)}`, "typescript")).toBeNull();
  });

  test("streaming incremental highlightCode stays exact on unclosed raw/triple strings, comments before slash, and blank lines", () => {
    const cases: Array<{ name: string; lang: string; code: string }> = [
      {
        name: "python single-triple docstring with apostrophe",
        lang: "python",
        code: "def f():\n    '''Don't fail\n    x = 1\n    '''\n    return 2\n",
      },
      {
        name: "python double-triple string with embedded quote",
        lang: "python",
        code: 'x = """say "\nfoo()\n"""\ny = 1\n',
      },
      {
        name: "python f-string triple quote with embedded quote",
        lang: "python",
        code: 'x = f"""say "\n{foo()}\n"""\ny = 1\n',
      },
      {
        name: "python raw triple string with apostrophes",
        lang: "python",
        code: "x = r'''it's a 'test'\ny = 2\n'''\nz = 3\n",
      },
      {
        name: "rust raw string with embedded quote",
        lang: "rust",
        code: 'let s = r#"say "\nlet x = 1;\n"#;\nlet y = 2;\n',
      },
      {
        name: "rust raw string with quote and semicolon on opening line",
        lang: "rust",
        code: 'let s = r#"a";\nlet x = 1;\n"#;\nlet y = 2;\n',
      },
      {
        name: "rust byte raw string with multiple hashes",
        lang: "rust",
        code: 'let s = br##"a"#\nlet x = 1;\n"##;\nlet y = 2;\n',
      },
      {
        name: "rust multiline attribute and closure pipe",
        lang: "rust",
        code: "#[cfg(\n  a = 1;\n)]\nlet x = a | b;\nlet y = c | { 1 };\n",
      },
      {
        name: "cpp raw string with embedded quote",
        lang: "cpp",
        code: 'auto s = R"(hello "\nint a = 1;\n)";\nint b = 2;\n',
      },
      {
        name: "cpp delimited raw string with quote and semicolon on opening line",
        lang: "cpp",
        code: 'auto s = R"delim(hello ");\nint a = 1;\n)delim";\nint b = 2;\n',
      },
      {
        name: "js line comment before division",
        lang: "javascript",
        code: "const x = a // comment\n/b/g\nconst y = 1;\n",
      },
      {
        name: "ts line comment before division",
        lang: "typescript",
        code: "const x = a // comment\n/b/g\nconst y = 1;\n",
      },
      {
        name: "ts standalone line comment before division",
        lang: "typescript",
        code: "const x = a;\n// comment\n/b/g\nconst y = 1;\n",
      },
      {
        name: "ts blank line before division and call",
        lang: "typescript",
        code: "const x = a\n\n/b/g\nfoo\n\n()\n",
      },
      {
        name: "ts non-start hashbang and object catch property",
        lang: "typescript",
        code: "const a = 1;\n#!not-hashbang\nconst obj = {\n  catch: 1,\n};\n",
      },
      {
        name: "js object catch property and template with backtick",
        lang: "javascript",
        code: 'const obj = {\n  catch: 1,\n};\nconst s = `hello ${"`"}\nconst x = 1;\n`;\n',
      },
      {
        name: "json string before newline colon",
        lang: "json",
        code: '{\n  "foo"\n  : 1,\n  "bar": 2\n}\n',
      },
      {
        name: "java text block, multiline generics, and multiline import",
        lang: "java",
        code: 'import java.util.\n\nList;\nclass A {\n  String s = """\n    hello "\n    world\n    """;\n  Map<\n    String,\n    // comment\n    Integer\n  > m;\n}\n',
      },
      {
        name: "c line-continued comment and multiline macro",
        lang: "c",
        code: "// comment \\\nint x = 1;\n#define FOO \\\n  (1 + 2)\nint y = 3;\n",
      },
      {
        name: "css blank line before brace, semicolon after brace, and multiline atrule",
        lang: "css",
        code: "div\n\n{\n  color: red;\n};\nfoo {\n  color: green;\n}\n@media (\n  min-width: 1px;\n) {\n  a { color: blue; }\n}\n",
      },
      {
        name: "go raw backtick string with quotes and comments",
        lang: "go",
        code: 'package main\nfunc main() {\n\ts := `hello "world" // not comment\n\tx := 1\n\t`\n\t_ = s\n}\n',
      },
    ];

    for (const { name, lang, code } of cases) {
      // Stream character-by-character and by lines to hit every possible prefix cut.
      for (let cut = 1; cut <= code.length; cut++) {
        const prefix = code.slice(0, cut);
        expect(highlightCode(prefix, lang), `${name} (${lang}@${cut})`).toEqual(tokenLines(prefix, lang));
      }
    }
  });

  test("randomized streaming fuzz matches full tokenLines byte-for-byte across all incremental languages", () => {
    // Deterministic xorshift32 PRNG.
    let seed = 0x5eed1234;
    const rand = (n: number) => {
      seed ^= seed << 13;
      seed ^= seed >>> 17;
      seed ^= seed << 5;
      return (seed >>> 0) % n;
    };

    const fragments: Record<string, string[]> = {
      typescript: [
        "const x = a // comment\n",
        "/b/g\n",
        "const s = `a ${`b`} c\n",
        "line 2`;\n",
        'const t = "hello \\',
        '\nworld";\n',
        "export function f<T,\n",
        "U>(a: T): U {\n",
        "  /* block\n",
        "  comment */\n",
        "  return a;\n",
        "}\n",
        "foo\n",
        "\n",
        "()\n",
        "const obj = {\n  catch: 1,\n};\n",
      ],
      javascript: [
        "const x = a // comment\n",
        "/re/gi\n",
        'const s = `hi ${"`"}\n',
        "next`;\n",
        "function f(\n  a,\n  b\n) {\n",
        "  return a + b;\n}\n",
        "const o = {\n  \"k\"\n  : 1,\n};\n",
        "foo(a)\n\n{\n  return 1;\n}\n",
        "\n",
      ],
      go: [
        "package main\n",
        's := `raw "q" \'c\'\n',
        "line2`\n",
        "/* block\n",
        "end */\n",
        "func f() int {\n",
        "\t// comment\n",
        "\treturn 1\n",
        "}\n",
        "\n",
      ],
      python: [
        "def f(a,\n  b):\n",
        "    '''Don't fail\n",
        "    x = 1\n",
        "    '''\n",
        '    s = """say "\n',
        '    """\n',
        '    t = f"""hi "{a}\n',
        '    """\n',
        "    # comment\n",
        "    return a + \\\n",
        "        b\n",
        "\n",
      ],
      rust: [
        "fn main() {\n",
        '    let a = r#"say "\n',
        '    let x = 1;\n',
        '    "#;\n',
        '    let b = br##"q"#;\n',
        '    "##;\n',
        "    /* outer /* inner */ end */\n",
        "    #[cfg(\n      a = 1;\n    )]\n",
        "    let p = x | y;\n",
        "    let f = |z| { z };\n",
        "}\n",
        "\n",
      ],
      json: [
        "{\n",
        '  "a"\n  : 1,\n',
        '  "b": "hello",\n',
        "  // comment\n",
        "  /* block\n  c */\n",
        '  "c": [true, false, null]\n',
        "}\n",
      ],
      c: [
        "// line \\\n",
        "int x = 1;\n",
        "#define ADD(a, b) \\\n",
        "  ((a) + (b))\n",
        'const char *s = "a \\\n',
        'b";\n',
        "/* block\n",
        "comment */\n",
        "struct S {\n  int v;\n};\n",
        "\n",
      ],
      cpp: [
        'auto s = R"(hello "\n',
        "int a = 1;\n",
        ')";\n',
        'auto t = R"d(q");\n',
        ')d";\n',
        "template <\n  typename T\n>\n",
        "class Foo : public\n  Bar\n{\n};\n",
        "// c \\\n",
        "int z = 0;\n",
        "\n",
      ],
      java: [
        "import java.util.\n\nList;\n",
        "class Main {\n",
        '  String s = """\n    hi "\n    """;\n',
        "  Map<\n    String,\n    // c\n    Integer\n  > m;\n",
        "  /* block\n  c */\n",
        "  int x = 1;\n",
        "}\n",
        "\n",
      ],
      css: [
        "div,\n",
        "span\n\n{\n",
        "  color: red;\n",
        "}\n",
        "@media (\n  min-width: 1px;\n) {\n  a { color: blue; }\n}\n",
        "/* block\ncomment */\n",
        'a[title="x"]\n{\n  background: url(\n    "a.png"\n  );\n}\n',
      ],
    };

    for (const [lang, pool] of Object.entries(fragments)) {
      for (let trial = 0; trial < 8; trial++) {
        const pieces: string[] = [];
        const len = 8 + rand(8);
        for (let i = 0; i < len; i++) pieces.push(pool[rand(pool.length)]!);
        const code = pieces.join("");
        let pos = 0;
        while (pos < code.length) {
          pos = Math.min(code.length, pos + 1 + rand(19));
          const prefix = code.slice(0, pos);
          expect(highlightCode(prefix, lang), `fuzz ${lang}#${trial}@${pos}`).toEqual(tokenLines(prefix, lang));
        }
      }
    }
  });
});

describe("highlightRows", () => {
  test("each side of a hunk is tokenized whole", () => {
    // The removed line opens a comment only in the old file; the added
    // line after it is code in the new one.
    const rows = diffRows(["@@ -1,3 +1,3 @@", " x := 1", "-/* old", "+y := 2", " end */"].join("\n"));
    const hl = highlightRows(rows, "go");
    expect(hl[0]).toBeNull();
    expect(classes(hl[2])).toEqual([["/* old", "syn-comment"]]);
    expect(classes(hl[3])).toContainEqual([":=", "syn-operator"]);
    // Context takes the new file's view: "end */" is not in a comment there.
    expect(classes(hl[4]).some(([, c]) => c === "syn-comment")).toBe(false);
    expect(text(hl[1])).toBe("x := 1");
  });

  test("a long line stays plain, and so does a file with no language", () => {
    const long = `x := "${"a".repeat(1100)}"`;
    const rows = diffRows(`@@ -1,2 +1,2 @@\n-${long}\n+y := 1\n`);
    const hl = highlightRows(rows, "go");
    expect(hl[1]).toBeNull();
    expect(classes(hl[2])).toContainEqual([":=", "syn-operator"]);
    expect(highlightRows(rows, null).every((s) => s === null)).toBe(true);
  });

  test("a file past 5000 rows stays plain", () => {
    const body = Array.from({ length: 5001 }, (_, i) => `+x${i} := 1`).join("\n");
    expect(highlightRows(diffRows(`@@ -0,0 +1,5001 @@\n${body}`), "go").every((s) => s === null)).toBe(true);
  });
});

describe("markSpans and tabs", () => {
  test("cuts pieces where a changed span starts and ends", () => {
    const segs: Seg[] = [
      { text: "const ", cls: "syn-keyword", mark: false },
      { text: "delay = 100;", cls: "", mark: false },
    ];
    const out = markSpans(segs, [[3, 8]]);
    expect(out.map((s) => [s.text, s.cls, s.mark])).toEqual([
      ["con", "syn-keyword", false],
      ["st ", "syn-keyword", true],
      ["de", "", true],
      ["lay = 100;", "", false],
    ]);
  });

  test("tabs become spaces to the next stop of four", () => {
    expect(expandTabs("\tx", 0)).toEqual(["    x", 5]);
    expect(expandTabs("ab\tc", 0)).toEqual(["ab  c", 5]);
    expect(expandTabs("\t", 2)).toEqual(["  ", 4]);
    expect(expandTabs("none", 3)).toEqual(["none", 7]);
  });
});
