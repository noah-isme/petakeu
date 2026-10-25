-- Per-user saved views (named URL filter sets) for /map and /analytics.
-- The unique constraint's index already serves (user_sub, page) lookups; no extra index.
-- Manual rollback:
--   DROP TABLE IF EXISTS saved_views;
--   DELETE FROM _migrations WHERE name LIKE '013_%';
CREATE TABLE IF NOT EXISTS saved_views (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), user_sub TEXT NOT NULL, page TEXT NOT NULL CHECK (page IN ('map','analytics')), name TEXT NOT NULL CHECK (char_length(name) BETWEEN 1 AND 80), params JSONB NOT NULL DEFAULT '{}'::jsonb, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), UNIQUE (user_sub, page, name));
