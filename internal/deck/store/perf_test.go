package store

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/dev-dami/deck/internal/deck/agent"
)

func TestEncodeEntryMatchesJSONMarshal(t *testing.T) {
	atUTC := time.Date(2026, 5, 6, 7, 8, 9, 123456000, time.UTC)
	loc := time.FixedZone("UTC+2", 2*3600)
	atZone := time.Date(2026, 5, 6, 7, 8, 9, 0, loc)

	cases := []struct {
		name string
		e    Entry
	}{
		{
			name: "plain assistant text with dropped raw",
			e: Entry{
				ID: "a1",
				Event: agent.Event{
					AgentID: "claude",
					Time:    atUTC,
					Kind:    agent.KindAssistantText,
					Text:    "hello \"world\"\n\t\r<script>&\u2028\u2029\\end",
					Raw:     json.RawMessage(`{"not":"valid`), // dropped by slim before sanitize
				},
			},
		},
		{
			name: "error keeps valid raw",
			e: Entry{
				ID: "e1",
				Event: agent.Event{
					AgentID: "claude",
					Time:    atZone,
					Kind:    agent.KindError,
					Text:    "boom",
					Raw:     json.RawMessage(`{"err":true}`),
				},
			},
		},
		{
			name: "error drops invalid raw",
			e: Entry{
				ID: "e2",
				Event: agent.Event{
					AgentID: "claude",
					Kind:    agent.KindError,
					Text:    "boom",
					Raw:     json.RawMessage(`{invalid`),
				},
			},
		},
		{
			name: "error drops literal null raw",
			e: Entry{
				ID: "e3",
				Event: agent.Event{
					AgentID: "claude",
					Kind:    agent.KindError,
					Text:    "boom",
					Raw:     json.RawMessage(`null`),
				},
			},
		},
		{
			name: "user with all scalar and slice fields",
			e: Entry{
				TurnID:      "claude:turn-1",
				Type:        EntryUser,
				Speaker:     "alice",
				To:          []string{"claude", "codex"},
				Via:         "mention",
				Held:        true,
				ID:          "u1",
				Images:      []string{"/tmp/a.png", "/tmp/b.png"},
				ImageLabels: []string{"img1", "img2"},
				Steer:       true,
				Ref:         "u0",
				Old:         "old text",
				Snap:        "abc123",
				Files:       []string{"a.go", "b.go"},
				TaskID:      "task-7",
				Event: agent.Event{
					AgentID:   "claude",
					Time:      atUTC,
					Kind:      agent.KindUserText,
					Text:      "check \x00\x1f invalid utf8 \xff\xfe ok",
					SessionID: "sess-1",
					Sub:       "sub-1",
					End:       agent.TurnDone,
				},
			},
		},
		{
			name: "tool call with valid input",
			e: Entry{
				ID: "c1",
				Event: agent.Event{
					AgentID: "claude",
					Time:    atUTC,
					Kind:    agent.KindToolCall,
					Tool: &agent.Tool{
						ID:     "t1",
						Name:   "Bash",
						Title:  "go test",
						Input:  json.RawMessage(`{"cmd":"go test"}`),
						Output: "ok\n",
						Status: agent.ToolOK,
					},
				},
			},
		},
		{
			name: "tool call with invalid input sanitized",
			e: Entry{
				ID: "c2",
				Event: agent.Event{
					AgentID: "claude",
					Kind:    agent.KindToolCall,
					Tool: &agent.Tool{
						ID:    "t2",
						Name:  "Bash",
						Input: json.RawMessage(`{bad`),
					},
				},
			},
		},
		{
			name: "empty entry",
			e:    Entry{},
		},
		{
			name: "turn done ended flag",
			e: Entry{
				ID:    "d1",
				Event: agent.Event{AgentID: "claude", Kind: agent.KindTurnDone},
			},
		},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			gotBuf, gotEnded, err := encodeEntry(nil, tc.e)
			if err != nil {
				t.Fatalf("encodeEntry: %v", err)
			}
			// Reference encoding using stdlib json.Marshal.
			ref := tc.e
			ref.Event = slim(sanitize(ref.Event))
			wantLine, err := json.Marshal(ref)
			if err != nil {
				t.Fatalf("json.Marshal: %v", err)
			}
			wantBuf := append(wantLine, '\n')
			if !bytes.Equal(gotBuf, wantBuf) {
				t.Fatalf("encodeEntry mismatch:\ngot:  %s\nwant: %s", gotBuf, wantBuf)
			}
			wantEnded := tc.e.Type == EntryEvent && (tc.e.Kind == agent.KindTurnDone || tc.e.Kind == agent.KindExited)
			if gotEnded != wantEnded {
				t.Fatalf("ended = %v, want %v", gotEnded, wantEnded)
			}
		})
	}
}

