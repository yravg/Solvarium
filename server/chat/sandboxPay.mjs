// Sandbox payments for trying credits and plans end to end without Xendit (dev only). SOLV_PAY_SANDBOX=1 turns it on; with
// NODE_ENV=production it stays off (one boot line says so) and its routes do not exist (404).
// On, and with no Xendit keys: POST /api/ai/shell/topup and the plan checkout (billing/routes.mjs) answer this page's URL instead of
// an invoice. GET /api/ai/shell/sandbox-pay/<orderId> is a small test page; its buttons POST { outcome: 'paid'|'failed'|'expired' }
// to the same URL, which runs applyOrder() (topup.mjs), the code the verified Xendit callback runs. Only the user who started the
// order sees or pays it; a cross-site write is refused by index.mjs (csrfProblem) like every other cookie-borne write.
import { randomBytes, randomUUID } from 'node:crypto';
import { HttpError } from '../auth.mjs';
import { sandboxProvider } from '../billing.mjs';
import { applyOrder } from './topup.mjs';

export const PLAN_PREFIX = 'solv-plan-';
const OUTCOMES = ['paid', 'failed', 'expired'];
const esc = (s) => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const group = (n) => String(Math.round(Number(n))).replace(/\B(?=(\d{3})+$)/g, '.');
export const money = (amount, currency) => (currency === 'IDR' ? 'Rp' + group(amount) : Number(amount).toFixed(2).replace(/\.00$/, '') + ' ' + currency);

