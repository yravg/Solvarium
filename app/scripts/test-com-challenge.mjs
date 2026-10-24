// COM-010 Solver challenge (F178): the pure board (community/challenge.js) and its service (server/challenge.mjs over real HTTP, SQLite in
// memory or PostgreSQL through test:server-pg). Checked: the instances and their reference numbers (j30 optimum 43, CPM 38), a rule run in
// the engine-rule host gives an order that replays through plain airl to the finish it reports and never below 43 on j30; the server refuses
// a bad order (400) and a claim that differs from its replay (422); the board is ranked by replaying the stored orders, so two reads, a
// shuffled input, a tampered score column and a second server on the same database all give the same ranking and hash.
// Synthetic rules (scripts/lib-plg-rules.mjs); no client data.
// Usage: npm run test:com-challenge
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import * as E from '../src/engine/engine.js';
import { CHALLENGES, challengeInfo, replay, rankBoard, runChallengeRule, SEED } from '../src/community/challenge.js';
import { RULES } from './lib-plg-rules.mjs';
import { nodeRuleWorker } from './lib-rule-worker.mjs';
import { openTestDb } from '../../server/db/index.mjs';
import { createApp } from '../../server/index.mjs';
import { memoryMailer } from '../../server/auth.mjs';

let fails = 0, passed = 0;
const ok = (c, m, extra) => { console.log((c ? '  ✓ ' : '  ✗ ') + m + (c || extra === undefined ? '' : ' | ' + JSON.stringify(extra))); if (c) passed++; else fails++; };
const rule = (id, code) => ({ key: 'acme.rules', id, version: '1.0.0', name: id, extName: 'Acme engine rules', point: 'priority.rule', code, hash: '0badc0de' });