// TestEncodeEntryFieldGuard fails if fields are added to Entry or agent.Event
// without updating the fast encoder in store.go.
func TestEncodeEntryFieldGuard(t *testing.T) {
	if got := reflect.TypeFor[Entry]().NumField(); got != 17 {
		t.Fatalf("Entry has %d fields, update fast encoder and this guard", got)
	}
	if got := reflect.TypeFor[agent.Event]().NumField(); got != 15 {
		t.Fatalf("agent.Event has %d fields, update fast encoder and this guard", got)
	}
}

func TestStoreFDCacheEvictionAndCleanup(t *testing.T) {
	s, dir := newStore(t)
	s.delay = time.Hour // keep timer from flushing mid-test

	const nThreads = maxOpenLogs + 40
	ids := make([]string, nThreads)
	for i := range ids {
		th := mustCreate(t, s, Thread{Title: fmt.Sprintf("t%d", i)})
		ids[i] = th.ID
	}

	// Concurrent appends across more threads than maxOpenLogs.
	var wg sync.WaitGroup
	for i, id := range ids {
		wg.Add(1)
		go func(i int, id string) {
			defer wg.Done()
			for j := range 5 {
				e := Entry{ID: fmt.Sprintf("e%d-%d", i, j), Event: agent.Event{
					AgentID: "claude", Kind: agent.KindAssistantText, Text: strings.Repeat("a", 50),
				}}
				if err := s.AppendEntry(id, e); err != nil {
					t.Errorf("AppendEntry(%s): %v", id, err)
					return
				}
			}
		}(i, id)
	}
	wg.Wait()

	if open := s.openFDCount(); open > maxOpenLogs || open == 0 {
		t.Fatalf("openFDCount = %d, want in (0, %d]", open, maxOpenLogs)
	}

	// Verify every thread has all 5 entries intact.
	for i, id := range ids {
		got, _, err := s.LoadEntries(id)
		if err != nil || len(got) != 5 {
			t.Fatalf("thread %d (%s): loaded %d entries, err=%v", i, id, len(got), err)
		}
	}

	// External append without trailing newline must be detected and recovered.
	hotID := ids[0]
	if err := s.AppendEntry(hotID, Entry{ID: "warm", Event: agent.Event{Kind: agent.KindAssistantText, Text: "warm"}}); err != nil {
		t.Fatal(err)
	}
	logPath := filepath.Join(dir, hotID+".jsonl")
	f, err := os.OpenFile(logPath, os.O_APPEND|os.O_WRONLY, 0o600)
	if err != nil {
		t.Fatal(err)
	}
	_, _ = f.WriteString(`{"Kind":"assistant_text","Text":"ext_no_nl","id":"ext1"}`)
	_ = f.Close()
	fiBefore, _ := os.Stat(logPath)
	start, end, err := s.AppendEntriesAt(hotID, []Entry{{ID: "after_ext", Event: agent.Event{Kind: agent.KindAssistantText, Text: "after_ext"}}})
	if err != nil {
		t.Fatal(err)
	}
	if start != fiBefore.Size() || end <= start {
		t.Fatalf("after external append: start=%d end=%d, want start=%d", start, end, fiBefore.Size())
	}
	gotHot, _, err := s.LoadEntries(hotID)
	if err != nil {
		t.Fatal(err)
	}
	if len(gotHot) != 8 || gotHot[6].Text != "ext_no_nl" || gotHot[7].Text != "after_ext" {
		t.Fatalf("after external unterminated append: len=%d, tail=%+v", len(gotHot), gotHot[max(0, len(gotHot)-2):])
	}

	// External truncation must be detected and recovered.
	if err := os.Truncate(logPath, 0); err != nil {
		t.Fatal(err)
	}
	start, end, err = s.AppendEntriesAt(hotID, []Entry{{ID: "after_trunc", Event: agent.Event{Kind: agent.KindAssistantText, Text: "fresh"}}})
	if err != nil {
		t.Fatal(err)
	}
	if start != 0 || end <= 0 {
		t.Fatalf("after truncate: start=%d end=%d, want start=0", start, end)
	}
	gotHot, _, err = s.LoadEntries(hotID)
	if err != nil || len(gotHot) != 1 || gotHot[0].Text != "fresh" {
		t.Fatalf("after truncate load: %+v, err=%v", gotHot, err)
	}

	// Delete must close the cached FD before removing files.
	if err := s.Delete(hotID); err != nil {
		t.Fatalf("Delete(%s): %v", hotID, err)
	}
	if _, err := os.Stat(logPath); !os.IsNotExist(err) {
		t.Fatalf("log file still exists after Delete: %v", err)
	}

	// Flush must close all idle cached FDs (Windows-safe for Manager.Close -> Flush).
	if err := s.Flush(); err != nil {
		t.Fatalf("Flush: %v", err)
	}
	if open := s.openFDCount(); open != 0 {
		t.Fatalf("openFDCount after Flush = %d, want 0", open)
	}

	// Re-warm and then Close: must close all FDs and stay usable with 0 cached FDs afterwards.
	if err := s.AppendEntry(ids[1], Entry{ID: "preclose", Event: agent.Event{Kind: agent.KindAssistantText, Text: "ok"}}); err != nil {
		t.Fatal(err)
	}
	if s.openFDCount() == 0 {
		t.Fatalf("expected cached FD before Close")
	}
	if err := s.Close(); err != nil {
		t.Fatalf("Close: %v", err)
	}
	if open := s.openFDCount(); open != 0 {
		t.Fatalf("openFDCount after Close = %d, want 0", open)
	}
	// Store stays usable after Close without retaining open FDs.
	if err := s.AppendEntry(ids[1], Entry{ID: "postclose", Event: agent.Event{Kind: agent.KindAssistantText, Text: "still works"}}); err != nil {
		t.Fatalf("AppendEntry after Close: %v", err)
	}
	if open := s.openFDCount(); open != 0 {
		t.Fatalf("openFDCount after post-Close append = %d, want 0", open)
	}
}

