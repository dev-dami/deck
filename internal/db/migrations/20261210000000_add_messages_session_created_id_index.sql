-- +goose Up
-- +goose StatementBegin
-- Covers keyset pagination (WHERE session_id = ? ORDER BY created_at DESC, id DESC)
-- and session message listing without a TEMP B-TREE sort.
CREATE INDEX IF NOT EXISTS idx_messages_session_created_id
    ON messages (session_id, created_at, id);
-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin
DROP INDEX IF EXISTS idx_messages_session_created_id;
-- +goose StatementEnd
