-- US-EN01: every entitlement decision records the plan it was made under (who, project, allowed/refused, plan).
-- plan_audit stays append-only (its triggers forbid UPDATE and DELETE), so earlier rows keep a NULL tier.
ALTER TABLE plan_audit ADD COLUMN plan_tier TEXT;
-- A refusal carries a code (limit, project_archived, project_read_only, ...) so clients can tell the cases apart.
ALTER TABLE plan_audit ADD COLUMN code TEXT;