func TestFastDecodeParityWithJSON(t *testing.T) {
	atUTC := time.Date(2026, 5, 6, 7, 8, 9, 123456789, time.UTC)
	atOff := time.Date(2026, 5, 6, 7, 8, 9, 500000000, time.FixedZone("", -5*3600))
	entries := []Entry{
		{Type: EntryUser, ID: "u1", Speaker: "alice", To: []string{"claude", "codex"},
			Event: agent.Event{Kind: agent.KindUserText, Text: "hello \"world\"\nline2\t\r\\/", Time: atUTC}},
		{Type: EntryUser, ID: "u2", Speaker: "alice", To: []string{"claude"}, Steer: true, Ref: "u1", Old: "before",
			Images: []string{"a.png"}, ImageLabels: []string{"shot"},
			Event: agent.Event{Kind: agent.KindUserText, Text: "steer now", Time: atOff}},
		{Type: EntryRelay, ID: "r1", Speaker: "claude", To: []string{"codex"}, Via: "tool", TaskID: "t9", Held: true,
			Event: agent.Event{Text: "check this", Time: atUTC}},
		{Type: EntryEdit, ID: "ed1", Ref: "u1", Old: "hello", To: []string{"claude"},
			Event: agent.Event{Text: "edited text", Time: atUTC}},
		{Type: EntryCancel, ID: "c1", Ref: "u2", To: []string{"codex"}},
		{Type: EntrySnap, ID: "s1", Ref: "u1", Snap: "sub:abc123"},
		{Type: EntryRevert, ID: "rv1", Ref: "u1", Snap: "tree1", Files: []string{"a.go", "b.go"}},
		{Type: EntryUnrevert, ID: "urv1", Ref: "rv1", Snap: "tree2", Files: []string{"a.go"}},
		{ID: "tc1", TurnID: "claude:1", Event: agent.Event{AgentID: "claude", Time: atUTC, Kind: agent.KindToolCall,
			Tool: &agent.Tool{ID: "t1", Name: "Bash", Title: "go test ./...", Status: agent.ToolRunning}}},
		{ID: "tr1", Event: agent.Event{AgentID: "claude", Time: atUTC, Kind: agent.KindToolResult,
			Tool: &agent.Tool{ID: "t1", Name: "Bash", Title: "go test ./...", Output: strings.Repeat("out\n", 100), Status: agent.ToolOK}}},
		{ID: "tr2", Event: agent.Event{AgentID: "claude", Time: atUTC, Kind: agent.KindToolCall,
			Tool: &agent.Tool{ID: "t2", Name: "Read", Input: json.RawMessage(`{"path":"a.go"}`)}}},
		{ID: "at1", Event: agent.Event{AgentID: "claude", Time: atUTC, Kind: agent.KindAssistantText, Text: "reply with unicode café 😀 and \u2028"}},
		{ID: "td1", Event: agent.Event{AgentID: "claude", Time: atUTC, Kind: agent.KindTurnDone, End: agent.TurnDone}},
		{ID: "ss1", Event: agent.Event{AgentID: "claude", Time: atUTC, Kind: agent.KindSessionStarted, SessionID: "sess-42"}},
		{ID: "err1", Event: agent.Event{AgentID: "claude", Time: atUTC, Kind: agent.KindError, Text: "oops", Raw: json.RawMessage(`{"code":500}`)}},
		{ID: "fc1", Event: agent.Event{AgentID: "claude", Time: atUTC, Kind: agent.KindFileChange,
			Diff: &agent.FileDiff{Path: "x.go", Added: 2}}},
		{ID: "us1", Event: agent.Event{AgentID: "claude", Time: atUTC, Kind: agent.KindUsage,
			Usage: &agent.Usage{InputTokens: 10, OutputTokens: 5}}},
		{ID: "tk1", Type: EntryTask, Speaker: "claude", Task: &TaskEvent{ID: "task-1", Title: "fix", To: TaskReady}},
	}

	rawLines := []string{
		// Legacy explicit nulls
		`{"AgentID":"claude","Time":"2026-01-01T00:00:00Z","Kind":"assistant_text","Text":"old","Delta":false,"Tool":null,"Diff":null,"Usage":null,"Limits":null,"SessionID":"","Raw":null}`,
		// Legacy user_text
		`{"AgentID":"claude","Time":"2026-01-01T00:00:00Z","Kind":"user_text","Text":"legacy prompt"}`,
		// Broken payload (valid JSON string in Tool field) -> falls back to entryHead
		`{"AgentID":"claude","Kind":"tool_result","Tool":"not an object","id":"bp1"}`,
		// Invalid JSON inside ignored payload -> must fail to decode!
		`{"AgentID":"claude","Kind":"tool_result","Tool":{broken},"id":"bad1"}`,
		// Torn line -> must fail to decode!
		`{"type":"user","id":"torn","Text":"half`,
		// Trailing garbage -> must fail to decode!
		`{"id":"x"} trailing`,
		// Surrogate pair escape
		`{"id":"sur","Kind":"assistant_text","Text":"hi \uD83D\uDE00 \u003c\u003e"}`,
		// Whitespace around tokens
		`  { "id" : "ws1" , "Kind" : "turn_done" , "AgentID" : "claude" }  `,
		// Unknown key
		`{"id":"unk1","Kind":"turn_done","extra_field":[1,2,{"a":true,"b":null,"c":-3.14e+2}]}`,
		// Empty object
		`{}`,
	}

	var allLines [][]byte
	for _, e := range entries {
		b, err := json.Marshal(e)
		if err != nil {
			t.Fatal(err)
		}
		allLines = append(allLines, b)
	}
	for _, s := range rawLines {
		allLines = append(allLines, []byte(s))
	}

	intern := make(map[string]string)
	for i, line := range allLines {
		trimmed := bytes.TrimSpace(line)
		for _, whole := range []bool{true, false} {
			got, gotOK := decodeEntryFast(trimmed, whole, intern)
			want, wantOK := decodeEntry(trimmed, whole)
			if gotOK != wantOK {
				t.Fatalf("line %d (whole=%v): ok=%v, want %v\nline: %s", i, whole, gotOK, wantOK, trimmed)
			}
			if !gotOK {
				continue
			}
			if !entriesEqual(got, want) {
				t.Fatalf("line %d (whole=%v) mismatch:\ngot:  %+v\nwant: %+v\nline: %s", i, whole, got, want, trimmed)
			}
		}

		// Index-only decode must match decodeEntryJSON(line, false) on all index-relevant fields.
		gotIdx, gotIdxOK := decodeEntryIndex(trimmed, intern)
		wantHead, wantHeadOK := decodeEntry(trimmed, false)
		if gotIdxOK != wantHeadOK {
			t.Fatalf("line %d (index): ok=%v, want %v\nline: %s", i, gotIdxOK, wantHeadOK, trimmed)
		}
		if gotIdxOK {
			if gotIdx.ID != wantHead.ID || gotIdx.Type != wantHead.Type || gotIdx.Kind != wantHead.Kind ||
				gotIdx.AgentID != wantHead.AgentID || gotIdx.Delta != wantHead.Delta ||
				gotIdx.Speaker != wantHead.Speaker || gotIdx.Via != wantHead.Via ||
				gotIdx.TaskID != wantHead.TaskID || gotIdx.Steer != wantHead.Steer ||
				gotIdx.Ref != wantHead.Ref || gotIdx.Old != wantHead.Old || gotIdx.Snap != wantHead.Snap ||
				!reflect.DeepEqual(gotIdx.To, wantHead.To) {
				t.Fatalf("line %d (index) field mismatch:\ngot:  %+v\nwant: %+v", i, gotIdx, wantHead)
			}
			needText := wantHead.Type == EntryUser || wantHead.Type == EntryEdit || (wantHead.Type == EntryEvent && wantHead.Kind == agent.KindUserText)
			if needText && gotIdx.Text != wantHead.Text {
				t.Fatalf("line %d (index) Text=%q, want %q", i, gotIdx.Text, wantHead.Text)
			}
			needTime := (wantHead.Type == EntryUser && !wantHead.Steer) || (wantHead.Type == EntryEvent && wantHead.Kind == agent.KindUserText)
			if needTime && !gotIdx.Time.Equal(wantHead.Time) {
				t.Fatalf("line %d (index) Time=%v, want %v", i, gotIdx.Time, wantHead.Time)
			}
		}
	}
}

