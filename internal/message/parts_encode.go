package message

import (
	"encoding/json"
	"fmt"
	"strconv"
	"strings"
	"unicode/utf8"
)

// marshalPartsString encodes parts into the on-disk JSON array format
// matching encoding/json.Marshal([]partWrapper{...}) byte-for-byte, without
// allocating intermediate wrapper slices or duplicating the output buffer.
func marshalPartsString(parts []ContentPart) (string, error) {
	if len(parts) == 0 {
		return "[]", nil
	}
	var sb strings.Builder
	sb.Grow(estimatePartsJSONSize(parts))
	sb.WriteByte('[')
	for i, part := range parts {
		if i > 0 {
			sb.WriteByte(',')
		}
		switch p := part.(type) {
		case TextContent:
			sb.WriteString(`{"type":"text","data":{"text":`)
			writeJSONString(&sb, p.Text)
			if p.Hidden {
				sb.WriteString(`,"hidden":true`)
			}
			sb.WriteString(`}}`)
		case ReasoningContent:
			sb.WriteString(`{"type":"reasoning","data":{"thinking":`)
			writeJSONString(&sb, p.Thinking)
			sb.WriteString(`,"signature":`)
			writeJSONString(&sb, p.Signature)
			sb.WriteString(`,"thought_signature":`)
			writeJSONString(&sb, p.ThoughtSignature)
			sb.WriteString(`,"tool_id":`)
			writeJSONString(&sb, p.ToolID)
			if p.StartedAt != 0 {
				sb.WriteString(`,"started_at":`)
				writeInt64(&sb, p.StartedAt)
			}
			if p.FinishedAt != 0 {
				sb.WriteString(`,"finished_at":`)
				writeInt64(&sb, p.FinishedAt)
			}
			sb.WriteString(`}}`)
		case Finish:
			sb.WriteString(`{"type":"finish","data":{"reason":`)
			writeJSONString(&sb, string(p.Reason))
			sb.WriteString(`,"time":`)
			writeInt64(&sb, p.Time)
			if p.Message != "" {
				sb.WriteString(`,"message":`)
				writeJSONString(&sb, p.Message)
			}
			if p.Details != "" {
				sb.WriteString(`,"details":`)
				writeJSONString(&sb, p.Details)
			}
			if p.TurnEnd != "" {
				sb.WriteString(`,"turn_end":`)
				writeJSONString(&sb, p.TurnEnd)
			}
			sb.WriteString(`}}`)
		case ToolCall:
			sb.WriteString(`{"type":"tool_call","data":{"id":`)
			writeJSONString(&sb, p.ID)
			sb.WriteString(`,"name":`)
			writeJSONString(&sb, p.Name)
			sb.WriteString(`,"input":`)
			writeJSONString(&sb, p.Input)
			sb.WriteString(`,"provider_executed":`)
			writeBool(&sb, p.ProviderExecuted)
			sb.WriteString(`,"finished":`)
			writeBool(&sb, p.Finished)
			sb.WriteString(`}}`)
		case ToolResult:
			sb.WriteString(`{"type":"tool_result","data":{"tool_call_id":`)
			writeJSONString(&sb, p.ToolCallID)
			sb.WriteString(`,"name":`)
			writeJSONString(&sb, p.Name)
			sb.WriteString(`,"content":`)
			writeJSONString(&sb, p.Content)
			sb.WriteString(`,"data":`)
			writeJSONString(&sb, p.Data)
			sb.WriteString(`,"mime_type":`)
			writeJSONString(&sb, p.MIMEType)
			sb.WriteString(`,"metadata":`)
			writeJSONString(&sb, p.Metadata)
			sb.WriteString(`,"is_error":`)
			writeBool(&sb, p.IsError)
			sb.WriteString(`}}`)
		case ImageURLContent:
			sb.WriteString(`{"type":"image_url","data":{"url":`)
			writeJSONString(&sb, p.URL)
			if p.Detail != "" {
				sb.WriteString(`,"detail":`)
				writeJSONString(&sb, p.Detail)
			}
			sb.WriteString(`}}`)
		case ShellCommand:
			sb.WriteString(`{"type":"shell_command","data":{"command":`)
			writeJSONString(&sb, p.Command)
			sb.WriteString(`,"output":`)
			writeJSONString(&sb, p.Output)
			sb.WriteString(`,"exit_code":`)
			writeInt64(&sb, int64(p.ExitCode))
			sb.WriteString(`}}`)
		case BinaryContent:
			data, err := json.Marshal(partWrapper{Type: binaryType, Data: p})
			if err != nil {
				return "", err
			}
			sb.Write(data)
		default:
			return "", fmt.Errorf("unknown part type: %T", part)
		}
	}
	sb.WriteByte(']')
	return sb.String(), nil
}

