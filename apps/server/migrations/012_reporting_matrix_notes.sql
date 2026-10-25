-- Reporting-matrix cell notes: one free-text note per (region, month) explaining
-- missing, delayed or locked data. No period-lock trigger (notes explain locked data).
-- Manual rollback:
--   DROP TABLE IF EXISTS reporting_matrix_notes;
--   DELETE FROM _migrations WHERE name LIKE '012_%';
CREATE TABLE IF NOT EXISTS reporting_matrix_notes (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), region_id UUID NOT NULL REFERENCES regions(id) ON DELETE CASCADE, period DATE NOT NULL CHECK (period = date_trunc('month', period)::date), note TEXT NOT NULL CHECK (char_length(note) BETWEEN 1 AND 2000), created_by TEXT NOT NULL, updated_by TEXT NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), UNIQUE (region_id, period));