func entriesEqual(a, b Entry) bool {
	if !a.Time.Equal(b.Time) {
		return false
	}
	a.Time = time.Time{}
	b.Time = time.Time{}
	return reflect.DeepEqual(a, b)
}

func TestLogCacheValidationAndInvalidation(t *testing.T) {
	s, dir := newStore(t)
	th := mustCreate(t, s, Thread{Title: "cache-test"})
	var es []Entry
	for i := range 20 {
		es = append(es, Entry{ID: fmt.Sprintf("e%d", i), Event: agent.Event{
			AgentID: "claude", Kind: agent.KindAssistantText, Text: strings.Repeat("x", 300),
		}})
	}
	_, end, err := s.AppendEntriesAt(th.ID, es)
	if err != nil {
		t.Fatal(err)
	}

	// Missing cache returns ok=false.
	if _, _, _, ok := s.ReadLogCache(th.ID); ok {
		t.Fatal("expected cache miss before WriteLogCache")
	}

	payload := []byte("opaque-index-payload-v1")
	if err := s.WriteLogCache(th.ID, end, payload); err != nil {
		t.Fatalf("WriteLogCache: %v", err)
	}

	// Exact hit.
	got, cov, fsz, ok := s.ReadLogCache(th.ID)
	if !ok || cov != end || fsz != end || !bytes.Equal(got, payload) {
		t.Fatalf("ReadLogCache hit = (%q, %d, %d, %v), want (%q, %d, %d, true)", got, cov, fsz, ok, payload, end, end)
	}

	// Append more lines: prefix still matches, fileSize > covered.
	_, end2, err := s.AppendEntriesAt(th.ID, []Entry{{ID: "e20", Event: agent.Event{Kind: agent.KindAssistantText, Text: "more"}}})
	if err != nil {
		t.Fatal(err)
	}
	got, cov, fsz, ok = s.ReadLogCache(th.ID)
	if !ok || cov != end || fsz != end2 || !bytes.Equal(got, payload) {
		t.Fatalf("ReadLogCache after append = (%q, %d, %d, %v), want covered=%d fileSize=%d ok=true", got, cov, fsz, ok, end, end2)
	}

	// Corrupt .idx payload: must be rejected.
	idxPath := filepath.Join(dir, th.ID+".idx")
	rawIdx, err := os.ReadFile(idxPath)
	if err != nil {
		t.Fatal(err)
	}
	rawIdx[len(rawIdx)-1] ^= 0xff
	if err := os.WriteFile(idxPath, rawIdx, 0o600); err != nil {
		t.Fatal(err)
	}
	if _, _, _, ok := s.ReadLogCache(th.ID); ok {
		t.Fatal("corrupt .idx was accepted")
	}

	// Rewrite valid cache, then modify the log prefix in place: must be rejected.
	if err := s.WriteLogCache(th.ID, end2, payload); err != nil {
		t.Fatal(err)
	}
	logPath := filepath.Join(dir, th.ID+".jsonl")
	rawLog, err := os.ReadFile(logPath)
	if err != nil {
		t.Fatal(err)
	}
	rawLog[0] = ' ' // mutate first byte
	if err := os.WriteFile(logPath, rawLog, 0o600); err != nil {
		t.Fatal(err)
	}
	if _, _, _, ok := s.ReadLogCache(th.ID); ok {
		t.Fatal("mutated log head was not detected")
	}

	// Truncate log below covered: must be rejected.
	if err := os.Truncate(logPath, 10); err != nil {
		t.Fatal(err)
	}
	if _, _, _, ok := s.ReadLogCache(th.ID); ok {
		t.Fatal("truncated log was not detected")
	}

	// Delete removes .idx too.
	if err := s.Delete(th.ID); err != nil {
		t.Fatal(err)
	}
	if _, err := os.Stat(idxPath); !os.IsNotExist(err) {
		t.Fatalf(".idx still exists after Delete: %v", err)
	}
}

