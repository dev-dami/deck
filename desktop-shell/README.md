# Deck desktop shell

The Deck desktop app. Like Claude Desktop with Claude Code, it carries the
Deck engine inside it: open a project folder and work with its agents, no
separate CLI to install. It shows the threads of every open project, the
agents in each thread and their work, and it runs many agents at once. The
layout is a sidebar of projects and threads, then the room as panes you
arrange like tmux: the chat timeline with its composer, the room's views
(changes, artifacts, graph, tasks, agents, highlights, side chat) and terminals.

![The main window](docs/screenshot.png)

## Two ways to reach a Deck

| | Open a folder | Pair with a Deck |
|---|---|---|
| For | A project on this computer | A Deck on another computer, or one you started yourself |
| Deck command | The app runs its own engine (`deck serve --rpc`) | You run `deck remote` (`--lan` for another computer) |
| Transport | gRPC (`proto/deck/v1/deck.proto`) on a Unix socket | WebSocket, protocol v2 (`docs/remote-contract.md`) |
| Trust | A token made for this launch, printed on Deck's stdout | A one-time pairing code, then a device token |
| Lifetime | Deck stops when you close the folder or quit the app | Deck runs until you stop it |
| Events | Every session's events, live | The open session's messages only |
| Yolo mode | Allowed, and where new threads start | Only with `deck remote devices --allow-yolo <id>`; new threads start in the paired Deck's mode |

Use **Open a folder** for your own projects on this computer. It is the
default. Use **Pair with a Deck** for a Deck on
another machine, or when Deck already runs in a terminal and you want to
watch it from the window too.

## Agent browser, Artifacts and Highlights

For a project opened locally, the room's **Browser** tab embeds Chromium for
testing local apps and using websites. Agents can open their own tabs, read
a page as a compact outline, click, type, choose, press keys, scroll, wait
and capture images. The first visit to a website requires approval;
localhost pages are available directly. The tab strip shows each agent's
mark and hue and, for a moment after it acts, what it is doing
(`claude · clicking e12`); a bar under the toolbar says who controls the
tab. **Take control** cancels pending agent work and pauses agent actions,
reads and captures. Use it to sign in yourself; **Release** lets agents
observe and interact with the page again. Website sign-ins persist across
app restarts. The existing **Preview** stays separate. The browser requires
an attached local desktop; paired remote Decks do not provide it. How it
works, and what it costs with many agents, is under "The agent browser"
below.

The room's **Artifacts** tab displays saved Markdown, HTML/CSS/JS, SVG and
React JSX/TSX documents and mini-apps that agents create beside chat
([docs/artifacts.md](../docs/artifacts.md)). Markdown renders directly in the
panel; HTML, SVG and React run offline inside a separate, locked
`WebContentsView` served over `deck-artifact://` with no Deck IPC, Node, host
filesystem or network access. React JSX/TSX artifacts are bundled offline in a
dedicated Electron utility process running `esbuild-wasm` (`artifactWorker.ts`
/ `artifactBuild.ts`) allowing only relative imports plus `react`,
`react-dom`, `react-dom/client` and `react/jsx-runtime`. The panel provides
**Preview**, **Source**, **Errors** (build/runtime diagnostics reported back
via `ReportArtifactBuild`), revision selection with **Restore**, and
**Download source** (single file or ZIP).

Open **Highlights** from the composer pill or overflow menu. Agents publish
explicit decisions, blockers and findings, and you can pin an agent message
with its flag button. Source links return to the original message or task.
Opening the panel clears unread indicators; **Resolve** and **Dismiss** are
separate actions. The **Summary** tab contains explicit agent updates. The
Needs you section also reads the room's existing approvals and blocked/error
state. Highlights and summaries persist with the room.

## Run it

You need Node 22 and Go (to build the engine).

```sh
cd desktop-shell
npm ci
npm run build
npm run build:deck   # the engine, into bin/deck
npm start
```

The app finds its engine in this order: `DECK_BIN`, the engine it ships
with (`bin/` here, `resources/bin` in an installed app), then `deck` on
your PATH. It starts the engine with your login shell's PATH, so agent CLIs
installed in `~/.local/bin`, Homebrew or similar are found even when the
app is opened from a dock or launcher. The engine needs at least one agent
CLI (claude, codex, opencode, antigravity, which runs as `agy`, or pi, which
runs as `pi-acp`).

**First run.** With no recent folder and no pairing, the app opens on the
Welcome: Open a folder, Pair with a Deck, and Your agents. Your agents lists
each agent CLI with the path where the app found it on the login shell's
PATH, or with an install line and a link. "Check again" looks again after an
install. When the engine finds no agent CLI, the Welcome shows this list in
place of the error. Any other start error shows the engine's last lines,
Open logs and Try again. When the app cannot find its engine, the Welcome
says so: run `npm run build:deck`, or set `DECK_BIN`. "Welcome" in the
palette (Ctrl+K) opens it again.

On later launches the app reopens the projects that were open when it quit,
else shows "What should we work on?":

- **Open a folder.** Click "Add project" and pick the folder, or click a
  recent one. Several projects can be open at once; each runs its own
  engine, which stops when you close the project. The app remembers the
  last eight folders.
- **Pair with a Deck.** In the project, run `deck remote`. In another
  terminal, run `deck remote pair`. Paste the link it prints
  (`http://127.0.0.1:7878/#pair=…`) and click Pair. For another computer,
  run `deck remote --lan` there and paste the invite line (`deck://pair?…`).
  The invite carries the certificate fingerprint. The app remembers each
  pairing.

To work on the renderer with hot reload, run `npm run dev` and start
Electron with `DECK_DESKTOP_DEV_URL=http://localhost:5173 npm start`.

## Use it