/** null when off. env: SOLV_PAY_SANDBOX, NODE_ENV. log: one line at boot when production refuses it. */
export function createSandboxPay({ db, ledger, env = process.env, now = () => Date.now(), log = console.warn }) {
  if (env.SOLV_PAY_SANDBOX !== '1') return null;
  if (env.NODE_ENV === 'production') { log('SOLV_PAY_SANDBOX is ignored: sandbox payments are refused with NODE_ENV=production.'); return null; }
  const planProvider = sandboxProvider(randomBytes(32).toString('hex')); // signs the plan events this process hands to handleWebhook
  const url = (orderId) => '/api/ai/shell/sandbox-pay/' + orderId;
  const own = async (user, orderId) => {
    const o = await db.get('SELECT * FROM chat_orders WHERE id = ?', String(orderId));
    if (!o || o.user_id !== user.id) throw new HttpError(404, 'Order not found.');
    return o;
  };

  function page(o, nonce) {
    const what = o.kind === 'plan' ? `${o.pack[0].toUpperCase() + o.pack.slice(1)} plan, 1 month` : `${group(o.credits)} credits`;
    const done = o.status !== 'pending';
    return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Test payment</title>
<style>:root{--bg:#f4f7f5;--card:#fff;--ink:#1d2b25;--mute:#5b6b64;--line:#d6e2dc;--accent:#3aa57a;--warn:#fff4d6;--warn-line:#e7c66b}
@media (prefers-color-scheme:dark){:root{--bg:#121816;--card:#1b2320;--ink:#e6efe9;--mute:#9aaba3;--line:#2c3833;--warn:#3a3218;--warn-line:#8a7430}}
body{margin:0;background:var(--bg);color:var(--ink);font:14px/1.45 system-ui,-apple-system,"Segoe UI",sans-serif}
main{max-width:420px;margin:32px auto;padding:0 16px}.card{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:18px 20px}
.banner{background:var(--warn);border:1px solid var(--warn-line);border-radius:10px;padding:8px 12px;margin-bottom:14px;font-weight:600}
h1{font-size:18px;margin:0 0 4px}.amount{font-size:26px;font-weight:700;margin:6px 0 2px}dl{display:grid;grid-template-columns:auto 1fr;gap:4px 12px;margin:12px 0}dt{color:var(--mute)}dd{margin:0}
.row{display:flex;gap:8px;flex-wrap:wrap;margin-top:14px}button{font:inherit;padding:8px 14px;border-radius:8px;border:1px solid var(--line);background:var(--card);color:var(--ink);cursor:pointer}
button.pay{background:var(--accent);border-color:var(--accent);color:#fff;font-weight:600}button:disabled{opacity:.5;cursor:default}#msg{margin-top:12px;min-height:1.4em}a{color:var(--accent)}</style></head>
<body><main><div class="banner" role="note">Test payment - no money moves</div><div class="card">
<h1>Solvarium</h1><div class="amount" data-testid="sandbox-amount">${esc(money(o.amount, o.currency))}</div>
<dl><dt>For</dt><dd>${esc(what)}</dd><dt>Method</dt><dd>${esc(o.method)}</dd><dt>Order</dt><dd>${esc(o.id)}</dd><dt>Status</dt><dd id="status">${esc(o.status)}</dd></dl>
<div class="row"><button class="pay" data-o="paid"${done ? ' disabled' : ''}>Pay</button><button data-o="failed"${done ? ' disabled' : ''}>Fail</button><button data-o="expired"${done ? ' disabled' : ''}>Let it expire</button></div>
<p id="msg" role="status" aria-live="polite"></p><p><a href="/">Back to Solvarium</a> (or close this tab: the app picks up the result by itself)</p></div></main>
<script nonce="${nonce}">
for (const b of document.querySelectorAll('button[data-o]')) b.addEventListener('click', async () => {
  for (const x of document.querySelectorAll('button[data-o]')) x.disabled = true;
  const msg = document.getElementById('msg');
  try {
    const r = await fetch(location.pathname, { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ outcome: b.dataset.o }) });
    const j = await r.json();
    if (!r.ok) throw new Error(j.error || ('HTTP ' + r.status));
    document.getElementById('status').textContent = j.status;
    msg.textContent = j.status === 'paid' ? 'Paid. Return to Solvarium.' : j.status === 'failed' ? 'Payment failed. Nothing was charged.' : 'The payment expired. Nothing was charged.';
  } catch (e) { msg.textContent = 'Could not record the result: ' + e.message; for (const x of document.querySelectorAll('button[data-o]')) x.disabled = false; }
});
</script></body></html>`;
  }

  const sandbox = {
    url,
    /** A plan checkout paid on the sandbox page. -> the page URL. */
    async planOrder({ user, accountId, tier, amountCents, currency }) {
      const id = PLAN_PREFIX + randomUUID();
      await db.run("INSERT INTO chat_orders (id, wallet, user_id, pack, credits, amount, method, status, invoice_url, created_at, kind, currency) VALUES (?, ?, ?, ?, 0, ?, 'sandbox', 'pending', ?, ?, 'plan', ?)",
        id, 'o:' + Number(accountId), user.id, tier, Math.round(Number(amountCents) / 100), url(id), new Date(now()).toISOString(), currency);
      return url(id);
    },
    routes: [
      ['GET', /^\/api\/ai\/shell\/sandbox-pay\/([\w-]+)$/, async ({ user, m, res }) => {
        const o = await own(user, m[1]);
        const nonce = randomBytes(16).toString('base64');
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer',
          'content-security-policy': `default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-${nonce}'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'` });
        res.end(page(o, nonce));
        return null;
      }, true],
      ['POST', /^\/api\/ai\/shell\/sandbox-pay\/([\w-]+)$/, async ({ user, m, body }) => {
        const o = await own(user, m[1]);
        if (!OUTCOMES.includes(body.outcome)) throw new HttpError(400, 'outcome is paid, failed or expired.');
        const r = await applyOrder(db, ledger, o.id, body.outcome, { now, planProvider });
        if (r.status !== 200) throw new HttpError(r.status, r.result);
        const after = await db.get('SELECT status, credits FROM chat_orders WHERE id = ?', o.id);
        return { orderId: o.id, status: after.status, credits: Number(after.credits), result: r.result };
      }, true],
    ],
  };
  return sandbox;
}
