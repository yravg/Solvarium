// Credits ledger of the chat shell (chat-contract.md, CHS-050..057, 081). Two wallets per user: personal 'u:<user id>' and the
// organisation's 'o:<account id>'. Each wallet has three buckets, spent in this order: starter (50 once, expires), monthly (the
// plan's credits, no roll-over) and purchased. chat_wallets holds the buckets now; chat_ledger is the append-only history and
// every change of a bucket writes exactly one ledger row with the balance after it. A bucket never goes below zero (CHECK).
// Every read-check-write runs in db.tx with the organisation locked (t.lockAccount) and the wallet row read FOR UPDATE, so
// parallel turns of one wallet queue up (SQLite: BEGIN IMMEDIATE already serialises every writer).
import { STARTER, MONTHLY } from './limits.mjs';

const BUCKETS = ['starter', 'monthly', 'purchased'];
export const personalWallet = (userId) => 'u:' + userId;
export const orgWallet = (orgId) => 'o:' + Number(orgId);
const orgOf = (id) => (/^o:(\d+)$/.exec(id) || [])[1];
const sum = (w) => w.starter + w.monthly + w.purchased;
const num = (r) => ({ ...r, starter: Number(r.starter), monthly: Number(r.monthly), purchased: Number(r.purchased) });

export function createLedger({ db, now = () => Date.now() }) {
  const iso = (ms = 0) => new Date(now() + ms).toISOString();

  /** Append one ledger row and move the buckets by delta { starter, monthly, purchased }. Returns the wallet after it. */
  async function append(t, w, kind, delta, { model = null, note = null, ref = null } = {}) {
    const next = { ...w };
    for (const b of BUCKETS) next[b] = w[b] + (delta[b] || 0);
    if (BUCKETS.some(b => next[b] < 0)) throw new Error('chat ledger: a bucket would go below zero'); // never reached: callers cap first
    await t.run('UPDATE chat_wallets SET starter = ?, monthly = ?, purchased = ? WHERE id = ?', next.starter, next.monthly, next.purchased, w.id);
    await t.run('INSERT INTO chat_ledger (wallet, at, kind, credits, starter, monthly, purchased, balance, model, note, ref) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      w.id, iso(), kind, sum(next) - sum(w), delta.starter || 0, delta.monthly || 0, delta.purchased || 0, sum(next), model, note, ref);
    return next;
  }

  /** Lock and load a wallet, creating it on first use (a new personal wallet decides the starter grant once), then apply what time
   *  changed: an expired starter, and on an organisation wallet the plan's monthly credits for this month. ctx: { email, device, userId, plan } */
  async function open(t, id, ctx = {}) {
    const org = orgOf(id);
    if (org) await t.lockAccount(Number(org));
    await t.run('INSERT INTO chat_wallets (id, created_at) VALUES (?, ?) ON CONFLICT (id) DO NOTHING', id, iso());
    let w = num(await t.get('SELECT * FROM chat_wallets WHERE id = ?' + t.forUpdate, id));
    // decided once per user: the first open that knows the email (a top-up callback may have created the wallet before)
    if (!org && ctx.email && !(await t.get('SELECT key FROM chat_starter_claims WHERE user_id = ? LIMIT 1', ctx.userId))) {
      // once per verified email and once per device: both claims must be new; the email is spent either way
      const byEmail = await t.get("INSERT INTO chat_starter_claims (kind, key, user_id, at) VALUES ('email', ?, ?, ?) ON CONFLICT (kind, key) DO NOTHING RETURNING key", String(ctx.email).trim().toLowerCase(), ctx.userId, iso());
      const device = String(ctx.device || '').trim().slice(0, 128);
      const byDevice = byEmail && (!device || await t.get("INSERT INTO chat_starter_claims (kind, key, user_id, at) VALUES ('device', ?, ?, ?) ON CONFLICT (kind, key) DO NOTHING RETURNING key", device, ctx.userId, iso()));
      if (byEmail && byDevice) {
        const until = iso(STARTER.days * 86400000);
        await t.run('UPDATE chat_wallets SET starter_expires_at = ? WHERE id = ?', until, id);
        w = await append(t, { ...w, starter_expires_at: until }, 'starter', { starter: STARTER.credits }, { note: 'Starter credits' });
      }
    }
    if (w.starter > 0 && w.starter_expires_at && w.starter_expires_at <= iso()) w = await append(t, w, 'expire', { starter: -w.starter }, { note: 'Starter credits expired' });
    if (org && 'plan' in ctx) {
      const period = iso().slice(0, 7), grant = MONTHLY[ctx.plan] || 0;
      if (w.monthly_period !== (grant ? period : null)) {
        if (w.monthly > 0) w = await append(t, w, 'expire', { monthly: -w.monthly }, { note: 'Monthly credits do not roll over' });
        if (grant) w = await append(t, w, 'monthly', { monthly: grant }, { note: 'Monthly credits, ' + ctx.plan + ' ' + period });
        await t.run('UPDATE chat_wallets SET monthly_period = ? WHERE id = ?', grant ? period : null, id);
        w.monthly_period = grant ? period : null;
      }
    }
    return w;
  }

  /** Take up to n credits in spend order (starter, monthly, purchased); returns the negative delta per bucket and the total taken. */
  const take = (w, n) => {
    const d = {}; let left = n;
    for (const b of BUCKETS) { const x = Math.min(left, w[b]); d[b] = -x; left -= x; }
    return { delta: d, taken: n - left };
  };

  const ledger = {
    open,
    /** Public Wallet shape of the contract. */
    view: (w) => ({ balance: sum(w), starter: w.starter, monthly: w.monthly, purchased: w.purchased, starterExpiresAt: w.starter > 0 ? w.starter_expires_at || null : null }),
    /** Reserve credits for one column: all or nothing. false when the balance is short. Call inside db.tx after open(). */
    async hold(t, w, holdId, credits, model) {
      if (sum(w) < credits) return false;
      const { delta } = take(w, credits);
      await t.run("INSERT INTO chat_holds (id, wallet, starter, monthly, purchased, status, at) VALUES (?, ?, ?, ?, ?, 'held', ?)", holdId, w.id, -delta.starter, -delta.monthly, -delta.purchased, iso());
      return append(t, w, 'hold', delta, { model, ref: holdId, note: 'Reserved' });
    },
    /** Settle a hold at the real cost: the unused part goes back to the buckets it came from (purchased first), a cost above the hold
     *  is taken from what is left, never below zero. Runs once per hold. -> { charged, wallet } | null when it was not held. */
    async settle(holdId, cost, model) {
      return db.tx(async (t) => {
        const h0 = await t.get('SELECT wallet FROM chat_holds WHERE id = ?', holdId);
        if (!h0) return null;
        let w = await open(t, h0.wallet);
        const h = await t.get("UPDATE chat_holds SET status = 'settled' WHERE id = ? AND status = 'held' RETURNING *", holdId);
        if (!h) return null;
        const held = { starter: Number(h.starter), monthly: Number(h.monthly), purchased: Number(h.purchased) };
        const total = held.starter + held.monthly + held.purchased;
        let charged;
        if (cost <= total) {
          const back = {}; let refund = total - cost;
          for (const b of [...BUCKETS].reverse()) { const x = Math.min(refund, held[b]); back[b] = x; refund -= x; }
          w = await append(t, w, 'settle', back, { model, ref: holdId, note: 'Spent ' + cost });
          charged = cost;
        } else {
          const { delta, taken } = take(w, cost - total);
          w = await append(t, w, 'settle', delta, { model, ref: holdId, note: 'Spent ' + (total + taken) });
          charged = total + taken;
        }
        return { charged, wallet: w };
      });
    },
    /** Give a hold back whole (a column failed or the client stopped). Runs once per hold. */
    async release(holdId, note = 'Released') {
      return db.tx(async (t) => {
        const h0 = await t.get('SELECT wallet FROM chat_holds WHERE id = ?', holdId);
        if (!h0) return null;
        const w = await open(t, h0.wallet);
        const h = await t.get("UPDATE chat_holds SET status = 'released' WHERE id = ? AND status = 'held' RETURNING *", holdId);
        if (!h) return null;
        return append(t, w, 'release', { starter: Number(h.starter), monthly: Number(h.monthly), purchased: Number(h.purchased) }, { ref: holdId, note });
      });
    },
    /** Purchased credits (the verified top-up callback only). Call inside db.tx. */
    async purchase(t, walletId, credits, ref, note) { return append(t, await open(t, walletId), 'purchase', { purchased: credits }, { ref, note }); },
    /** Last n rows, newest first, in the contract's row shape. */
    async rows(walletId, n = 10) {
      const rows = await db.all('SELECT at, kind, credits, balance, model, note FROM chat_ledger WHERE wallet = ? ORDER BY id DESC LIMIT ?', walletId, n);
      return rows.map(r => ({ at: r.at, kind: r.kind, credits: Number(r.credits), balance: Number(r.balance), model: r.model || null, note: r.note || null }));
    },
  };
  return ledger;
}
