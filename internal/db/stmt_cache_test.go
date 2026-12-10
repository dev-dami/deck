package db

import (
	"context"
	"database/sql"
	"sync"
	"sync/atomic"
	"testing"

	"github.com/stretchr/testify/require"
)

func TestListMessagesPageNegativeLimitDoesNotPanic(t *testing.T) {
	t.Parallel()

	ctx := t.Context()
	conn, err := Connect(ctx, t.TempDir())
	require.NoError(t, err)
	t.Cleanup(func() { _ = conn.Close() })

	q := New(conn)
	sess, err := q.CreateSession(ctx, CreateSessionParams{ID: "s-neg", Title: "neg"})
	require.NoError(t, err)
	_, err = q.CreateMessage(ctx, CreateMessageParams{
		ID:        "m-1",
		SessionID: sess.ID,
		Role:      "user",
		Parts:     `[]`,
	})
	require.NoError(t, err)

	latest, err := q.ListMessagesPageLatest(ctx, ListMessagesPageLatestParams{
		SessionID: sess.ID,
		Limit:     -1,
	})
	require.NoError(t, err)
	require.Len(t, latest, 1)

	before, err := q.ListMessagesPageBefore(ctx, ListMessagesPageBeforeParams{
		SessionID: sess.ID,
		CreatedAt: latest[0].CreatedAt + 10,
		ID:        "z",
		Limit:     -5,
	})
	require.NoError(t, err)
	require.Len(t, before, 1)
}

type countingDBTX struct {
	inner       *sql.DB
	prepares    atomic.Int64
	directCalls atomic.Int64
	onPrepare   func(ctx context.Context, query string)
}

func (c *countingDBTX) ExecContext(ctx context.Context, query string, args ...interface{}) (sql.Result, error) {
	c.directCalls.Add(1)
	return c.inner.ExecContext(ctx, query, args...)
}

func (c *countingDBTX) PrepareContext(ctx context.Context, query string) (*sql.Stmt, error) {
	c.prepares.Add(1)
	if c.onPrepare != nil {
		c.onPrepare(ctx, query)
	}
	return c.inner.PrepareContext(ctx, query)
}

func (c *countingDBTX) QueryContext(ctx context.Context, query string, args ...interface{}) (*sql.Rows, error) {
	c.directCalls.Add(1)
	return c.inner.QueryContext(ctx, query, args...)
}

func (c *countingDBTX) QueryRowContext(ctx context.Context, query string, args ...interface{}) *sql.Row {
	c.directCalls.Add(1)
	return c.inner.QueryRowContext(ctx, query, args...)
}

func TestStmtCacheLifecycleAndPostCloseBypass(t *testing.T) {
	t.Parallel()

	ctx := t.Context()
	conn, err := Connect(ctx, t.TempDir())
	require.NoError(t, err)
	t.Cleanup(func() { _ = conn.Close() })

	spy := &countingDBTX{inner: conn}
	q, cache := NewCached(spy)

	sess, err := q.CreateSession(ctx, CreateSessionParams{ID: "s-cache", Title: "cache"})
	require.NoError(t, err)
	_, err = q.CreateMessage(ctx, CreateMessageParams{
		ID:        "m-1",
		SessionID: sess.ID,
		Role:      "user",
		Parts:     `[]`,
	})
	require.NoError(t, err)

	// Repeated query reuses the cached prepared statement without re-preparing.
	preparesBefore := spy.prepares.Load()
	for range 3 {
		msgs, err := q.ListMessagesPageLatest(ctx, ListMessagesPageLatestParams{
			SessionID: sess.ID,
			Limit:     10,
		})
		require.NoError(t, err)
		require.Len(t, msgs, 1)
	}
	require.Equal(t, preparesBefore+1, spy.prepares.Load(), "should prepare query once and reuse")
	require.Zero(t, spy.directCalls.Load(), "cached path should execute via prepared stmt")

	// Close releases cached statements and disables further caching.
	require.NoError(t, cache.Close())

	preparesAtClose := spy.prepares.Load()
	msgs, err := q.ListMessagesPageLatest(ctx, ListMessagesPageLatestParams{
		SessionID: sess.ID,
		Limit:     10,
	})
	require.NoError(t, err)
	require.Len(t, msgs, 1)

	got, err := q.GetMessage(ctx, "m-1")
	require.NoError(t, err)
	require.Equal(t, "m-1", got.ID)

	require.NoError(t, q.DeleteMessage(ctx, "m-1"))

	require.Equal(t, preparesAtClose, spy.prepares.Load(), "post-Close queries must not prepare new statements")
	require.Equal(t, int64(3), spy.directCalls.Load(), "post-Close queries must execute directly on underlying DBTX")
}

func TestStmtCachePrepareOutsideLockAndConcurrentClose(t *testing.T) {
	t.Parallel()

	ctx := t.Context()
	conn, err := Connect(ctx, t.TempDir())
	require.NoError(t, err)
	t.Cleanup(func() { _ = conn.Close() })

	inPrepare := make(chan struct{})
	releasePrepare := make(chan struct{})
	var once sync.Once
	spy := &countingDBTX{
		inner: conn,
		onPrepare: func(context.Context, string) {
			once.Do(func() {
				close(inPrepare)
				<-releasePrepare
			})
		},
	}

	q, cache := NewCached(spy)

	done := make(chan error, 1)
	go func() {
		_, err := q.ListSessions(ctx)
		done <- err
	}()

	// Wait until PrepareContext is running, then call Close() concurrently.
	// If Close() blocked on a lock held across PrepareContext, this would deadlock.
	<-inPrepare
	require.NoError(t, cache.Close())
	close(releasePrepare)

	require.NoError(t, <-done)

	// Confirm the in-flight statement was not retained in the cache.
	cache.mu.RLock()
	remaining := len(cache.stmts)
	cache.mu.RUnlock()
	require.Zero(t, remaining)
}

func TestStmtCacheConcurrentRaceSafety(t *testing.T) {
	t.Parallel()

	ctx := t.Context()
	conn, err := Connect(ctx, t.TempDir())
	require.NoError(t, err)
	t.Cleanup(func() { _ = conn.Close() })

	q, cache := NewCached(conn)
	sess, err := q.CreateSession(ctx, CreateSessionParams{ID: "s-race", Title: "race"})
	require.NoError(t, err)
	_, err = q.CreateMessage(ctx, CreateMessageParams{
		ID:        "m-race",
		SessionID: sess.ID,
		Role:      "user",
		Parts:     `[]`,
	})
	require.NoError(t, err)

	var wg sync.WaitGroup
	for range 8 {
		wg.Add(1)
		go func() {
			defer wg.Done()
			for range 20 {
				// Errors from sql: statement is closed during concurrent Close are fine,
				// but there must be no panics or data races.
				_, _ = q.ListMessagesPageLatest(ctx, ListMessagesPageLatestParams{
					SessionID: sess.ID,
					Limit:     10,
				})
				_, _ = q.GetMessage(ctx, "m-race")
			}
		}()
	}
	wg.Add(1)
	go func() {
		defer wg.Done()
		_ = cache.Close()
	}()
	wg.Wait()

	// After Close completes, subsequent queries cleanly succeed via direct fallback.
	msgs, err := q.ListMessagesPageLatest(ctx, ListMessagesPageLatestParams{
		SessionID: sess.ID,
		Limit:     10,
	})
	require.NoError(t, err)
	require.Len(t, msgs, 1)
}
