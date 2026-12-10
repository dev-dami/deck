package message

import (
	"encoding/json"
	"testing"

	"github.com/stretchr/testify/require"
)

// TestPartsRoundTrip pins the on-disk part encoding: every part type must
// survive a trip through marshalParts unchanged.
func TestPartsRoundTrip(t *testing.T) {
	t.Parallel()

	parts := []ContentPart{
		ReasoningContent{Thinking: "hmm\n<tag>&\"\\'\t\r\x00\u2028\u2029\xff", Signature: "sig", ToolID: "t1", StartedAt: 1, FinishedAt: 2},
		TextContent{Text: "hello <world> & \"quotes\" \\ \n\t 🚀"},
		TextContent{Text: "hidden", Hidden: true},
		ImageURLContent{URL: "https://example.test/a.png", Detail: "high"},
		BinaryContent{Path: "/tmp/a.bin", MIMEType: "application/octet-stream", Data: []byte{0, 1, 2}},
		ToolCall{ID: "c1", Name: "bash", Input: `{"cmd":"ls"}`, ProviderExecuted: true, Finished: true},
		ToolResult{ToolCallID: "c1", Name: "bash", Content: "out", MIMEType: "text/plain", IsError: true},
		Finish{Reason: FinishReasonEndTurn, Time: 42, Message: "done", Details: "d", TurnEnd: "done"},
		ShellCommand{Command: "ls -la", Output: "total 0", ExitCode: 0},
	}

	encoded, err := marshalParts(parts)
	require.NoError(t, err)

	// Verify byte-for-byte parity with encoding/json on []partWrapper.
	wrapped := []partWrapper{
		{Type: reasoningType, Data: parts[0]},
		{Type: textType, Data: parts[1]},
		{Type: textType, Data: parts[2]},
		{Type: imageURLType, Data: parts[3]},
		{Type: binaryType, Data: parts[4]},
		{Type: toolCallType, Data: parts[5]},
		{Type: toolResultType, Data: parts[6]},
		{Type: finishType, Data: parts[7]},
		{Type: shellCommandType, Data: parts[8]},
	}
	wantJSON, err := json.Marshal(wrapped)
	require.NoError(t, err)
	require.Equal(t, string(wantJSON), string(encoded))

	decoded, err := unmarshalParts(encoded)
	require.NoError(t, err)
	// Invalid UTF-8 byte \xff becomes U+FFFD after JSON roundtrip in both encoders.
	parts[0] = ReasoningContent{Thinking: "hmm\n<tag>&\"\\'\t\r\x00\u2028\u2029\ufffd", Signature: "sig", ToolID: "t1", StartedAt: 1, FinishedAt: 2}
	require.Equal(t, parts, decoded)
}

func TestUnmarshalPartsEdgeCases(t *testing.T) {
	t.Parallel()

	t.Run("empty array yields no parts", func(t *testing.T) {
		t.Parallel()

		got, err := unmarshalParts([]byte(`[]`))
		require.NoError(t, err)
		require.Empty(t, got)
	})

	t.Run("unknown type is an error", func(t *testing.T) {
		t.Parallel()

		_, err := unmarshalParts([]byte(`[{"type":"nope","data":{}}]`))
		require.ErrorContains(t, err, "unknown part type: nope")
	})

	t.Run("payload may precede its type tag", func(t *testing.T) {
		t.Parallel()

		// JSON does not guarantee key order.
		got, err := unmarshalParts([]byte(`[{"data":{"text":"hi"},"type":"text"}]`))
		require.NoError(t, err)
		require.Equal(t, []ContentPart{TextContent{Text: "hi"}}, got)
	})

	t.Run("malformed json is an error", func(t *testing.T) {
		t.Parallel()

		_, err := unmarshalParts([]byte(`{`))
		require.Error(t, err)
	})
}
