package db

import (
	"strings"
	"testing"

	"github.com/stretchr/testify/require"
)

// TestMessagesPageUsesSessionCreatedIDIndex pins why
// idx_messages_session_created_id exists: keyset pagination of a session's
// messages must seek the composite index without a TEMP B-TREE sort.
func TestMessagesPageUsesSessionCreatedIDIndex(t *testing.T) {
	t.Parallel()

	conn, err := Connect(t.Context(), t.TempDir())
	require.NoError(t, err)
	t.Cleanup(func() { _ = conn.Close() })

	queries := []struct {
		name  string
		query string
		args  []any
	}{
		{
			name:  "latest page",
			query: `EXPLAIN QUERY PLAN SELECT * FROM messages WHERE session_id = ? ORDER BY created_at DESC, id DESC LIMIT ?`,
			args:  []any{"s1", 101},
		},
		{
			name:  "before cursor page",
			query: `EXPLAIN QUERY PLAN SELECT * FROM messages WHERE session_id = ? AND (created_at, id) < (?, ?) ORDER BY created_at DESC, id DESC LIMIT ?`,
			args:  []any{"s1", int64(1700000000), "m-0100", 101},
		},
	}

	for _, tc := range queries {
		t.Run(tc.name, func(t *testing.T) {
			var plan strings.Builder
			rows, err := conn.QueryContext(t.Context(), tc.query, tc.args...)
			require.NoError(t, err)
			defer rows.Close()
			for rows.Next() {
				var id, parent, notused int
				var detail string
				require.NoError(t, rows.Scan(&id, &parent, &notused, &detail))
				plan.WriteString(detail)
				plan.WriteString("\n")
			}
			require.NoError(t, rows.Err())

			got := plan.String()
			require.Contains(t, got, "idx_messages_session_created_id",
				"paginated message query must use composite index")
			require.NotContains(t, got, "TEMP B-TREE",
				"composite index covers ORDER BY created_at DESC, id DESC without sorting")
		})
	}
}
