-- 020-approver-role.sql for PostgreSQL: widen the role CHECK of members and invites (FEAT-20 / COL-002).
ALTER TABLE members DROP CONSTRAINT IF EXISTS members_role_check;
ALTER TABLE members ADD CONSTRAINT members_role_check CHECK (role IN ('owner', 'editor', 'approver', 'viewer'));
ALTER TABLE invites DROP CONSTRAINT IF EXISTS invites_role_check;
ALTER TABLE invites ADD CONSTRAINT invites_role_check CHECK (role IN ('owner', 'editor', 'approver', 'viewer'));
