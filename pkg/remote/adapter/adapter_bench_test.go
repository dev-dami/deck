package adapter

import (
	"context"
	"fmt"
	"testing"

	"github.com/dev-dami/deck/internal/app"
	"github.com/dev-dami/deck/internal/config"
	"github.com/dev-dami/deck/internal/db"
	"github.com/dev-dami/deck/internal/message"
	"github.com/dev-dami/deck/internal/permission"
	"github.com/dev-dami/deck/internal/pubsub"
	"github.com/dev-dami/deck/internal/session"
	"github.com/dev-dami/deck/internal/workspace"
)

// BenchmarkListMessagesPage measures Backend.Messages against a real SQLite
// session containing 2,000 messages, fetching a page of 100 (latest page and
// cursor page).
func BenchmarkListMessagesPage(b *testing.B) {
	ctx := b.Context()
	conn, err := db.Connect(ctx, b.TempDir())
	if err != nil {
		b.Fatal(err)
	}
	defer conn.Close()

	q, cache := db.NewCached(conn)
	defer cache.Close()

	sessions := session.NewService(q, conn)
	messages := message.NewService(q)
	sess, err := sessions.Create(ctx, "bench-page")
	if err != nil {
		b.Fatal(err)
	}

	const total = 2000
	tx, err := conn.BeginTx(ctx, nil)
	if err != nil {
		b.Fatal(err)
	}
	stmt, err := tx.PrepareContext(ctx,
		`INSERT INTO messages (id, session_id, role, parts, model, provider, is_summary_message, created_at, updated_at)
		 VALUES (?, ?, ?, ?, 'claude1', 'claude', 0, ?, ?)`)
	if err != nil {
		b.Fatal(err)
	}
	partsJSON := `[{"type":"text","data":{"text":"This is a realistic assistant message payload with several words of context and reasoning."}},{"type":"finish","data":{"reason":"end_turn","time":1700000000}}]`
	for i := range total {
		role := "assistant"
		if i%2 == 0 {
			role = "user"
		}
		// Include timestamp ties (2 messages per second) to mirror real usage.
		ts := int64(1700000000 + i/2)
		if _, err := stmt.ExecContext(ctx, fmt.Sprintf("m-%05d", i), sess.ID, role, partsJSON, ts, ts); err != nil {
			b.Fatal(err)
		}
	}
	if err := stmt.Close(); err != nil {
		b.Fatal(err)
	}
	if err := tx.Commit(); err != nil {
		b.Fatal(err)
	}

	a := &app.App{
		Sessions:    sessions,
		Messages:    messages,
		Permissions: permission.NewPermissionService(b.TempDir(), false, nil),
	}
	ws := workspace.NewAppWorkspace(a, config.NewTestStore(&config.Config{}))
	rc := newRC()
	events := func(context.Context) <-chan pubsub.Event[any] { return make(chan pubsub.Event[any]) }
	be := NewWith(ws, rc, nil, nil, events, "v", "proj")

	// Prime the cursor for the second page.
	firstPage, more, cursor, err := be.Messages(ctx, sess.ID, "", 100)
	if err != nil || len(firstPage) != 100 || !more || cursor == "" {
		b.Fatalf("prime page failed: len=%d more=%v cursor=%q err=%v", len(firstPage), more, cursor, err)
	}

	b.Run("latest_100_of_2000", func(b *testing.B) {
		b.ReportAllocs()
		b.ResetTimer()
		for b.Loop() {
			page, hasMore, next, err := be.Messages(ctx, sess.ID, "", 100)
			if err != nil || len(page) != 100 || !hasMore || next == "" {
				b.Fatalf("unexpected page: len=%d more=%v next=%q err=%v", len(page), hasMore, next, err)
			}
		}
	})

	b.Run("cursor_100_of_2000", func(b *testing.B) {
		b.ReportAllocs()
		b.ResetTimer()
		for b.Loop() {
			page, hasMore, next, err := be.Messages(ctx, sess.ID, cursor, 100)
			if err != nil || len(page) != 100 || !hasMore || next == "" {
				b.Fatalf("unexpected page: len=%d more=%v next=%q err=%v", len(page), hasMore, next, err)
			}
		}
	})
}

// BenchmarkThemePoll measures the steady-state 5s theme poll step in
// Backend.Events against a real DeckWorkspace when the theme has not changed.
func BenchmarkThemePoll(b *testing.B) {
	b.Setenv("DECK_GLOBAL_CONFIG", b.TempDir())
	store := config.NewTestStore(&config.Config{
		Options: &config.Options{
			TUI: &config.TUIOptions{ActiveTheme: "deck"},
		},
	})
	dw := &workspace.DeckWorkspace{
		AppWorkspace: workspace.NewAppWorkspace(&app.App{}, store),
	}
	events := func(context.Context) <-chan pubsub.Event[any] { return make(chan pubsub.Event[any]) }
	be := NewWith(newCore(), dw, nil, nil, events, "v", "proj")
	tv, _ := be.rc.(themeVersioner)
	prev, ver, _ := tv.ThemeIfChanged(0)
	b.ReportAllocs()
	b.ResetTimer()
	for b.Loop() {
		if _, changed := be.pollTheme(tv, &prev, &ver); changed {
			b.Fatal("unexpected theme change")
		}
	}
}
