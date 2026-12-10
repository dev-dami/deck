import { execFile } from "node:child_process";
import { homedir } from "node:os";
import { delimiter, join } from "node:path";
import { Effect } from "effect";
import { runPromise } from "../shared/effect";

// An app started from the Dock, Finder or a desktop launcher gets a bare
// PATH (/usr/bin:/bin), without the folders the agent CLIs live in. Like
// Claude Desktop, the app asks the user's login shell for its PATH and
// adds the usual install folders, so the engine finds claude, codex and
// opencode as a terminal would.

const MARK = "__DECK_PATH__";
const TIMEOUT_MS = 4000;

// Bare system-only directories typical of macOS Dock/Finder (launchd) or a
// minimal POSIX GUI launcher before user shell rc files (nvm, mise, asdf,
// Homebrew, etc.) have been evaluated.
const BARE_SYSTEM_DIRS = new Set(["/usr/bin", "/bin", "/usr/sbin", "/sbin", "/Library/Apple/usr/bin"]);

// Reports whether PATH contains only bare system directories (or is empty) on
// POSIX, meaning user shell rc managers have not populated it yet. Always
// false on Windows.
export function isBarePath(pathValue: string | undefined, platform: NodeJS.Platform = process.platform): boolean {
  const sep = platform === "win32" ? ";" : ":";
  if (platform === "win32") return false;
  const parts = (pathValue ?? "")
    .split(sep)
    .map((dir) => (dir.length > 1 ? dir.replace(/\/+$/, "") : dir))
    .filter((dir) => dir !== "");
  if (parts.length === 0) return true;
  return parts.every((dir) => BARE_SYSTEM_DIRS.has(dir));
}

// The usual places the agent CLIs install to.
export function wellKnownDirs(home: string = homedir()): string[] {
  return [
    join(home, ".local", "bin"),
    join(home, ".claude", "local"),
    join(home, ".npm-global", "bin"),
    join(home, ".bun", "bin"),
    join(home, ".opencode", "bin"),
    join(home, ".cargo", "bin"),
    join(home, "go", "bin"),
    "/opt/homebrew/bin",
    "/usr/local/bin",
    "/usr/bin",
    "/bin",
  ];
}

// Joins PATH lists, keeping the first place each folder appears.
export function mergePath(...lists: (string | undefined)[]): string {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const l of lists) {
    for (const dir of (l ?? "").split(delimiter)) {
      if (dir === "" || seen.has(dir)) continue;
      seen.add(dir);
      out.push(dir);
    }
  }
  return out.join(delimiter);
}

// The PATH between the markers in a shell's output (rc files may print
// around it), or null.
export function pathFromOutput(out: string): string | null {
  const a = out.indexOf(MARK);
  const b = out.indexOf(MARK, a + MARK.length);
  if (a < 0 || b < 0) return null;
  const p = out.slice(a + MARK.length, b).trim();
  return p === "" ? null : p;
}

// The login shell's PATH, or null when there is none to ask (Windows) or
// it does not answer in time.
// execFile kills the shell at TIMEOUT_MS; so does interrupting the effect.
export function loginShellPathEffect(env: NodeJS.ProcessEnv = process.env): Effect.Effect<string | null> {
  if (process.platform === "win32") return Effect.succeed(null);
  const shell = env["SHELL"] || "/bin/sh";
  return Effect.async<string | null>((resume) => {
    const child = execFile(
      shell,
      ["-ilc", `printf '${MARK}%s${MARK}' "$PATH"`],
      { timeout: TIMEOUT_MS, env: { ...env, DISABLE_AUTO_UPDATE: "true" } },
      (err, stdout) => resume(Effect.succeed(err === null || stdout !== "" ? pathFromOutput(String(stdout)) : null)),
    );
    return Effect.sync(() => void child.kill());
  });
}

export function loginShellPath(env: NodeJS.ProcessEnv = process.env): Promise<string | null> {
  return runPromise(loginShellPathEffect(env));
}

// The PATH the engine can use immediately, without waiting for a login
// shell: the app's own PATH plus the well-known install folders.
export function immediateEnginePath(env: NodeJS.ProcessEnv = process.env, home: string = homedir()): string {
  return mergePath(env["PATH"], wellKnownDirs(home).join(delimiter));
}

// The PATH the engine runs with: the app's own, the login shell's, then
// the well-known folders.
export function enginePath(env: NodeJS.ProcessEnv = process.env): Promise<string> {
  return runPromise(
    loginShellPathEffect(env).pipe(Effect.map((login) => mergePath(env["PATH"], login ?? undefined, wellKnownDirs().join(delimiter)))),
  );
}

export interface EnginePath {
  readonly immediate: string;
  readonly bare: boolean;
  // Starts resolving the login shell's PATH in the background if not already
  // started. Safe to call multiple times.
  warm(): void;
  // Resolves the full PATH including the login shell.
  full(): Promise<string>;
  // Returns immediately on Windows, when the login shell already finished, or
  // when env.PATH is already populated and an agent CLI is discoverable on the
  // immediate PATH (warming the login shell in the background). On bare POSIX
  // GUI launches (e.g. macOS Dock /usr/bin:/bin:/usr/sbin:/sbin), waits for
  // the bounded login shell so the first engine receives all CLIs from custom
  // PATH managers (nvm, mise, asdf, shell rc).
  forEngine(hasKnownCli: (path: string) => boolean): Promise<string>;
}

export function createEnginePath(
  env: NodeJS.ProcessEnv = process.env,
  loadLogin: () => Promise<string | null> = () => loginShellPath(env),
  home: string = homedir(),
  platform: NodeJS.Platform = process.platform,
): EnginePath {
  const immediate = immediateEnginePath(env, home);
  const bare = isBarePath(env["PATH"], platform);
  const wellKnown = wellKnownDirs(home).join(delimiter);
  let pending: Promise<string> | null = null;
  let resolved: string | null = null;

  const full = (): Promise<string> => {
    if (resolved !== null) return Promise.resolve(resolved);
    if (platform === "win32") {
      resolved = immediate;
      return Promise.resolve(resolved);
    }
    if (pending === null) {
      pending = loadLogin()
        .catch(() => null)
        .then((login) => {
          resolved = mergePath(env["PATH"], login ?? undefined, wellKnown);
          return resolved;
        });
    }
    return pending;
  };

  return {
    immediate,
    bare,
    warm: () => {
      void full();
    },
    full,
    forEngine: (hasKnownCli) => {
      if (resolved !== null) return Promise.resolve(resolved);
      if (platform === "win32") return Promise.resolve(immediate);
      if (!bare && hasKnownCli(immediate)) {
        // Defer background shell probe off the current turn so execFile fork
        // does not add latency to the engine spawn call.
        setImmediate(() => void full());
        return Promise.resolve(immediate);
      }
      return full();
    },
  };
}
