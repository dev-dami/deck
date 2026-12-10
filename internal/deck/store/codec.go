package store

import (
	"encoding/json"
	"fmt"
	"sync"
	"time"
	"unicode/utf8"

	"github.com/dev-dami/deck/internal/deck/agent"
)

// encodeBufPool reuses byte slices for encoding log lines. Each buffer starts
// with a 1-byte headroom prefix so appendSlotAt can prepend '\n' without
// copying when recovering from an unterminated log file.
var encodeBufPool = sync.Pool{
	New: func() any {
		b := make([]byte, 0, 1024)
		return &b
	},
}

const maxPooledEncodeBuf = 64 << 10

func getEncodeBuf() *[]byte {
	bp := encodeBufPool.Get().(*[]byte)
	*bp = (*bp)[:0]
	return bp
}

func putEncodeBuf(bp *[]byte) {
	if cap(*bp) > maxPooledEncodeBuf {
		return
	}
	*bp = (*bp)[:0]
	encodeBufPool.Put(bp)
}

// encodeEntriesInto renders the log lines for entries into buf (preserving any
// prefix already in buf), dropping streaming deltas and raw lines the log does
// not keep. ended reports an entry that ends a turn.
func encodeEntriesInto(buf []byte, entries []Entry) (_ []byte, ended bool, err error) {
	for i := range entries {
		var end bool
		if buf, end, err = encodeEntry(buf, entries[i]); err != nil {
			return buf, false, err
		}
		ended = ended || end
	}
	return buf, ended, nil
}

// encodeEntry is encodeEntries for one entry, appended to buf.
func encodeEntry(buf []byte, e Entry) (_ []byte, ended bool, err error) {
	if e.Delta {
		return buf, false, nil
	}
	// Run slim before sanitize so dropped Raw payloads skip json.Valid.
	e.Event = sanitize(slim(e.Event))
	ended = e.Type == EntryEvent && (e.Kind == agent.KindTurnDone || e.Kind == agent.KindExited)
	if canFastEncode(&e) {
		buf = appendEntryFast(buf, &e)
		buf = append(buf, '\n')
		return buf, ended, nil
	}
	line, err := json.Marshal(e)
	if err != nil {
		return buf, false, fmt.Errorf("store: encode entry: %w", err)
	}
	buf = append(append(buf, line...), '\n')
	return buf, ended, nil
}

func canFastEncode(e *Entry) bool {
	if e.Tool != nil || e.Diff != nil || e.Usage != nil || e.Limits != nil ||
		e.LimitHit != nil || e.Subagent != nil || e.Task != nil || len(e.Raw) > 0 {
		return false
	}
	if !e.Time.IsZero() {
		if y := e.Time.Year(); y < 0 || y > 9999 {
			return false
		}
	}
	return true
}

func appendEntryFast(buf []byte, e *Entry) []byte {
	buf = append(buf, '{')
	first := true
	if e.AgentID != "" {
		buf, first = appendJSONFieldString(buf, first, `"AgentID":`, e.AgentID)
	}
	if !e.Time.IsZero() {
		if !first {
			buf = append(buf, ',')
		}
		first = false
		buf = append(buf, `"Time":"`...)
		buf = e.Time.AppendFormat(buf, time.RFC3339Nano)
		buf = append(buf, '"')
	}
	if e.Kind != "" {
		buf, first = appendJSONFieldString(buf, first, `"Kind":`, string(e.Kind))
	}
	if e.Text != "" {
		buf, first = appendJSONFieldString(buf, first, `"Text":`, e.Text)
	}
	// e.Delta is always false here (checked by encodeEntry).
	if e.SessionID != "" {
		buf, first = appendJSONFieldString(buf, first, `"SessionID":`, e.SessionID)
	}
	if e.Sub != "" {
		buf, first = appendJSONFieldString(buf, first, `"Sub":`, e.Sub)
	}
	if e.End != "" {
		buf, first = appendJSONFieldString(buf, first, `"End":`, string(e.End))
	}
	if e.TurnID != "" {
		buf, first = appendJSONFieldString(buf, first, `"turn_id":`, e.TurnID)
	}
	if e.Type != "" {
		buf, first = appendJSONFieldString(buf, first, `"type":`, e.Type)
	}
	if e.Speaker != "" {
		buf, first = appendJSONFieldString(buf, first, `"speaker":`, e.Speaker)
	}
	if len(e.To) > 0 {
		buf, first = appendJSONFieldStrings(buf, first, `"to":`, e.To)
	}
	if e.Via != "" {
		buf, first = appendJSONFieldString(buf, first, `"via":`, e.Via)
	}
	if e.Held {
		buf, first = appendJSONFieldTrue(buf, first, `"held":true`)
	}
	if e.ID != "" {
		buf, first = appendJSONFieldString(buf, first, `"id":`, e.ID)
	}
	if len(e.Images) > 0 {
		buf, first = appendJSONFieldStrings(buf, first, `"images":`, e.Images)
	}
	if len(e.ImageLabels) > 0 {
		buf, first = appendJSONFieldStrings(buf, first, `"image_labels":`, e.ImageLabels)
	}
	if e.Steer {
		buf, first = appendJSONFieldTrue(buf, first, `"steer":true`)
	}
	if e.Ref != "" {
		buf, first = appendJSONFieldString(buf, first, `"ref":`, e.Ref)
	}
	if e.Old != "" {
		buf, first = appendJSONFieldString(buf, first, `"old":`, e.Old)
	}
	if e.Snap != "" {
		buf, first = appendJSONFieldString(buf, first, `"snap":`, e.Snap)
	}
	if len(e.Files) > 0 {
		buf, first = appendJSONFieldStrings(buf, first, `"files":`, e.Files)
	}
	if e.TaskID != "" {
		buf, first = appendJSONFieldString(buf, first, `"task_id":`, e.TaskID)
	}
	return append(buf, '}')
}

