-- Idempotent IRF alerts: one row per (region, period, category); `channels` records
-- where the alert has been delivered, so a failed send stays pending and is retried.
-- Manual rollback:
--   DROP TABLE IF EXISTS fiscal_alert_events;
--   DELETE FROM _migrations WHERE name LIKE '011_%';
CREATE TABLE IF NOT EXISTS fiscal_alert_events (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), region_id UUID NOT NULL REFERENCES regions(id) ON DELETE CASCADE, period DATE NOT NULL CHECK (period = date_trunc('month', period)::date), category TEXT NOT NULL CHECK (category IN ('red','orange')), irf NUMERIC(5,2) NOT NULL, reasons JSONB NOT NULL DEFAULT '[]'::jsonb, channels TEXT[] NOT NULL DEFAULT ARRAY[]::text[], created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), UNIQUE (region_id, period, category));
CREATE INDEX IF NOT EXISTS fiscal_alert_events_created_idx ON fiscal_alert_events(created_at DESC);
CREATE INDEX IF NOT EXISTS fiscal_alert_events_unsent_idx ON fiscal_alert_events(period) WHERE NOT ('email' = ANY(channels));