The window takes its structure from [T3 Code](https://github.com/pingdotgg/t3code)
(MIT): the same sidebar, chat, composer, diff panel and settings, with
Deck's sessions as threads and Deck's agents in place of T3's providers.
The default look preset is **Horizon** (`horizon`: smoked glass over an RGB
dithered print with the system font), alongside its sister presets (Aurora,
Dune, Nebula), Liquid Glass ([docs/design-glass.md](docs/design-glass.md)),
Riso and Stitch, as well as the Apple ([docs/design-apple.md](docs/design-apple.md)),
Tabletop and T3 themes in the theme catalog. Your turns are bubbles on the
right; agent replies have no bubble and start with a small mono index
such as `✳ claude-1` in the agent's hue. Themes follow light and dark.

- **Projects.** As in T3 Code, the sidebar lists the threads of every open
  project together, grouped by project (or in one list, in Settings). The
  project filter at the top shows all projects or one, adds a project,
  reopens a recent one or pairs with a Deck. Each group has its own new
  thread and close buttons.
- **Threads.** Each thread is a room in one state: working (an amber dot),
  needs you (a shield: an approval, a question, a blocked or failed task),
  overlap (two agents changed the same file), changes to review, done (a
  check), or idle. Under the title a line in small type names the thing:
  "Approve command", "Task blocked: Map the limiter", "codex-2 and claude-1
  both changed auth.go", "Finished". Rows of the open project show it
  always; rows of other projects show it on hover. A room that needs you,
  finished or overlaps moves to the top of its group. "Needs you" holds
  until you answer, write in the room or the agent moves on; opening the
  room does not clear it. Review and done clear when you open the room. A
  working row carries a rail in the hue of its agent. Card rows (in
  Settings) add the project and the last message. Quiet threads older than
  three days fold into Settled. Double-click a title to rename it; hover or
  focus a row to delete it. Right-click a row for Rename, Archive and
  Delete. With a local Deck, the engine also says what a room waits for
  (an approval, a question, an error or a blocked task), and the room needs
  you at once, before the next poll of its agents. A blocked task holds
  until a retry or a cancel changes it. The engine marks its overlap notes;
  against an older engine the app reads them by their words.
- **Inbox.** The sidebar's Inbox (or "Open inbox" in the palette) lists,
  across every open project, what waits for you: approvals with Approve,
  Decline and Always allow, contract proposals with Accept and Decline,
  overlaps, rooms to review, finished rooms and notices from rooms you are
  not in. `j` and `k` move, `y` and `n` answer, Enter opens the room, in
  its own project. Notices from the room you are in show as toasts; each
  toast has a close button.
- **Notifications.** While the window is in the background, the app sends a
  notification when a room needs you or finishes, named "project · room:
  what". A click brings the window up on that room. There is none while you
  have a message queued in that room. The dock or taskbar shows how many
  items need you: a count on macOS and Linux, a dot on Windows. Settings >
  General sets notifications to all, needs you only or none, and the sound
  on or off.
- **New thread** (Ctrl+N, Cmd+N) opens the empty screen ("What should we
  build?"). Pick the thread's lead agent (a kind or a named agent, plus its
  model and effort) in the composer's agent menu, or open **Start a
  multi-agent workflow** to pick a built-in workflow (such as plan, build and
  review, split by area, or race agents). The first message makes the thread,
  named after its first line. Empty tabs and pages say what shows there and
  how it gets there.
- **Chat.** A finished reply folds its tool calls and thinking behind
  "Worked for …"; the answer stays in view. Finished agent turns display their
  `Message.turn_end` state badge (`done`, `handoff`, or `blocked`; `continue`
  and empty states show no badge). A tool's output shows its first
  40 lines; "Show all" shows the rest. The thread's changed files show
  under the last reply; "Open diff" opens them in the diff panel. The
  timeline follows new messages while you are at the bottom. When you
  scroll up, it stops, and "Jump to latest" takes you back. A room with more
  than 40 messages (`VIRTUAL_AFTER = 40`) renders only the messages in view;
  so does a list of more than 40 threads in the sidebar.
- **Composer.** The strip under the composer holds the lead agent menu
  (`LeadPicker`: the thread's agent or named agent, its model, effort dial,
  context use, status dot, and an amber "limit 85%" tag when a plan window is
  over 80% full; limits are queried at most once a minute while the strip
  shows) and the mode menu (Plan, Ask or Yolo; a new thread of a folder on
  this computer starts in Yolo, where agents run everything without asking).
  Every message goes to the thread's lead agent, which spawns subagents and
  opens sub-threads through Deck ops; there is no `@` addressing for agents
  ([docs/design/lead-agent-and-subthreads.md](../docs/design/lead-agent-and-subthreads.md)).
  While agents work and the prompt is empty, send turns into stop.
  - **Modes.** A thread of a folder on this computer starts in Yolo; Plan
    and Ask are in the mode menu, and Ctrl+Shift+Y goes back and forth.
    Opening a room or starting a thread in Yolo plays nothing. When the open
    thread switches to Yolo (the mode chip,
    Ctrl+Shift+Y, `/yolo` or another device), a shockwave crosses the
    window and the Yolo chip keeps a
    slow rainbow border while the thread stays in Yolo. A click or Escape
    ends the wave. Settings > Appearance > Motion follows the system by
    default; Reduced turns the wave off with the rest of the motion, and
    "Play the Yolo effect" turns off the wave alone. Without the wave the
    chip flashes amber.
  - **Slash commands.** Type `/` at the start of the message for the
    commands: `/plan`, `/ask` and `/yolo` set the mode (Yolo asks
    first when Settings > General > "Confirm Yolo mode" is on; it is off
    by default), `/new [title]` starts a thread, `/race [task]` opens the race
    builder, `/share` opens the share popover, `/stop` stops all
    agents and `/clear` clears the draft. Other text after a `/` is an
    ordinary message.
  - **`#` files.** Type `#` for the room's changed files, matched loosely
    by name and path; the pick goes in as a path in backticks, the same
    text an `@` file pick inserted before, so the agents read what they
    always did. `@` before something path-like (it holds a `/` or ends in
    `.ext`, as in `@src/` or `@main.go`) also opens the file picker. A local Deck
    that serves `ListFiles` adds the other files of the room's tree after
    the changed ones (up to 20, through the repository's ignore rules). The
    app asks once the typing stops for 120 ms, and only the latest answer
    shows. (Against older engines predating the lead-agent model, legacy `@`
    and `$` agent pickers remain supported.)
  - **Queue or steer.** While an agent works, Enter queues the message
    until its turn ends, and Ctrl+Enter steers it into the running turn. A
    line in the strip and the send button's tooltip say which. With
    Ctrl+Enter to send (Settings), Ctrl+Enter queues and Ctrl+Shift+Enter
    steers. In Tasks, each waiting message moves up or down, and Edit puts
    it back in the composer and takes it out of the queue.
  - **History.** `↑` in an empty composer brings back what you sent in this
    room, newest first, up to the last 50; `↓` goes forward again, and
    typing leaves the history.
  - **Images.** Paste, drop or attach an image; each shows as a small
    thumbnail with a remove button.
- **Approvals.** The open thread's approval sits on top of the composer:
  Decline, Always allow this session, or Approve. It names who may answer:
  you, and the teammates the thread is shared with as editors. The Inbox
  lists the approvals of every room.
- **Room.** A thread is a room. The header shows the room's index (the
  glyph of its first agent and the last three characters of the thread's
  id, in that agent's hue), the title (double-click it to rename), the git
  actions, who follows the room, and the side panel's toggles. The sidebar
  rows and the plan cards show the same index. Under the header, the lane
  strip has a chip for each one in the room: you, each agent with its
  state (working, waiting, idle or error), its context use as a ring and
  the number of paths it holds, and after the agents each teammate who
  follows the room with their role. An agent started from a profile shows
  its role after its name here, in its replies' headers, in the Agents tab
  and on its card in the Graph. Click a chip to show that lane's
  messages alone; click it again to show all. An agent's chip also opens
  its model and effort, the paths it holds, Stop, and Steer, which
  addresses the composer to it. A local Deck reports each lease as the
  agent takes or ends it; the app reads the agents tree for an agent it
  has no report for. The strip wraps to two lines at most. Past that, the lanes that do
  not fit fold into "+N", from the end: teammates first, then idle agents.
  You and the agents that work, wait or failed always show. Click "+N" for
  a list of the folded lanes.
- **Tasks, artifacts and agents.** The side panel holds the room's tabs:
  Changes, Artifacts, Tasks, Agents, Highlights and Side chat. Changes shows
  every changed file with line numbers. Artifacts shows saved documents,
  diagrams and interactive React previews with revision history, diagnostics
  and source download. Tasks shows the messages that wait for a busy agent
  (send now, edit, move up or down, or cancel), the task board (cancel, retry,
  steer, apply or discard a worktree result), the orchestration level (also in
  the composer: Off, Assist, Auto or Full; Settings › Agents sets the one new
  threads start at), and races. Apply and Discard
  first show the task's files, with their diff when the work tree is on the
  task's branch, and ask. A race starts two to six agents, of any kinds,
  on one brief, each on a worktree of its own; you keep the best entry. Agents
  shows the tree of agents and subagents, each with its model, effort,
  context, cost, leases and the tool it runs. Its toggle in the header
  shows and hides it; each view is a pane of the room's layout (below).
- **Branches.** Under the start cards, "On its own branch" starts the new
  thread on a git worktree and branch of its own (`deck/<id>`). It is on
  by default, the app remembers the choice, and it shows only for a Deck
  that can do it. The row shows the branch in small mono type, and the room
  header shows it next to the title. Its menu offers Apply to my tree
  (writes the branch's changes into your tree, then lists the files; the
  toast offers Undo for 10 seconds, and the menu offers Undo last apply
  until you apply again), Discard branch (asks first, with the branch and the count of changed
  files) and, for a thread in the shared tree, Move to its own branch (not
  while agents work).
- **Diffs.** Changes colours each file's code by its language (Go,
  TypeScript, Python, Rust and twenty more) and names the language in the
  file's header. Each hunk opens with its `@@` range and the function it
  sits in. A changed line marks the words that changed. Long runs of
  unchanged lines fold; click to show them. In an expanded panel, the
  header's toggle shows the old file next to the new one, line by line,
  and the wrap toggle wraps long lines instead of scrolling each file
  sideways. Tabs show as four spaces. Code blocks in agent replies take the
  same colours. Prism (`prismjs`) only splits the text into tokens; each
  token becomes a span, never HTML.
- **Revert.** In Changes, each file has a Revert button and the header has
  Revert all. Each asks first and names the file or the count. The files go
  back to how they were before the thread changed them. A toast offers
  Undo for 10 seconds, and the room's timeline shows a line such as "You
  reverted a.go". Nothing goes to the agents.
- **Archive.** Hover a row, or right-click it, to archive the thread. A room
  whose agents work cannot be archived; the button says why. Deck archives
  it at once, the row goes, and a toast offers Undo for 5 seconds; Undo
  asks Deck to unarchive it. With an older Deck that cannot unarchive, the
  app waits those 5 seconds before it asks Deck to archive, and Undo
  cancels the wait. Archived rooms wait in an Archived fold at the bottom
  of their project, closed at first; hover a row there to unarchive it. A
  new message in an archived room brings it back too.
- **Images.** An image in a message shows as a thumbnail; click it to see
  it larger. With an older Deck, the image shows as its name.
- **Races.** `/race` (picked from the `/` menu, or `/race <task>` sent)
  opens the race builder over the composer: the task, then the entrants as
  chips, each an agent kind or a named agent with its model and effort,
  picked with the same agent picker as a lane's. Add agent starts on the
  last entrant, so the same agent on the same model again is one click;
  a chip edits its entrant and × takes it out. A race takes two to six,
  and mixes kinds freely: codex, claude and claude again on its model.
  Judge, on by default, has one more agent of the first entrant's kind
  rank the entries. Start runs exactly those entrants (`StartRace`, or
  `race.start` on a paired Deck); each joins the room as a lane. The Tasks
  tab's New race is the same builder (`RaceBuilder.tsx`, state in
  `race.ts`). A Deck from before `StartRace` says it cannot race.
