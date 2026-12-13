// Transactional mail (D2 magic link): the sender is chosen by environment, never by code. Usage: npm run test:server-mail
import { mailerFromEnv } from '../../server/mail.mjs';
import { createAuth } from '../../server/auth.mjs';
import { openTestDb } from '../../server/db/index.mjs';

let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const recorder = (status = 200) => { const calls = []; const t = async (url, o) => { calls.push({ url, ...o, body: o.body ? JSON.parse(o.body) : null }); return { status, json: { id: 'm1' } }; }; t.calls = calls; return t; };
const msg = { to: 'ana@example.com', subject: 'Your link', text: 'Sign in: http://x/?signin=TOKEN' };

console.log('provider chosen by environment');
{
  const t = recorder();
  const m = mailerFromEnv({ MAIL_PROVIDER: 'resend', MAIL_API_KEY: 'test-mail-key', MAIL_FROM: 'SchedMate <no-reply@example.com>' }, { transport: t });
  await m.send(msg);
  const c = t.calls[0];
  ok(m.name === 'resend' && c.url === 'https://api.resend.com/emails' && c.headers.authorization === 'Bearer test-mail-key' && c.body.to[0] === 'ana@example.com' && c.body.from.includes('no-reply@example.com') && c.body.text === msg.text, 'resend: POST /emails with bearer key, from, to, subject and text');
  const t2 = recorder();
  await mailerFromEnv({ MAIL_PROVIDER: 'postmark', MAIL_API_KEY: 'pm-key', MAIL_FROM: 'a@example.com' }, { transport: t2 }).send(msg);
  ok(t2.calls[0].url === 'https://api.postmarkapp.com/email' && t2.calls[0].headers['x-postmark-server-token'] === 'pm-key' && t2.calls[0].body.To === 'ana@example.com', 'postmark: server token header, To / From / TextBody');
  let err = null; try { await mailerFromEnv({ MAIL_PROVIDER: 'resend', MAIL_API_KEY: 'SECRET-MAIL-KEY', MAIL_FROM: 'a@example.com' }, { transport: recorder(500) }).send(msg); } catch (e) { err = e; }
  ok(err && !String(err.message).includes('SECRET-MAIL-KEY') && /500/.test(err.message), 'a provider failure throws without the key');
  let miss = null; try { mailerFromEnv({ MAIL_PROVIDER: 'resend', MAIL_API_KEY: 'k' }); } catch (e) { miss = e; }
  ok(miss && /MAIL_FROM/.test(miss.message), 'a provider without MAIL_FROM is refused at start');
}

console.log('fallback when unset');
{
  const lines = []; const log = (...a) => lines.push(a.join(' '));
  const m = mailerFromEnv({}, { log });
  await m.send(msg);
  ok(m.name === 'none' && lines.length === 1 && lines[0].includes('ana@example.com') && !lines[0].includes('TOKEN'), 'no provider: a no-op that logs recipient and subject, never the sign-in link');
  const c = mailerFromEnv({ MAIL_PROVIDER: 'console' }, { log: (...a) => lines.push(a.join(' ')) });
  await c.send(msg);
  ok(c.name === 'console' && lines[1].includes('ana@example.com') && !lines[1].includes('TOKEN'), 'MAIL_PROVIDER=console: recipient and subject, never the sign-in code or link');
  const cf = mailerFromEnv({ MAIL_PROVIDER: 'console-full' }, { log: (...a) => lines.push(a.join(' ')) });
  await cf.send(msg);
  ok(cf.name === 'console-full' && lines[2].includes('TOKEN'), 'MAIL_PROVIDER=console-full (development, tests): prints the whole message');
  let bad = null; try { mailerFromEnv({ MAIL_PROVIDER: 'nope' }); } catch (e) { bad = e; }
  ok(bad && /unknown/.test(bad.message), 'an unknown provider name is refused');
}

console.log('magic link uses the configured sender');
{
  const db = await openTestDb(); const t = recorder();
  const auth = createAuth({ db, mailer: mailerFromEnv({ MAIL_PROVIDER: 'resend', MAIL_API_KEY: 'k', MAIL_FROM: 'a@example.com' }, { transport: t }) });
  await auth.requestLink('ana@example.com');
  ok(t.calls.length === 1 && /signin=[\w-]+/.test(t.calls[0].body.text) && /code: \d{6}/.test(t.calls[0].body.text) && t.calls[0].body.subject === 'Your Solvarium sign-in code', 'requestLink sends the code and the link through the HTTP provider');
  const db2 = await openTestDb();
  const auth2 = createAuth({ db: db2, mailer: { send: async (m) => t.calls.push({ body: m }) }, appUrl: 'https://solvarium.example' });
  await auth2.requestLink('bo@example.com');
  ok(/https:\/\/solvarium\.example\/login\?signin=/.test(t.calls.at(-1).body.text), 'the mailed link follows appUrl (APP_URL on the instance) and lands on /login, never localhost');
  await db2.close();
  await db.close();
}

if (fails) { console.log(`\n${fails} failed`); process.exit(1); }
console.log('\nall mail checks passed');
