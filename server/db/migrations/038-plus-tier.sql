-- Plus tier and the 20-project online cap (owner D8 amended, 2026-11-08): every plan holds at most 20 active projects
-- online; the desktop / local build has no plans table and stays unlimited. Only the seeded limits move, so a value an
-- admin already changed (Admin · Plans) is kept. Plus has no archive allowance, like Pro (NULL = unlimited).
UPDATE plans SET active_limit = 20 WHERE tier = 'free' AND active_limit = 2;
UPDATE plans SET active_limit = 20 WHERE tier = 'pro' AND active_limit IS NULL;
INSERT INTO plans (tier, active_limit, archives_per_week) VALUES ('plus', 20, NULL);
