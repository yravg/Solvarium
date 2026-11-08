// Two demo accounts for local and CI tests. Never in production: see demoRefusal. Each has its own organisation,
// so tests can prove tenant isolation; an owner + member pair is one auth.invite away.
import { createAuth, HttpError } from './auth.mjs';
import { isPgUrl } from './db/index.mjs';

export const DEMO_EMAILS = ['demo1@solvarium.test', 'demo2@solvarium.test'];
const DEFAULT_PASSWORD = 'solvarium-demo-ok'; // public on purpose: only usable behind demoRefusal. 18 characters, so it meets the passphrase rule.
export const demoPassword = (env = process.env) => env.SOLV_DEMO_PASSWORD || DEFAULT_PASSWORD;

/** Why seeding must not run, or null. The VPS API runs on SQLite too, so the dialect alone is not enough. */
export function demoRefusal(db, env = process.env) {
  if (env.NODE_ENV === 'production') return 'NODE_ENV=production';
  if (db.dialect !== 'sqlite' || isPgUrl(env.DATABASE_URL)) return 'database is not SQLite';
  if (env.APP_URL && !/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/|$)/i.test(env.APP_URL)) return 'APP_URL is not local';
  return null;
}

/** Off without SOLV_DEMO_USERS=1. Safe to run twice: an existing account stays, and its trial is renewed so tests can write. */
export async function seedDemoUsers(db, env = process.env) {
  if (env.SOLV_DEMO_USERS !== '1') return { seeded: [] };
  const refused = demoRefusal(db, env);
  if (refused) return { seeded: [], refused };
  const auth = createAuth({ db, signup: 'open' }); // own instance: an invite-only server still gets its demo accounts
  const seeded = [];
  for (const [i, email] of DEMO_EMAILS.entries()) {
    try {
      await auth.signUp({ email, password: demoPassword(env), orgName: `Demo org ${i + 1}`, name: `Demo ${i + 1}` });
      seeded.push(email);
    } catch (e) {
      if (!(e instanceof HttpError) || e.status !== 409) throw e;
      await db.run("UPDATE accounts SET trial_ends_at = ? WHERE id IN (SELECT m.account_id FROM members m JOIN users u ON u.id = m.user_id WHERE u.email = ? AND m.role = 'owner')", new Date(Date.now() + 14 * 86400000).toISOString(), email);
    }
  }
  return { seeded };
}
