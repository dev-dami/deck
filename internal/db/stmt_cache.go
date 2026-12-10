package db

import (
	"context"
	"database/sql"
	"sync"
)

// stmtCache lazily prepares and reuses statements for Queries instances built
// with [New] instead of [Prepare], avoiding repeated SQLite SQL parsing and
// bytecode compilation on hot paths. Only used when backed by a *sql.DB
// (outside explicit transactions).
type stmtCache struct {
	mu    sync.RWMutex
	stmts map[string]*sql.Stmt
}

func (q *Queries) cachedStmt(ctx context.Context, query string) *sql.Stmt {
	if q.tx != nil {
		return nil
	}
	sqlDB, ok := q.db.(*sql.DB)
	if !ok {
		return nil
	}
	q.cache.mu.RLock()
	if q.cache.stmts != nil {
		if s := q.cache.stmts[query]; s != nil {
			q.cache.mu.RUnlock()
			return s
		}
	}
	q.cache.mu.RUnlock()

	q.cache.mu.Lock()
	defer q.cache.mu.Unlock()
	if q.cache.stmts == nil {
		q.cache.stmts = make(map[string]*sql.Stmt, 8)
	} else if s := q.cache.stmts[query]; s != nil {
		return s
	}
	s, err := sqlDB.PrepareContext(ctx, query)
	if err != nil {
		return nil
	}
	q.cache.stmts[query] = s
	return s
}

func (c *stmtCache) closeAll() error {
	c.mu.Lock()
	defer c.mu.Unlock()
	var err error
	for k, s := range c.stmts {
		if cerr := s.Close(); cerr != nil && err == nil {
			err = cerr
		}
		delete(c.stmts, k)
	}
	return err
}
