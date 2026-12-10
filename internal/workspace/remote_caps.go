package workspace

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"maps"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"sync"

	"github.com/dev-dami/deck/internal/config"
	deckagent "github.com/dev-dami/deck/internal/deck/agent"
	deckconfig "github.com/dev-dami/deck/internal/deck/config"
	"github.com/dev-dami/deck/internal/deck/peer"
	decks "github.com/dev-dami/deck/internal/deck/session"
	"github.com/dev-dami/deck/internal/message"
	"github.com/dev-dami/deck/internal/pubsub"
	"github.com/dev-dami/deck/internal/session"
	"github.com/dev-dami/deck/internal/theme"
	"github.com/dev-dami/deck/internal/usage"
	"github.com/dev-dami/deck/pkg/rpc/deckv1"
)

// Permission modes as the remote control names them.
const (
	RemoteModePlan = "plan"
	RemoteModeAsk  = "ask"
	RemoteModeYolo = "yolo"
)

// DeckChangeKind says what a DeckChange is about.
type DeckChangeKind string

const (
	ChangeBusy      DeckChangeKind = "busy"
	ChangeQueue     DeckChangeKind = "queue"
	ChangeMode      DeckChangeKind = "mode"
	ChangeRoster    DeckChangeKind = "roster"
	ChangeNotice    DeckChangeKind = "notice"
	ChangeLease     DeckChangeKind = "lease"
	ChangeHighlight DeckChangeKind = "highlight"
	ChangeSummary   DeckChangeKind = "summary"
	ChangeArtifact  DeckChangeKind = "artifact"
	// ChangeQuestion: an agent asks the person (Question); ChangeQuestionGone:
	// it was answered (Answered), declined or withdrawn.
	ChangeQuestion     DeckChangeKind = "question"
	ChangeQuestionGone DeckChangeKind = "question_gone"
)

// DeckChange is a state change a second UI cannot read from the message
// store: the TUI learns of these through its program, the remote through
// SubscribeDeck. Every change names its session.
type DeckChange struct {
	Artifact  *deckv1.ArtifactSummary
	Highlight *deckv1.HighlightItem
	Summary   *deckv1.AgentSummary
	Kind      DeckChangeKind
	SessionID string
	Busy      bool
	Mode      string
	Text      string
	// Via is a notice's kind: "overlap" for an overlap note.
	Via   string
	Queue []decks.QueuedItem
	// Lease is the lease taken or ended (ChangeLease).
	Lease decks.LeasesChangedMsg
	// Question is the question asked or settled (ChangeQuestion,
	// ChangeQuestionGone), and Answered says it was answered.
	Question *PendingQuestion
	Answered bool
}

// Theme is the resolved palette and each agent kind's tone, for a
// client that draws with CSS or native UI.
type Theme struct {
	// Palette maps theme palette tokens (its JSON names) to "#rrggbb".
	Palette map[string]string
	Kinds   map[string]KindTone
}

// KindTone is one agent kind's colour and mark.
type KindTone struct {
	Tint string
	Mark string
}

// RemoteControl is what the phone remote control needs from the
// DeckWorkspace beyond [Workspace], [AgentPicker] and [Roster]
// (docs/remote-contract.md §5). Every method that names a session answers
// about that session alone: an item or message of another session is
// ErrNotFound.
type RemoteControl interface {
	// RemoteMode is the session's permission mode (plan, ask or yolo).
	RemoteMode(sessionID string) string
	// SetRemoteMode puts the session's thread in mode.
	SetRemoteMode(sessionID, mode string) error
	QueueItems(sessionID string) []decks.QueuedItem
	SteerQueued(sessionID, itemID string) error
	CancelQueued(sessionID, itemID string) error
	// InterruptAgent stops one member, named by its id or name.
	InterruptAgent(sessionID, agent string) error
	ContinueThread(sessionID string) error
	ChangedFiles(ctx context.Context, sessionID string) (decks.ChangeSet, error)
	// PostMessage is AgentRun that returns the id of the user row it made.
	PostMessage(ctx context.Context, sessionID, prompt string, attachments ...message.Attachment) (string, error)
	// EditableMessage reports whether EditMessage can change the row.
	EditableMessage(sessionID, messageID string) bool
	// EditMessage replaces the text of one of the user's earlier messages:
	// the agents it went to are told, and the row every UI shows is updated.
	EditMessage(ctx context.Context, sessionID, messageID, text string) error
	SubscribeDeck(ctx context.Context) <-chan pubsub.Event[DeckChange]
	Theme() Theme
}