- **Plans.** In Plan mode, an agent's numbered steps show as a card with
  Approve, Edit and Ask. Approve switches the thread to Ask (or back to
  Yolo when it was Yolo before Plan) and tells the agent to go ahead. Edit
  puts the steps in the composer; Ask addresses the agent there. Settings,
  Agents, "Approve plans automatically" approves each plan as it appears
  and says so on the card.
- **Message actions.** Hover a message to copy it. Your own messages offer
  Edit and resend: the text goes back to the composer, and Send replaces
  the message and runs the thread again from it. The last reply offers
  Retry (your message again, to the same agent) and Continue.
- **Line comments.** In the diff panel, hover a line and click `+`. The
  comment goes to the composer with the file, the line number and the line
  quoted, addressed to the agent that last changed the file. Comments
  collect in one draft; the diff header counts them and sends them.
- **Take-over.** Stop the agents, change the files yourself, and a line
  over the composer says how many files you changed since the stop.
  "Continue with my changes" tells the stopped agent to go on and lists
  those files.
- **Side chat.** Ask another agent about what the open thread's agents are
  doing, without writing into that thread. The side chat gets a digest of
  the thread and lives in its own hidden thread.
- **Sharing** (multiplayer). Share in the room header shares the room with
  a teammate as observer (reads it), participant (also writes in it) or
  editor (also answers its approvals). When someone follows the room, the
  button shows their initials. Rooms that teammates share with you are in
  the sidebar under "Shared with you", with the teammate and your role.
  One opens in the room view: read-only for an observer, with a composer
  for a participant or editor, and with Approve and Decline for an editor.
  The sidebar footer counts the teammates online; click it for the Team
  page: teammates and what their agents do, team chat, and contracts
  (propose, accept, decline). Beside the count, a dot shows the connection
  (its tooltip names it); click it for the connection settings. A sidebar
  wider than 260px also shows the word.
