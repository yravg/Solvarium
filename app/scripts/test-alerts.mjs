// Alerts and recommendations (ALR-001..004, 010..020, REC-001..014, 030..033, INT-002 parser side): pure logic on the construction demo.
// Usage: node scripts/test-alerts.mjs
import * as E from '../src/engine/engine.js';
import * as M from '../src/alerts/metrics.js';
import * as D from '../src/alerts/disruption.js';
import * as R from '../src/alerts/recommend.js';
import * as S from '../src/alerts/store.js';
import * as Ru from '../src/alerts/rules.js';
import * as N from '../src/alerts/notify.js';
import * as I from '../src/alerts/inbound.js';
import * as C from '../src/alerts/chart.js';
import * as O from '../src/alerts/overlay.js';

let fails = 0;
const ok = (c, m, got) => { console.log((c ? '  ok  ' : '  FAIL ') + m + (c || got === undefined ? '' : '  [' + JSON.stringify(got) + ']')); if (!c) fails++; };
const live = E.buildConstruction();
const TEXT = 'Add 50% to the duration of all #Piling activities';

// ---- ALR-003 / ALR-004: chips from unrounded deltas
ok(M.chip(0.4) === null && M.chip(-0.49) === null, 'ALR-003 no chip when the delta rounds to zero');
ok(M.chip(0.6).dir === 'up' && M.chip(0.6).tone === 'bad' && M.chip(0.6).text === '↑+1', 'ALR-003 red up arrow when higher', M.chip(0.6));
ok(M.chip(-2.2).dir === 'down' && M.chip(-2.2).tone === 'good' && M.chip(-2.2).text === '↓-2', 'ALR-003 green down arrow when lower', M.chip(-2.2));
{ const a = { cost: 100, days: 10.4, sdc: 0 }, b = { cost: 100, days: 10.6, sdc: 0 }; // 10 vs 11 when rounded, but the delta 0.2 is nothing
  ok(Math.round(a.days) !== Math.round(b.days) && M.chip(M.deltas(b, a).days) === null, 'ALR-004 delta taken from unrounded values, not from rounded ones'); }
ok(M.fmtCost(1234567.4) === '$1,234,567' && M.fmtInt(12.6) === '13', 'ALR-004 whole currency, integer days');
{ const r = M.cardRows({ cost: 1500.4, days: 20.2, sdc: 7.7 }, { cost: -1200.2, days: 0.1, sdc: 3 }); ok(r.cost.text === '$1,500' && r.cost.chip.text === '↓-1,200' && r.days.chip === null && r.sdc.text === '8 start-days-change' && r.sdc.chip.text === '↑+3', 'ALR-002 card rows with chips', r); }

// ---- ALR-011 / 012 / 013 / 001: an alert from text
const a1 = S.createAlert(E, live, { id: 'a1', text: TEXT, now: 1000, by: 'ana' });
ok(a1.status === 'open' && S.sourceLabel(a1) === 'created in app', 'ALR-011 alert created in app, source shows "created in app"');
ok(a1.spec.kind === 'multiply_duration' && a1.spec.value === 1.5 && a1.spec.targets.join() === 'A7,A8', 'ALR-012 text became a structured spec', a1.spec);
const base = M.baselineOf(E, live), dn = D.applySpec(live, a1.spec), dnRes = E.airl(dn, E.makeOrder(dn, 'LST'));
ok(a1.baseline.cost === base.cost && a1.baseline.days === base.days, 'ALR-001 baseline cost / days stored as numbers');
ok(a1.doNothing.days === dnRes.makespan && a1.doNothing.cost === E.computeCosts(dn, dnRes).total && typeof a1.doNothing.sdc === 'number' && a1.doNothing.sdc > 0, 'ALR-013 do-nothing = baseline + disruption, rescheduled, nothing else changed', a1.doNothing);
ok(a1.doNothing.days > a1.baseline.days && Math.abs(a1.vsBaseline.days - (a1.doNothing.days - a1.baseline.days)) < 1e-9, 'ALR-002 alert deltas are against the baseline');
ok(JSON.stringify(live) === JSON.stringify(E.buildConstruction()), 'live project untouched by the alert');
ok(live.activities.filter(x => x.id !== 'A7' && x.id !== 'A8').every(x => dn.activities.find(y => y.id === x.id).dur === x.dur), 'ALR-013 only the targets changed');
{ const e = D.parseDisruption(live, 'Piers no access until 2024-09-01 #Piling', { startDate: '2024-07-15' }); ok(e.ok && e.spec.kind === 'snet' && e.spec.value === 48, 'ALR-012 access date -> SNET floor', e.spec);
  const cap = D.parseDisruption(live, 'Only 1 LAB available'); ok(cap.ok && cap.spec.kind === 'set_capacity' && cap.spec.resourceId === 'LAB', 'ALR-012 resource limit', cap); }

