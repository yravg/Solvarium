-- 008-records-benchmark.sql for PostgreSQL: a CHECK can be replaced in place, so no table rebuild.
ALTER TABLE records DROP CONSTRAINT IF EXISTS records_kind_check;
ALTER TABLE records ADD CONSTRAINT records_kind_check CHECK (kind IN ('project', 'version', 'scenario', 'update', 'session', 'lesson', 'benchmark'));