// Errors RemoteControl reports.
var (
	// ErrNotFound is an id that is not in the session named.
	ErrNotFound = errors.New("not found")
	// ErrNotEditable is a message EditMessage cannot change: not the
	// user's, not in the session, or sent by a Deck that did not record it.
	ErrNotEditable = errors.New("this message can't be edited")
)

var _ RemoteControl = (*DeckWorkspace)(nil)

// changes returns the broker for DeckChange, made on first use so a
// DeckWorkspace built without NewDeckWorkspace still works.
func (w *DeckWorkspace) changes() *pubsub.Broker[DeckChange] {
	w.mu.Lock()
	defer w.mu.Unlock()
	if w.deckChanges == nil {
		w.deckChanges = pubsub.NewBroker[DeckChange]()
	}
	return w.deckChanges
}

func (w *DeckWorkspace) publish(c DeckChange) {
	if c.SessionID == "" {
		return
	}
	w.changes().Publish(pubsub.UpdatedEvent, c)
}

// SubscribeDeck implements [RemoteControl].
func (w *DeckWorkspace) SubscribeDeck(ctx context.Context) <-chan pubsub.Event[DeckChange] {
	return w.changes().Subscribe(ctx)
}

// RemoteMode implements [RemoteControl]: the thread's mode, or for a
// session with no thread yet the mode it was made to start in
// (CreateSessionIn), else the workspace's.
func (w *DeckWorkspace) RemoteMode(sessionID string) string {
	if th, ok := w.threadOf(sessionID); ok {
		return string(th.Mode)
	}
	if m, ok := w.startModeOf(sessionID); ok {
		return string(m)
	}
	// thread publishes the thread before it drops the start mode, so a
	// thread made between the two lookups above is there now.
	if th, ok := w.threadOf(sessionID); ok {
		return string(th.Mode)
	}
	return string(w.mode())
}

// ModeStarter is a workspace that makes a session whose thread starts in a
// given mode, not the workspace's: the desktop app's sessions start in yolo
// (pkg/rpc). The session reports that mode from its first event on.
type ModeStarter interface {
	CreateSessionIn(ctx context.Context, title, mode string) (session.Session, error)
}

// CreateSessionIn implements [ModeStarter]. Only the session it makes
// starts in mode: sessions made otherwise, a phone's among them, keep the
// workspace's mode.
func (w *DeckWorkspace) CreateSessionIn(ctx context.Context, title, mode string) (session.Session, error) {
	switch mode {
	case RemoteModePlan, RemoteModeAsk, RemoteModeYolo:
	default:
		return session.Session{}, fmt.Errorf("unknown mode %q", mode)
	}
	// Held while the session is made: its created event, read on another
	// goroutine, waits here for the mode.
	w.startMu.Lock()
	defer w.startMu.Unlock()
	s, err := w.AppWorkspace.CreateSession(ctx, title)
	if err != nil {
		return s, err
	}
	if w.startModes == nil {
		w.startModes = map[string]deckagent.Mode{}
	}
	w.startModes[s.ID] = deckagent.Mode(mode)
	return s, nil
}

// startModeOf is the mode CreateSessionIn gave a session that has no thread
// yet.
func (w *DeckWorkspace) startModeOf(sessionID string) (deckagent.Mode, bool) {
	w.startMu.Lock()
	defer w.startMu.Unlock()
	m, ok := w.startModes[sessionID]
	return m, ok
}

// SetRemoteMode implements [RemoteControl]. Modes are per thread, as the
// TUI's shift+tab is; the session's thread is made when it has none.
func (w *DeckWorkspace) SetRemoteMode(sessionID, mode string) error {
	switch mode {
	case RemoteModePlan, RemoteModeAsk, RemoteModeYolo:
	default:
		return fmt.Errorf("unknown mode %q", mode)
	}
	tid, err := w.thread(sessionID)
	if err != nil {
		return err
	}
	return w.mgr().SetMode(tid, deckagent.Mode(mode))
}

