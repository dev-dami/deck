package store

import (
	"bufio"
	"encoding/json"
	"io"
	"sync"
	"time"

	"github.com/dev-dami/deck/internal/deck/agent"
)

var scanReaderPool = sync.Pool{
	New: func() any {
		return bufio.NewReaderSize(nil, 256<<10)
	},
}

func getScanReader(r io.Reader) *bufio.Reader {
	br := scanReaderPool.Get().(*bufio.Reader)
	br.Reset(r)
	return br
}

func putScanReader(br *bufio.Reader) {
	br.Reset(nil)
	scanReaderPool.Put(br)
}

type decodeMode uint8

const (
	decodeHead  decodeMode = iota // all entryHead fields, skip event payloads
	decodeFull                    // full Entry including event payloads
	decodeIndex                   // only fields needed for session logIndex/skip/lastSpeaker
)

var plainJSONChar = func() [256]bool {
	var t [256]bool
	for c := 0x20; c < 256; c++ {
		if c != '"' && c != '\\' {
			t[c] = true
		}
	}
	return t
}()

func decodeEntryFast(line []byte, whole bool, intern map[string]string) (Entry, bool) {
	mode := decodeHead
	if whole {
		mode = decodeFull
	}
	e, ok, fb := parseEntryFast(line, mode, intern, nil)
	if fb {
		return decodeEntry(line, whole)
	}
	return e, ok
}

func decodeEntryIndex(line []byte, intern map[string]string) (Entry, bool) {
	e, ok, fb := parseEntryFast(line, decodeIndex, intern, nil)
	if fb {
		return decodeEntry(line, false)
	}
	return e, ok
}

func decodeEntryWithScratch(line []byte, mode decodeMode, intern map[string]string, scratch *[]byte) (Entry, bool) {
	e, ok, fb := parseEntryFast(line, mode, intern, scratch)
	if fb {
		return decodeEntry(line, mode == decodeFull)
	}
	return e, ok
}

