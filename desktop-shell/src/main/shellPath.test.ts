import { delimiter } from "node:path";
import { describe, expect, test, vi } from "vitest";
import { createEnginePath, immediateEnginePath, loginShellPath, mergePath, pathFromOutput, wellKnownDirs } from "./shellPath";

describe("the engine's PATH", () => {
  test("merges lists and keeps the first place of each folder", () => {
    expect(mergePath(["/a", "/b"].join(delimiter), undefined, ["/b", "", "/c"].join(delimiter))).toBe(["/a", "/b", "/c"].join(delimiter));
  });

  test("reads the PATH between the markers, whatever rc files print", () => {
    expect(pathFromOutput("welcome!\n__DECK_PATH__/x:/y__DECK_PATH__\nbye")).toBe("/x:/y");
    expect(pathFromOutput("no markers")).toBeNull();
  });

  test("names the usual install folders", () => {
    expect(wellKnownDirs("/home/u")).toContain("/home/u/.local/bin");
    expect(wellKnownDirs("/home/u")).toContain("/opt/homebrew/bin");
  });

  test("immediateEnginePath merges env PATH and well-known folders synchronously", () => {
    const p = immediateEnginePath({ PATH: "/custom/bin" }, "/home/u");
    expect(p.split(delimiter)[0]).toBe("/custom/bin");
    expect(p).toContain("/home/u/.local/bin");
  });

  test("createEnginePath returns immediately when a known CLI is on immediate PATH without blocking on login shell", async () => {
    let resolveLogin!: (v: string | null) => void;
    const loginLoader = vi.fn(() => new Promise<string | null>((r) => { resolveLogin = r; }));
    const ep = createEnginePath({ PATH: "/custom/bin" }, loginLoader, "/home/u");

    // Not invoked until needed.
    expect(loginLoader).not.toHaveBeenCalled();

    // Fast path resolves immediately even while login shell is still pending.
    const fast = await ep.forEngine(() => true);
    expect(fast.split(delimiter)[0]).toBe("/custom/bin");

    // Background login shell starts on the next turn without blocking fast path.
    await new Promise((r) => setImmediate(r));
    expect(loginLoader).toHaveBeenCalledTimes(1);

    // Once background login shell finishes, subsequent calls get the enriched PATH.
    resolveLogin("/nvm/bin");
    const full = await ep.full();
    expect(full).toContain("/nvm/bin");
    expect(await ep.forEngine(() => true)).toContain("/nvm/bin");
  });

  test("createEnginePath awaits login shell when no CLI is on immediate PATH", async () => {
    const loginLoader = vi.fn(async () => "/nvm/bin");
    const ep = createEnginePath({ PATH: "/usr/bin" }, loginLoader, "/home/u");
    const resolved = await ep.forEngine(() => false);
    expect(resolved).toContain("/nvm/bin");
    expect(loginLoader).toHaveBeenCalledTimes(1);
  });

  test.skipIf(process.platform === "win32")("asks the login shell", async () => {
    const p = await loginShellPath({ ...process.env, SHELL: "/bin/sh", PATH: "/usr/bin:/bin:/opt/test-bin" });
    expect(p).toContain("/usr/bin");
  });
});
