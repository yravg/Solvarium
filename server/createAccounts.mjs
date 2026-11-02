// Create named accounts, or set the password of an existing one. Run by the owner: node server/createAccounts.mjs <accounts.json> [db file]
// The JSON holds passwords, so it stays out of the repo. Sign-up is open here on purpose: this runs with direct database access only.
import { readFileSync } from 'node:fs';
import { createAuth, hashPassword, HttpError } from './auth.mjs';
import { openDb, databaseTarget } from './db/index.mjs';

const [file, dbFile] = process.argv.slice(2);
if (!file) { console.error('usage: node server/createAccounts.mjs <accounts.json> [db file]'); process.exit(2); }
const list = JSON.parse(readFileSync(file, 'utf8'));
const db = await openDb(databaseTarget(dbFile));
const auth = createAuth({ db, signup: 'open' });
for (const a of list) {
  try {
    await auth.signUp(a);
    console.log('created ' + a.email);
  } catch (e) {
    if (!(e instanceof HttpError) || e.status !== 409) throw e;
    const email = a.email.trim().toLowerCase();
    await db.tx(async (t) => {
      await t.run('UPDATE users SET password_hash = ? WHERE email = ?', hashPassword(a.password), email);
      await t.run('DELETE FROM sessions WHERE user_id = (SELECT id FROM users WHERE email = ?)', email); // same rule as a password reset
    });
    console.log('password set ' + a.email);
  }
}
await db.close();