// parseEntryFast decodes one trimmed JSON log line without reflection.
// If it encounters uncommon fields, \u escapes, or type mismatches (such as a
// broken payload needing entryHead fallback), it returns fallback=true so the
// caller falls back to encoding/json.
func parseEntryFast(b []byte, mode decodeMode, intern map[string]string, scratch *[]byte) (e Entry, ok bool, fallback bool) {
	i := skipWS(b, 0)
	if i >= len(b) || b[i] != '{' {
		return Entry{}, false, false
	}
	i = skipWS(b, i+1)
	if i >= len(b) {
		return Entry{}, false, false
	}
	if b[i] == '}' {
		i = skipWS(b, i+1)
		return Entry{}, i == len(b), false
	}

	// Deferred Text/Time spans for decodeIndex mode.
	var textRaw []byte
	var textHasEsc bool
	var timeRaw []byte

	for {
		if i >= len(b) || b[i] != '"' {
			return Entry{}, false, false
		}
		kEnd, kEsc, _, kOK := scanJSONString(b, i)
		if !kOK {
			return Entry{}, false, false
		}
		if kEsc {
			return Entry{}, false, true
		}
		key := b[i+1 : kEnd-1]
		i = skipWS(b, kEnd)
		if i >= len(b) || b[i] != ':' {
			return Entry{}, false, false
		}
		i = skipWS(b, i+1)
		if i >= len(b) {
			return Entry{}, false, false
		}

		switch string(key) {
		case "id":
			var s string
			s, i, fallback, ok = parseJSONStringVal(b, i, false, intern, scratch)
			if !ok || fallback {
				return Entry{}, false, fallback
			}
			e.ID = s
		case "type":
			var raw []byte
			var esc, hasU bool
			raw, i, esc, hasU, ok = scanStringOrNull(b, i)
			if !ok {
				return Entry{}, false, false
			}
			if hasU {
				return Entry{}, false, true
			}
			if raw != nil {
				if esc {
					e.Type = unescapeJSONString(raw, true, scratch)
				} else {
					e.Type = internEntryTypeBytes(raw)
				}
			}
		case "Kind":
			var raw []byte
			var esc, hasU bool
			raw, i, esc, hasU, ok = scanStringOrNull(b, i)
			if !ok {
				return Entry{}, false, false
			}
			if hasU {
				return Entry{}, false, true
			}
			if raw != nil {
				if esc {
					e.Kind = agent.Kind(unescapeJSONString(raw, true, scratch))
				} else {
					e.Kind = internAgentKind(raw)
				}
			}
		case "AgentID":
			var s string
			s, i, fallback, ok = parseJSONStringVal(b, i, true, intern, scratch)
			if !ok || fallback {
				return Entry{}, false, fallback
			}
			e.AgentID = s
		case "Text":
			if mode != decodeIndex {
				e.Text, i, fallback, ok = parseJSONStringVal(b, i, false, nil, scratch)
				if !ok || fallback {
					return Entry{}, false, fallback
				}
			} else {
				var raw []byte
				var esc, hasU bool
				raw, i, esc, hasU, ok = scanStringOrNull(b, i)
				if !ok {
					return Entry{}, false, false
				}
				if hasU {
					return Entry{}, false, true
				}
				if raw != nil {
					textRaw = raw
					textHasEsc = esc
				}
			}
		case "Time":
			var raw []byte
			var esc, hasU bool
			raw, i, esc, hasU, ok = scanStringOrNull(b, i)
			if !ok {
				return Entry{}, false, false
			}
			if esc || hasU {
				return Entry{}, false, true
			}
			if raw != nil {
				if mode == decodeIndex {
					timeRaw = raw
				} else {
					t, tok := parseRFC3339Fast(raw)
					if !tok {
						return Entry{}, false, true
					}
					e.Time = t
				}
			}
		case "Delta":
			e.Delta, i, ok = parseBoolOrNull(b, i)
			if !ok {
				return Entry{}, false, false
			}
		case "speaker":
			var s string
			s, i, fallback, ok = parseJSONStringVal(b, i, true, intern, scratch)
			if !ok || fallback {
				return Entry{}, false, fallback
			}
			e.Speaker = s
		case "to":
			e.To, i, fallback, ok = parseStringSliceOrNull(b, i, intern, scratch)
			if !ok || fallback {
				return Entry{}, false, fallback
			}
		case "via":
			var s string
			s, i, fallback, ok = parseJSONStringVal(b, i, true, intern, scratch)
			if !ok || fallback {
				return Entry{}, false, fallback
			}
			e.Via = s
		case "task_id":
			var s string
			s, i, fallback, ok = parseJSONStringVal(b, i, false, nil, scratch)
			if !ok || fallback {
				return Entry{}, false, fallback
			}
			e.TaskID = s
		case "steer":
			e.Steer, i, ok = parseBoolOrNull(b, i)
			if !ok {
				return Entry{}, false, false
			}
		case "ref":
			var s string
			s, i, fallback, ok = parseJSONStringVal(b, i, false, nil, scratch)
			if !ok || fallback {
				return Entry{}, false, fallback
			}
			e.Ref = s
		case "old":
			var s string
			s, i, fallback, ok = parseJSONStringVal(b, i, false, nil, scratch)
			if !ok || fallback {
				return Entry{}, false, fallback
			}
			e.Old = s
		case "snap":
			var s string
			s, i, fallback, ok = parseJSONStringVal(b, i, false, nil, scratch)
			if !ok || fallback {
				return Entry{}, false, fallback
			}
			e.Snap = s
		case "Tool":
			if mode == decodeFull {
				e.Tool, i, fallback, ok = parseToolFast(b, i, intern, scratch)
				if !ok || fallback {
					return Entry{}, false, fallback
				}
			} else {
				i, fallback, ok = skipJSONValue(b, i, 0)
				if !ok {
					return Entry{}, false, fallback
				}
			}
		case "Diff", "Usage", "Limits", "LimitHit", "Raw", "Sub", "Subagent":
			if mode == decodeFull {
				// Allow explicit null (legacy logs) without falling back.
				if isNullAt(b, i) {
					i += 4
				} else {
					return Entry{}, false, true
				}
			} else {
				i, fallback, ok = skipJSONValue(b, i, 0)
				if !ok {
					return Entry{}, false, fallback
				}
			}
		case "turn_id":
			if mode == decodeIndex {
				i, fallback, ok = skipJSONValue(b, i, 0)
				if !ok {
					return Entry{}, false, fallback
				}
			} else {
				e.TurnID, i, fallback, ok = parseJSONStringVal(b, i, false, nil, scratch)
				if !ok || fallback {
					return Entry{}, false, fallback
				}
			}
		case "SessionID":
			if mode == decodeIndex {
				i, fallback, ok = skipJSONValue(b, i, 0)
				if !ok {
					return Entry{}, false, fallback
				}
			} else {
				e.SessionID, i, fallback, ok = parseJSONStringVal(b, i, false, nil, scratch)
				if !ok || fallback {
					return Entry{}, false, fallback
				}
			}
		case "End":
			if mode == decodeIndex {
				i, fallback, ok = skipJSONValue(b, i, 0)
				if !ok {
					return Entry{}, false, fallback
				}
			} else {
				var s string
				s, i, fallback, ok = parseJSONStringVal(b, i, true, intern, scratch)
				if !ok || fallback {
					return Entry{}, false, fallback
				}
				e.End = agent.TurnEnd(s)
			}
		case "held":
			if mode == decodeIndex {
				i, fallback, ok = skipJSONValue(b, i, 0)
				if !ok {
					return Entry{}, false, fallback
				}
			} else {
				e.Held, i, ok = parseBoolOrNull(b, i)
				if !ok {
					return Entry{}, false, false
				}
			}
		case "images":
			if mode == decodeIndex {
				i, fallback, ok = skipJSONValue(b, i, 0)
				if !ok {
					return Entry{}, false, fallback
				}
			} else {
				e.Images, i, fallback, ok = parseStringSliceOrNull(b, i, nil, scratch)
				if !ok || fallback {
					return Entry{}, false, fallback
				}
			}
		case "image_labels":
			if mode == decodeIndex {
				i, fallback, ok = skipJSONValue(b, i, 0)
				if !ok {
					return Entry{}, false, fallback
				}
			} else {
				e.ImageLabels, i, fallback, ok = parseStringSliceOrNull(b, i, nil, scratch)
				if !ok || fallback {
					return Entry{}, false, fallback
				}
			}
		case "files":
			if mode == decodeIndex {
				i, fallback, ok = skipJSONValue(b, i, 0)
				if !ok {
					return Entry{}, false, fallback
				}
			} else {
				e.Files, i, fallback, ok = parseStringSliceOrNull(b, i, nil, scratch)
				if !ok || fallback {
					return Entry{}, false, fallback
				}
			}
		case "task":
			if mode == decodeIndex {
				i, fallback, ok = skipJSONValue(b, i, 0)
				if !ok {
					return Entry{}, false, fallback
				}
			} else if isNullAt(b, i) {
				i += 4
			} else {
				return Entry{}, false, true
			}
		default:
			// Unknown key (or different case): let encoding/json handle case-insensitive matching.
			return Entry{}, false, true
		}

		i = skipWS(b, i)
		if i >= len(b) {
			return Entry{}, false, false
		}
		if b[i] == ',' {
			i = skipWS(b, i+1)
			continue
		}
		if b[i] == '}' {
			i = skipWS(b, i+1)
			if i != len(b) {
				return Entry{}, false, false
			}
			break
		}
		return Entry{}, false, false
	}

	if mode == decodeIndex {
		if textRaw != nil && (e.Type == EntryUser || e.Type == EntryEdit || (e.Type == EntryEvent && e.Kind == agent.KindUserText)) {
			e.Text = unescapeJSONString(textRaw, textHasEsc, scratch)
		}
		if timeRaw != nil && ((e.Type == EntryUser && !e.Steer) || (e.Type == EntryEvent && e.Kind == agent.KindUserText)) {
			t, tok := parseRFC3339Fast(timeRaw)
			if !tok {
				return Entry{}, false, true
			}
			e.Time = t
		}
	}
	return e, true, false
}

