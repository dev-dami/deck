package session

import (
	"fmt"
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"testing"
	"time"

	"github.com/dev-dami/deck/internal/deck/agent"
	"github.com/dev-dami/deck/internal/deck/store"
)

func TestResumeFastScanEquivalence(t *testing.T) {
	dir := t.TempDir()
	m, st, _, _ := windowed(t, dir, 64<<10)
	at := time.Date(2026, 2, 3, 4, 5, 6, 0, time.UTC)
	out := strings.Repeat("tool output line\n", 120)

	var es []store.Entry
	for i := range 250 {
		es = append(es,
			store.Entry{Type: store.EntryUser, ID: fmt.Sprintf("u%d", i), Speaker: "tester", To: []string{"claude"},
				Event: agent.Event{Kind: agent.KindUserText, Text: fmt.Sprintf("prompt %d", i), Time: at.Add(time.Duration(i) * time.Second)}},
			store.Entry{ID: fmt.Sprintf("c%d", i), Event: agent.Event{AgentID: "claude", Kind: agent.KindToolCall, Time: at,
				Tool: &agent.Tool{ID: "t", Name: "Bash", Title: "go test"}}},
			store.Entry{ID: fmt.Sprintf("r%d", i), Event: agent.Event{AgentID: "claude", Kind: agent.KindToolResult, Time: at,
				Tool: &agent.Tool{ID: "t", Name: "Bash", Title: "go test", Output: out}}},
			store.Entry{ID: fmt.Sprintf("a%d", i), Event: agent.Event{AgentID: "claude", Kind: agent.KindAssistantText, Time: at,
				Text: fmt.Sprintf("reply %d", i)}},
			store.Entry{ID: fmt.Sprintf("d%d", i), Event: agent.Event{AgentID: "claude", Kind: agent.KindTurnDone, Time: at}},
		)
	}
	// Mix in special entry kinds across the pre-window and window regions:
	// edit, snap (including sub-snap), revert, unrevert, relay, cancel, steer, legacy user_text.
	es = append(es,
		store.Entry{Type: store.EntryEdit, ID: "ed1", Ref: "u2", Old: "prompt 2", To: []string{"claude"},
			Event: agent.Event{Text: "prompt 2 edited", Time: at}},
		store.Entry{Type: store.EntrySnap, ID: "sn1", Ref: "u3", Snap: "git-tree-1"},
		store.Entry{Type: store.EntrySnap, ID: "sn2", Ref: "u4", Snap: "blake3:snap-9"},
		store.Entry{Type: store.EntryRevert, ID: "rv1", Ref: "u3", Snap: "pre-rev", Files: []string{"a.go"}},
		store.Entry{Type: store.EntryUnrevert, ID: "urv1", Ref: "rv1", Snap: "post-rev", Files: []string{"a.go"}},
		store.Entry{Type: store.EntryRevert, ID: "rv2", Ref: "u4", Snap: "active-rev", Files: []string{"b.go"}},
		store.Entry{Type: store.EntryRelay, ID: "rel1", Speaker: "claude", To: []string{"claude"}, Via: "tool", TaskID: "t7",
			Event: agent.Event{Text: "handover", Time: at}},
		store.Entry{Type: store.EntryCancel, ID: "can1", Ref: "u5", To: []string{"claude"}},
		store.Entry{Type: store.EntryUser, ID: "st1", Speaker: "tester", To: []string{"claude"}, Steer: true, Ref: "u6",
			Event: agent.Event{Kind: agent.KindUserText, Text: "steer u6", Time: at}},
	)
	th := store.Thread{
		Dir:     t.TempDir(),
		Mode:    "ask",
		Members: []store.Member{{ID: "claude", Kind: "claude", Name: "claude", SessionID: "sess", Cursor: len(es)}},
	}
	created, err := st.CreateWith(th, es)
	if err != nil {
		t.Fatal(err)
	}
	// Append a broken payload line (counts as an entry) and a torn trailing line (skipped, unsynced).
	logFile := filepath.Join(dir, created.ID+".jsonl")
	f, err := os.OpenFile(logFile, os.O_APPEND|os.O_WRONLY, 0o600)
	if err != nil {
		t.Fatal(err)
	}
	_, _ = f.WriteString(`{"AgentID":"claude","Kind":"tool_result","Tool":"not an object","id":"bp1"}` + "\n")
	_, _ = f.WriteString(`{"type":"user","id":"torn","Text":"unterminated`)
	_ = f.Close()

	if _, _, err := m.Resume(created.ID); err != nil {
		t.Fatalf("Resume: %v", err)
	}
	got := m.thread(created.ID)
	got.mu.Lock()
	defer got.mu.Unlock()

	// Reference: build expected state by loading every entry via LoadEntries.
	stored, _, err := st.LoadEntries(created.ID)
	if err != nil {
		t.Fatal(err)
	}
	wantIdx := newIndex()
	wantSkip := map[skipKey]skipKind{}
	wantLast := ""
	cfg := m.config()
	for i := range stored {
		e := stored[i]
		canonical(&e, cfg.UserName)
		if e.Type == store.EntryEvent && e.Kind == agent.KindAssistantText && !e.Delta && e.AgentID != "" {
			wantLast = e.AgentID
		}
		wantIdx.add(i, e)
		switch {
		case e.Type == store.EntryCancel:
			if idx, ok := wantIdx.at[e.Ref]; ok {
				for _, to := range e.To {
					wantSkip[skipKey{idx, to}] = skipCancelled
				}
			}
		case e.Type == store.EntryUser && e.Steer && e.Old == "":
			if idx, ok := wantIdx.at[e.Ref]; ok {
				if h, isMsg := wantIdx.head(idx); isMsg && h.typ == store.EntryUser {
					for _, to := range e.To {
						wantSkip[skipKey{idx, to}] = skipSteered
					}
				}
			}
		}
	}

	if got.size() != len(stored) {
		t.Fatalf("size = %d, want %d", got.size(), len(stored))
	}
	if got.disk.synced {
		t.Fatal("torn final line should leave disk.synced = false")
	}
	if got.lastSpeaker != wantLast {
		t.Fatalf("lastSpeaker = %q, want %q", got.lastSpeaker, wantLast)
	}
	if !reflect.DeepEqual(got.index.at, wantIdx.at) {
		t.Fatalf("index.at mismatch: got %d entries, want %d", len(got.index.at), len(wantIdx.at))
	}
	if !reflect.DeepEqual(got.index.edited, wantIdx.edited) {
		t.Fatalf("index.edited = %+v, want %+v", got.index.edited, wantIdx.edited)
	}
	if !reflect.DeepEqual(got.index.snaps, wantIdx.snaps) {
		t.Fatalf("index.snaps = %+v, want %+v", got.index.snaps, wantIdx.snaps)
	}
	if got.index.firstText != wantIdx.firstText || got.index.subSnap != wantIdx.subSnap || got.index.revert != wantIdx.revert {
		t.Fatalf("index scalars: (%q,%q,%q) vs (%q,%q,%q)",
			got.index.firstText, got.index.subSnap, got.index.revert,
			wantIdx.firstText, wantIdx.subSnap, wantIdx.revert)
	}
	if !reflect.DeepEqual(got.index.heads, wantIdx.heads) {
		t.Fatalf("index.heads mismatch: got %d, want %d", len(got.index.heads), len(wantIdx.heads))
	}
	if !reflect.DeepEqual(got.skip, wantSkip) {
		t.Fatalf("skip = %+v, want %+v", got.skip, wantSkip)
	}
	if got.base == 0 || len(got.log) < logKeep {
		t.Fatalf("window not trimmed properly: base=%d len=%d", got.base, len(got.log))
	}
	// Verify every entry in memory has its full payload intact.
	for j, e := range got.log {
		wantE := stored[got.base+j]
		canonical(&wantE, cfg.UserName)
		if e.ID != wantE.ID || e.Text != wantE.Text || (e.Tool == nil) != (wantE.Tool == nil) ||
			(e.Tool != nil && e.Tool.Output != wantE.Tool.Output) {
			t.Fatalf("window entry %d mismatch: got %+v, want %+v", got.base+j, e, wantE)
		}
	}
}