// QueueItems implements [RemoteControl].
func (w *DeckWorkspace) QueueItems(sessionID string) []decks.QueuedItem { return w.queue(sessionID) }

// queued reports whether itemID waits in the session's queue.
func (w *DeckWorkspace) queued(sessionID, itemID string) bool {
	for _, q := range w.queue(sessionID) {
		if q.ID == itemID {
			return true
		}
	}
	return false
}

// SteerQueued implements [RemoteControl].
func (w *DeckWorkspace) SteerQueued(sessionID, itemID string) error {
	if !w.queued(sessionID, itemID) {
		return ErrNotFound
	}
	return w.mgr().Steer(itemID)
}

// CancelQueued implements [RemoteControl].
func (w *DeckWorkspace) CancelQueued(sessionID, itemID string) error {
	if !w.queued(sessionID, itemID) {
		return ErrNotFound
	}
	return w.mgr().CancelQueued(itemID)
}

// InterruptAgent implements [RemoteControl].
func (w *DeckWorkspace) InterruptAgent(sessionID, agent string) error {
	th, ok := w.threadOf(sessionID)
	if !ok {
		return ErrNotFound
	}
	for _, a := range th.Members {
		if a.Name == agent || a.ID == agent {
			if err := w.mgr().Interrupt(a.ID); err != nil {
				return err
			}
			w.recordBehavior(sessionID, a.ID, usage.BehaviorInterrupt, "", 1)
			return nil
		}
	}
	return ErrNotFound
}

// ContinueThread implements [RemoteControl].
func (w *DeckWorkspace) ContinueThread(sessionID string) error {
	th, ok := w.threadOf(sessionID)
	if !ok {
		return ErrNotFound
	}
	return w.mgr().Continue(th.ID)
}

// ChangedFiles implements [RemoteControl]; a session with no thread has
// changed nothing.
func (w *DeckWorkspace) ChangedFiles(ctx context.Context, sessionID string) (decks.ChangeSet, error) {
	th, ok := w.threadOf(sessionID)
	if !ok {
		return decks.ChangeSet{}, nil
	}
	return w.mgr().Changes(ctx, th.ID, "")
}

// PostMessage implements [RemoteControl].
func (w *DeckWorkspace) PostMessage(ctx context.Context, sessionID, prompt string, attachments ...message.Attachment) (string, error) {
	return w.post(ctx, sessionID, prompt, attachments...)
}

// entryRef is which Deck log entry a user message row became, so the row
// can be edited.
type entryRef struct {
	SessionID string `json:"session_id"`
	EntryID   string `json:"entry_id"`
	// N orders the entries, so the oldest go first past maxEntries.
	N int64 `json:"n,omitempty"`
}

// maxEntries bounds the edit index: only recent prompts are worth
// editing from a phone, and the file is rewritten on every prompt.
const maxEntries = 2000

func (w *DeckWorkspace) entriesPath() string {
	if w.path == "" {
		return ""
	}
	return filepath.Join(filepath.Dir(w.path), "deck-entries.json")
}

// loadEntries reads the edit index once, at start.
func (w *DeckWorkspace) loadEntries() {
	path := w.entriesPath()
	if path == "" {
		return
	}
	data, err := os.ReadFile(path)
	if err != nil {
		return
	}
	var idx map[string]entryRef
	if json.Unmarshal(data, &idx) == nil {
		w.mu.Lock()
		for _, ref := range idx {
			w.entrySeq = max(w.entrySeq, ref.N)
		}
		w.entries = idx
		w.mu.Unlock()
	}
}

// saveEntries writes the edit index atomically, one save at a time so an
// older snapshot never lands last; the caller holds no lock.
func (w *DeckWorkspace) saveEntries() {
	path := w.entriesPath()
	if path == "" {
		return
	}
	w.saveMu.Lock()
	defer w.saveMu.Unlock()
	w.mu.Lock()
	data, err := json.Marshal(w.entries)
	w.mu.Unlock()
	if err != nil {
		return
	}
	if err := peer.WritePrivateFile(path, data); err != nil {
		slog.Warn("Could not save the message edit index", "error", err)
	}
}