func parseToolFast(b []byte, i int, intern map[string]string, scratch *[]byte) (*agent.Tool, int, bool, bool) {
	if isNullAt(b, i) {
		return nil, i + 4, false, true
	}
	if i >= len(b) || b[i] != '{' {
		// Broken payload (e.g. "Tool":"not an object") needs encoding/json entryHead fallback.
		return nil, 0, true, false
	}
	i = skipWS(b, i+1)
	if i >= len(b) {
		return nil, 0, false, false
	}
	tool := &agent.Tool{}
	if b[i] == '}' {
		return tool, i + 1, false, true
	}
	for {
		if i >= len(b) || b[i] != '"' {
			return nil, 0, false, false
		}
		kEnd, kEsc, _, kOK := scanJSONString(b, i)
		if !kOK {
			return nil, 0, false, false
		}
		if kEsc {
			return nil, 0, true, false
		}
		key := b[i+1 : kEnd-1]
		i = skipWS(b, kEnd)
		if i >= len(b) || b[i] != ':' {
			return nil, 0, false, false
		}
		i = skipWS(b, i+1)
		if i >= len(b) {
			return nil, 0, false, false
		}
		var fb, ok bool
		switch string(key) {
		case "ID":
			tool.ID, i, fb, ok = parseJSONStringVal(b, i, true, intern, scratch)
		case "Name":
			tool.Name, i, fb, ok = parseJSONStringVal(b, i, true, intern, scratch)
		case "Title":
			tool.Title, i, fb, ok = parseJSONStringVal(b, i, true, intern, scratch)
		case "Output":
			tool.Output, i, fb, ok = parseJSONStringVal(b, i, false, nil, scratch)
		case "Status":
			var s string
			s, i, fb, ok = parseJSONStringVal(b, i, true, intern, scratch)
			tool.Status = agent.ToolStatus(s)
		case "Input":
			if isNullAt(b, i) {
				tool.Input = json.RawMessage("null")
				i += 4
				ok = true
			} else {
				return nil, 0, true, false
			}
		default:
			return nil, 0, true, false
		}
		if !ok || fb {
			return nil, 0, fb, false
		}
		i = skipWS(b, i)
		if i >= len(b) {
			return nil, 0, false, false
		}
		if b[i] == ',' {
			i = skipWS(b, i+1)
			continue
		}
		if b[i] == '}' {
			return tool, i + 1, false, true
		}
		return nil, 0, false, false
	}
}

