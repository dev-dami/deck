import { expect, test } from "bun:test";
import { cpSync, mkdirSync, mkdtempSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const webRoot = resolve(import.meta.dir, "..");

test("verify-dist passes for both targets from an alternate checkout path", () => {
  const scratch = mkdtempSync(join(tmpdir(), "deck-verify-dist-"));
  const altWeb = join(scratch, "different-checkout", "pkg", "remote", "web");
  try {
    mkdirSync(altWeb, { recursive: true });
    for (const entry of [
      "build.ts",
      "package.json",
      "tsconfig.json",
      "src",
      "public",
      "scripts",
      "dist",
      "dist-hosted",
    ]) {
      cpSync(join(webRoot, entry), join(altWeb, entry), { recursive: true });
    }
    symlinkSync(join(webRoot, "node_modules"), join(altWeb, "node_modules"), "dir");

    for (const target of ["v2", "hosted"] as const) {
      const proc = Bun.spawnSync(
        [process.execPath, "run", "scripts/verify-dist.ts", "--target", target],
        { cwd: altWeb, stdout: "pipe", stderr: "pipe" },
      );
      const stderr = new TextDecoder().decode(proc.stderr);
      expect(proc.exitCode, `verify-dist --target ${target} failed:\n${stderr}`).toBe(0);
    }
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
});