func TestStoreCreateCopy(t *testing.T) {
	s, dir := newStore(t)
	src := mustCreate(t, s, Thread{Title: "src"})
	var es []Entry
	for i := range 20 {
		es = append(es, Entry{ID: fmt.Sprintf("e%d", i), Event: agent.Event{
			AgentID: "claude", Kind: agent.KindAssistantText, Text: fmt.Sprintf("msg %d", i),
		}})
	}
	_, end, err := s.AppendEntriesAt(src.ID, es)
	if err != nil {
		t.Fatal(err)
	}

	// Full copy + tail entries.
	tail := []Entry{{ID: "tail1", Event: agent.Event{AgentID: "claude", Kind: agent.KindAssistantText, Text: "tail"}}}
	dst, dstEnd, err := s.CreateCopy(Thread{Title: "dst"}, src.ID, end, tail)
	if err != nil {
		t.Fatalf("CreateCopy: %v", err)
	}
	if dstEnd <= end {
		t.Fatalf("dstEnd=%d, want > %d", dstEnd, end)
	}
	got, _, err := s.LoadEntries(dst.ID)
	if err != nil || len(got) != 21 || got[0].ID != "e0" || got[19].ID != "e19" || got[20].ID != "tail1" {
		t.Fatalf("CreateCopy loaded %d entries, err=%v", len(got), err)
	}

	// Unterminated source log + tail must insert newline separator cleanly.
	src2 := mustCreate(t, s, Thread{Title: "src2"})
	raw := `{"Kind":"assistant_text","Text":"no-nl","id":"x0"}`
	if err := os.WriteFile(filepath.Join(dir, src2.ID+".jsonl"), []byte(raw), 0o600); err != nil {
		t.Fatal(err)
	}
	dst2, _, err := s.CreateCopy(Thread{Title: "dst2"}, src2.ID, int64(len(raw)), tail)
	if err != nil {
		t.Fatalf("CreateCopy unterminated: %v", err)
	}
	got2, _, err := s.LoadEntries(dst2.ID)
	if err != nil || len(got2) != 2 || got2[0].ID != "x0" || got2[1].ID != "tail1" {
		t.Fatalf("CreateCopy unterminated loaded: %+v, err=%v", got2, err)
	}

	// Zero copyBytes must not require srcID to exist in the store.
	dst3, dst3End, err := s.CreateCopy(Thread{Title: "dst3"}, "nonexistent-src", 0, tail)
	if err != nil {
		t.Fatalf("CreateCopy zero copyBytes: %v", err)
	}
	if dst3End <= 0 {
		t.Fatalf("dst3End=%d, want > 0", dst3End)
	}
	got3, _, err := s.LoadEntries(dst3.ID)
	if err != nil || len(got3) != 1 || got3[0].ID != "tail1" {
		t.Fatalf("CreateCopy zero copyBytes loaded: %+v, err=%v", got3, err)
	}
}