func skipWS(b []byte, i int) int {
	for i < len(b) {
		switch b[i] {
		case ' ', '\t', '\r', '\n':
			i++
		default:
			return i
		}
	}
	return i
}

func isNullAt(b []byte, i int) bool {
	return i+4 <= len(b) && b[i] == 'n' && b[i+1] == 'u' && b[i+2] == 'l' && b[i+3] == 'l'
}

func isHex(c byte) bool {
	return (c >= '0' && c <= '9') || (c >= 'a' && c <= 'f') || (c >= 'A' && c <= 'F')
}

// scanJSONString scans a JSON string starting at opening '"' at b[i].
// Returns end (index just past closing '"'), hasEsc, hasU (\u escape), ok.
func scanJSONString(b []byte, i int) (end int, hasEsc, hasU, ok bool) {
	i++ // skip opening '"'
	for i < len(b) {
		for i < len(b) && plainJSONChar[b[i]] {
			i++
		}
		if i >= len(b) {
			return 0, false, false, false
		}
		c := b[i]
		if c == '"' {
			return i + 1, hasEsc, hasU, true
		}
		if c == '\\' {
			hasEsc = true
			i++
			if i >= len(b) {
				return 0, false, false, false
			}
			switch b[i] {
			case '"', '\\', '/', 'b', 'f', 'n', 'r', 't':
				i++
			case 'u':
				hasU = true
				if i+4 >= len(b) || !isHex(b[i+1]) || !isHex(b[i+2]) || !isHex(b[i+3]) || !isHex(b[i+4]) {
					return 0, false, false, false
				}
				i += 5
			default:
				return 0, false, false, false
			}
			continue
		}
		return 0, false, false, false
	}
	return 0, false, false, false
}

// scanStringOrNull scans either a JSON string or null.
// For null, raw is nil and ok is true.
func scanStringOrNull(b []byte, i int) (raw []byte, next int, hasEsc, hasU, ok bool) {
	if i < len(b) && b[i] == '"' {
		end, esc, hu, sok := scanJSONString(b, i)
		if !sok {
			return nil, 0, false, false, false
		}
		return b[i+1 : end-1], end, esc, hu, true
	}
	if isNullAt(b, i) {
		return nil, i + 4, false, false, true
	}
	return nil, 0, false, false, false
}