try {
  console.log('instances');
  ok(CHALLENGES.map(c => c.id).join() === 'j30,j120,construction', 'three boards: j30, j120, construction');
  const j30 = challengeInfo('j30');
  ok(j30.activities === E.buildJ30().activities.length && j30.refOptimal === 43 && j30.refCPM === 38, 'j30: optimum 43, CPM bound 38', j30);
  ok(j30.baseline.LST >= 43 && j30.baseline.MTS >= 43, 'the built-in LST and MTS orders replay to 43 or more on j30', j30.baseline);
  ok(challengeInfo('j120').refOptimal === null && challengeInfo('j60') === null, 'j120 has no proven optimum; an unknown board is null');

  console.log('replay');
  const p30 = E.buildJ30(), lst = E.makeOrder(p30, 'LST');
  ok(replay('j30', lst).makespan === (E.airl(p30, lst).makespanWd ?? E.airl(p30, lst).makespan), 'replay is plain airl(project, order)');
  ok(!replay('j30', lst.slice(1)).ok && !replay('j30', [...lst.slice(1), lst[1]]).ok && !replay('j30', [...lst.slice(1), 'nope']).ok, 'a short order, a twice-listed activity and an unknown id are refused');
  ok(!replay('j30', 'x').ok && !replay('zz', lst).ok, 'not a list, or an unknown board: refused');

  console.log('rules in the engine-rule host');
  const spawn = nodeRuleWorker;
  const wf = await runChallengeRule('j30', rule('work-first', RULES.workFirst), { spawn });
  ok(wf.ok && wf.makespan === replay('j30', wf.order).makespan && wf.makespan >= 43, 'work-first on j30: the order replays to the finish it reports, 43 or more', wf.makespan);
  ok(wf.ruleRef === 'x:acme.rules/work-first@1.0.0#0badc0de', 'the entry carries the rule reference of the calc stamp');
  const wf2 = await runChallengeRule('j30', rule('work-first', RULES.workFirst), { spawn });
  ok(wf2.order.join() === wf.order.join(), 'a second run gives the same order (seed ' + SEED + ', no clock, no randomness)');
  const wasm = new Uint8Array(readFileSync(new URL('./plg-fixtures/rule-priority.wasm', import.meta.url)));
  const ww = await runChallengeRule('j30', { ...rule('work-first', ''), wasm }, { spawn });
  ok(ww.ok && ww.order.join() === wf.order.join() && ww.makespan === wf.makespan, 'the Rust .wasm work-first rule enters the board with the JS order and finish', ww.error || ww.makespan);
  const lo = await runChallengeRule('j30', rule('lst-order', RULES.lstOrder), { spawn });
  ok(lo.ok && lo.makespan >= 43, 'lst-order on j30: ok, 43 or more', lo.makespan);
  const bad = await runChallengeRule('j30', rule('random', 'const keys = {}; for (const a of input.activities) keys[a.id] = Math.random(); return { keys };'), { spawn });
  ok(!bad.ok && /Math\.random/.test(bad.error), 'a rule that reaches for Math.random is refused in the host', bad.error);
  const loop = await runChallengeRule('j30', rule('loop', 'while (true) { }'), { spawn, budgetMs: 200 });
  ok(!loop.ok && /budget/.test(loop.error), 'an endless rule is stopped at its budget');
  const con = await runChallengeRule('construction', rule('work-first', RULES.workFirst), { spawn });
  ok(con.ok && con.makespan > 0, 'the construction demo board runs too', con.makespan);

  console.log('pure board');
  const ents = [
    { id: 'a', label: 'A', order: wf.order, at: '2026-10-25T08:00:00.000Z' },
    { id: 'b', label: 'B', order: lo.order, at: '2026-10-25T08:01:00.000Z' },
    { id: 'c', label: 'C', order: lst, at: '2026-10-25T07:59:00.000Z' },
    { id: 'd', label: 'D', order: lst.slice(1), at: '2026-10-25T07:00:00.000Z' },
  ];
  const b1 = rankBoard('j30', ents), b2 = rankBoard('j30', ents.slice().reverse());
  ok(b1.rows.length === 3 && b1.refused.map(r => r.id).join() === 'd', 'an order that does not schedule is refused from the board');
  ok(b1.hash === b2.hash && b1.rows.map(r => r.id).join() === b2.rows.map(r => r.id).join(), 'two runs (and a shuffled input) give the same ranking and hash: ' + b1.hash);
  ok(b1.rows.every((r, i) => !i || b1.rows[i - 1].makespan <= r.makespan) && b1.rows[0].rank === 1, 'ranked by finish, rank 1 first');
  const tie = rankBoard('j30', [{ id: 'y', order: lst, at: '2026-10-25T09:00:00Z' }, { id: 'x', order: lst, at: '2026-10-25T09:00:00Z' }, { id: 'z', order: lst, at: '2026-10-25T08:00:00Z' }]);
  ok(tie.rows.map(r => r.id + r.rank).join() === 'z1,x1,y1', 'equal finishes share the rank; the earlier entry, then the id, comes first');

  console.log('service');
  const mailer = memoryMailer(), db = await openTestDb();
  let clock = Date.parse('2026-10-25T08:00:00Z');
  const app = createApp({ db, mailer, now: () => clock });
  const srv = createServer(app); await new Promise(r => srv.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${srv.address().port}`;
  const call = async (method, path, body, session) => {
    const res = await fetch(base + path, { method, headers: { 'content-type': 'application/json', ...(session ? { authorization: 'Bearer ' + session } : {}) }, body: body ? JSON.stringify(body) : undefined });
    const text = await res.text(); let json = null; try { json = JSON.parse(text); } catch { /* not JSON */ }
    return { status: res.status, body: json, text };
  };
  const linkFrom = (to) => { const m = [...mailer.outbox].reverse().find(x => x.to === to); const t = m && /signin=([\w-]+)/.exec(m.text); return t ? t[1] : ''; };
  const signIn = async (email, name) => {
    await call('POST', '/api/auth/link', { email });
    const res = await fetch(base + '/api/auth/signin', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token: linkFrom(email), name }) });
    return (/sm_session=([^;]+)/.exec(res.headers.get('set-cookie') || '') || [])[1];
  };
  const ana = await signIn('ana@example.com', 'Ana'), bo = await signIn('bo@example.com', 'Bo');
  ok((await call('GET', '/api/challenge')).status === 401, 'signed out: 401');
  let r = await call('GET', '/api/challenge', null, ana);
  ok(r.status === 200 && r.body.challenges.length === 3 && r.body.challenges[0].refOptimal === 43 && r.body.challenges[0].entries === 0, 'the list: three boards, j30 optimum 43, no entries yet');
  ok((await call('GET', '/api/challenge/j60/board', null, ana)).status === 404, 'an unknown board: 404');
  const E30 = '/api/challenge/j30/entries';
  ok((await call('POST', E30, { label: 'x', order: lst.slice(1), makespan: 50 }, ana)).status === 400, 'an order that does not list every activity: 400');
  r = await call('POST', E30, { label: 'Work first', order: wf.order, makespan: wf.makespan - 3, ruleRef: wf.ruleRef }, ana);
  ok(r.status === 422 && new RegExp('replays to ' + wf.makespan).test(r.body.error), 'a claim below the replay: 422 with the replayed finish', r.body);
  ok((await call('POST', E30, { label: '', order: wf.order, makespan: wf.makespan }, ana)).status === 400, 'no entry name: 400');
  ok((await call('POST', E30, { label: 'x', order: wf.order, makespan: wf.makespan, ruleRef: '<script>' }, ana)).status === 400, 'a malformed rule reference: 400');
  r = await call('POST', E30, { label: 'Work first', order: wf.order, makespan: wf.makespan, ruleRef: wf.ruleRef }, ana);
  ok(r.status === 200 && r.body.rank === 1 && r.body.entry.makespan === wf.makespan, 'Ana posts work-first: rank 1');
  ok((await call('POST', E30, { label: 'Again', order: wf.order, makespan: wf.makespan }, ana)).status === 409, 'the same order twice from one person: 409');
  clock += 60e3;
  await call('POST', E30, { label: 'LST order', order: lo.order, makespan: lo.makespan }, bo);
  clock += 60e3;
  const mts = E.makeOrder(p30, 'MTS');
  ok((await call('POST', E30, { label: 'Built-in MTS', order: mts, makespan: replay('j30', mts).makespan }, bo)).status === 200, 'Bo posts two entries');
  const g1 = await call('GET', '/api/challenge/j30/board', null, bo), g2 = await call('GET', '/api/challenge/j30/board', null, ana);
  ok(g1.body.rows.length === 3 && g1.body.hash === g2.body.hash && JSON.stringify(g1.body.rows) === JSON.stringify(g2.body.rows), 'two reads of the board: the same ranking and hash ' + g1.body.hash);
  ok(g1.body.rows.every(x => x.makespan >= 43) && g1.body.rows.every((x, i) => !i || g1.body.rows[i - 1].makespan <= x.makespan), 'every finish is 43 or more, ranked by finish');
  ok(g1.body.rows.some(x => x.author === 'Ana') && !g1.text.includes('@example.com'), 'the author is the profile name, never the e-mail address');
  await db.run("UPDATE challenge_entries SET makespan = 1 WHERE label = 'Built-in MTS'");
  const g3 = await call('GET', '/api/challenge/j30/board', null, ana);
  ok(g3.body.hash === g1.body.hash, 'a tampered score column changes nothing: the board replays the orders');
  const app2 = createApp({ db, mailer, now: () => clock }), srv2 = createServer(app2); await new Promise(res => srv2.listen(0, '127.0.0.1', res));
  const g4 = await (await fetch(`http://127.0.0.1:${srv2.address().port}/api/challenge/j30/board`, { headers: { authorization: 'Bearer ' + ana } })).json();
  ok(g4.hash === g1.body.hash, 'a second server on the same database gives the same board');
  ok((await call('GET', '/api/challenge', null, ana)).body.challenges[0].entries === 3, 'the list counts three j30 entries');
  srv.close(); srv2.close(); await db.close();
} catch (e) { fails++; console.error(e); }

console.log(`\n${passed} passed, ${fails} failed`);
process.exit(fails ? 1 : 0);