func TestHashLogSampleShortRead(t *testing.T) {
	dir := t.TempDir()

	// Short head read: file has 10 bytes, covered claims 100 bytes.
	shortHeadPath := filepath.Join(dir, "short-head.jsonl")
	if err := os.WriteFile(shortHeadPath, bytes.Repeat([]byte("a"), 10), 0o600); err != nil {
		t.Fatal(err)
	}
	f1, err := os.Open(shortHeadPath)
	if err != nil {
		t.Fatal(err)
	}
	defer f1.Close()
	if _, _, err := hashLogSample(f1, 100); !errors.Is(err, io.EOF) {
		t.Fatalf("short head hashLogSample err = %v, want io.EOF", err)
	}
	if _, _, err := hashLogSample(f1, 10); err != nil {
		t.Fatalf("exact small hashLogSample err = %v, want nil", err)
	}

	// Short tail read: file has logCacheSampleLen+10 bytes, covered claims +100.
	shortTailPath := filepath.Join(dir, "short-tail.jsonl")
	if err := os.WriteFile(shortTailPath, bytes.Repeat([]byte("b"), logCacheSampleLen+10), 0o600); err != nil {
		t.Fatal(err)
	}
	f2, err := os.Open(shortTailPath)
	if err != nil {
		t.Fatal(err)
	}
	defer f2.Close()
	if _, _, err := hashLogSample(f2, logCacheSampleLen+100); !errors.Is(err, io.EOF) {
		t.Fatalf("short tail hashLogSample err = %v, want io.EOF", err)
	}
	if _, _, err := hashLogSample(f2, logCacheSampleLen+10); err != nil {
		t.Fatalf("exact large hashLogSample err = %v, want nil", err)
	}
}