func TestResumeWarmCacheEquivalence(t *testing.T) {
	dir := t.TempDir()
	workDir := t.TempDir()
	m1, st, _, _ := windowed(t, dir, 256<<10)
	tid := longLog(t, st, workDir, 400) // ~2.1 MB, > logCacheMinBytes

	// First resume: cold scan, writes .idx.
	if _, _, err := m1.Resume(tid); err != nil {
		t.Fatalf("cold Resume: %v", err)
	}
	idxPath := filepath.Join(dir, tid+".idx")
	if _, err := os.Stat(idxPath); err != nil {
		t.Fatalf("expected .idx after cold Resume: %v", err)
	}
	th1 := m1.thread(tid)
	th1.mu.Lock()
	coldIdx := th1.index
	coldMarks := append([]mark(nil), th1.disk.marks...)
	coldLast := th1.lastSpeaker
	coldN := th1.size()
	coldAll := allLog(th1)
	th1.mu.Unlock()

	// Second resume in a fresh Manager: warm .idx hit.
	m2, _, _, _ := windowed(t, dir, 256<<10)
	if _, _, err := m2.Resume(tid); err != nil {
		t.Fatalf("warm Resume: %v", err)
	}
	th2 := m2.thread(tid)
	th2.mu.Lock()
	if th2.size() != coldN || !th2.disk.synced || th2.lastSpeaker != coldLast {
		t.Fatalf("warm mismatch: size=%d/%d synced=%v last=%q/%q", th2.size(), coldN, th2.disk.synced, th2.lastSpeaker, coldLast)
	}
	if !reflect.DeepEqual(th2.index, coldIdx) {
		t.Fatalf("warm index mismatch")
	}
	if !reflect.DeepEqual(th2.disk.marks, coldMarks) {
		t.Fatalf("warm marks mismatch")
	}
	if len(th2.log) < logKeep || th2.base == 0 {
		t.Fatalf("warm window bad: base=%d len=%d", th2.base, len(th2.log))
	}
	cost := th2.disk.end - th2.disk.baseOff + entryCost*int64(th2.disk.n-th2.base)
	if cost > m2.window {
		t.Fatalf("warm window cost %d > %d", cost, m2.window)
	}
	// Every entry in warm t.log must have full payload.
	for j, e := range th2.log {
		want := coldAll[th2.base+j]
		if e.ID != want.ID || e.Text != want.Text || (e.Tool == nil) != (want.Tool == nil) ||
			(e.Tool != nil && e.Tool.Output != want.Tool.Output) {
			t.Fatalf("warm t.log[%d] mismatch", j)
		}
	}
	th2.mu.Unlock()

	// Append a new turn to the log (prefix hit + incremental scan).
	extra := []store.Entry{
		{Type: store.EntryUser, ID: "u_extra", Speaker: "tester", To: []string{"claude"},
			Event: agent.Event{Kind: agent.KindUserText, Text: "extra message"}},
		{ID: "a_extra", Event: agent.Event{AgentID: "claude", Kind: agent.KindAssistantText, Text: "extra reply"}},
	}
	if err := st.AppendEntries(tid, extra); err != nil {
		t.Fatal(err)
	}
	m3, _, _, _ := windowed(t, dir, 256<<10)
	if _, _, err := m3.Resume(tid); err != nil {
		t.Fatalf("incremental Resume: %v", err)
	}
	th3 := m3.thread(tid)
	th3.mu.Lock()
	if th3.size() != coldN+2 || !th3.disk.synced || th3.index.at["u_extra"] != coldN {
		t.Fatalf("incremental Resume bad: size=%d synced=%v u_extra=%d", th3.size(), th3.disk.synced, th3.index.at["u_extra"])
	}
	if len(th3.log) < logKeep {
		t.Fatalf("incremental Resume kept only %d entries", len(th3.log))
	}
	wantMk := pickWindowMark(th3.disk.marks, th3.size(), th3.disk.end, m3.window)
	if th3.base != wantMk.idx {
		t.Fatalf("incremental Resume base=%d, want window mark %d", th3.base, wantMk.idx)
	}
	if last := th3.log[len(th3.log)-1]; last.ID != "a_extra" || last.Text != "extra reply" {
		t.Fatalf("incremental last entry = %+v", last)
	}
	th3.mu.Unlock()

	// Append a torn trailing line after .idx: must mark synced=false!
	if err := appendRaw(dir, tid, `{"type":"user","id":"torn","Text":"broken`); err != nil {
		t.Fatal(err)
	}
	m4, _, _, _ := windowed(t, dir, 256<<10)
	if _, _, err := m4.Resume(tid); err != nil {
		t.Fatalf("torn-after-idx Resume: %v", err)
	}
	th4 := m4.thread(tid)
	th4.mu.Lock()
	if th4.disk.synced || th4.size() != coldN+2 {
		t.Fatalf("torn-after-idx: synced=%v size=%d want false, %d", th4.disk.synced, th4.size(), coldN+2)
	}
	th4.mu.Unlock()
}