// ---- ALR-012: the user edits the spec; the recommendations go stale
{ const r = S.changeSpec(E, live, { ...a1, recs: [{ id: 'r', status: 'ready' }] }, { value: 2 }, { by: 'ana', now: 2000 });
  ok(r.ok && r.alert.spec.value === 2 && r.alert.spec.source === 'user' && r.alert.doNothing.days > a1.doNothing.days, 'ALR-012 edited spec rescored', r.ok && r.alert.spec);
  ok(r.alert.recs[0].stale === true, 'REC-004 recommendations marked stale when the spec changes');
  ok(!S.changeSpec(E, live, a1, { targets: [] }).ok && !S.changeSpec(E, live, a1, { value: 'x' }).ok && !S.changeSpec(E, live, a1, { kind: 'bogus' }).ok, 'spec edits are validated'); }

// ---- ALR-014: no target = needs input + question, never a guess
{ const n = S.createAlert(E, live, { id: 'n', text: 'Add 30% to the duration', now: 1 });
  ok(n.status === 'needs_input' && n.spec === null && /Which activities/.test(n.question), 'ALR-014 no target: needs input with a question', n);
  ok(S.openCount({ alerts: [n, a1] }) === 2, 'ALR-019 open count includes needs input');
  const b = S.answerAlert(E, live, n, '#Piling', { now: 2 });
  ok(b.status === 'open' && b.spec.targets.join() === 'A7,A8', 'ALR-014 the answer completes the alert', b.spec);
  const c = S.createAlert(E, live, { id: 'c', text: 'It is bad.', now: 1 });
  ok(c.status === 'needs_input' && c.spec === null, 'ALR-014 no change word: needs input'); }

// ---- ALR-018 / 019 / 020: status flow, history, badge, duplicates, recurring
{ let a = S.setStatus(a1, 'acknowledge', { by: 'bo', now: 5 });
  ok(a.status === 'acknowledged' && a.acknowledgedBy === 'bo' && a.acknowledgedAt === 5 && a.history.at(-1).action === 'acknowledge', 'ALR-018 acknowledgement keeps who and when');
  ok(S.openCount({ alerts: [a, S.setStatus(a1, 'dismiss', { by: 'x', now: 6 })] }) === 1, 'ALR-019 dismissed alerts leave the badge');
  a = S.setStatus(a, 'resolve', { by: 'bo', now: 7, recId: 'r1' });
  ok(a.status === 'resolved' && a.acceptedRecId === 'r1' && a.resolvedBy === 'bo' && a.history.length === 3, 'ALR-018 history of every step'); }
{ const mk = (id, title, targets) => ({ id, title, text: title, status: 'open', spec: { kind: 'set_duration', value: 1, targets }, createdAt: 1 });
  const d = S.findDuplicates([mk('p', 'Piers 1, 2 No Access Nov 2025', ['A7']), mk('q', 'No Pier 1 & 2 Nov 2025', ['A8']), mk('r', 'Crane failure on steel', ['A20'])]);
  ok(d.length === 1 && d[0].a === 'p' && d[0].b === 'q' && d[0].reason === 'similar text', 'ALR-020 the demo duplicate pair is flagged', d);
  ok(S.findDuplicates([mk('u', 'one', ['A7']), mk('v', 'something else entirely', ['A7'])])[0].reason === 'same disruption', 'ALR-020 same spec is a duplicate');
  const rc = S.recurring([mk('1', 'a', ['A7']), mk('2', 'b', ['A7', 'A9']), mk('3', 'c', ['A9'])]);
  ok(rc.length === 2 && rc[0].count === 2 && rc.every(x => x.count >= 2), 'ALR-018 recurring issues counted', rc); }