// parseJSONStringVal decodes a JSON string (or null) in a single pass,
// avoiding scanning escaped strings twice.
func parseJSONStringVal(b []byte, i int, doIntern bool, intern map[string]string, scratch *[]byte) (string, int, bool, bool) {
	if i >= len(b) {
		return "", 0, false, false
	}
	if b[i] != '"' {
		if isNullAt(b, i) {
			return "", i + 4, false, true
		}
		return "", 0, true, false
	}
	start := i + 1
	i = start
	for i < len(b) && plainJSONChar[b[i]] {
		i++
	}
	if i >= len(b) {
		return "", 0, false, false
	}
	if b[i] == '"' {
		raw := b[start:i]
		if doIntern && intern != nil && len(raw) <= 64 {
			return internBytes(intern, raw), i + 1, false, true
		}
		return string(raw), i + 1, false, true
	}
	if b[i] != '\\' {
		return "", 0, false, false
	}
	// Escaped string: unescape in a single pass into scratch.
	var buf []byte
	if scratch != nil {
		buf = (*scratch)[:0]
	} else {
		buf = make([]byte, 0, 128)
	}
	for {
		if start < i {
			buf = append(buf, b[start:i]...)
		}
		if b[i] == '"' {
			if scratch != nil {
				*scratch = buf
			}
			return string(buf), i + 1, false, true
		}
		if b[i] != '\\' {
			return "", 0, false, false
		}
		i++
		if i >= len(b) {
			return "", 0, false, false
		}
		switch b[i] {
		case '"', '\\', '/':
			buf = append(buf, b[i])
		case 'b':
			buf = append(buf, '\b')
		case 'f':
			buf = append(buf, '\f')
		case 'n':
			buf = append(buf, '\n')
		case 'r':
			buf = append(buf, '\r')
		case 't':
			buf = append(buf, '\t')
		case 'u':
			return "", 0, true, false
		default:
			return "", 0, false, false
		}
		i++
		start = i
		for i < len(b) && plainJSONChar[b[i]] {
			i++
		}
		if i >= len(b) {
			return "", 0, false, false
		}
	}
}

func parseBoolOrNull(b []byte, i int) (bool, int, bool) {
	if i+4 <= len(b) && b[i] == 't' && b[i+1] == 'r' && b[i+2] == 'u' && b[i+3] == 'e' {
		return true, i + 4, true
	}
	if i+5 <= len(b) && b[i] == 'f' && b[i+1] == 'a' && b[i+2] == 'l' && b[i+3] == 's' && b[i+4] == 'e' {
		return false, i + 5, true
	}
	if isNullAt(b, i) {
		return false, i + 4, true
	}
	return false, 0, false
}

func parseStringSliceOrNull(b []byte, i int, intern map[string]string, scratch *[]byte) ([]string, int, bool, bool) {
	if isNullAt(b, i) {
		return nil, i + 4, false, true
	}
	if i >= len(b) || b[i] != '[' {
		return nil, 0, true, false
	}
	i = skipWS(b, i+1)
	if i >= len(b) {
		return nil, 0, false, false
	}
	if b[i] == ']' {
		return []string{}, i + 1, false, true
	}
	out := make([]string, 0, 2)
	for {
		s, next, fb, ok := parseJSONStringVal(b, i, intern != nil, intern, scratch)
		if !ok || fb {
			return nil, 0, fb, false
		}
		out = append(out, s)
		i = skipWS(b, next)
		if i >= len(b) {
			return nil, 0, false, false
		}
		if b[i] == ',' {
			i = skipWS(b, i+1)
			continue
		}
		if b[i] == ']' {
			return out, i + 1, false, true
		}
		return nil, 0, false, false
	}
}

func unescapeJSONString(raw []byte, hasEsc bool, scratch *[]byte) string {
	if !hasEsc {
		return string(raw)
	}
	var buf []byte
	if scratch != nil {
		buf = (*scratch)[:0]
	} else {
		buf = make([]byte, 0, len(raw))
	}
	start := 0
	for i := 0; i < len(raw); {
		for i < len(raw) && plainJSONChar[raw[i]] {
			i++
		}
		if i >= len(raw) {
			break
		}
		if raw[i] != '\\' {
			i++
			continue
		}
		if start < i {
			buf = append(buf, raw[start:i]...)
		}
		i++
		switch raw[i] {
		case '"', '\\', '/':
			buf = append(buf, raw[i])
		case 'b':
			buf = append(buf, '\b')
		case 'f':
			buf = append(buf, '\f')
		case 'n':
			buf = append(buf, '\n')
		case 'r':
			buf = append(buf, '\r')
		case 't':
			buf = append(buf, '\t')
		}
		i++
		start = i
	}
	if start < len(raw) {
		buf = append(buf, raw[start:]...)
	}
	if scratch != nil {
		*scratch = buf
	}
	return string(buf)
}