- **Git.** The strip under the composer shows the branch; switch or create
  one there. The header's git menu commits (all changes, with a message),
  pushes, pulls, and opens or merges a pull request (through `gh`).
- **Terminal** (Ctrl+J). Shells in the project folder, under the
  conversation until you move them. Each terminal is a pane: + adds one as
  a tab, a split adds one beside. They keep running while hidden. The
  shell is `$SHELL` on macOS and Linux. On Windows (10 version 1809 or
  later, through ConPTY) it is PowerShell 7, else Windows PowerShell, else
  the command prompt.
- **Layout.** The conversation, each terminal and each of the side panel's
  views are panes. Drag a pane by its tab (the conversation by the bar on
  its top edge) onto another pane: its edges split it there, its middle
  adds the pane as a tab, and the room's own edges run it along the whole
  side; a dashed zone shows where it goes, Escape cancels. Drag the gap
  between panes to resize them, or focus it and use the arrows;
  double-click it to share evenly. A pane's ⋯ menu splits it with a new
  terminal (Ctrl+Shift+\ right, Ctrl+Shift+- down), zooms it to fill the
  room (Ctrl+Shift+M) and closes it; Ctrl+Shift+[ and ] move between
  panes. The Layout button in the header has presets (Default, Terminal
  below, Terminal right, Focus, Review), shows or hides each pane, keeps a
  layout for this project only, and resets. The layout is kept in the
  window's localStorage; one that does not read back gives Default. Where
  the panes cannot all fit at their least width (a narrow window), the
  ones beside the conversation float over it, as the side panel did; Settings
  > Appearance > Layout can float the side panel at any width.
- **Ports and preview.** When a terminal or an agent's command prints where
  a dev server listens (`Local: http://localhost:5173/`, `listening on port
  3000`), the port shows as a chip, such as `:3000` with a green dot, in the
  room header and in the terminal tab that printed it. Main checks every 5
  seconds that something still listens there; when it stops, the chip goes.
  Click a chip to open the page in the Preview tab of the side panel; its
  arrow also has Open in browser and Copy URL. The palette has "Preview
  :3000" for each open port. The Preview tab has Back, Forward, Reload, Open
  in browser, an address bar (the host is fixed, the path is yours) and a
  width: Responsive, 390, 768 or 1280 (a width wider than the panel zooms
  the page out). A terminal that runs a dev server has a Stop button, which
  sends Ctrl+C. Ports show for a project on this computer only.
- **Usage.** Tokens and cost per day, agent and model, the plan's limits,
  a heat map of the last 20 weeks and when you work.
- **Settings** (the gear, or Ctrl+,): send key, Yolo confirmation, folding,
  time format, motion and the Yolo effect, color mode (deck, light, dark, or
  system), the art direction / look preset (Horizon default, Aurora, Dune,
  Nebula, Liquid Glass, Riso, Stitch), the theme (Apple, Tabletop, T3, Tokyo
  Night, Catppuccin Mocha, Nord, Rosé Pine, Dracula, Solarized Light, GitHub
  Light)
  and accent colour (or Graphite), the diff theme (Match app theme, GitHub Dark,
  GitHub Light, One Dark, Dracula, Tokyo Night, Catppuccin Mocha,
  Solarized or Monochrome, with a live preview), unified or split diffs and
  wrap, card or compact thread rows, grouping by project, the agent kinds,
  the connection and the shortcuts. Settings > Agents > Profiles lists the
  named agents of the global (`~/.config/deck/deck.json`) and the
  project's `deck.json`, and creates, edits and deletes them: a name, the
  kind it runs, a model and effort, a one-line role, standing
  instructions, a voice, the paths it keeps to and a colour. The fields
  say what is wrong as you leave them (a name with a space or a sigil,
  Deck's own words, a kind, a teammate's name, a taken name), and Deck
  checks again when it saves. A Deck from before profiles says so there.