// trimEntries drops the oldest entries past maxEntries; w.mu is held.
func (w *DeckWorkspace) trimEntries() {
	if len(w.entries) <= maxEntries {
		return
	}
	ns := make([]int64, 0, len(w.entries))
	for _, ref := range w.entries {
		ns = append(ns, ref.N)
	}
	slices.Sort(ns)
	cut := ns[len(ns)-maxEntries]
	for id, ref := range w.entries {
		if ref.N < cut {
			delete(w.entries, id)
		}
	}
}

// recordEntry remembers which Deck log entry a user message row became.
func (w *DeckWorkspace) recordEntry(sessionID, messageID, entryID string) {
	if messageID == "" || entryID == "" {
		return
	}
	w.mu.Lock()
	if w.entries == nil {
		w.entries = map[string]entryRef{}
	}
	w.entrySeq++
	w.entries[messageID] = entryRef{SessionID: sessionID, EntryID: entryID, N: w.entrySeq}
	w.trimEntries()
	w.mu.Unlock()
	w.saveEntries()
}

// entryOf returns the log entry of a user row in the session.
func (w *DeckWorkspace) entryOf(sessionID, messageID string) (string, bool) {
	w.mu.Lock()
	defer w.mu.Unlock()
	ref, ok := w.entries[messageID]
	if !ok || ref.SessionID != sessionID {
		return "", false
	}
	return ref.EntryID, true
}

// EditableMessage implements [RemoteControl].
func (w *DeckWorkspace) EditableMessage(sessionID, messageID string) bool {
	_, ok := w.entryOf(sessionID, messageID)
	return ok
}

// EditMessage implements [RemoteControl].
func (w *DeckWorkspace) EditMessage(ctx context.Context, sessionID, messageID, text string) error {
	text = strings.TrimSpace(text)
	if text == "" {
		return errors.New("a message can't be empty")
	}
	entry, ok := w.entryOf(sessionID, messageID)
	if !ok {
		return ErrNotEditable
	}
	row, err := w.app.Messages.Get(ctx, messageID)
	if err != nil || row.SessionID != sessionID || row.Role != message.User {
		return ErrNotEditable
	}
	tid, err := w.thread(sessionID)
	if err != nil {
		return err
	}
	if err := w.mgr().Edit(tid, entry, text); err != nil {
		return err
	}
	replaced := false
	for i, p := range row.Parts {
		if t, ok := p.(message.TextContent); ok && !t.Hidden && !replaced {
			t.Text = text
			row.Parts[i] = t
			replaced = true
		}
	}
	if !replaced {
		row.Parts = append([]message.ContentPart{message.TextContent{Text: text}}, row.Parts...)
	}
	return w.app.Messages.Update(ctx, row)
}

type trackedThemeFile struct {
	path    string
	modUnix int64
	size    int64
}

type themeCache struct {
	mu         sync.Mutex
	valid      bool
	name       string
	globalEnv  string
	themesDir  string
	dirExists  bool
	dirModUnix int64
	files      []trackedThemeFile
	theme      Theme
	version    uint64
}

// Theme implements [RemoteControl]: the configured theme's resolved
// palette and each agent kind's tone. Results are cached by configured name
// and custom theme directory/file metadata so repeated polls do not
// re-resolve or re-allocate the palette when unchanged.
func (w *DeckWorkspace) Theme() Theme {
	t, _ := w.cachedTheme()
	return t
}

// ThemeIfChanged returns the resolved theme and a monotonically increasing
// version when the theme differs from lastVersion, or (Theme{}, lastVersion,
// false) without allocating a palette when unchanged.
func (w *DeckWorkspace) ThemeIfChanged(lastVersion uint64) (Theme, uint64, bool) {
	t, ver := w.cachedTheme()
	if ver == lastVersion {
		return Theme{}, ver, false
	}
	return t, ver, true
}

