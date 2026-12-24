-- Manual rollback (roll back application code first: the template service selects these columns):
--   DROP INDEX IF EXISTS report_templates_name_lower_idx;
--   ALTER TABLE report_templates DROP COLUMN IF EXISTS updated_by;
--   ALTER TABLE report_templates DROP COLUMN IF EXISTS created_by;
--   DELETE FROM _migrations WHERE name = '019_report_templates_ownership.sql';
ALTER TABLE report_templates ADD COLUMN IF NOT EXISTS created_by TEXT;
ALTER TABLE report_templates ADD COLUMN IF NOT EXISTS updated_by TEXT;
UPDATE report_templates t SET name = t.name || ' (' || left(t.id::text, 8) || ')'
 WHERE EXISTS (SELECT 1 FROM report_templates d WHERE lower(d.name) = lower(t.name) AND d.id < t.id);
CREATE UNIQUE INDEX IF NOT EXISTS report_templates_name_lower_idx ON report_templates (lower(name));