- **Keys.** On a Mac, Cmd takes the place of Ctrl. Ctrl+K searches threads
  and commands. Ctrl+N starts a thread, Ctrl+O opens a folder, Ctrl+,
  opens Settings. Ctrl+B hides the sidebar, Ctrl+J the terminal.
  Ctrl+Shift+\ and Ctrl+Shift+- split the focused pane with a new
  terminal, Ctrl+Shift+M zooms it, Ctrl+Shift+[ and ] move between panes.
  Ctrl+Shift+Y turns Yolo mode on and off, so Ctrl+Y stays Redo in a text
  field. Ctrl+Alt+L goes to the next room that needs you, in any open
  project. Ctrl+1 to Ctrl+9 open the first nine rooms of the sidebar; hold
  Ctrl to see their numbers. Ctrl+= and Ctrl+- zoom, Ctrl+0 goes back to
  100%; the app keeps the zoom. Enter sends, or queues for a busy agent;
  Ctrl+Enter steers a busy agent. Shift+Enter adds a line. `↑` in an empty
  composer recalls what you sent.
- **Palette** (Ctrl+K). It searches the threads of every open project by
  title and by the branch their agents work on. From three letters on it
  also asks each Deck for the messages that hold the words, in every room
  that is not archived, loaded or not; a message hit shows the text around
  the match under the title, and opening it opens the room at that
  message. The messages of loaded rooms are searched too. Each result names its project, and opening one switches to that
  project. Every menu command is there with its key. Start with `>` to list
  commands alone.
- **Menus.** The menu bar holds every command and its key. Reload and the
  developer tools are there only in a development build. Right-click a
  text field, a selection, a link or an image for the usual actions; a link
  opens in the browser.
- **Window.** The app remembers the window's size, place and whether it
  was maximized, and opens it on a display that is still there.
- **Folders and links.** Drop a folder on the window to open it. So does
  `deck-desktop <folder>` (or `Deck <folder>`) on the command line. A
  `deck://open?path=<folder>` link asks first ("Open <folder> in Deck?"),
  since any web page can open such a link. A `deck://pair?…` link opens
  the pairing form with the invite filled in; click Pair to confirm. An
  installed app registers `deck://`; a development build does not.
- **Updates.** An installed app checks the GitHub releases of
  `dev-dami/deck-releases` 10 seconds after it starts and every 6 hours,
  and downloads a new version in the background. "Update ready · Restart"
  then shows in the sidebar footer; the update also installs when you
  quit. Help > Check for updates checks now. A development build does not
  update.