func TestAppendSlotAfterDeleteDoesNotRecreateOrLeakFD(t *testing.T) {
	s, dir := newStore(t)
	th := mustCreate(t, s, Thread{Title: "delete-race"})
	if err := s.AppendEntry(th.ID, Entry{ID: "e0", Event: agent.Event{Kind: agent.KindAssistantText, Text: "hi"}}); err != nil {
		t.Fatal(err)
	}

	// Simulate an AppendEntriesAt that grabbed tl just before Delete ran.
	s.mu.Lock()
	tl := s.threadSlotLocked(th.ID)
	s.mu.Unlock()

	if err := s.Delete(th.ID); err != nil {
		t.Fatalf("Delete: %v", err)
	}

	_, _, err := s.appendSlotAt(tl, []byte("\n{\"Kind\":\"assistant_text\",\"Text\":\"ghost\"}\n"))
	if !errors.Is(err, ErrNotFound) {
		t.Fatalf("appendSlotAt after Delete err = %v, want ErrNotFound", err)
	}
	if _, statErr := os.Stat(filepath.Join(dir, th.ID+".jsonl")); !os.IsNotExist(statErr) {
		t.Fatalf("deleted log file was recreated: stat err = %v", statErr)
	}
	s.fdMu.Lock()
	fdCount, fdHead := s.fdCount, s.fdHead
	s.fdMu.Unlock()
	if fdCount != 0 || fdHead != nil {
		t.Fatalf("orphaned FD in LRU after Delete: fdCount=%d fdHead=%v", fdCount, fdHead)
	}

	// Concurrent race: AppendEntry vs Delete across many threads.
	const n = 32
	ids := make([]string, n)
	for i := range ids {
		ids[i] = mustCreate(t, s, Thread{Title: fmt.Sprintf("race-%d", i)}).ID
	}
	var wg sync.WaitGroup
	for _, id := range ids {
		wg.Add(2)
		go func(id string) {
			defer wg.Done()
			for j := range 20 {
				_ = s.AppendEntry(id, Entry{ID: fmt.Sprintf("m%d", j), Event: agent.Event{
					AgentID: "claude", Kind: agent.KindAssistantText, Text: "racing",
				}})
			}
		}(id)
		go func(id string) {
			defer wg.Done()
			_ = s.Delete(id)
		}(id)
	}
	wg.Wait()

	for _, id := range ids {
		if _, statErr := os.Stat(filepath.Join(dir, id+".jsonl")); !os.IsNotExist(statErr) {
			t.Fatalf("thread %s .jsonl still exists after Delete race: %v", id, statErr)
		}
	}
	s.fdMu.Lock()
	fdCount = s.fdCount
	s.fdMu.Unlock()
	if fdCount != 0 {
		t.Fatalf("fdCount = %d after deleting all threads, want 0", fdCount)
	}
}

