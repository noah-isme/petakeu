-- Region-scoped operator accounts: the DB is the single source of truth for a user's
-- region scope (keyed by JWT `sub`). No rows = unrestricted (backward compatible).
-- ON DELETE RESTRICT (not CASCADE): deleting a region must not silently delete an
-- operator's last scope row and make them unrestricted.
-- Manual rollback:
--   DROP TABLE IF EXISTS user_region_scopes;
--   DELETE FROM _migrations WHERE name LIKE '014_%';
CREATE TABLE IF NOT EXISTS user_region_scopes (user_sub TEXT NOT NULL, region_id UUID NOT NULL REFERENCES regions(id) ON DELETE RESTRICT, created_by TEXT NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), PRIMARY KEY (user_sub, region_id)); CREATE INDEX IF NOT EXISTS user_region_scopes_region_idx ON user_region_scopes(region_id);
