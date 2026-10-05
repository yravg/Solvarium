-- T-15-02: the free trial. Sign-up with a password creates a user and an organisation whose trial ends 14 days later;
-- NULL = no trial (organisations made before this, or from the account menu). password_hash is NULL for link-only users.
ALTER TABLE accounts ADD COLUMN trial_ends_at TEXT;
ALTER TABLE users ADD COLUMN password_hash TEXT;