func appendJSONFieldString(buf []byte, first bool, key, val string) ([]byte, bool) {
	if !first {
		buf = append(buf, ',')
	}
	buf = append(buf, key...)
	buf = appendJSONString(buf, val)
	return buf, false
}

func appendJSONFieldStrings(buf []byte, first bool, key string, vals []string) ([]byte, bool) {
	if !first {
		buf = append(buf, ',')
	}
	buf = append(buf, key...)
	buf = append(buf, '[')
	for i, v := range vals {
		if i > 0 {
			buf = append(buf, ',')
		}
		buf = appendJSONString(buf, v)
	}
	buf = append(buf, ']')
	return buf, false
}

func appendJSONFieldTrue(buf []byte, first bool, kv string) ([]byte, bool) {
	if !first {
		buf = append(buf, ',')
	}
	buf = append(buf, kv...)
	return buf, false
}

const hexDigits = "0123456789abcdef"

var plainEncodeChar = func() [256]bool {
	var t [256]bool
	for c := 0x20; c < utf8.RuneSelf; c++ {
		if c != '"' && c != '\\' && c != '<' && c != '>' && c != '&' {
			t[c] = true
		}
	}
	return t
}()

// appendJSONString appends s as a JSON string literal matching encoding/json.Marshal
// (including HTML escaping of <, >, & and U+2028/U+2029, and U+FFFD replacement
// for invalid UTF-8).
func appendJSONString(buf []byte, s string) []byte {
	buf = append(buf, '"')
	start := 0
	for i := 0; i < len(s); {
		for i < len(s) && plainEncodeChar[s[i]] {
			i++
		}
		if i >= len(s) {
			break
		}
		if b := s[i]; b < utf8.RuneSelf {
			if b >= 0x20 && b != '"' && b != '\\' && b != '<' && b != '>' && b != '&' {
				i++
				continue
			}
			if start < i {
				buf = append(buf, s[start:i]...)
			}
			switch b {
			case '\\', '"':
				buf = append(buf, '\\', b)
			case '\n':
				buf = append(buf, '\\', 'n')
			case '\r':
				buf = append(buf, '\\', 'r')
			case '\t':
				buf = append(buf, '\\', 't')
			default:
				buf = append(buf, '\\', 'u', '0', '0', hexDigits[b>>4], hexDigits[b&0x0f])
			}
			i++
			start = i
			continue
		}
		c, size := utf8.DecodeRuneInString(s[i:])
		if c == utf8.RuneError && size == 1 {
			if start < i {
				buf = append(buf, s[start:i]...)
			}
			buf = append(buf, "\uFFFD"...)
			i += size
			start = i
			continue
		}
		if c == '\u2028' || c == '\u2029' {
			if start < i {
				buf = append(buf, s[start:i]...)
			}
			buf = append(buf, `\u202`...)
			buf = append(buf, hexDigits[c&0xf])
			i += size
			start = i
			continue
		}
		i += size
	}
	if start < len(s) {
		buf = append(buf, s[start:]...)
	}
	return append(buf, '"')
}