- **Logs.** The app writes `main.log`: what main does, each engine's
  stderr, errors in the window, and crashes. Help > Open logs folder, or
  Settings > Connection > About, opens its folder (`~/Library/Logs/Deck` on
  a Mac, `logs` in the app's data folder elsewhere). Settings > Connection >
  About also shows the app, engine, Electron and Chromium versions.
- **Fonts.** The window uses Geist Sans and Geist Mono, under the SIL Open
  Font License 1.1. The two variable woff2 files and the licence are copied
  from the `geist` npm package (1.7.2) into `src/renderer/fonts/`, and the
  build bundles them.

## Build, test and package

| Script | What it does |
|---|---|
| `npm run dev` | Vite dev server for the renderer |
| `npm run build` | Renderer into `dist/renderer`; main, preload, `deck.proto` and precompiled `dist/app/proto/deck.proto.json` (via `scripts/compile-proto.mjs`) into `dist/app` |
| `npm start` | Electron on the build |
| `npm test` | Unit tests (Vitest) |
| `npx vitest bench --run src/renderer/perf.bench.ts` | Renderer performance benchmarks (reducer, turn building, Markdown parsing, syntax highlighting) |
| `npm run e2e` | Build, then Playwright: the renderer in Chromium over both transports, and the whole app in Electron |
| `npm run shots` | Build, then capture documentation screenshots via Playwright (`SHOTS=<dir> npm run shots`) |
| `npm run smoke` | Build, then open the window, check that the app mounts, and quit |
| `npm run smoke:artifact` | Build main and run the Electron isolated artifact view smoke test (`test/artifact-electron.cjs`) |
| `npm run smoke:artifact:compiler` | Build main and run the Electron `esbuild-wasm` artifact compiler smoke test (`test/artifact-compiler.cjs`) |
| `npm run lint` | `tsc --noEmit` for the renderer and for main |
| `npm run build:deck` | The Deck engine from the repository root into `bin/deck` |
| `npm run dist` | Build the app and the engine, then package with electron-builder into `release/` |

CI runs the `desktop` job of `.github/workflows/ci.yml` on every push and
pull request: lint, unit tests, build, then the e2e tests and the smoke
test under xvfb on Ubuntu.

On a Linux machine without a display, run `xvfb-run -a npm run e2e` and
`xvfb-run -a npm run smoke`. As root in a container, Chromium needs
`--no-sandbox`; the Electron e2e tests add it for root only.

The tests use fakes in `test/`:

- `fake-server.ts` is a protocol v2 Deck: the pair route and the WebSocket
  over an in-memory project. It decodes every request with the shared
  guards, so a malformed call fails the test.
- `fake-grpc.ts` is a `deck serve --rpc`: the `deck.v1.Deck` service from
  the same `.proto`, on a Unix socket behind the token, over the same
  in-memory project.
- `fake-deck.cjs` stands in for the `deck` binary. It prints the fake gRPC
  server's handshake and lives until its stdin closes, as Deck does.

Each e2e test starts a fake, pairs with it or opens a folder through it,
and then plays the Deck's part from the test: a reply, an approval or a
notice (`test/e2e/harness.ts` gives the page the real main-process host).
To use a Chromium that is already installed, set `PLAYWRIGHT_BROWSERS_PATH`
to its folder.

`npm run dist` makes a dmg and zip on macOS, an AppImage and deb on Linux,
and an NSIS installer on Windows, for the machine it runs on. The engine
goes into `resources/bin`; build on each platform (or set `GOOS` and
`GOARCH` for `build:deck`) to package for it. `npx electron-builder --linux
dir` makes an unpacked app in `release/linux-unpacked`, which
`test/e2e/packaged.spec.ts` opens with a bare PATH to check that the app
starts its own engine.

## Architecture

```
renderer (React, sandboxed)                  main process (Node)                         Deck
  DeckClient ─┬─ Controller + RpcClient  ─IPC─  link.ts: one WebSocket, pinned  ══WS══  deck remote
              └─ RpcDeckClient           ─IPC─  decks.ts: gRPC client            ══gRPC══ deck serve --rpc
  shared reducer (AppState) → the UI             host.ts: the only surface, checks every argument
```

- **One state, two transports.** The UI renders the phone client's
  `AppState` and calls a small `DeckClient` interface
  (`src/renderer/client.ts`). Two classes implement it:
  - the phone client's `Controller`, unchanged, for protocol v2. Its socket
    is `BridgeSocket`, which main owns;
  - `RpcDeckClient` (`rpcClient.ts`) for a local Deck. It calls the
    `deck.v1` methods through main and maps each answer and event to the
    same entities (`rpcMap.ts`). Each mapped entity goes through the shared
    guard, so the state holds only what a v2 server could also send.
- **Main process** (`src/main/`): `host.ts` is the one surface the window
  calls. `decks.ts` starts `deck serve --rpc`, reads the handshake, dials
  the socket and keeps the process. When the process stops by itself, the
  window gets its last stderr lines and `restartFolder` starts it again
  under the same id. `pin.ts`, `pair.ts` and `link.ts` are
  the v2 side. `servers.ts` keeps pairings, `recent.ts` the recent folders.
  `menu.ts` and `contextMenu.ts` build the menus from plain templates;
  `windowState.ts` keeps `window.json`; `log.ts` writes the log and keeps
  the app alive after an error; `update.ts` runs electron-updater;
  `launch.ts` reads deck:// links and folder arguments. `preview.ts` probes
  ports and owns the Preview tab's view. `artifact.ts`, `artifactProtocol.ts`,
  `artifactHost.ts`, `artifactRuntime.ts`, `artifactWorker.ts` and
  `artifactBuild.ts` own the isolated Artifact `WebContentsView`, the offline
  `deck-artifact://` protocol handler and the `esbuild-wasm` compiler utility
  process. `browser.ts` is the agent browser
  (tabs, ops, approvals), `tabs.ts` its tab budget, `pageControl.ts` what an
  agent does to a page over the DevTools protocol and `outline.ts` the page
  as text. Menu commands, links, updates, artifact events and the preview's
  state reach the window as events, like the rpc stream.
- `src/preload/preload.ts` exposes `window.deck`: the host methods over IPC,
  the socket, rpc, menu, link, update and notification-click event streams,
  and the path of a
  folder dropped on the window. Nothing else.
- `src/shared/` holds the bridge types, the CSP and `effect.ts`, the
  helpers that run the app's async work. That work (starting the engine,
  gRPC calls, page ops, probes, pairing, the renderer's calls, retries and
  polls) is written with Effect behind the same Promise APIs
  (`docs/effect.md`).
- **The UI** is React with Tailwind CSS v4, rebuilt after T3 Code's
  components (`Sidebar`, `ChatHeader`, `MessagesTimeline`, `ChatComposer`,
  `DiffPanel`, the settings layout). `src/renderer/styles.css` holds the
  theme tokens and the Liquid Glass materials (`docs/design-glass.md`),
  `src/renderer/ui/kit/` the primitives (button, badge, menu, segmented)
  after T3's `components/ui`, and Phosphor draws the icons
  (`ui/icons.tsx`). Tailwind
  builds one stylesheet, so the CSP's `style-src 'self'` holds. xterm.js
  writes its rules into `<style>` elements, which the CSP blocks;
  `ui/Terminal.tsx` copies them into a constructed stylesheet instead. The
  window's own settings (`prefs.ts`) live in its localStorage.
- **The UI's files.** `ui/Shell.tsx` lays out one project's window and
  picks the page; `ui/useShell.ts` holds its navigation, keys, menu and
  palette commands, and `ui/useRoom.ts` the open room's state and send path
  (first message, steer, slash commands, Yolo). `ui/Room.tsx` draws the
  room (header, lanes, timeline, composer), `layout/` the room's panes
  (`tree.ts` the pure layout tree: split, dock, close, resize, presets and
  the check of a saved one; `store.ts` keeps it; `Workspace.tsx` draws the
  splits, stacks, dividers and drop zones; `useRoomLayout.ts` wires it to
  the window's toggles and keys), `ui/NewThread.tsx` the empty
  room, and `ui/Toasts.tsx` and `ui/EngineStopped.tsx` what their names
  say. The sidebar is `ui/Sidebar.tsx` with `ui/ThreadRow.tsx`,
  `ui/ProjectGroup.tsx` (groups, the project filter, shared rooms) and
  `ui/SidebarFooter.tsx`. `ui/kit/virtual.tsx` renders only the rows in
  view of a list longer than 40 rows (`VIRTUAL_AFTER = 40`, used by the
  timeline and the thread list).
- **App state.** `appState.ts` keeps each open project's UI state (open
  thread, panel, unread marks, drafts) outside the React tree, so a switch
  between projects keeps it; drafts also persist in localStorage
  (`drafts.ts`). Terminals belong to their project in a module store in
  `ui/Terminal.tsx`, so their shells run on while another project shows.
  Components read slices of the shared `AppState` (`select.ts`), so the
  tokens of a thread in the background do not render the sidebar or the
  open timeline.