func TestForkDiskAndFreshResumeParity(t *testing.T) {
	dir := t.TempDir()
	workDir := t.TempDir()
	m, st, _, _ := windowed(t, dir, 64<<10)
	tid := longLog(t, st, workDir, 250)
	// Add edit, snap, revert, cancel, steer entries before resuming.
	extra := []store.Entry{
		{Type: store.EntryEdit, ID: "ed1", Ref: "u1", Old: "message 1", To: []string{"claude"},
			Event: agent.Event{Text: "message 1 edited"}},
		{Type: store.EntrySnap, ID: "sn1", Ref: "u2", Snap: "blake3:snap-1"},
		{Type: store.EntryCancel, ID: "cn1", Ref: "u3", To: []string{"claude"}},
	}
	if err := st.AppendEntries(tid, extra); err != nil {
		t.Fatal(err)
	}
	if _, _, err := m.Resume(tid); err != nil {
		t.Fatalf("Resume parent: %v", err)
	}
	m.Flush()
	pt := m.thread(tid)
	pt.mu.Lock()
	parentN := pt.size()
	pt.mu.Unlock()

	// 1. Full fork (entryID == "") — exercises fast CopyLog + in-memory seed clone with remap!
	info, hist, text, err := m.Fork(tid, "")
	if err != nil {
		t.Fatalf("Fork full: %v", err)
	}
	if text != "" || len(info.Members) != 1 || info.Members[0].ID == "claude" {
		t.Fatalf("full fork info=%+v text=%q (want remapped member id)", info, text)
	}
	remappedID := info.Members[0].ID

	// Verify live forked thread state and remapping.
	ft := m.thread(info.ID)
	ft.mu.Lock()
	liveN := ft.size()
	liveLast := ft.lastSpeaker
	liveHeads := append([]head(nil), ft.index.heads...)
	liveEdited := ft.index.edited["u1"]
	liveSnap := ft.index.snaps["u2"]
	liveSkip := ft.skip[skipKey{idx: ft.index.at["u3"], agent: remappedID}]
	liveLog := allLog(ft)
	ft.mu.Unlock()

	if liveN < parentN || liveLast != remappedID || liveEdited != "message 1 edited" ||
		liveSnap != "blake3:snap-1" || liveSkip != skipCancelled {
		t.Fatalf("live fork state bad: n=%d (parent=%d) last=%q edited=%q snap=%q skip=%v", liveN, parentN, liveLast, liveEdited, liveSnap, liveSkip)
	}
	if len(liveHeads) != 251 || liveHeads[0].to[0] != remappedID {
		t.Fatalf("live fork heads not remapped: len=%d head[0]=%+v", len(liveHeads), liveHeads[0])
	}
	// Verify parent's heads were NOT mutated by fork's remap!
	pt.mu.Lock()
	if pt.index.heads[0].to[0] != "claude" || pt.log[0].AgentID == remappedID {
		pt.mu.Unlock()
		t.Fatal("fork mutated parent's slices/IDs")
	}
	pt.mu.Unlock()

	var histUsers int
	for msg := range hist.All() {
		if em, ok := msg.(EventMsg); ok && em.FromUser() {
			histUsers++
		}
	}
	if histUsers != 250 {
		t.Fatalf("fork history users = %d, want 250", histUsers)
	}

	// 2. Middle fork (entryID == "u180") — exercises raw CopyLog up to cut offset.
	midInfo, _, midText, err := m.Fork(tid, "u180")
	if err != nil {
		t.Fatalf("Fork middle: %v", err)
	}
	if midText != "message 180" {
		t.Fatalf("midText = %q, want message 180", midText)
	}
	midStored, _, err := st.LoadEntries(midInfo.ID)
	if err != nil || len(midStored) != 180*5 {
		t.Fatalf("middle fork stored %d entries, want %d, err=%v", len(midStored), 180*5, err)
	}

	// 3. Fork-of-a-fork (source has non-empty remap) — must still work cleanly.
	fofInfo, _, _, err := m.Fork(info.ID, "")
	if err != nil {
		t.Fatalf("Fork-of-fork: %v", err)
	}
	fofStored, _, err := st.LoadEntries(fofInfo.ID)
	if err != nil || len(fofStored) < parentN {
		t.Fatalf("fork-of-fork stored %d entries (want >= %d), err=%v", len(fofStored), parentN, err)
	}

	// 4. Fresh Manager.Resume of the full fork purely from disk must match 100%!
	m.Flush()
	mFresh, _, _, _ := windowed(t, dir, 64<<10)
	if _, _, err := mFresh.Resume(info.ID); err != nil {
		t.Fatalf("fresh Resume of fork from disk: %v", err)
	}
	freshT := mFresh.thread(info.ID)
	freshT.mu.Lock()
	defer freshT.mu.Unlock()
	if freshT.size() < liveN {
		t.Fatalf("fresh disk resume size=%d, live fork size=%d", freshT.size(), liveN)
	}
	if freshT.index.edited["u1"] != liveEdited || freshT.index.snaps["u2"] != liveSnap || freshT.index.subSnap != "blake3:snap-1" {
		t.Fatalf("fresh disk resume index mismatch: edited=%+v snaps=%+v sub=%q", freshT.index.edited, freshT.index.snaps, freshT.index.subSnap)
	}
	freshLog := allLog(freshT)
	if len(freshLog) < len(liveLog) {
		t.Fatalf("fresh disk resume log len=%d, live=%d", len(freshLog), len(liveLog))
	}
	for i := range liveLog {
		if freshLog[i].ID != liveLog[i].ID || freshLog[i].Text != liveLog[i].Text ||
			(freshLog[i].Tool == nil) != (liveLog[i].Tool == nil) ||
			(freshLog[i].Tool != nil && freshLog[i].Tool.Output != liveLog[i].Tool.Output) {
			t.Fatalf("fresh disk resume entry %d mismatch", i)
		}
	}
}