func (w *DeckWorkspace) cachedTheme() (Theme, uint64) {
	name := ""
	if cfg := w.Config(); cfg != nil && cfg.Options != nil && cfg.Options.TUI != nil {
		name = cfg.Options.TUI.ActiveTheme
	}
	if name == "" {
		name = theme.DefaultThemeName()
	}

	c := &w.themeCache
	c.mu.Lock()
	defer c.mu.Unlock()

	globalEnv := os.Getenv("DECK_GLOBAL_CONFIG")
	if !c.valid || c.globalEnv != globalEnv {
		c.themesDir = filepath.Join(filepath.Dir(config.GlobalConfig()), "themes")
		c.globalEnv = globalEnv
		c.valid = false
	}

	var dirExists bool
	var dirModUnix int64
	if fi, err := os.Stat(c.themesDir); err == nil && fi.IsDir() {
		dirExists = true
		dirModUnix = fi.ModTime().UnixNano()
	}

	if c.valid &&
		c.name == name &&
		c.dirExists == dirExists &&
		c.dirModUnix == dirModUnix &&
		trackedThemeFilesUnchanged(c.files) {
		return c.theme, c.version
	}

	files := resolveThemeFiles(c.themesDir, name, dirExists)
	next := themeFor(name)
	if !c.valid || !themeEqual(c.theme, next) {
		c.theme = next
		c.version++
	}
	c.name = name
	c.dirExists = dirExists
	c.dirModUnix = dirModUnix
	c.files = files
	c.valid = true
	return c.theme, c.version
}

func trackedThemeFilesUnchanged(files []trackedThemeFile) bool {
	for _, f := range files {
		fi, err := os.Stat(f.path)
		if err != nil || fi.IsDir() {
			return false
		}
		if fi.ModTime().UnixNano() != f.modUnix || fi.Size() != f.size {
			return false
		}
	}
	return true
}

// resolveThemeFiles walks name and its "base" inheritance chain in themesDir
// (using strings.EqualFold lookup matching internal/theme) and returns metadata
// for every custom theme file involved so in-place edits to child or parent
// files invalidate the cache.
func resolveThemeFiles(themesDir, name string, dirExists bool) []trackedThemeFile {
	if !dirExists {
		return nil
	}

	var (
		entriesLoaded bool
		entries       []os.DirEntry
	)
	findFile := func(key string) (string, os.FileInfo, bool) {
		direct := filepath.Join(themesDir, key+".json")
		if fi, err := os.Stat(direct); err == nil && !fi.IsDir() {
			return direct, fi, true
		}
		if !entriesLoaded {
			entries, _ = os.ReadDir(themesDir)
			entriesLoaded = true
		}
		target := key + ".json"
		for _, entry := range entries {
			if !entry.IsDir() && strings.EqualFold(entry.Name(), target) {
				p := filepath.Join(themesDir, entry.Name())
				if fi, err := os.Stat(p); err == nil && !fi.IsDir() {
					return p, fi, true
				}
			}
		}
		return "", nil, false
	}

	normalize := func(n string) string {
		k := strings.ToLower(n)
		switch k {
		case "", "charmtone", "charmtone-panther":
			return theme.DefaultThemeName()
		default:
			return k
		}
	}

	var files []trackedThemeFile
	visited := map[string]bool{}
	seenPath := map[string]bool{}
	var walk func(n string)
	walk = func(n string) {
		key := normalize(n)
		if visited[key] {
			return
		}
		visited[key] = true

		p, fi, ok := findFile(key)
		if !ok {
			// If themeFor falls back to "deck", also track any custom deck.json.
			if key != theme.DefaultThemeName() {
				walk(theme.DefaultThemeName())
			}
			return
		}
		if !seenPath[p] {
			seenPath[p] = true
			files = append(files, trackedThemeFile{
				path:    p,
				modUnix: fi.ModTime().UnixNano(),
				size:    fi.Size(),
			})
		}

		data, err := os.ReadFile(p)
		if err != nil {
			walk(theme.DefaultThemeName())
			return
		}
		var hdr struct {
			Base string `json:"base"`
		}
		if err := json.Unmarshal(data, &hdr); err != nil {
			walk(theme.DefaultThemeName())
			return
		}
		base := hdr.Base
		if base == "" {
			base = theme.DefaultThemeName()
		}
		if strings.EqualFold(base, key) {
			return
		}
		walk(base)
	}

	walk(name)
	return files
}

func themeEqual(a, b Theme) bool {
	return maps.Equal(a.Palette, b.Palette) && maps.Equal(a.Kinds, b.Kinds)
}