- **Attention.** `appState.ts` computes each room's state once per
  project with the pure `roomStatus` (`attention.ts`), from the project's
  store and one poller for its board and agents (`crewState.ts`, every 3
  seconds while an agent works, else every 10), and the sidebar, the inbox,
  the badge and the notifications all read that result.

### What the rpc transport adds, and what the app uses

- **Every session's events.** The v2 hub sends message events only for
  the focused session. The rpc stream sends all of them, so a thread in the
  background fills in live and is marked unread as soon as an agent writes
  in it. Opening it needs no refetch.
- **Resume by (epoch, seq).** When the stream ends, the client subscribes
  again from its last event. A `Ready` with `resync` makes it refetch.
- **Yolo** is allowed, and a session made with `CreateSession` starts in
  it: the caller is the person at this machine. A phone's sessions keep the
  engine's default.
- **No caps.** Text and diffs are not cut; images travel as bytes.
- **Error messages.** A refused call carries Deck's own message; the app
  shows it in a toast.
- **Room events.** `Notice.via` marks the engine's overlap notes,
  `lease_changed` reports each lease an agent takes or ends, and each
  `Session` carries `attention` (approval, question, error or blocked), its
  isolated `branch` and `archived`. `rpcMap.ts` keeps them by session id in
  `roomMeta.ts`, beside the shared state.
- **Isolation.** `createSession(title, true)` and `isolateSession` put a
  thread on a worktree and branch of its own. `applyIsolated` writes its
  changes into the shared tree, `undoApply` takes the last apply back
  while its files are as the apply left them, and `unisolate` discards the
  worktree.
- **Revert.** `revertFiles` puts files back as they were before a message,
  and `undoRevert` undoes the latest revert.
- **Archive.** `archiveSession` stops a thread's agents and marks it
  archived, and `unarchiveSession` brings it back without starting them; a
  new message brings it back too. An empty thread can be archived. Against
  a Deck without `UnarchiveSession`, the app's Undo holds the archive back
  for 5 seconds (`archive.ts`).
- **Races.** `startRace` has its entrants (kinds mixed and repeated, each
  with a model and effort) do one brief, each on a worktree of its own,
  with an optional judge.
- **Files.** `listFiles` lists the thread's tree through the repository's
  ignore rules, fuzzy on a query, for the `#` picker.
- **Images.** `readImage` returns the bytes of a message's image part, up
  to 10 MB, by session, message and index; Deck finds them, so no path
  leaves the window. Main hands them over as a `Uint8Array`, and the
  timeline shows them through a `blob:` URL.
- **Search.** `searchMessages` finds words in the messages of every room of
  the project that is not archived, newest first, from Deck's message
  store, without loading the rooms.
- **Artifacts.** Five unary RPCs (`Artifacts`, `ArtifactRevisions`,
  `ArtifactRead`, `ArtifactAction`, `ReportArtifactBuild`) plus the
  `artifact_changed` event (`Event` field 30) back the Artifacts tab. Source
  reads are paged (`ArtifactRead`), conflicts return structured
  `ArtifactConflict` status details (`artifactConflict.ts`), and client build
  or runtime diagnostics are reported back to the engine via
  `ReportArtifactBuild`.
- **Capabilities.** `Info.capabilities` names the optional methods. Each
  call above does nothing against a Deck that lacks its method, so the app
  works with an older engine. `Info.clis` lists the agent CLIs Deck looks
  for and where it found them.

`AgentLine` is the same in both: `busy` only, no richer status.

### Shared code

The renderer imports the phone client's sources from `pkg/remote/web/src`
through the `@web` alias: `protocol.ts` (wire types and guards), `rpc.ts`,
`controller.ts`, `state.ts`, `markdown.ts`, `diff.ts`, `theme.ts` and a few
small helpers. They are not copied. `bun test` in `pkg/remote/web` checks
the guards against the fixtures in `pkg/remote/wire/testdata`. A protocol
change that breaks the desktop fails `npm run lint` here. `npm run build`
precompiles `proto/deck/v1/deck.proto` into `dist/app/proto/deck.proto.json`
via `scripts/compile-proto.mjs` (and copies `deck.proto` beside it); main
loads the precompiled JSON descriptor lazily with `protobufjs/light`, falling
back to parsing `deck.proto` with `@grpc/proto-loader` when the JSON
descriptor is absent.

## Security

For both transports:

- **No token in the window.** The renderer never sees a token: not the v2
  device token, not the rpc launch token. Main makes every connection and
  every call.
- **No Node in the window.** `contextIsolation`, `sandbox` and no
  `nodeIntegration`. The preload exposes a fixed list of methods. Main
  checks the type of each argument; an rpc call must name a known unary
  method of `deck.v1` and pass a plain object.
- **CSP.** The page loads from `app://deck` with `default-src 'none'`,
  `script-src 'self'`, `style-src 'self'` and `connect-src 'none'`: the
  window cannot open a network connection of its own. Main sends the policy
  as a header, and the built page carries it as a meta tag.
- **Safe rendering.** Agent text becomes a node tree (the shared
  `markdown.ts`), never HTML. A test bans `innerHTML` and its relatives in
  `src/`. Links open in the system browser, and only http(s) links are
  links. Syntax colour comes from Prism's token stream, drawn as React
  spans. Prism runs in manual mode, so it never scans or writes the page,
  and its grammars are bundled, so nothing loads at run time.
- **Locked window.** The window cannot navigate away or open a new window.
  Permission requests (camera, notifications and others) are denied. Main
  shows Deck's notifications itself (`notify.ts`), from a title, a body and
  a tag that `host.ts` checks.

Preview:

- **A view of its own.** The Preview tab's page is not part of the window.
  Main shows it in a separate `WebContentsView` with its own session (the
  `preview` partition, kept in memory only), `sandbox`, `contextIsolation`,
  no `nodeIntegration`, `webSecurity` and no preload. It has no bridge and
  no IPC: main accepts a host call only from the window's own page, and a
  test checks that a call from the view is refused. The page runs with its
  own headers; the window's CSP does not change.
