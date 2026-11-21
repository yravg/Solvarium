// Launch prep: optional live Paddle sandbox ping. Without the owner keys this suite SKIPs (exit 0).
// With PADDLE_API_KEY (+ optional PADDLE_ENV=sandbox) it GETs /event-types on sandbox-api.paddle.com and
// checks a 200 + a non-empty data list. Never prints the key. See docs/handoff/launch-blockers-2026-11-14.md.
import { PADDLE_HOSTS } from '../../server/billing/paddle.mjs';

const key = process.env.PADDLE_API_KEY || '';
const env = process.env.PADDLE_ENV || 'sandbox';
const host = PADDLE_HOSTS[env];

if (!key) {
  console.log('SKIP  Paddle live sandbox: set PADDLE_API_KEY (and PADDLE_ENV=sandbox) to ping sandbox-api.paddle.com');
  process.exit(0);
}
if (!host) {
  console.error('FAIL  PADDLE_ENV must be sandbox or production');
  process.exit(1);
}

const url = host + '/event-types';
const res = await fetch(url, {
  headers: { authorization: 'Bearer ' + key, 'paddle-version': '1', accept: 'application/json' },
});
const body = await res.text();
let data;
try { data = JSON.parse(body); } catch { data = null; }
if (!res.ok) {
  console.error('FAIL  Paddle ' + env + ' GET /event-types → ' + res.status + (data && data.error && data.error.detail ? ': ' + data.error.detail : ''));
  process.exit(1);
}
const n = Array.isArray(data && data.data) ? data.data.length : 0;
if (!n) {
  console.error('FAIL  Paddle answered 200 but data was empty');
  process.exit(1);
}
console.log('OK  Paddle ' + env + ' reachable: ' + n + ' event types (key not printed)');
process.exit(0);