func TestScanFastDeepJSONFallback(t *testing.T) {
	// Build a valid depth-70 nested JSON object (> skipJSONValue's 64 limit).
	const depth = 70
	deepObj := strings.Repeat(`{"a":`, depth) + `1` + strings.Repeat(`}`, depth)
	deepArr := strings.Repeat(`[`, depth) + `1` + strings.Repeat(`]`, depth)

	entries := []Entry{
		{
			ID: "deep-tool",
			Event: agent.Event{
				AgentID: "claude",
				Kind:    agent.KindToolCall,
				Tool: &agent.Tool{
					ID:    "t-deep",
					Name:  "Bash",
					Input: json.RawMessage(deepObj),
				},
			},
		},
		{
			ID: "deep-raw",
			Event: agent.Event{
				AgentID: "claude",
				Kind:    agent.KindError,
				Text:    "deep error",
				Raw:     json.RawMessage(deepArr),
			},
		},
	}

	intern := make(map[string]string)
	for _, want := range entries {
		line, _, err := encodeEntry(nil, want)
		if err != nil {
			t.Fatalf("encodeEntry(%s): %v", want.ID, err)
		}
		trimmed := bytes.TrimSpace(line)

		gotHead, okHead := decodeEntryFast(trimmed, false, intern)
		if !okHead || gotHead.ID != want.ID {
			t.Fatalf("decodeEntryFast(head, %s) = (%+v, %v), want ok with ID=%q", want.ID, gotHead, okHead, want.ID)
		}
		gotIdx, okIdx := decodeEntryIndex(trimmed, intern)
		if !okIdx || gotIdx.ID != want.ID {
			t.Fatalf("decodeEntryIndex(%s) = (%+v, %v), want ok with ID=%q", want.ID, gotIdx, okIdx, want.ID)
		}
		gotFull, okFull := decodeEntryFast(trimmed, true, intern)
		if !okFull || gotFull.ID != want.ID {
			t.Fatalf("decodeEntryFast(full, %s) = (%+v, %v), want ok with ID=%q", want.ID, gotFull, okFull, want.ID)
		}
	}

	// End-to-end through Store.ScanEntries (index mode and full mode).
	s, _ := newStore(t)
	th := mustCreate(t, s, Thread{Title: "deep-json"})
	if err := s.AppendEntries(th.ID, entries); err != nil {
		t.Fatalf("AppendEntries: %v", err)
	}
	var scanned []string
	_, _, err := s.ScanEntries(th.ID, 0, 0, 0, func(e Entry, _ int64) bool {
		scanned = append(scanned, e.ID)
		return true
	})
	if err != nil {
		t.Fatalf("ScanEntries: %v", err)
	}
	if !reflect.DeepEqual(scanned, []string{"deep-tool", "deep-raw"}) {
		t.Fatalf("ScanEntries got IDs %v, want [deep-tool deep-raw]", scanned)
	}
}
