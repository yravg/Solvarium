-- 009-records-setting.sql for PostgreSQL: widen the kind CHECK (the list holds 'benchmark' too, whichever of 008 and 009 ran first).
ALTER TABLE records DROP CONSTRAINT IF EXISTS records_kind_check;
ALTER TABLE records ADD CONSTRAINT records_kind_check CHECK (kind IN ('project', 'version', 'scenario', 'update', 'session', 'lesson', 'benchmark', 'setting'));
