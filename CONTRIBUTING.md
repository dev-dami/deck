# Contributing to deck

Thanks for taking the time to help. Deck is small on purpose, and we want it to stay that way. Bug reports, fixes, docs and well-scoped features are all welcome.

## Before you start

- For anything larger than a small fix, open an issue first so we can agree on the shape of the change.
- Read the [design principles](#design-principles) and [Playing by the rules](#playing-by-the-rules) below. They matter more than any style guide.
- Be kind. See the [code of conduct](CODE_OF_CONDUCT.md).

## Prerequisites

- Go 1.27 or newer, the version in `go.mod`.
- Git.
- Optional: the `claude`, `codex`, `opencode`, `agy` and/or `pi` (`pi-acp`) CLIs, if you want to run Deck for real or record live sessions. You do not need them for the normal test suite.

## Build, vet and test

```sh
go build ./...
go vet ./...
go test ./...
gofmt -l .        # should print nothing
```

Run `gofmt -w` on any file it lists. Please run all four before you open a pull request.

## Run it

```sh
go run . --help
go run . doctor
```

Run it in a project folder. The `deck` binary is the headless engine serving the Desktop app (`deck serve --rpc`), teammates and phone remote (`deck serve`, `deck remote`, `deck mobile`), and CLI subcommands (`doctor`, `dirs`, `projects`, `logs`, `session`, `peer`). It drives the `claude`, `codex`, `opencode`, `agy` and `pi` (`pi-acp`) CLIs you have installed; `go run . doctor` shows which ones it finds.

## Benchmarks and profiles

The engine and desktop renderer have benchmarks covering the hot paths:

- Store & streaming: `go test ./internal/deck/store/ -bench 'AppendEntry|AppendEntryThreads'` (single and concurrent thread appends)
- Long-log session ops: `go test ./internal/deck/session/ -bench 'ResumeLongLog|ForkLongLog'` (resuming and forking a thread with a 20 MB log)
- Message SQLite persistence: `go test ./internal/message/ -bench 'TokenToDB|DeleteSessionMessages'` (delta persistence through `Update` and session message deletion)
- Remote adapter paging & theme polling: `go test ./pkg/remote/adapter/ -bench 'ListMessagesPage|ThemePoll'` (SQLite keyset message paging and cached `ThemeIfChanged` polling)
- Desktop renderer: `cd desktop-shell && npx vitest bench --run src/renderer/perf.bench.ts` (session/message reducer, turn building, Markdown parsing and syntax highlighting)

Add `-benchmem`, and `-cpuprofile cpu.out` to Go benchmarks to see where the time goes.

To profile Deck itself, set `DECK_PPROF` to a folder:

```sh
DECK_PPROF=/tmp/deckprof go run . serve --rpc
go tool pprof /tmp/deckprof/deck-cpu-<pid>.pprof
```

The CPU profile covers the whole run and the heap profile is taken as Deck exits; both are named after the process id. `DECK_PROFILE=1` serves live profiles at `localhost:6060/debug/pprof` instead.

## Live tests

Some tests drive the real `claude` and `codex` CLIs. They are skipped unless you opt in, because they spend your own usage:

| variable | what it runs |
| --- | --- |
| `DECK_LIVE=1` | record Claude and Codex sessions |
| `DECK_LIVE=approve` | the Claude approval path through the broker |
| `DECK_LIVE=message` | `execute` with `thread.send` against real Claude |
| `DECK_LIVE=2` | the Codex patch and approval session |

If you record a session, scrub it before you commit it. Recordings are raw CLI output and can include:

- file paths and your home directory,
- your username and hostname,
- account ids and organization ids,
- anything else the CLI echoed back.

Replace them with neutral placeholders such as `/home/user` and `example-host`. Check the diff by hand. Never commit a recording you have not read through.

## Design principles

Deck should feel calm and dense, like a good editor, not a dashboard.

- **Calm.** Little colour, little movement, no decoration for its own sake.
- **Dense.** Show the information people need in as few lines as possible.
- **No boxes.** Do not draw borders or cards around content. Use spacing, indentation and a single accent to group things.
- **One accent colour.** Everything else is neutral or a muted tint.
- **Motion is optional.** Engine config respects `DECK_REDUCED_MOTION=1`; the desktop app (`desktop-shell`) and phone client (`pkg/remote/web`) respect OS `prefers-reduced-motion` and user motion settings. Animations must stop drawing frames once they reach rest.
- **Colours come from shared themes.** Engine palettes and agent kind tones come from `internal/theme`; the desktop app (`desktop-shell`) and phone remote (`pkg/remote/web`) consume resolved theme tokens and CSS variables rather than scattering colour literals. Add a token when you need one, and make sure it works in both dark and light modes.

## Playing by the rules

This is the part we will not compromise on.

- Deck launches only the `claude`, `codex`, `opencode`, `agy` and `pi` (`pi-acp`) binaries the user has installed, under their own login.
- Deck never reads, copies or forwards credential files or OAuth tokens.
- Deck never calls model APIs directly. It talks to the CLIs over their documented structured protocols.
- Agents do not approve their own actions. Every approval goes through the user, via the broker.

The guard test in `internal/deck/guard` enforces the first three points. It fails `go test ./...` if a Go file in this module mentions a credential file, a model API host, or reads API-key environment variables from the environment. Pull requests that weaken, skip or work around that test will not be accepted. If you think the guard is wrong for a legitimate case, open an issue and talk to the maintainer before you write any code.

## Commit style

- Write the subject in the imperative mood, as if it completes the sentence "This commit will...": `Add thread export`, `Fix resume after pause`.
- Keep the subject short, around 72 characters or fewer. Use the body to say why, not what.
- One logical change per commit where you can.

## Pull request checklist

Use the checklist in the pull request template. In short:

- [ ] `go build ./...`, `go vet ./...` and `go test ./...` pass
- [ ] `gofmt -l .` prints nothing
- [ ] Golden files are updated on purpose, and the diff has been read
- [ ] No credentials, personal data or unscrubbed recordings in fixtures
- [ ] Docs (README and this file, where relevant) are updated
- [ ] The change keeps the rules in "Playing by the rules"

## License

By contributing you agree that your contribution is licensed under the MIT license in [LICENSE](LICENSE).