// skipJSONValue validates and skips one complete JSON value starting at b[i].
// When nesting exceeds the depth limit, fallback is true so the caller falls
// back to encoding/json instead of dropping valid JSON.
func skipJSONValue(b []byte, i, depth int) (int, bool, bool) {
	if depth > 64 {
		return 0, true, false
	}
	if i >= len(b) {
		return 0, false, false
	}
	switch b[i] {
	case '"':
		end, _, _, ok := scanJSONString(b, i)
		return end, false, ok
	case '{':
		i = skipWS(b, i+1)
		if i >= len(b) {
			return 0, false, false
		}
		if b[i] == '}' {
			return i + 1, false, true
		}
		for {
			if i >= len(b) || b[i] != '"' {
				return 0, false, false
			}
			var fallback, ok bool
			i, _, _, ok = scanJSONString(b, i)
			if !ok {
				return 0, false, false
			}
			i = skipWS(b, i)
			if i >= len(b) || b[i] != ':' {
				return 0, false, false
			}
			i = skipWS(b, i+1)
			i, fallback, ok = skipJSONValue(b, i, depth+1)
			if !ok {
				return 0, fallback, false
			}
			i = skipWS(b, i)
			if i >= len(b) {
				return 0, false, false
			}
			if b[i] == ',' {
				i = skipWS(b, i+1)
				continue
			}
			if b[i] == '}' {
				return i + 1, false, true
			}
			return 0, false, false
		}
	case '[':
		i = skipWS(b, i+1)
		if i >= len(b) {
			return 0, false, false
		}
		if b[i] == ']' {
			return i + 1, false, true
		}
		for {
			var fallback, ok bool
			i, fallback, ok = skipJSONValue(b, i, depth+1)
			if !ok {
				return 0, fallback, false
			}
			i = skipWS(b, i)
			if i >= len(b) {
				return 0, false, false
			}
			if b[i] == ',' {
				i = skipWS(b, i+1)
				continue
			}
			if b[i] == ']' {
				return i + 1, false, true
			}
			return 0, false, false
		}
	case 't':
		if i+4 <= len(b) && b[i+1] == 'r' && b[i+2] == 'u' && b[i+3] == 'e' {
			return i + 4, false, true
		}
		return 0, false, false
	case 'f':
		if i+5 <= len(b) && b[i+1] == 'a' && b[i+2] == 'l' && b[i+3] == 's' && b[i+4] == 'e' {
			return i + 5, false, true
		}
		return 0, false, false
	case 'n':
		if isNullAt(b, i) {
			return i + 4, false, true
		}
		return 0, false, false
	case '-', '0', '1', '2', '3', '4', '5', '6', '7', '8', '9':
		next, ok := skipJSONNumber(b, i)
		return next, false, ok
	default:
		return 0, false, false
	}
}

func skipJSONNumber(b []byte, i int) (int, bool) {
	if b[i] == '-' {
		i++
		if i >= len(b) {
			return 0, false
		}
	}
	if b[i] == '0' {
		i++
	} else if b[i] >= '1' && b[i] <= '9' {
		i++
		for i < len(b) && b[i] >= '0' && b[i] <= '9' {
			i++
		}
	} else {
		return 0, false
	}
	if i < len(b) && b[i] == '.' {
		i++
		if i >= len(b) || b[i] < '0' || b[i] > '9' {
			return 0, false
		}
		for i < len(b) && b[i] >= '0' && b[i] <= '9' {
			i++
		}
	}
	if i < len(b) && (b[i] == 'e' || b[i] == 'E') {
		i++
		if i < len(b) && (b[i] == '+' || b[i] == '-') {
			i++
		}
		if i >= len(b) || b[i] < '0' || b[i] > '9' {
			return 0, false
		}
		for i < len(b) && b[i] >= '0' && b[i] <= '9' {
			i++
		}
	}
	return i, true
}

