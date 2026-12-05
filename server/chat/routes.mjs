// /api/ai/shell/* (docs/architecture/chat-contract.md): the chat shell backend. Routes in index.mjs's [method, pattern, handler, signedIn]
// shape. Gate refusals are thrown before any stream (index.mjs answers { error, code, message, cta } with the contract status); a turn
// that passes streams text/event-stream frames start / delta / done / error / end, one JSON object per data: line.
// Holds: each credits-mode column reserves its worst case before it runs and settles at the real cost when it is done; a failed column
// releases only its own hold, and a client that aborts (Stop) releases every hold not yet settled.
// The optional turn `context` (v1.1, server/chat/context.mjs) becomes the system prompt of every column; too large is the gate context_too_large.
import { HttpError } from '../auth.mjs';
import { securityHeaders } from '../hardening.mjs';
import { createLedger, personalWallet, orgWallet } from './ledger.mjs';
import { createUpstream } from './upstream.mjs';
import { createTopup, topupStatus } from './topup.mjs';
import { createSandboxPay } from './sandboxPay.mjs';
import { AUTO, modelById, creditModels, creditsFor, holdFor, DEFAULT_IDR_PER_USD } from './catalogue.mjs';
import { chatPlan, limitsOf, refuse, gate, MSG, ATTACH } from './limits.mjs';
import { checkContext, contextSystem } from './context.mjs';
import { attachmentBlock, rootsOf } from './attach.mjs';
import { modelLabel, hasVision } from '../../app/src/agent/models.js';

const DAY = 86400000, STALE_MS = 10 * 60000, TEXT_CAP = 64 * 1024;
const SOURCES = ['home', 'dock', 'agent', 'skill'];
const ROLES = ['user', 'assistant', 'system'];

