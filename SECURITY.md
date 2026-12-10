# Security policy

## Reporting a vulnerability

Please do not open a public issue for a security problem.

Report it privately through GitHub's private vulnerability reporting:

1. Go to the [Security tab](https://github.com/dev-dami/deck/security) of the repository.
2. Choose **Report a vulnerability** to open a draft Security Advisory.
3. Describe the problem, the steps to reproduce it, and the version of `deck` you tested (`deck --version`).

The report is visible only to you and the repository maintainer, [@dev-dami](https://github.com/dev-dami). We will acknowledge it as soon as we can and keep you updated while we work on a fix. When a fix ships we will publish the advisory and credit you, unless you ask us not to.

Please give us a reasonable chance to fix the problem before you disclose it publicly.

## Scope

Deck (`v5.0.0`) is a headless Go engine paired with an Electron desktop app (`desktop-shell`), a phone/web remote and relay (`pkg/remote`, `apps/mobile`), and SSH peer linking (`internal/deck/peer`). It runs the user's own `claude`, `codex`, `opencode`, `agy` and `pi` (`pi-acp`) CLIs under their own logins. The areas we care most about are:

- **The approval broker.** The loopback TCP listener on `127.0.0.1`, and the token that authenticates the MCP helper to it. Anything that lets a connection other than Deck's own helper approve a request, or that lets one thread approve for another.
- **The MCP helper (`deck mcp-approve`) and hub ops (`internal/deck/hub`).** Its stdio protocol, what it forwards, and what it accepts from the agent. It offers every agent `search` and `execute` (and Claude `approve`). Inspection ops (`thread.read`, `history.*`, `skills.*`, `git.*`, `gh.*`, `artifact.list`/`revisions`/`read`, `browser.tabs`/`snapshot`/`screenshot`, `highlight.list`, `memory.read`/`list`, `peers.*`, `team.read`, etc.) are read-only, while mutating ops (`thread.send`/`open`/`post`, `task.*`, `agent.spawn`, `review.*`, `lease.*`, `file.claim`/`answer`, `worktree.*`, `capsule.*`, `sub.*`, `artifact.create`/`update`/`restore`, `browser.*` actions, `highlight.*`/`summary.update`, `memory.add`/`drop`, `team.post`, `sh.run`/`contract.result`) must enforce room scoping, plan mode, optimistic concurrency (`base_revision`), approval gates, and path boundaries (e.g., `skills.read` must stay inside a skill's folder and `artifact.*` must never accept host paths).
- **Desktop Electron app (`desktop-shell`).** Process isolation (`contextIsolation`, `sandbox`, no `nodeIntegration`), strict CSP (`default-src 'none'`, `connect-src 'none'`), token confinement to the main process, Preview/Browser/Artifact `WebContentsView` isolation, offline React artifact compilation in the `esbuild-wasm` utility process, and IPC argument validation in `host.ts`.
- **Local gRPC transport (`deck serve --rpc`).** The user-only Unix domain socket (macOS/Linux) or Windows named pipe (`pkg/rpc`) and its per-launch bearer token and desktop browser controller capability.
- **Phone/Web remote and relay (`pkg/remote`, `apps/mobile`).** Pairing codes, Noise (`Noise_IK`/`IKpsk2`/`K`) and TLS certificate pinning (`--lan`), WebSocket Origin checks, WebAuthn/passkey approval assertions, offline queue verification, and Cloudflare Durable Object relay boundaries.
- **Peer links (`internal/deck/peer`).** Embedded SSH transport, Ed25519 key pinning, pairing lockout, relay forwarding, ops-contract sandbox (`internal/deck/vsh`), and capsule/shared-thread isolation.
- **Process spawning.** How Deck starts the `claude`, `codex`, `opencode`, `agy` and `pi-acp` binaries, including argument handling, environment passing and the working directory.
- **Credentials.** Anything that could read, copy, log, print or transmit credential files, OAuth tokens, or API keys, whether from the user's CLI login or from the environment. Deck is designed never to touch them. The guard test in `internal/deck/guard` checks part of that.
- **Agent self-approval.** Anything that lets an agent approve its own tool calls or file changes, or that bypasses the user's approval inbox.
- **Output and storage.** Thread files and SQLite databases under `~/.deck/`, project `.deck/` state, and config files, where crafted agent output or artifact source could cause unintended writes, XSS/HTML injection, or code execution.

Problems in the `claude`, `codex`, `opencode`, `agy` or `pi` CLIs themselves, in Electron/Chromium, or in the operating system should be reported to their own maintainers. If you are unsure which project owns a problem, report it here and we will point you in the right direction.

Issues that only affect the look of the UI, or that need the user to run a command they were clearly warned about, are normally handled as ordinary bugs.

## Supported versions

Only the latest release of Deck receives security fixes. Please check that the problem still happens on the latest release, or on `main`, before you report it.

| version | supported |
| --- | --- |
| latest release | yes |
| older releases | no, please upgrade |

## Keeping secrets out of reports

When you report a problem, do not include your credential files, tokens, or account identifiers. `deck doctor` never prints account information, but check its output before you paste it anywhere. Remove usernames, hostnames and paths from any logs or recordings you share.
