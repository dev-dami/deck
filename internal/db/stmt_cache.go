package db

import (
	"context"
	"database/sql"
	"sync"
)

var _ DBTX = (*StmtCache)(nil)

// StmtCache is a [DBTX] wrapper that lazily prepares and reuses SQL statements
// by query string, avoiding repeated SQLite SQL parsing and bytecode
// compilation on hot paths. Call [StmtCache.Close] to release all cached
// statements; after Close, queries execute directly against the underlying
// DBTX without preparing or leaking new statements.
type StmtCache struct {
	db     DBTX
	mu     sync.RWMutex
	stmts  map[string]*sql.Stmt
	closed bool
}

// NewStmtCache wraps db with a lazy prepared-statement cache.
func NewStmtCache(db DBTX) *StmtCache {
	return &StmtCache{
		db:    db,
		stmts: make(map[string]*sql.Stmt, 8),
	}
}

// NewCached returns a [Queries] backed by a lazy prepared-statement cache
// along with the [StmtCache] so callers can close cached statements when done.
func NewCached(db DBTX) (*Queries, *StmtCache) {
	c := NewStmtCache(db)
	return New(c), c
}

// ExecContext implements [DBTX].
func (c *StmtCache) ExecContext(ctx context.Context, query string, args ...interface{}) (sql.Result, error) {
	if s := c.get(ctx, query); s != nil {
		return s.ExecContext(ctx, args...)
	}
	return c.db.ExecContext(ctx, query, args...)
}

// PrepareContext implements [DBTX].
func (c *StmtCache) PrepareContext(ctx context.Context, query string) (*sql.Stmt, error) {
	return c.db.PrepareContext(ctx, query)
}

// QueryContext implements [DBTX].
func (c *StmtCache) QueryContext(ctx context.Context, query string, args ...interface{}) (*sql.Rows, error) {
	if s := c.get(ctx, query); s != nil {
		return s.QueryContext(ctx, args...)
	}
	return c.db.QueryContext(ctx, query, args...)
}

// QueryRowContext implements [DBTX].
func (c *StmtCache) QueryRowContext(ctx context.Context, query string, args ...interface{}) *sql.Row {
	if s := c.get(ctx, query); s != nil {
		return s.QueryRowContext(ctx, args...)
	}
	return c.db.QueryRowContext(ctx, query, args...)
}

// Close releases all cached statements and marks the cache closed. Subsequent
// calls execute directly against the underlying DBTX without preparing new
// statements.
func (c *StmtCache) Close() error {
	c.mu.Lock()
	c.closed = true
	stmts := c.stmts
	c.stmts = nil
	c.mu.Unlock()

	var err error
	for _, s := range stmts {
		if cerr := s.Close(); cerr != nil && err == nil {
			err = cerr
		}
	}
	return err
}

func (c *StmtCache) get(ctx context.Context, query string) *sql.Stmt {
	// Never cache statements bound to an explicit transaction.
	if _, isTx := c.db.(*sql.Tx); isTx {
		return nil
	}

	c.mu.RLock()
	if c.closed {
		c.mu.RUnlock()
		return nil
	}
	if s := c.stmts[query]; s != nil {
		c.mu.RUnlock()
		return s
	}
	c.mu.RUnlock()

	// Prepare outside the lock so concurrent queries and Close are not blocked
	// across SQLite compilation.
	s, err := c.db.PrepareContext(ctx, query)
	if err != nil {
		return nil
	}

	c.mu.Lock()
	if c.closed {
		c.mu.Unlock()
		_ = s.Close()
		return nil
	}
	if existing := c.stmts[query]; existing != nil {
		c.mu.Unlock()
		_ = s.Close()
		return existing
	}
	if c.stmts == nil {
		c.stmts = make(map[string]*sql.Stmt, 8)
	}
	c.stmts[query] = s
	c.mu.Unlock()
	return s
}