export function createChat({ db, auth, ai, env = process.env, now = () => Date.now(), transport, fetchImpl, appUrl, log = console.warn } = {}) {
  const ledger = createLedger({ db, now });
  const upstream = createUpstream({ env, ai, fetchImpl, log });
  const sandbox = createSandboxPay({ db, ledger, env, now, log }); // dev only (SOLV_PAY_SANDBOX=1), null otherwise
  const rate = Number(env.SOLV_CHAT_IDR_PER_USD) || DEFAULT_IDR_PER_USD;
  const iso = (ms = 0) => new Date(now() + ms).toISOString();
  const today = () => iso().slice(0, 10) + 'T00:00:00.000Z';
  const n = (r) => Number((r && r.n) || 0);

  /** Who is asking: the organisation (?org, the tenant host, else the first; none is allowed), its chat plan and the user's choices. */
  async function who(req, user) {
    const q = new URL(req.url, 'http://x').searchParams.get('org') || req.tenant;
    const orgs = await auth.orgsOf(user), org = q ? orgs.find(o => String(o.id) === String(q)) : orgs[0];
    if (q && !org) throw new HttpError(404, 'Organisation not found.');
    const plan = org ? chatPlan(org.plan) : 'free';
    const pref = (await db.get('SELECT mode, wallet FROM chat_prefs WHERE user_id = ?', user.id)) || {};
    const walletKind = org && (pref.wallet === 'org' || (!pref.wallet && (plan === 'plus' || plan === 'pro'))) ? 'org' : 'personal';
    return { user, org: org || null, plan, mode: pref.mode === 'byok' ? 'byok' : 'credits', walletKind, device: String(req.headers['x-solv-device'] || '') };
  }
  const walletIdOf = (c, kind = c.walletKind) => (kind === 'org' && c.org ? orgWallet(c.org.id) : personalWallet(c.user.id));
  const ctxOf = (c, id) => (id.startsWith('o:') ? { plan: c.plan } : { email: c.user.email, device: c.device, userId: c.user.id });
  const openView = (c, id) => db.tx(async (t) => ledger.view(await ledger.open(t, id, ctxOf(c, id))));
  const byokOf = async (c) => (c.org ? ai.byok(c.org.id) : { status: 'unset', provider: null, name: null, hint: null, models: [], model: null });

  async function counts(c) {
    const since = today();
    const used = n(await db.get("SELECT COUNT(*) AS n FROM chat_turns WHERE user_id = ? AND mode = 'credits' AND created_at >= ?", c.user.id, since));
    const runs = n(await db.get("SELECT COUNT(*) AS n FROM chat_turns WHERE user_id = ? AND mode = 'credits' AND cols >= 2 AND created_at >= ?", c.user.id, since));
    return { used, runs };
  }

  async function me(req, user) {
    const c = await who(req, user);
    const personal = await openView(c, personalWallet(user.id));
    const org = c.org ? await openView(c, orgWallet(c.org.id)) : null;
    const lim = limitsOf(c.plan, c.mode), k = await counts(c), b = await byokOf(c);
    return {
      plan: c.plan, mode: c.mode, wallet: c.walletKind, balance: { personal, org },
      limits: { dailyCreditMessages: lim.dailyCreditMessages, usedToday: k.used, compareMax: lim.compareMax, compareRunsPerDay: lim.compareRunsPerDay, compareRunsUsed: k.runs, models: lim.models, fairUse: lim.fairUse },
      byok: { status: b.status, provider: b.provider, hint: b.hint, models: b.models },
    };
  }

  // A turn left running by a crash or a lost connection gives its holds back after 10 minutes.
  async function sweep(userId) {
    for (const t of await db.all("SELECT id, cols FROM chat_turns WHERE user_id = ? AND status = 'running' AND created_at < ?", userId, iso(-STALE_MS))) {
      for (let col = 0; col < Number(t.cols); col++) await ledger.release(t.id + ':' + col, 'Released (stale)');
      await db.run("UPDATE chat_runs SET status = 'aborted' WHERE turn_id = ? AND status = 'running'", t.id);
      await db.run("UPDATE chat_turns SET status = 'done', finished_at = ? WHERE id = ? AND status = 'running'", iso(), t.id);
    }
  }

  const frame = (res, event, data) => { if (!res.writableEnded && !res.destroyed) res.write('event: ' + event + '\ndata: ' + JSON.stringify(data) + '\n\n'); };
  const openStream = (res) => res.writeHead(200, { 'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-store', 'x-accel-buffering': 'no', ...securityHeaders() });

  /** A finished turn sent again with the same turnId: the stored result, nothing charged twice. */
  async function replay(res, turn) {
    const runs = await db.all('SELECT * FROM chat_runs WHERE turn_id = ? ORDER BY col', turn.id);
    openStream(res);
    frame(res, 'start', { turnId: turn.id, columns: runs.map(r => ({ col: Number(r.col), model: r.model, name: r.name })), hold: 0 });
    for (const r of runs) {
      const col = Number(r.col);
      if (r.status === 'done') {
        if (r.text) frame(res, 'delta', { col, text: r.text });
        frame(res, 'done', { col, usage: { inTok: Number(r.in_tok), outTok: Number(r.out_tok), credits: Number(r.credits) } });
      } else {
        const g = r.error ? JSON.parse(r.error) : null; // written by this module as JSON
        frame(res, 'error', { col, ...(g || gate('upstream_error', MSG.upstream, 'retry')) });
      }
    }
    const balance = turn.wallet ? ledger.view(await walletRow(turn.wallet)) : null;
    frame(res, 'end', { turnId: turn.id, balance });
    res.end();
  }
  const walletRow = async (id) => {
    const w = await db.get('SELECT * FROM chat_wallets WHERE id = ?', id);
    return w ? { ...w, starter: Number(w.starter), monthly: Number(w.monthly), purchased: Number(w.purchased) } : { starter: 0, monthly: 0, purchased: 0 };
  };

  function checkBody(body) {
    const turnId = String(body.turnId || '');
    if (!/^[\w-]{8,64}$/.test(turnId)) throw new HttpError(400, 'turnId must be a client id of 8 to 64 letters, digits, - or _.');
    const models = body.models;
    if (!Array.isArray(models) || !models.length || models.some(m => typeof m !== 'string' || !m)) throw new HttpError(400, 'models must list 1 to 4 model ids.');
    const messages = body.messages;
    if (!Array.isArray(messages) || !messages.length || messages.some(m => !m || !ROLES.includes(m.role) || typeof m.content !== 'string')) throw new HttpError(400, 'messages must be a list of { role, content }.');
    const atts = body.attachments == null ? [] : body.attachments;
    if (!Array.isArray(atts)) throw new HttpError(400, 'attachments must be a list.');
    if (body.mode != null && body.mode !== 'credits' && body.mode !== 'byok') throw new HttpError(400, 'mode is credits or byok.');
    const ctx = checkContext(body.context); // chat-contract.md v1.1: optional schedule facts and reference excerpts, capped
    if (!ctx.ok && ctx.code === 'too_large') throw refuse('context_too_large', MSG.contextTooLarge, null);
    if (!ctx.ok) throw new HttpError(400, ctx.message);
    return { turnId, models, messages: messages.map(m => ({ role: m.role, content: m.content })), atts, system: contextSystem(ctx.context) };
  }

  async function turn({ req, res, user, body }) {
    const c = await who(req, user);
    const { turnId, models, messages, atts, system: ctxSystem } = checkBody(body);
    let system = ctxSystem, prompt = system ? [{ role: 'system', content: system }, ...messages] : messages; // what the hold is sized on: the context counts
    const mode = body.mode || c.mode;
    const prior = await db.get('SELECT * FROM chat_turns WHERE id = ?', turnId);
    if (prior && prior.user_id !== user.id) throw new HttpError(409, 'That turnId is taken.');
    if (prior && prior.status === 'done') return replay(res, prior);
    if (prior) throw refuse('concurrent_turn', MSG.concurrent, null);
    await sweep(user.id);

    const lim = limitsOf(c.plan, mode);
    if (atts.length > ATTACH.count || atts.reduce((s, a) => s + (Number(a && a.size) || 0), 0) > ATTACH.bytes) throw refuse('attachment_limit', MSG.attachments, null);
    let files; // uploaded files and @mentioned paths as text (chat/attach.mjs), into the system prompt; a refused one is a gate the composer shows
    try { files = attachmentBlock(atts, rootsOf(env)); } catch (e) { throw e instanceof HttpError && e.status === 400 ? refuse('attachment_refused', e.message, null) : e; }
    if (files) { system = system ? system + '\n\n' + files : files; prompt = [{ role: 'system', content: system }, ...messages]; }
    if (models.length > 4 || models.length > lim.compareMax) throw refuse('compare_limit', MSG.compareCols(lim.compareMax), mode === 'byok' ? null : 'plans');

    // the columns: model ids resolved (auto picks per plan or the key's model), checked against the plan or the key
    let cols, byok = null;
    if (mode === 'credits') {
      if (!(await upstream.ready())) throw refuse('upstream_error', MSG.noUpstream, null);
      cols = models.map((id, col) => {
        const m = modelById(id === 'auto' ? AUTO[c.plan] || AUTO.pro : id);
        if (!m) throw new HttpError(400, 'Unknown model ' + id + '.');
        if (lim.models === 'standard' && m.tier !== 'standard') throw refuse('feature_locked', MSG.premium(m.name), 'plans');
        return { col, model: m.id, name: m.name, m, hold: holdFor(m, prompt, rate) };
      });
    } else {
      byok = await byokOf(c);
      if (byok.status === 'unset') throw refuse('byok_key_invalid', MSG.keyUnset, 'fixkey');
      if (byok.status === 'invalid') throw refuse('byok_key_invalid', MSG.keyInvalid(byok.name), 'fixkey');
      cols = models.map((id, col) => {
        const model = id === 'auto' ? byok.model || byok.models[0] || '' : id;
        if (id !== 'auto' && byok.models.length && !byok.models.includes(id)) throw refuse('model_not_in_provider', MSG.notInProvider(modelLabel(id)), null);
        return { col, model, name: modelLabel(model) || byok.name, hold: 0 };
      });
    }
    const walletId = mode === 'credits' ? walletIdOf(c) : null;
    const source = SOURCES.includes(body.source) ? body.source : body.skill ? 'skill' : 'home';

    // one transaction: concurrency, daily and compare caps, fair use, the balance and the holds, then the turn row
    const hold = await db.tx(async (t) => {
      await t.run('INSERT INTO chat_prefs (user_id) VALUES (?) ON CONFLICT (user_id) DO NOTHING', user.id);
      await t.get('SELECT user_id FROM chat_prefs WHERE user_id = ?' + t.forUpdate, user.id); // one user's turns queue up here
      if (await t.get("SELECT id FROM chat_turns WHERE user_id = ? AND status = 'running'", user.id)) throw refuse('concurrent_turn', MSG.concurrent, null);
      let total = 0;
      if (mode === 'credits') {
        const since = today();
        if (lim.dailyCreditMessages != null && n(await t.get("SELECT COUNT(*) AS n FROM chat_turns WHERE user_id = ? AND mode = 'credits' AND created_at >= ?", user.id, since)) >= lim.dailyCreditMessages) throw refuse('daily_limit_reached', MSG.daily(lim.dailyCreditMessages), 'plans');
        if (cols.length >= 2 && lim.compareRunsPerDay != null && n(await t.get("SELECT COUNT(*) AS n FROM chat_turns WHERE user_id = ? AND mode = 'credits' AND cols >= 2 AND created_at >= ?", user.id, since)) >= lim.compareRunsPerDay) throw refuse('compare_limit', MSG.compareRuns(lim.compareRunsPerDay), 'plans');
        if (lim.fairUse && n(await t.get("SELECT COUNT(*) AS n FROM chat_turns WHERE user_id = ? AND mode = 'credits' AND created_at >= ?", user.id, iso(-lim.fairUse.minutes * 60000))) >= lim.fairUse.messages) throw refuse('rate_limited', MSG.fairUse(lim.fairUse), null);
        let w = await ledger.open(t, walletId, ctxOf(c, walletId));
        total = cols.reduce((s, x) => s + x.hold, 0);
        if (w.starter + w.monthly + w.purchased < total) throw refuse('insufficient_credits', MSG.insufficient, 'topup');
        for (const x of cols) w = await ledger.hold(t, w, turnId + ':' + x.col, x.hold, x.model);
      }
      if (!await t.get("INSERT INTO chat_turns (id, user_id, account_id, session_id, mode, wallet, cols, source, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'running', ?) ON CONFLICT (id) DO NOTHING RETURNING id",
        turnId, user.id, c.org ? c.org.id : 0, body.sessionId == null ? null : String(body.sessionId).slice(0, 128), mode, walletId, cols.length, source, iso())) throw refuse('concurrent_turn', MSG.concurrent, null);
      for (const x of cols) await t.run("INSERT INTO chat_runs (turn_id, col, model, name, status) VALUES (?, ?, ?, ?, 'running')", turnId, x.col, x.model, x.name);
      return total;
    });

    // the stream: each column on its own; Stop (the client closes the connection) aborts the provider calls
    const ac = new AbortController();
    res.on('close', () => { if (!res.writableEnded) ac.abort(); });
    try {
      openStream(res);
      frame(res, 'start', { turnId, columns: cols.map(x => ({ col: x.col, model: x.model, name: x.name })), hold });
      await Promise.all(cols.map(async (x) => {
        const holdId = turnId + ':' + x.col;
        try {
          const onDelta = (text) => { if (text) frame(res, 'delta', { col: x.col, text }); };
          // every column (Compare) gets the same system prompt
          const out = mode === 'credits' ? await upstream.credits(x.model, messages, onDelta, ac.signal, system) : await upstream.byok(c.org.id, x.model, messages, onDelta, ac.signal, system);
          if (ac.signal.aborted) throw Object.assign(new Error('aborted'), { name: 'AbortError' });
          let credits = 0;
          if (mode === 'credits') { const s = await ledger.settle(holdId, creditsFor(x.m, out.inTok, out.outTok, rate), x.model); credits = s ? s.charged : 0; }
          await db.run("UPDATE chat_runs SET in_tok = ?, out_tok = ?, credits = ?, status = 'done', text = ? WHERE turn_id = ? AND col = ?", out.inTok, out.outTok, credits, out.text.slice(0, TEXT_CAP), turnId, x.col);
          frame(res, 'done', { col: x.col, usage: { inTok: out.inTok, outTok: out.outTok, credits } });
        } catch (e) {
          const aborted = ac.signal.aborted || (e && e.name === 'AbortError');
          if (mode === 'credits') await ledger.release(holdId, aborted ? 'Stopped' : 'Column failed');
          const g = aborted ? null : gateOf(e, mode, byok);
          await db.run('UPDATE chat_runs SET status = ?, error = ? WHERE turn_id = ? AND col = ?', aborted ? 'aborted' : 'error', g ? JSON.stringify(g) : null, turnId, x.col);
          if (g) frame(res, 'error', { col: x.col, ...g });
          if (!aborted && !(e && (e.status || e.noUpstream))) console.error('chat column:', e);
        }
      }));
      frame(res, 'end', { turnId, balance: walletId ? ledger.view(await walletRow(walletId)) : null });
    } finally {
      // whatever happened above, no hold of this turn stays reserved
      if (mode === 'credits') for (const x of cols) await ledger.release(turnId + ':' + x.col, 'Released').catch((e) => console.error(e));
      await db.run("UPDATE chat_turns SET status = 'done', finished_at = ? WHERE id = ?", iso(), turnId);
      if (!res.writableEnded) res.end();
    }
    return null;
  }

  function gateOf(e, mode, byok) {
    if (e && e.noUpstream) return gate('upstream_error', MSG.noUpstream, null);
    const eg = e && e.status === 403 && e.extra && e.extra.code; // egress refusal (server/egress.mjs): its own code, not a bad key
    if (eg === 'provider_not_allowed' || eg === 'free_model_blocked') return gate(eg, e.message, null);
    if (mode === 'byok' && (e.status === 401 || e.status === 403)) return gate('byok_key_invalid', MSG.keyInvalid(byok.name), 'fixkey');
    if (mode === 'byok' && e.status === 429) return gate('rate_limited', MSG.rateLimited(byok.name), 'credits');
    return gate('upstream_error', MSG.upstream, 'retry');
  }

  // ---- usage (CHS-058, CHS-059): the user's own turns, or the turns paid from the organisation wallet
  async function usageScope(req, user) {
    const u = new URL(req.url, 'http://x').searchParams;
    const p = u.get('period') || '30', days = p === '7' ? 7 : p === 'all' ? null : 30;
    const since = days ? new Date(Date.parse(today()) - (days - 1) * DAY).toISOString() : '';
    if (u.get('scope') === 'org') {
      const c = await who(req, user);
      if (!c.org) throw new HttpError(404, 'Organisation not found.');
      return { where: 't.wallet = ?', arg: orgWallet(c.org.id), since, period: p };
    }
    return { where: 't.user_id = ?', arg: user.id, since, period: p };
  }
  async function usage(req, user) {
    const s = await usageScope(req, user);
    const W = `FROM chat_turns t LEFT JOIN chat_runs r ON r.turn_id = t.id WHERE ${s.where} AND t.created_at >= ?`;
    const tiles = await db.get(`SELECT COALESCE(SUM(r.credits), 0) AS credits ${W}`, s.arg, s.since);
    const msgs = await db.get(`SELECT COUNT(*) AS n, COALESCE(SUM(CASE WHEN t.cols >= 2 THEN 1 ELSE 0 END), 0) AS c FROM chat_turns t WHERE ${s.where} AND t.created_at >= ?`, s.arg, s.since);
    const perDay = await db.all(`SELECT substr(t.created_at, 1, 10) AS day, COALESCE(SUM(r.credits), 0) AS credits ${W} GROUP BY substr(t.created_at, 1, 10) ORDER BY day`, s.arg, s.since);
    const byModel = await db.all(`SELECT r.model AS model, SUM(r.credits) AS credits ${W} AND r.model IS NOT NULL GROUP BY r.model ORDER BY credits DESC, model`, s.arg, s.since);
    const byMember = await db.all(`SELECT t.user_id AS uid, COALESCE(SUM(r.credits), 0) AS credits ${W} GROUP BY t.user_id ORDER BY credits DESC, uid`, s.arg, s.since);
    const bySource = await db.all(`SELECT t.source AS source, COALESCE(SUM(r.credits), 0) AS credits ${W} GROUP BY t.source ORDER BY credits DESC, source`, s.arg, s.since);
    const names = {};
    for (const m of byMember) { const u = await db.get('SELECT name, email FROM users WHERE id = ?', m.uid); names[m.uid] = u ? u.name || u.email : m.uid; }
    return {
      tiles: { credits: Number(tiles.credits), messages: n(msgs), compares: Number(msgs.c) },
      perDay: perDay.map(r => ({ day: r.day, credits: Number(r.credits) })),
      byModel: byModel.map(r => ({ model: r.model, credits: Number(r.credits) })),
      byMember: byMember.map(r => ({ member: names[r.uid], credits: Number(r.credits) })),
      bySource: bySource.map(r => ({ source: r.source, credits: Number(r.credits) })),
    };
  }
  async function runs(req, user, limit = 200) {
    const s = await usageScope(req, user);
    const turns = await db.all(`SELECT t.id, t.created_at, t.session_id FROM chat_turns t WHERE ${s.where} AND t.created_at >= ? ORDER BY t.created_at DESC, t.id DESC LIMIT ?`, s.arg, s.since, limit);
    const out = [];
    for (const t of turns) {
      const rs = await db.all('SELECT model, name, in_tok, out_tok, credits FROM chat_runs WHERE turn_id = ? ORDER BY col', t.id);
      out.push({ at: t.created_at, sessionId: t.session_id || null, model: rs.map(r => r.model).join(', '),
        inTok: rs.reduce((a, r) => a + Number(r.in_tok), 0), outTok: rs.reduce((a, r) => a + Number(r.out_tok), 0), credits: rs.reduce((a, r) => a + Number(r.credits), 0),
        steps: rs.map(r => ({ name: r.name, model: r.model, tokens: Number(r.in_tok) + Number(r.out_tok), credits: Number(r.credits) })) });
    }
    return { rows: out, period: s.period };
  }
  const cell = (v) => { const x = String(v == null ? '' : v); return /[",\n\r]/.test(x) || /^[=+\-@]/.test(x) ? '"' + (/^[=+\-@]/.test(x) ? "'" : '') + x.replace(/"/g, '""') + '"' : x; };

  async function wallet(req, user) {
    const c = await who(req, user);
    const scope = new URL(req.url, 'http://x').searchParams.get('scope') || 'personal';
    if (scope === 'org' && !c.org) throw new HttpError(404, 'Organisation not found.');
    const id = scope === 'org' ? orgWallet(c.org.id) : personalWallet(user.id);
    return { ...(await openView(c, id)), rows: await ledger.rows(id, 10) };
  }

  async function topup(req, user, body) {
    const c = await who(req, user);
    let walletId = personalWallet(user.id);
    if (body.scope === 'org') {
      if (!c.org) throw new HttpError(404, 'Organisation not found.');
      if (c.org.role !== 'owner') throw new HttpError(403, 'Only an owner can top up the organisation wallet.');
      walletId = orgWallet(c.org.id);
    }
    return createTopup(db, { user, walletId, pack: body.pack, method: body.method }, { env, transport, now, appUrl, sandbox });
  }

  async function putMe(req, user, body) {
    const c = await who(req, user);
    if (body.mode != null && body.mode !== 'credits' && body.mode !== 'byok') throw new HttpError(400, 'mode is credits or byok.');
    if (body.wallet != null && body.wallet !== 'personal' && body.wallet !== 'org') throw new HttpError(400, 'wallet is personal or org.');
    if (body.wallet === 'org' && !c.org) throw new HttpError(400, 'There is no organisation wallet without an organisation.');
    await db.run('INSERT INTO chat_prefs (user_id, mode, wallet) VALUES (?, ?, ?) ON CONFLICT (user_id) DO UPDATE SET mode = COALESCE(?, chat_prefs.mode), wallet = COALESCE(?, chat_prefs.wallet)',
      user.id, body.mode || 'credits', body.wallet || null, body.mode || null, body.wallet || null);
    return me(req, user);
  }

  async function models(req, user) {
    const c = await who(req, user);
    const mode = new URL(req.url, 'http://x').searchParams.get('mode') || c.mode;
    if (mode !== 'byok') return creditModels(c.plan);
    const b = await byokOf(c);
    return b.models.map(id => ({ id, name: modelLabel(id), vendor: b.name, tier: 'standard', vision: hasVision({ kind: 'openai', model: id }), cost: 1, locked: false }));
  }

  const S = '^\\/api\\/ai\\/shell\\/';
  const R = (s) => new RegExp(S + s + '$');
  const routes = [
    ['GET', R('me'), ({ req, user }) => me(req, user), true],
    ['PUT', R('me'), ({ req, user, body }) => putMe(req, user, body), true],
    ['GET', R('models'), ({ req, user }) => models(req, user), true],
    ['POST', R('turn'), turn, true],
    ['GET', R('wallet'), ({ req, user }) => wallet(req, user), true],
    ['POST', R('topup'), ({ req, user, body }) => topup(req, user, body), true],
    ['GET', R('topup\\/([\\w-]+)'), ({ user, m }) => topupStatus(db, user, m[1]), true],
    ['GET', R('usage'), ({ req, user }) => usage(req, user), true],
    ['GET', R('usage\\/runs'), async ({ req, user }) => (await runs(req, user)).rows, true],
    ['GET', R('usage\\.csv'), async ({ req, user }) => {
      const r = await runs(req, user, 100000);
      const lines = [['at', 'session', 'model', 'in_tok', 'out_tok', 'credits'], ...r.rows.map(x => [x.at, x.sessionId, x.model, x.inTok, x.outTok, x.credits])];
      return { file: { name: `solvarium-chat-usage-${r.period}.csv`, type: 'text/csv; charset=utf-8', bytes: lines.map(l => l.map(cell).join(',')).join('\r\n') + '\r\n' } };
    }, true],
    ...(sandbox ? sandbox.routes : []),
  ];
  return { routes, ledger, sandbox };
}