// parseRFC3339Fast parses standard RFC3339/RFC3339Nano UTC timestamps like
// "2026-01-01T00:00:00Z" or "2026-05-06T07:08:09.123456789Z" without
// allocations. Non-UTC offsets return ok=false to fall back to time.Parse/json.
func parseRFC3339Fast(b []byte) (time.Time, bool) {
	if len(b) < 20 || b[len(b)-1] != 'Z' || b[4] != '-' || b[7] != '-' || b[10] != 'T' || b[13] != ':' || b[16] != ':' {
		return time.Time{}, false
	}
	yr, ok1 := parseDigits(b[0:4])
	mo, ok2 := parseDigits(b[5:7])
	dy, ok3 := parseDigits(b[8:10])
	hr, ok4 := parseDigits(b[11:13])
	mn, ok5 := parseDigits(b[14:16])
	sc, ok6 := parseDigits(b[17:19])
	if !(ok1 && ok2 && ok3 && ok4 && ok5 && ok6) || mo < 1 || mo > 12 || dy < 1 || dy > 31 || hr > 23 || mn > 59 || sc > 59 {
		return time.Time{}, false
	}
	var ns int
	if len(b) > 20 {
		if b[19] != '.' || len(b) < 22 || len(b) > 30 {
			return time.Time{}, false
		}
		frac := b[20 : len(b)-1]
		mult := 100_000_000
		for _, c := range frac {
			if c < '0' || c > '9' {
				return time.Time{}, false
			}
			ns += int(c-'0') * mult
			mult /= 10
		}
	}
	t := time.Date(yr, time.Month(mo), dy, hr, mn, sc, ns, time.UTC)
	if t.Day() != dy || int(t.Month()) != mo {
		return time.Time{}, false
	}
	return t, true
}

func parseDigits(b []byte) (int, bool) {
	v := 0
	for _, c := range b {
		if c < '0' || c > '9' {
			return 0, false
		}
		v = v*10 + int(c-'0')
	}
	return v, true
}

func internBytes(intern map[string]string, raw []byte) string {
	if s, ok := intern[string(raw)]; ok {
		return s
	}
	s := string(raw)
	if len(intern) < 256 {
		intern[s] = s
	}
	return s
}

func internEntryTypeBytes(raw []byte) string {
	switch string(raw) {
	case EntryUser:
		return EntryUser
	case EntryRelay:
		return EntryRelay
	case EntryMember:
		return EntryMember
	case EntryPause:
		return EntryPause
	case EntryContinue:
		return EntryContinue
	case EntryNotice:
		return EntryNotice
	case EntryEdit:
		return EntryEdit
	case EntryCancel:
		return EntryCancel
	case EntrySnap:
		return EntrySnap
	case EntryRevert:
		return EntryRevert
	case EntryUnrevert:
		return EntryUnrevert
	case EntryTask:
		return EntryTask
	default:
		return string(raw)
	}
}

func internAgentKind(raw []byte) agent.Kind {
	switch string(raw) {
	case string(agent.KindUserText):
		return agent.KindUserText
	case string(agent.KindAssistantText):
		return agent.KindAssistantText
	case string(agent.KindToolCall):
		return agent.KindToolCall
	case string(agent.KindToolResult):
		return agent.KindToolResult
	case string(agent.KindTurnDone):
		return agent.KindTurnDone
	case string(agent.KindReasoning):
		return agent.KindReasoning
	case string(agent.KindFileChange):
		return agent.KindFileChange
	case string(agent.KindUsage):
		return agent.KindUsage
	case string(agent.KindExited):
		return agent.KindExited
	case string(agent.KindError):
		return agent.KindError
	case string(agent.KindSessionStarted):
		return agent.KindSessionStarted
	case string(agent.KindLimits):
		return agent.KindLimits
	case string(agent.KindCompacted):
		return agent.KindCompacted
	case string(agent.KindRestarting):
		return agent.KindRestarting
	case string(agent.KindRestarted):
		return agent.KindRestarted
	case string(agent.KindSubagent):
		return agent.KindSubagent
	default:
		return agent.Kind(raw)
	}
}