// ---- ALR-015 / 016: rule alerts, thresholds and routing
{ const snap = Ru.snapshotOf(E, live);
  ok(Ru.evaluateRules(E, live, snap).every(f => f.rule === 'resource_conflict') && Ru.evaluateRules(E, live, snap).length > 0, 'ALR-015 resource over-allocation found on the unlevelled plan');
  const slipped = D.applySpec(live, a1.spec);
  const f = Ru.evaluateRules(E, slipped, snap, { milestoneSlipDays: 3 }), g = Ru.evaluateRules(E, slipped, snap, { milestoneSlipDays: 500 });
  ok(f.some(x => x.rule === 'milestone_risk' && x.ids[0] === 'A30') && !g.some(x => x.rule === 'milestone_risk'), 'ALR-016 milestone slip threshold per project');
  const off = Ru.evaluateRules(E, slipped, snap, { rules: { milestone_risk: false } });
  ok(!off.some(x => x.rule === 'milestone_risk'), 'ALR-016 a rule can be switched off');
  const moved = { ...live, activities: live.activities.map(x => (x.id === 'A5' ? { ...x, dur: x.dur + 40 } : x)) };
  const cp = Ru.evaluateRules(E, moved, snap).find(x => x.rule === 'critical_path');
  ok(!!cp && cp.key.startsWith('critical_path:'), 'ALR-015 critical path change found', cp && cp.detail);
  const mr = f.find(x => x.rule === 'milestone_risk');
  ok(Ru.routedTo([mr], 'planner').length === 1 && Ru.routedTo([mr], 'stranger').length === 0 && Ru.normalizeSettings({ routing: { milestone_risk: ['admin'] } }).routing.milestone_risk[0] === 'admin' && Ru.routedTo([{ roles: ['admin'] }], 'planner').length === 0, 'ALR-016 role-based routing');
  // custom constraints: a limit the planner sets on an activity; a change upstream that propagates past it raises one finding that names where it came from
  const c0 = E.solveCPM(live), cons = [{ act: 'A30', type: 'finish_by', day: c0.F.A30 + 2 }, { act: 'A30', type: 'start_by', day: c0.S.A30 }, { act: 'A1', type: 'finish_by', day: c0.F.A1 }, { act: 'ZZ9', type: 'finish_by', day: 0 }];
  const cc = (proj, s) => Ru.evaluateRules(E, proj, snap, { constraints: cons, ...s }).filter(x => x.rule === 'custom_constraint');
  ok(Ru.RULES.includes('custom_constraint') && cc(live).length === 0 && Ru.normalizeSettings({ constraints: [...cons, { act: 'A1', type: 'nonsense', day: 3 }, { act: '', type: 'finish_by', day: 3 }, { act: 'A1', type: 'finish_by', day: 'x' }, null] }).constraints.length === 4
    && Ru.normalizeSettings().constraints.length === 0, 'ALR-015 custom constraints: held on the plan as it stands; settings keep only well-formed ones');
  const up = c0.order.find(id => c0.TF[id] === 0 && live.activities.find(a => a.id === id).dur > 2), late = { ...live, activities: live.activities.map(x => (x.id === up ? { ...x, dur: x.dur + 6 } : x)) }, c1 = E.solveCPM(late), hit = cc(late);
  const fin = hit.find(x => x.key === 'custom_constraint:A30:finish_by:' + (c0.F.A30 + 2)), st1 = hit.find(x => x.key.startsWith('custom_constraint:A30:start_by:'));
  ok(hit.length === 2 && !!fin && !!st1 && fin.ids[0] === 'A30' && fin.ids.join() === 'A30,' + up && new RegExp('over by ' + (c1.F.A30 - c0.F.A30 - 2) + ' d').test(fin.detail) && fin.detail.includes('Propagated from: ' + live.activities.find(a => a.id === up).name + ' (+' + (c1.F[up] - c0.F[up]) + ' d)')
    && fin.roles.join() === 'planner,admin', 'ALR-015 custom constraint propagation: an upstream delay breaks the limit downstream, the finding names the origin and its shift; an untouched constraint stays quiet', hit.map(x => [x.key, x.detail]));
  ok(cc(late, { rules: { custom_constraint: false } }).length === 0 && Ru.evaluateRules(E, late, { ...snap, finish: undefined }, { constraints: cons }).some(x => x.rule === 'custom_constraint' && !/Propagated/.test(x.detail)), 'ALR-015 custom constraints: switch off; a snapshot taken before the rule gives no origin; an activity that is gone is skipped');
  const scr = (await import('fs')).readFileSync(new URL('../src/workspace/windows/F76Window.jsx', import.meta.url), 'utf8'), L = (await import('../src/i18n/ws/alerts.json', { with: { type: 'json' } })).default;
  ok(/testid="f76-cons-add"/.test(scr) && /'f76-cons-del-' \+ i/.test(scr) && /constraints: \[\.\.\.settings\.constraints, /.test(scr) && ['rule_custom_constraint', 'cons_finish_by', 'cons_start_by', 'cons_act', 'cons_day', 'cons_add', 'cons_remove'].every(k => L.en['ws.alr.' + k] && L.id['ws.alr.' + k]),
    'ALR-015 custom constraints: the Rules tab adds and removes them, strings in both languages'); }

{ const st = S.emptyState(), snap = Ru.snapshotOf(E, live), f = Ru.evaluateRules(E, live, snap)[0];
  const ra = S.raiseRuleAlert(st, f, { id: 'ra', now: 1 });
  ok(ra.status === 'open' && ra.source === 'rule' && S.sourceLabel(ra) === 'rule resource_conflict' && S.raiseRuleAlert({ ...st, alerts: [ra] }, f, { id: 'rb', now: 2 }) === null, 'ALR-015 a rule finding becomes an alert once while it is open'); }

// ---- ALR-017: delivery with injected transports
{ const sent = [], posts = [];
  const res = await N.deliver(a1, { email: ['a@x.com', 'bad'], slack: 'https://hooks.slack.test/x', teams: 'http://insecure' }, { mailer: { send: async m => sent.push(m) }, post: async (u, b) => posts.push([u, b]), project: 'Demo' });
  ok(sent.length === 1 && /Schedule alert: \[Demo\]/.test(sent[0].subject) && posts.length === 1 && posts[0][1].text.includes('*[Demo]'), 'ALR-017 e-mail and Slack payloads built and sent');
  ok(res.find(r => r.channel === 'teams').sent === false && /https/.test(res.find(r => r.channel === 'teams').reason) && res[0].channel === 'in_app' && res[0].sent, 'ALR-017 http webhook refused, in-app always on', res);
  ok(N.teamsPayload(a1, 'Demo')['@type'] === 'MessageCard', 'ALR-017 Teams card');
  const r2 = await N.deliver(a1, { email: ['a@x.com'] }, { mailer: { send: async () => { throw new Error('smtp down'); } } });
  ok(r2.find(r => r.channel === 'email').sent === false && r2[0].sent, 'a failing channel does not stop the others'); }

// ---- INT-002 / ALR-010: routing a mail to its schedule
{ const ps = [{ id: 'p1', name: 'Harbour Tower' }, { id: 'p2', name: 'Harbour' }, { id: 'p3', name: 'Mall Fitout' }];
  ok(I.routeMail({ subject: 'Harbour Tower: piling delayed', text: '' }, ps).projectId === 'p1', 'ALR-010 mail names its schedule (longest name wins)');
  ok(I.routeMail({ subject: 'Hello', text: 'nothing' }, ps).projectId === null && I.routeMail({ subject: 'Mall Fitout and Harbour Tower', text: '' }, ps).reason === 'ambiguous' && I.routeMail({ subject: 'Mall Fitout', text: '' }, ps).projectId === 'p3', 'ALR-010 no guess when the schedule is unknown or ambiguous');
  const txt = I.alertTextOf({ subject: 'Piling', text: 'Add 50% to #Piling\n> old quote\n-- \nSent from phone' });
  ok(txt === 'Piling. Add 50% to #Piling', 'ALR-010 quotes and signature dropped', txt);
  const m = S.createAlert(E, live, { id: 'm', text: I.alertTextOf({ subject: 'Piling', text: 'Add 50% to the duration of all #Piling activities' }), source: 'email', from: 'site@acme.com', now: 1 });
  ok(m.status === 'open' && S.sourceLabel(m) === 'email from site@acme.com', 'ALR-010 mail became an alert with its source', m.status);
  const u = S.createAlert(E, live, { id: 'u', text: I.alertTextOf({ subject: 'Heads up', text: 'Please look into this' }), source: 'email', from: 'x@y.com', now: 1 });
  ok(u.status === 'needs_input' && !!u.question, 'ALR-014 a mail that maps to no activity needs input'); }

// ---- REC: the portfolio
const t0 = Date.now();
const recs = await R.runRecommendations(E, live, a1, { iters: 20 });
const secs = (Date.now() - t0) / 1000;
ok(R.candidatePlan().length >= 10 && recs.length >= 10 && recs.every(r => r.status === 'ready'), 'REC-001 at least 10 candidate scenarios computed', recs.length);
ok(new Set(recs.map(r => r.colour)).size === Math.min(recs.length, R.PALETTE.length), 'REC-014 every card has its own colour');
ok(JSON.stringify(recs.map(r => r.colour)) === JSON.stringify((await R.runRecommendations(E, live, a1, { iters: 20 })).map(r => r.colour)), 'REC-014 colour is stable across runs');
ok(secs < 30, 'REC-006 default budget keeps the wait short on the demo', secs);
{ const quick = await R.runRecommendations(E, live, a1, { iters: 1000, budgetMs: 0 }); ok(quick.length >= 10 && quick.every(r => r.status === 'ready'), 'REC-006 the per-candidate budget is configurable (0 ms still answers)'); }
{ const seen = []; await R.runRecommendations(E, live, a1, { iters: 3, onUpdate: (r) => seen.push(r.map(x => x.status).join()) });
  ok(/computing/.test(seen[0]) && !/computing/.test(seen.at(-1)) && seen.some(s => /computing/.test(s) && /ready/.test(s)), 'REC-002 / REC-022 cards compute one by one and fill in'); }
{ const E3 = { ...E, mulberry32: () => { throw new Error('rng down'); } };
  const out = await R.runRecommendations(E3, live, a1, { iters: 1, only: ['cost'] });
  ok(out.length === 1 && out[0].status === 'failed' && /rng down/.test(out[0].error), 'REC-002 failure shows an error on the card', out[0]);
  const again = await R.runRecommendations(E, live, a1, { iters: 1, only: ['cost'] });
  ok(again.length === 1 && again[0].status === 'ready', 'REC-002 Retry (one candidate by id) succeeds when the cause is gone'); }
{ const t = R.strategyFromTitle('keep it cheap'), f = R.strategyFromTitle('finish sooner'), q = R.strategyFromTitle('banana');
  ok(t.ok && t.cand.w.cost === 1 && f.ok && f.cand.w.days === 1 && !q.ok && q.question, 'REC-003 title -> strategy, unknown title asks');
  const r = await R.runRecommendations(E, live, a1, { iters: 5, only: [t.cand.id], extra: [t.cand] });
  ok(r.length === 1 && r[0].status === 'ready' && r[0].title === 'keep it cheap', 'REC-003 a recommendation added by title runs', r[0] && r[0].title); }

// ---- REC-005: a stored change set that replays
{ const r = recs[0], sc = R.scenarioOf(live, a1, r), res = E.airl(sc.project, sc.order);
  ok(res.ok, 'REC-005 the stored order replays through plain airl');
  ok(Math.abs(res.makespan - r.metrics.days) < 1e-9 && Math.abs(E.computeCosts(sc.project, res).total + r.extraCost - r.metrics.cost) < 1e-6, 'REC-005 replayed days and cost equal the card', [res.makespan, r.metrics.days]);
  ok(Array.isArray(r.edits) && Array.isArray(r.moves) && r.order.length === live.activities.length, 'REC-005 full change set kept (edits, moves, order)');
  ok(R.vsDoNothing(r, a1.doNothing).days === r.metrics.days - a1.doNothing.days, 'ALR-002 recommendation deltas are against do-nothing'); }

// ---- REC-010..013: ranks, tiers, names
{ const mk = (id, cost, days, sdc, faith) => ({ id, status: 'ready', metrics: { cost, days, sdc, faith } });
  const rs = [mk('a', 100, 10, 5, 1), mk('b', 100, 12, 3, 2), mk('c', 120, 10, 9, 3), mk('d', 150, 20, 9, 9)];
  const rk = R.rankAll(rs);
  ok(rk[0].cost === 1 && rk[1].cost === 1 && rk[2].cost === 3 && rk[3].cost === 4, 'REC-010 ties share the better rank (1,1,3,4)', rk.map(x => x.cost));
  ok(rk[0].makespan === 1 && rk[2].makespan === 1 && rk[1].makespan === 3, 'REC-010 per criterion');
  const out = R.finalise(rs);
  const A = out.find(x => x.id === 'a'), D4 = out.find(x => x.id === 'd');
  ok(A.tier === 1 && /^Tier 1: #1 /.test(A.line) && A.line.split('|').length === 3 && A.line.endsWith('.'), 'REC-011 line shows "Tier n:" and the three best ranks', A.line);
  const ranksOf = (l) => [...l.matchAll(/#(\d+)/g)].map(m => +m[1]);
  ok(ranksOf(A.line).join() === ranksOf(A.line).slice().sort((x, y) => x - y).join(), 'REC-011 ranks ascending');
  ok(D4.tier === 4 && /^Moderate /.test(D4.name), 'REC-013 tier 4 reads Moderate', D4.name);
  ok(R.tierOf({ cost: 3, makespan: 3, timing_changes: 3, faithful_now: 3 }) === 3 && R.tierOf({ cost: 9, makespan: 9, timing_changes: 9 }) === 4, 'REC-012 median of the three best, capped at 4');
  ok(R.tierOf({ cost: 3, makespan: 3, timing_changes: 3 }, { tier1Rank: 3, cap: 4, aggregate: 'median' }) === 1 && R.tierOf({ cost: 2, makespan: 6, timing_changes: 9 }, { tier1Rank: 1, cap: 5, aggregate: 'worst' }) === 5, 'REC-012 tier rule configurable (tier-1 rank, cap, aggregate)');
  const n1 = R.nameOf({ cost: 1, makespan: 1, timing_changes: 8 }, 1), n2 = R.nameOf({ cost: 2, makespan: 3, timing_changes: 4 }, 2);
  ok(n1 === 'Cheapest and Fastest' && n2 === 'Cost Effective, fairly Fast', 'REC-013 name from ranks and the word map', [n1, n2]);
  const edited = R.finalise([{ ...rs[0], name: 'My name', nameEdited: true }, rs[1]]);
  ok(edited[0].name === 'My name' && edited[1].name !== 'My name', 'REC-013 a name the user edited is kept');
  ok(R.rankAll(rs, { costOn: false })[0].cost === undefined, 'no cost ranking without a cost model'); }
ok(recs.every(r => r.tier >= 1 && r.tier <= 4 && /^Tier \d: /.test(r.line) && r.name), 'REC-011/013 every real card has tier, line and name');

// ---- REC-032 / 033: accept and the stale guard
{ const r = recs[0], plan = R.planAccept(live, a1, r);
  ok(plan.ok && plan.review.some(x => x.group === 'disruption') && plan.order.length === live.activities.length, 'REC-032 accept returns the change set to review');
  const res = E.airl(plan.project, plan.order);
  ok(res.ok && Math.abs(res.makespan - r.metrics.days) < 1e-9, 'REC-032 the merged live project replays to the card days');
  ok(JSON.stringify(live) === JSON.stringify(E.buildConstruction()), 'planAccept never mutates the live project');
  const moved = { ...live, activities: live.activities.map(x => (x.id === 'A3' ? { ...x, dur: x.dur + 1 } : x)) };
  const blocked = R.planAccept(moved, a1, r);
  ok(!blocked.ok && blocked.error === 'stale' && R.isStale(moved, { ...a1, baseFp: r.baseFp, specFp: r.specFp }), 'REC-033 accept blocked when the live schedule changed');
  ok(!R.isStale(live, { ...a1 }) && R.isStale(live, { ...a1, spec: { ...a1.spec, value: 9 } }), 'REC-004 stale when the baseline or the spec moved');
  ok(R.planAccept(live, a1, { status: 'computing' }).error === 'not_ready', 'accept refused before the job finishes'); }

// ---- REC-020 / 021 / 022: chart model
{ const m = C.chartModel({ baseline: a1.baseline, doNothing: a1.doNothing, recs });
  ok(m.points.length === 2 + recs.length && m.points.every(p => p.x >= 0 && p.x <= m.w && p.y >= 0 && p.y <= m.h), 'REC-020 axes include every point with padding');
  ok(m.xs[0] < Math.min(...m.points.map(p => p.days)) && m.xs[1] > Math.max(...m.points.map(p => p.days)), 'REC-020 padding on the x axis');
  ok(C.chartModel({ baseline: a1.baseline, doNothing: a1.doNothing, recs: [{ id: 'c', status: 'computing' }, recs[0]] }).points.length === 3, 'REC-022 only finished recommendations are plotted');
  ok(m.points.filter(p => p.kind === 'rec').every(p => p.colour && p.id), 'REC-021 every dot carries its recommendation id and colour for linking'); }

// ---- TLC-030 / 031 / 032: Baseline · Alert · Recommendation on the timeline
{ const r = recs.find(x => x.status === 'ready'), dis = (al, rc) => O.overlayOptions(al, rc).filter(o => o.disabled).map(o => o.v).join();
  ok(O.OVERLAYS.join() === 'baseline,alert,recommendation' && dis(a1, null) === 'recommendation' && dis(a1, { ...r, status: 'computing' }) === 'recommendation' && dis(a1, r) === '', 'TLC-030 three overlays; Recommendation disabled until a ready one is selected');
  ok(dis({ ...a1, spec: null }, null) === 'alert,recommendation' && O.pickOverlay('recommendation', a1, null) === 'baseline' && O.pickOverlay('recommendation', a1, r) === 'recommendation', 'TLC-030 an alert with no disruption has only the baseline; a disabled overlay falls back to it');
  const b = O.overlaySchedule(E, live, a1, null, 'baseline'), al = O.overlaySchedule(E, live, a1, null, 'alert'), rc = O.overlaySchedule(E, live, a1, r, 'recommendation');
  ok(b.ok && b.makespan === a1.baseline.days && al.ok && al.makespan === a1.doNothing.days && rc.ok && Math.abs(rc.makespan - r.metrics.days) < 1e-9, 'TLC-030 each overlay draws the schedule its card counts: live, do-nothing, the selected recommendation', [b.makespan, al.makespan, rc.makespan]);
  ok(O.overlaySchedule(E, live, a1, null, 'recommendation').overlay === 'baseline' && JSON.stringify(live) === JSON.stringify(E.buildConstruction()), 'TLC-030 no selected recommendation draws the baseline; the live project is untouched');
  const win = O.horizonOf(a1, recs), dayOf = (t) => new Date(Date.UTC(2024, 6, 15) + t * 86400000);
  ok(win >= Math.max(a1.doNothing.days, ...recs.filter(x => x.metrics).map(x => x.metrics.days)), 'TLC-031 one time horizon for every overlay of the alert', win);
  let v = O.initView(); v = O.viewStep(v, { type: 'zoom', by: 2 }); const ppd = v.ppd;
  const v2 = O.viewStep(v, { type: 'pick', overlay: 'alert' });
  ok(v2.overlay === 'alert' && v2.ppd === ppd && ppd !== O.initView().ppd, 'TLC-031 switching the overlay keeps the zoom', v2);
  const L1 = O.overlayLayout(b, { ppd, win, dayOf }), L2 = O.overlayLayout(al, { ppd, win, dayOf, base: b });
  const same = live.activities.filter(x => b.S[x.id] === al.S[x.id] && b.F[x.id] === al.F[x.id]), y = (L, id) => { const q = L.bars.find(k => k.id === id); return q.y + ':' + q.h; };
  ok(L1.dims.totalH === L2.dims.totalH && L1.bars.length === L2.bars.length && same.length > 0 && same.every(x => y(L1, x.id) === y(L2, x.id)), 'TLC-031 same chart height and scale: a block that did not move is redrawn in place', same.length);
  ok(L2.ghosts.length > 0 && L2.ghosts.length === live.activities.filter(x => x.dur > 0 && (b.S[x.id] !== al.S[x.id] || b.F[x.id] !== al.F[x.id])).length && L1.ghosts.length === 0, 'TLC-031 the alert overlay keeps the baseline of every moved block as a ghost', L2.ghosts.length);
  ok(v2.loading === true && O.viewStep(v2, { type: 'loaded' }).loading === false && O.viewStep(v2, { type: 'pick', overlay: 'alert' }) === v2, 'TLC-032 picking an overlay starts loading; loaded ends it; picking the same one does nothing'); }

// ---- ALR-019: the open count as a badge on the left rail (the Risk slot, and the Alerts slot when the window is pinned)
{ const Rail = await import('../src/workspace/logic/rail.js'), w2 = (await import('../src/i18n/ws/w2.json', { with: { type: 'json' } })).default;
  const all = { alerts: ['needs_input', 'open', 'acknowledged', 'resolved', 'dismissed', 'open'].map((status, i) => ({ id: 'x' + i, status })) };
  ok(Rail.openAlerts({ ext: { F76: all } }) === S.openCount(all) && S.openCount(all) === 4 && Rail.openAlerts({}) === 0 && Rail.openAlerts(null) === 0, 'ALR-019 the rail counts the open alerts as the window does (4 of 6)');
  const b = Rail.railBadges({ alerts: 4 }), items = Rail.railItems({ order: [], pins: ['F76'], badges: b });
  ok(items.find(i => i.key === 'cat:risk').badge.n === 4 && items.find(i => i.key === 'pin:F76').badge.n === 4 && !Rail.railBadges({ alerts: 0 })['cat:risk'], 'ALR-019 badge on the Risk slot and on the pinned Alerts slot; none at 0');
  const lr = (await import('node:fs')).readFileSync(new URL('../src/workspace/shell/LeftRail.jsx', import.meta.url), 'utf8');
  ok(/alerts: R\.openAlerts\(app\.project\)/.test(lr) && /ws\.rail\.badge_alerts/.test(lr) && w2.en['ws.rail.badge_alerts'] === '{n} open alerts' && String(w2.id['ws.rail.badge_alerts']).includes('{n}'), 'ALR-019 the rail passes the count and names the badge in English and Indonesian'); }

console.log('board S05 + S19: alert cards, needs input, history');
{
  const B = await import('../src/alerts/board.js');
  ok(B.severity({ vsBaseline: { days: 14 } }) === 'high' && B.severity({ vsBaseline: { days: 6 } }) === 'medium' && B.severity({ vsBaseline: { days: 0 } }) === 'low' && B.severity({}) === null, 'severity from the days against the baseline; an unscored alert has none');
  const p = { activities: [{ id: 'A', wbs: 'Zone 1' }, { id: 'B', wbs: 'Zone 1' }, { id: 'C', wbs: 'Zone 2' }, { id: 'D' }] };
  ok(JSON.stringify(B.suggestScopes(p)) === JSON.stringify(['Zone 1', 'Zone 2']), 'needs input: the biggest WBS groups as answers');
  const day = 86400000, done = (kind, at) => ({ status: 'resolved', spec: { kind }, createdAt: 0, history: [{ action: 'resolve', at }] });
  const al = [done('delay_start', 2 * day), done('delay_start', 6 * day), done('snet', 10 * day), { status: 'open', spec: null, createdAt: 0, history: [] }];
  ok(JSON.stringify(B.causes(al)) === JSON.stringify([{ kind: 'delay_start', n: 2 }, { kind: 'snet', n: 1 }]), 'causes: counted per kind, most frequent first');
  ok(B.medianDecisionDays(al) === 6 && B.medianDecisionDays([]) === null, 'median time from alert to decision');
  const ack = B.ackRows([{ id: 'a', title: 'x', status: 'open', createdAt: 0 }, { id: 'b', title: 'y', status: 'acknowledged', acknowledgedBy: 'PD', createdAt: 0 }, { id: 'c', status: 'resolved', createdAt: 0 }], 3 * day);
  ok(ack.length === 2 && ack[0].waiting === 3 && ack[1].by === 'PD', 'acknowledgement: open alerts, who read them, days without an answer');
  const rows = B.strategyRows([{ id: 'r2', name: 'B', tier: 2, status: 'ready', ranks: { cost: 2, makespan: 3, timing_changes: 1 } }, { id: 'r1', name: 'A', tier: 1, status: 'ready', ranks: { cost: 1, makespan: 2, timing_changes: 3 } }, { id: 'r3', status: 'computing' }]);
  ok(rows.length === 2 && rows[0].id === 'r1' && rows[0].cost === 1 && rows[1].change === 1, 'strategies table: ready candidates by tier, with their ranks');
}

console.log(fails ? `\n${fails} FAILED` : '\nall passed');
process.exit(fails ? 1 : 0);