// themeFor resolves a theme by name, falling back to Deck's own.
func themeFor(name string) Theme {
	if name == "" {
		name = theme.DefaultThemeName()
	}
	tf, err := theme.ExportResolvedPalette(name)
	if err != nil {
		tf, err = theme.ExportResolvedPalette("deck")
	}
	var palette map[string]string
	if err == nil {
		palette = paletteToMap(tf.Palette)
		// A theme file names a colour of Deck's palette by its name ("canvas",
		// "signal"); a client wants the "#rrggbb" it stands for.
		for token, v := range palette {
			if hex, ok := theme.ByName(v); ok {
				palette[token] = hex
			}
		}
	} else {
		palette = map[string]string{}
	}
	kinds := make(map[string]KindTone, len(deckconfig.Kinds))
	for _, kind := range deckconfig.Kinds {
		kinds[kind] = KindTone{Tint: theme.Hex(theme.Tint(kind)), Mark: theme.Mark(kind)}
	}
	return Theme{Palette: palette, Kinds: kinds}
}

// paletteToMap projects a resolved theme.Palette into its wire JSON token map
// without JSON marshal/unmarshal round-tripping.
func paletteToMap(p theme.Palette) map[string]string {
	m := make(map[string]string, 55)
	set := func(k, v string) {
		if v != "" {
			m[k] = v
		}
	}
	set("primary", p.Primary)
	set("secondary", p.Secondary)
	set("accent", p.Accent)
	set("keyword", p.Keyword)
	set("fg_base", p.FgBase)
	set("fg_subtle", p.FgSubtle)
	set("fg_more_subtle", p.FgMoreSubtle)
	set("fg_most_subtle", p.FgMostSubtle)
	set("bg_base", p.BgBase)
	set("bg_most_visible", p.BgMostVisible)
	set("bg_less_visible", p.BgLessVisible)
	set("bg_least_visible", p.BgLeastVisible)
	set("on_primary", p.OnPrimary)
	set("separator", p.Separator)
	set("destructive", p.Destructive)
	set("error", p.Error)
	set("warning", p.Warning)
	set("warning_subtle", p.WarningSubtle)
	set("attention", p.Attention)
	set("busy", p.Busy)
	set("info", p.Info)
	set("info_more_subtle", p.InfoMoreSubtle)
	set("info_most_subtle", p.InfoMostSubtle)
	set("success", p.Success)
	set("success_more_subtle", p.SuccessMoreSubtle)
	set("success_most_subtle", p.SuccessMostSubtle)
	set("diff_insert_fg", p.DiffInsertFg)
	set("diff_insert_code_bg", p.DiffInsertCodeBg)
	set("diff_insert_gutter_bg", p.DiffInsertGutterBg)
	set("diff_delete_fg", p.DiffDeleteFg)
	set("diff_delete_code_bg", p.DiffDeleteCodeBg)
	set("diff_delete_gutter_bg", p.DiffDeleteGutterBg)
	set("yolo", p.Yolo)
	set("plan", p.Plan)
	set("plan_more_subtle", p.PlanMoreSubtle)
	set("button", p.Button)
	set("button_subtle", p.ButtonSubtle)
	set("button_inactive", p.ButtonInactive)
	set("button_hovered", p.ButtonHovered)
	set("ansi_black", p.AnsiBlack)
	set("ansi_red", p.AnsiRed)
	set("ansi_green", p.AnsiGreen)
	set("ansi_yellow", p.AnsiYellow)
	set("ansi_blue", p.AnsiBlue)
	set("ansi_magenta", p.AnsiMagenta)
	set("ansi_cyan", p.AnsiCyan)
	set("ansi_white", p.AnsiWhite)
	set("ansi_bright_black", p.AnsiBrightBlack)
	set("ansi_bright_red", p.AnsiBrightRed)
	set("ansi_bright_green", p.AnsiBrightGreen)
	set("ansi_bright_yellow", p.AnsiBrightYellow)
	set("ansi_bright_blue", p.AnsiBrightBlue)
	set("ansi_bright_magenta", p.AnsiBrightMagenta)
	set("ansi_bright_cyan", p.AnsiBrightCyan)
	set("ansi_bright_white", p.AnsiBrightWhite)
	return m
}
