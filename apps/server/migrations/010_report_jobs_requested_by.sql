-- Per-user report scoping: record who requested each report job.
-- Scheduled jobs use the sentinel 'system:scheduler'; legacy rows stay NULL (admin-only).
-- Manual rollback:
--   DROP INDEX IF EXISTS report_jobs_requested_by_idx;
--   ALTER TABLE report_jobs DROP COLUMN IF EXISTS requested_by;
--   DELETE FROM _migrations WHERE name LIKE '010_%';
ALTER TABLE report_jobs ADD COLUMN IF NOT EXISTS requested_by TEXT;
CREATE INDEX IF NOT EXISTS report_jobs_requested_by_idx ON report_jobs(requested_by, requested_at DESC);