func estimatePartsJSONSize(parts []ContentPart) int {
	n := 2 + len(parts)*48
	for _, part := range parts {
		switch p := part.(type) {
		case TextContent:
			n += len(p.Text)
		case ReasoningContent:
			n += len(p.Thinking) + len(p.Signature) + len(p.ThoughtSignature) + len(p.ToolID)
		case ToolCall:
			n += len(p.ID) + len(p.Name) + len(p.Input)
		case ToolResult:
			n += len(p.Content) + len(p.Data) + len(p.Metadata)
		case ShellCommand:
			n += len(p.Command) + len(p.Output)
		case ImageURLContent:
			n += len(p.URL) + len(p.Detail)
		case Finish:
			n += len(p.Message) + len(p.Details)
		}
	}
	return n
}

func writeInt64(sb *strings.Builder, v int64) {
	var buf [20]byte
	sb.Write(strconv.AppendInt(buf[:0], v, 10))
}

func writeBool(sb *strings.Builder, v bool) {
	if v {
		sb.WriteString("true")
	} else {
		sb.WriteString("false")
	}
}

const hexDigits = "0123456789abcdef"

// writeJSONString writes s as a JSON string matching encoding/json's HTML-safe
// escaping rules (including <, >, &, U+2028, U+2029, and invalid UTF-8).
func writeJSONString(sb *strings.Builder, s string) {
	sb.WriteByte('"')
	start := 0
	for i := 0; i < len(s); {
		if b := s[i]; b < utf8.RuneSelf {
			if htmlSafeSet[b] {
				i++
				continue
			}
			if start < i {
				sb.WriteString(s[start:i])
			}
			switch b {
			case '\\', '"':
				sb.WriteByte('\\')
				sb.WriteByte(b)
			case '\n':
				sb.WriteString(`\n`)
			case '\r':
				sb.WriteString(`\r`)
			case '\t':
				sb.WriteString(`\t`)
			default:
				// Covers control chars < 0x20 and HTML chars <, >, &.
				sb.WriteString(`\u00`)
				sb.WriteByte(hexDigits[b>>4])
				sb.WriteByte(hexDigits[b&0xF])
			}
			i++
			start = i
			continue
		}
		c, size := utf8.DecodeRuneInString(s[i:])
		if c == utf8.RuneError && size == 1 {
			if start < i {
				sb.WriteString(s[start:i])
			}
			sb.WriteRune(utf8.RuneError)
			i += size
			start = i
			continue
		}
		if c == '\u2028' || c == '\u2029' {
			if start < i {
				sb.WriteString(s[start:i])
			}
			sb.WriteString(`\u202`)
			sb.WriteByte(hexDigits[c&0xF])
			i += size
			start = i
			continue
		}
		i += size
	}
	if start < len(s) {
		sb.WriteString(s[start:])
	}
	sb.WriteByte('"')
}

// htmlSafeSet matches encoding/json's htmlSafeSet for ASCII bytes.
var htmlSafeSet = [utf8.RuneSelf]bool{
	' ': true, '!': true, '#': true, '$': true, '%': true, '\'': true, '(': true,
	')': true, '*': true, '+': true, ',': true, '-': true, '.': true, '/': true,
	'0': true, '1': true, '2': true, '3': true, '4': true, '5': true, '6': true,
	'7': true, '8': true, '9': true, ':': true, ';': true, '=': true, '?': true,
	'@': true, 'A': true, 'B': true, 'C': true, 'D': true, 'E': true, 'F': true,
	'G': true, 'H': true, 'I': true, 'J': true, 'K': true, 'L': true, 'M': true,
	'N': true, 'O': true, 'P': true, 'Q': true, 'R': true, 'S': true, 'T': true,
	'U': true, 'V': true, 'W': true, 'X': true, 'Y': true, 'Z': true, '[': true,
	']': true, '^': true, '_': true, '`': true, 'a': true, 'b': true, 'c': true,
	'd': true, 'e': true, 'f': true, 'g': true, 'h': true, 'i': true, 'j': true,
	'k': true, 'l': true, 'm': true, 'n': true, 'o': true, 'p': true, 'q': true,
	'r': true, 's': true, 't': true, 'u': true, 'v': true, 'w': true, 'x': true,
	'y': true, 'z': true, '{': true, '|': true, '}': true, '~': true, '\x7f': true,
}