func TestForkUnstoredNewThread(t *testing.T) {
	dir := t.TempDir()
	workDir := t.TempDir()
	m, st, _, _ := windowed(t, dir, 64<<10)

	tid, err := m.NewThread(workDir)
	if err != nil {
		t.Fatalf("NewThread: %v", err)
	}

	// Pause the async writer so AddMember's thread creation has not yet reached
	// the store when Fork runs (t.disk.synced==true, t.disk.n==0, copyBytes==0).
	entered := make(chan struct{})
	release := make(chan struct{})
	m.w.push(func() {
		close(entered)
		<-release
	})
	<-entered
	released := false
	releaseOnce := func() {
		if !released {
			released = true
			close(release)
		}
	}
	t.Cleanup(releaseOnce)

	if _, err := m.AddMember(tid, "claude", ""); err != nil {
		t.Fatalf("AddMember: %v", err)
	}
	info, _, text, err := m.Fork(tid, "")
	if err != nil {
		t.Fatalf("Fork unstored thread: %v", err)
	}
	if text != "" || len(info.Members) != 1 {
		t.Fatalf("fork info=%+v text=%q, want 1 member and empty text", info, text)
	}
	stored, _, err := st.LoadEntries(info.ID)
	if err != nil {
		t.Fatalf("LoadEntries forked thread: %v", err)
	}
	if len(stored) != 1 || stored[0].Type != store.EntryMember {
		t.Fatalf("forked entries = %+v, want 1 member entry", stored)
	}

	releaseOnce()
	m.Flush()
}