- **Loopback only.** The view loads only `http://localhost:<port>` or
  `http://127.0.0.1:<port>`, for a port that main's own probe found open.
  Main checks each navigation, redirect and new window: another http(s)
  page opens in the system browser, and anything else is refused. The
  view's session denies every permission and cancels every download.
- **It ends with the room.** Closing the room or the project, a reload and
  quitting the app destroy the view and its page.

Artifacts:

- **Isolated offline view.** HTML, SVG and React artifacts render in a
  dedicated `WebContentsView` using an in-memory, locked session
  (`lockArtifactSession`), `sandbox`, `contextIsolation`, no `nodeIntegration`
  and no Deck preload/IPC. Content is served exclusively from memory via the
  custom `deck-artifact://` protocol with a strict CSP; network requests,
  permissions, downloads and external navigations are blocked.
- **Offline compilation.** React JSX/TSX artifacts are bundled inside an
  Electron `utilityProcess` (`artifactWorker.ts`) using `esbuild-wasm` with
  virtual in-memory files only—no host filesystem access, no npm install and
  no external imports beyond `react`, `react-dom`, `react-dom/client` and
  `react/jsx-runtime`.

The agent browser:

- **One Chromium, a tab for each agent.** A tab's page is a
  `WebContentsView` of the window, so every agent of every kind, in any
  number, shares the Chromium Electron already runs: an agent costs a tab,
  not a browser. A project's tabs share one persistent profile
  (`persist:deck-browser-<hash of the folder>`), so a login you made by Take
  control is there for the agents' tabs of that project and no other.
  Remote content has no preload, Node or app IPC; its session denies every
  permission and download.
- **Cheap with many agents.** A page nobody looks at is a hidden view of one
  pixel: Chromium slows its timers and animation and its audio is muted. It
  is shown, still one pixel and with the viewport set to a 1280x800 window,
  only while an agent works on it, because Chromium does not deliver input to
  a page that was hidden since it was made. At most 8 pages are alive: past
  that the least recently used idle page is discarded (its address, title and
  site approvals stay in the strip) and made again, at the same address, when
  its agent or you use it; a tab asleep has no refs, so the agent snapshots
  first. A page nobody touched for 5 minutes is discarded too. An agent keeps
  at most 6 tabs (opening another closes its least recently used one that is
  neither busy nor shown, or is refused when every one is) and a project 40.
  Snapshots and pictures take turns, two at once across all tabs. Which page
  goes is decided by an order of use that only counts up, never by clock ties. `scripts/browser-bench.cjs` measures
  it with `app.getAppMetrics()`.
- **How an agent sees a page.** `browser.snapshot` returns the accessibility
  tree as an outline: an element to a line, indented by the landmark, form
  or list it is in, and a ref (`[e12]`) on everything an agent can act on.
  The result names a `snapshot_version`; `click`, `type`, `select` and
  `scroll` to an element take the ref and the version.

      UNTRUSTED PAGE CONTENT: ...
      snapshot_version=2f1c...
      Sign in  https://example.com/login
      h1 "Welcome back"
      form "Sign in"
        textbox [e2] "Email" = (filled)
        textbox [e3] "Password" = (hidden)
        checkbox [e4] "Remember me" unchecked
        button [e5] "Sign in"
      link [e6] "Forgot password?" -> /reset

  A ref names the same element across snapshots of one document. The
  version is spent by a click, a key, a choice, a navigation or the page
  going away; typing and scrolling keep it. A spent or unknown handle fails
  with `stale_snapshot`. Text fields show only whether they are filled,
  never what is in them; passwords, card numbers and one-time codes can only
  be typed by you (Take control).
- **Safety.** Origin approvals use the existing approval cards, and every
  document request, redirects included, waits for them. Take control cancels
  pending work. The room's mode applies: in plan mode an agent can read
  pages but not click, type, press or choose. What an agent types is never
  logged: its row in the thread shows the call without the text.
- **The channel.** The engine and the browser are different processes. Main
  registers as the Deck's browser controller with a capability only it holds
  (printed once on the handshake line), receives requests on a private,
  non-replayed event stream, and answers each with `BrowserResult`. Requests
  carry the controller's generation and a deadline and can be cancelled; a
  stale controller's answer is refused. Only a Deck this app started on this
  computer has the channel; a paired Deck has none.

Open a folder (rpc):

- Deck listens on a Unix socket that only this user can open (mode 0600 in
  a 0700 folder). There is no TCP port.
- The token is made for one launch, printed once on the stdout pipe that
  only the app reads, kept in main's memory and never stored. Main sends it
  as `authorization: Bearer <token>` on each call.
- Deck lives as long as the app holds its stdin. Closing the folder or
  quitting the app closes stdin, and Deck stops.

Pair with a Deck (v2):

- **Token handling.** The renderer's `hello` carries a placeholder, and
  main writes the real token in. After the hello, main sends only `req`
  frames from the window. When Deck closes with 4401 `token_invalid` or
  4403 (revoked), main forgets the token.
- **Token storage.** Main seals each token with Electron `safeStorage` and
  writes `servers.json` (mode 0600) in the app's data folder. When the
  system has no keychain (`basic_text` on Linux), main writes no token to
  disk. The pairing then lasts until the app quits, and the connect screen
  marks it "until the app quits".
- **Certificate pinning.** A `--lan` Deck uses a self-signed certificate.
  Main opens the TLS connection itself, compares the SHA-256 fingerprint of
  the certificate with the pin from the invite (or the one you typed), and
  only then sends a byte: the pair code or the WebSocket upgrade. A wrong
  certificate stops the connection. Plain HTTP is allowed to loopback only.
  `session.setCertificateVerifyProc` also accepts only a pinned certificate,
  for the case that Chromium ever connects.
