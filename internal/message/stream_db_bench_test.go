package message

import (
	"fmt"
	"strings"
	"testing"
	"time"

	"github.com/dev-dami/deck/internal/db"
	"github.com/dev-dami/deck/internal/session"
)

// BenchmarkTokenToDB is the per-token path of a streamed reply as the
// workspace drives it: append the delta, hand the message to Update, and
// let the debounce (or, for flush-each, every Update) write it to SQLite.
// One op is a whole reply; ns/token is the cost of one delta.
func BenchmarkTokenToDB(b *testing.B) {
	for _, tc := range []struct {
		name     string
		debounce time.Duration
	}{
		{"debounced", defaultUpdateDebounce},
		{"flush-each", 0},
	} {
		for _, tokens := range []int{500, 2000} {
			b.Run(fmt.Sprintf("%s/tokens=%d", tc.name, tokens), func(b *testing.B) {
				ctx := b.Context()
				conn, err := db.Connect(ctx, b.TempDir())
				if err != nil {
					b.Fatal(err)
				}
				defer conn.Close()
				q, cache := db.NewCached(conn)
				defer cache.Close()
				sess, err := session.NewService(q, conn).Create(ctx, "bench")
				if err != nil {
					b.Fatal(err)
				}
				svc := NewService(q, WithDebounce(tc.debounce))
				delta := strings.Repeat("y", 7) + " "
				b.ReportAllocs()
				b.ResetTimer()
				for b.Loop() {
					m, err := svc.Create(ctx, sess.ID, CreateMessageParams{Role: Assistant})
					if err != nil {
						b.Fatal(err)
					}
					var buf StreamBuffer
					for range tokens {
						m.AppendContentBuf(&buf, delta)
						if err := svc.Update(ctx, m); err != nil {
							b.Fatal(err)
						}
					}
					if err := svc.Flush(ctx, m.ID); err != nil {
						b.Fatal(err)
					}
				}
				b.ReportMetric(float64(b.Elapsed().Nanoseconds())/float64(b.N*tokens), "ns/token")
			})
		}
	}
}

// BenchmarkDeleteSessionMessages measures deleting a 500-message session from
// SQLite through message.Service.DeleteSessionMessages.
func BenchmarkDeleteSessionMessages(b *testing.B) {
	ctx := b.Context()
	conn, err := db.Connect(ctx, b.TempDir())
	if err != nil {
		b.Fatal(err)
	}
	defer conn.Close()
	q, cache := db.NewCached(conn)
	defer cache.Close()
	sessions := session.NewService(q, conn)
	sess, err := sessions.Create(ctx, "bench-delete")
	if err != nil {
		b.Fatal(err)
	}
	svc := NewService(q)

	const numMsgs = 500
	populate := func() {
		tx, err := conn.BeginTx(ctx, nil)
		if err != nil {
			b.Fatal(err)
		}
		stmt, err := tx.PrepareContext(ctx,
			`INSERT INTO messages (id, session_id, role, parts, model, provider, is_summary_message, created_at, updated_at)
			 VALUES (?, ?, 'assistant', '[{"type":"text","data":{"text":"benchmark message payload"}}]', 'claude', 'claude', 0, ?, ?)`)
		if err != nil {
			b.Fatal(err)
		}
		for i := range numMsgs {
			ts := int64(1700000000 + i)
			if _, err := stmt.ExecContext(ctx, fmt.Sprintf("msg-%04d", i), sess.ID, ts, ts); err != nil {
				b.Fatal(err)
			}
		}
		if err := stmt.Close(); err != nil {
			b.Fatal(err)
		}
		if err := tx.Commit(); err != nil {
			b.Fatal(err)
		}
	}

	b.ReportAllocs()
	b.ResetTimer()
	for i := 0; i < b.N; i++ {
		b.StopTimer()
		populate()
		b.StartTimer()
		if err := svc.DeleteSessionMessages(ctx, sess.ID); err != nil {
			b.Fatal(err)
		}
	}
}
