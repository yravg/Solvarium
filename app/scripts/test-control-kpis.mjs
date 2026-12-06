// WF-T15 project controls from the chat (analysis/reports/controlKpis.js, agent/controlAnswers.js): trend over the saved updates in data-date
// order, milestone trend, S-curve, manpower peak, KPI set, threshold rules and the chat routes, on hand-built synthetic networks with
// hand-computed values. Usage: npm run test:control-kpis
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import * as E from '../src/engine/engine.js';
import * as K from '../src/analysis/reports/controlKpis.js';
import { draftFacts } from '../src/analysis/drafts/facts.js';

let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; };

// ---- network on a 7-day calendar (working days = calendar days), day 0 = Mon 1 Jul 2024; F is exclusive (last day F - 1)
//   A 4 d -> B 4 d;  C 2 d on its own (no successor: LF = the project finish)
//   Base (dd 0):  A 0-4, B 4-8, C 0-2 (TF 6). Finish = B, last day 7 = 08 Jul.
//   Upd 1 (dd 4): A done 0-4; C started day 0, 2 d still to go -> C 4-6 (TF 2, lost 4); B 4-8. Finish 08 Jul, +0 wd.
//   Upd 2 (dd 6): C done; B started day 5, 3 d to go -> B 6-9. Finish 09 Jul, +1 wd on Upd 1 and on Base.
//   BEI / SPI(t) against Base (forensics/trend.js): Base finishes C day 1, A day 3, B day 7 -> plan points t = 2, 4, 8.
//     Upd 1: AT 4, planned 2 (C, A), complete 1 (A) -> BEI 0.5; ES = t of the 1st plan point = 2 -> SPI(t) 2 / 4 = 0.5
//     Upd 2: AT 6, planned 2, complete 2 (A, C) -> BEI 1.0; ES = 4 -> SPI(t) 4 / 6 = 0.667
const cal = { all7: E.makeCalendar('all7', 'all7', [1, 1, 1, 1, 1, 1, 1], 0, 200) };
const L = (id) => ({ id, type: 'FS', lag: 0 });
const net = (dd, st = {}, { bDur = 4, cost = false, ms = false } = {}) => ({ key: 'syn', name: 'SYN controls', unit: 'd', horizon: 200, defaultCal: 'all7', calendars: cal, resources: [], dataDate: dd,
  activities: [
    { id: 'A', name: 'Excavate', dur: 4, preds: [], ...(cost ? { cost: 100 } : {}) },
    { id: 'B', name: 'Structure', dur: bDur, preds: [L('A')], ...(cost ? { cost: 300 } : {}) },
    { id: 'C', name: 'Survey', dur: 2, preds: [], ...(cost ? { cost: 50 } : {}) },
    ...(ms ? [{ id: 'M', name: 'Handover', dur: 0, preds: [L('B')] }] : []),
  ].map(a => ({ cal: 'all7', req: {}, wbs: 'Works', ...a, ...(st[a.id] || {}) })) });
const S1 = { A: { status: 'Complete', actStart: 0, actFinish: 4 }, C: { status: 'Active', actStart: 0, remain: 2 } };
const S2 = { A: S1.A, B: { status: 'Active', actStart: 5, remain: 3 }, C: { status: 'Complete', actStart: 0, actFinish: 6 } };
const rev = (label, project) => ({ label, project, startDate: '2024-07-01' });
const V = (o) => [rev('Base', net(0, {}, o)), rev('Upd 1', net(4, S1, o)), rev('Upd 2', net(6, S2, o))];

console.log('trend over the updates');
const t = K.trendOverUpdates(V());
ok(t.ok, 'three versions give a trend');
eq(t.value.rows.map(r => [r.label, r.dd, r.finish, r.movePrev, r.moveBase]), [['Base', '2024-07-01', '2024-07-08', null, 0], ['Upd 1', '2024-07-05', '2024-07-08', 0, 0], ['Upd 2', '2024-07-07', '2024-07-09', 1, 1]], 'finish trend: 08 Jul, 08 Jul, 09 Jul (+1 wd)');
eq(t.value.rows.map(r => [r.bei, r.spit == null ? null : Math.round(r.spit * 1000) / 1000]), [[null, null], [0.5, 0.5], [1, 0.667]], 'BEI and SPI(t) per update, hand-computed');
eq(t.value.rows.map(r => [r.eroded, r.worst && [r.worst.name, r.worst.from, r.worst.to]]), [[null, null], [1, ['Survey', 6, 2]], [0, null]], 'float erosion: Survey 6 -> 2 wd in Upd 1, none in Upd 2');
eq(t.value.rows.map(r => r.critical), [2, 1, 1], 'critical count per update (A, B; then B)');
eq([t.value.baseline, t.value.reordered, t.value.slipped], ['Base', false, 1], 'baseline = earliest, one update slipped');
const shuffled = K.trendOverUpdates([V()[2], V()[0], V()[1]]);
ok(shuffled.value.reordered && shuffled.value.baseline === 'Base', 'versions given newest first are put in data-date order; the baseline stays the earliest');
eq(shuffled.value.rows, t.value.rows, 'same rows whatever the input order');
eq(K.trendOverUpdates([V()[1]]), { ok: false, code: 'too-few', n: 1, skipped: [] }, 'one version: too few, said by code');
const loop = net(0); loop.activities[0].preds = [L('B')];
eq(K.trendOverUpdates([rev('Loop', loop), V()[1]]).skipped, ['Loop'], 'a version that does not calculate is skipped and named');

console.log('milestone trend');
const mt = K.milestoneTrend(V({ ms: true }));
ok(mt.ok && mt.value.rows.length === 1 && mt.value.rows[0].id === 'M', 'one milestone, M');
{ const d = mt.value.rows[0].dates, day = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
  eq([day(d[0], d[1]), day(d[1], d[2])], [0, 1], 'M holds in Upd 1 and moves one day in Upd 2 (B now finishes a day later)'); }
eq([mt.value.rows[0].moveCd, mt.value.rows[0].lastCd], [1, 1], 'move first -> last +1 cd, last period +1 cd');
eq(mt.value.versions.map(v => v.label), ['Base', 'Upd 1', 'Upd 2'], 'columns in data-date order');
eq(K.milestoneTrend(V()).code, 'no-milestones', 'no zero-duration activity: said by code');

console.log('S-curve');
// B 40 d, costs A 100, B 300, C 50: Base plan points C t 2 (50), A t 4 (100), B t 44 (300) -> by 31 Jul (day 30): 150 of 450 = 33.3 %; by 31 Aug: 450 = 100 %
//   Upd 1 (dd 4): planned by its data date (t <= 4) 150; earned = cost of complete work = A 100 (22.2 %)
const sc = K.sCurve(V({ bDur: 40, cost: true }));
eq([sc.value.basis, sc.value.total, sc.value.baseline], ['cost', 450, 'Base'], 'cost basis, 450 total, baseline Base');
eq(sc.value.months, [{ month: '2024-07', planned: 150, pct: 33.3 }, { month: '2024-08', planned: 450, pct: 100 }], 'planned cumulative by month end');
eq(sc.value.points.map(p => [p.label, p.planned, p.earned, p.plannedPct, p.earnedPct]), [['Base', 0, 0, 0, 0], ['Upd 1', 150, 100, 33.3, 22.2], ['Upd 2', 150, 150, 33.3, 33.3]], 'planned vs earned at each data date');
eq(K.sCurve(V()).value.basis, 'count', 'no cost: activity-count basis');

console.log('manpower peak');
const mp = K.manpowerPeak({ resources: [{ id: 'R1', name: 'Carpenters', cap: 3 }, { id: 'R2', name: 'Fixers', cap: 3 }, { id: 'R3', name: 'Idle' }], usage: { R1: [0, 2, 3, 3, 1], R2: [1, 1, 0, 4, 0], R3: [0, 0] }, startIso: '2024-07-01', fromDay: 2, days: 2 });
eq(mp.value.rows.map(r => [r.id, r.peak, r.peakIso, r.windowPeak, r.windowIso, r.over]), [['R2', 4, '2024-07-04', 4, '2024-07-04', true], ['R1', 3, '2024-07-03', 3, '2024-07-03', false]], 'per resource peak and date; R3 without usage left out');
eq(mp.value.combined, { peak: 7, iso: '2024-07-04', windowPeak: 7, windowIso: '2024-07-04' }, 'combined 1 3 3 7 1 -> 7 on 04 Jul');
eq(mp.value.window, { from: '2024-07-03', to: '2024-07-04', days: 2 }, 'window dates');
eq(K.manpowerPeak({ resources: [], usage: {}, startIso: '2024-07-01' }).code, 'no-resources', 'no resource: said by code');

console.log('KPI set');
const fx = draftFacts({ revisions: [V()[1], V()[2]] }).value;
const k = K.kpiOf({ facts: fx, bei: null, trendRow: t.value.rows[2] });
eq(k.finish, { iso: '2024-07-09', name: 'Structure', blIso: null, varCd: null, movePrev: 1 }, 'finish 09 Jul, no baseline dates, +1 wd on Upd 1');
eq([k.spi, k.cpi, k.costLoaded], [null, null, false], 'no cost: SPI and CPI not stated');
eq(k.bei, { value: 1, from: 'first saved version' }, 'BEI from the trend when the file has no baseline dates');
eq([k.spit, k.critical, k.near, k.erosion, k.lookahead], [4 / 6, 1, 0, { count: 0, worst: null }, { n: 1, weeks: 3, critical: 1 }], 'SPI(t), critical, erosion, look-ahead');
eq(K.kpiOf({ facts: fx, bei: { num: 9, den: 10, value: 0.9 } }).bei, { value: 0.9, num: 9, den: 10, from: 'baseline dates' }, 'DCMA #14 BEI wins when the file has baseline dates');

console.log('threshold rules');
eq(K.parseThresholds('warn me when CPI < 0.95 or float erodes').value, [{ measure: 'cpi', op: '<', value: 0.95 }, { measure: 'floatLoss', op: '>', value: 5, dflt: true }], 'CPI < 0.95 and float erosion (default 5 wd, flagged)');
eq(K.parseThresholds('alert me if SPI drops below 0.9 and a milestone loses more than 10 days of float').value, [{ measure: 'spi', op: '<', value: 0.9 }, { measure: 'floatLoss', op: '>', value: 10 }], 'SPI below 0.9, float loss over 10 d');
eq(K.parseThresholds('tell me when BEI is under .9 or SPI(t) falls below 0.85').value, [{ measure: 'bei', op: '<', value: 0.9 }, { measure: 'spit', op: '<', value: 0.85 }], 'BEI and SPI(t)');
eq(K.parseThresholds('warn me about the weather').code, 'none', 'nothing measurable: none');
const rules = [{ measure: 'cpi', op: '<', value: 0.95 }, { measure: 'spi', op: '<', value: 0.9 }, { measure: 'floatLoss', op: '>', value: 10 }];
const ch = K.checkThresholds(rules, { cpi: 0.83, spi: null, bei: { value: 0.92 }, erosion: { count: 2, worst: { lost: 12 } } });
eq([ch.breaches.map(b => [b.measure, b.actual]), ch.unknown.map(r => r.measure)], [[['cpi', 0.83], ['floatLoss', 12]], ['spi']], 'CPI 0.83 and 12 wd lost breach; SPI unknown (no cost)');
eq(K.checkThresholds(rules, { cpi: 0.96, spi: 0.95, erosion: { count: 0, worst: null } }).breaches, [], 'nothing crossed');
eq(K.mergeRules([{ measure: 'cpi', op: '<', value: 0.9 }, { measure: 'bei', op: '<', value: 0.95 }], [{ measure: 'cpi', op: '<', value: 0.95 }]), [{ measure: 'bei', op: '<', value: 0.95 }, { measure: 'cpi', op: '<', value: 0.95 }], 'a measure named again replaces its rule');
eq(K.ruleText({ measure: 'floatLoss', op: '>', value: 5 }), 'an open activity loses more than 5 working days of float since the previous version', 'rule in words');

console.log('portfolio');
const ps = K.portfolioSummary([{ code: 'P2', rag: 'green', slipWd: 0 }, { code: 'P1', rag: 'red', slipWd: 12 }, { code: 'P3', rag: 'amber', slipWd: 3 }, { code: 'P4', error: 'no versions' }, { code: 'P5', rag: 'red', slipWd: 20 }]);
eq(ps.rows.map(r => r.code), ['P5', 'P1', 'P3', 'P2', 'P4'], 'red first, worst slip first, unreadable last');
eq(ps.counts, { red: 2, amber: 1, green: 1, error: 1 }, 'RAG counts');

console.log('steering committee deck (Drafts, CONTROL-16)');
{ const { draft, draftIntent, toModel } = await import('../src/analysis/drafts/drafts.js');
  eq(['make the steering committee deck for this month', 'steerco slides', 'slides for the weekly meeting'].map(draftIntent), ['steering-deck', 'steering-deck', 'meeting-slides'], 'steering wording -> steering-deck; weekly meeting slides stay meeting-slides');
  const F3 = draftFacts({ revisions: V() }).value;
  const full = draft('steering-deck', { ...F3, src: { ...F3.src, trend: 'Trend over Base, Upd 1, Upd 2 (controlKpis.js trendOverUpdates)' } }, { trend: t.value }).value.text;
  ok(full.includes('| Upd 2 | 7 Jul 2024 | 9 Jul 2024 | +1 | 1 | 0.67 | 0 |') && /baseline Base \[\d\]:/.test(full) && /\] Trend over Base, Upd 1, Upd 2/.test(full), 'trend slide: the Upd 2 row (finish 9 Jul, +1 wd, BEI 1, SPI(t) 0.67) with its source :: ' + full);
  ok(full.includes('[to fill: top risks') && full.includes('[to fill: decisions the committee'), 'risks and decisions left to fill');
  const lite = draft('steering-deck', F3).value.text;
  ok(/## Trend over the updates\n- Since Upd 1 the forecast finish moved 1 working day later \[\d\]\.\n- No open activity lost float since Upd 1 \[\d\]\./.test(lite), 'without the trend table: the period facts, cited :: ' + lite);
  ok(/No trend yet: it needs at least two saved versions/.test(draft('steering-deck', draftFacts({ revisions: [V()[2]] }).value).value.text), 'one version: says what is missing');
  const deck = toModel(full, 'pptx');
  eq(deck.sections.map(s => s.heading), ['Status', 'Earned value', 'Trend over the updates', 'Key milestones', 'Top risks', 'Decisions needed', 'Sources', 'Not in the schedule'], 'PowerPoint: one slide per heading, then the sources and what is not in the schedule'); }

console.log('chat routes');
const { routeControl, CONTROL_ROUTES, controlFollow, parseWeights, progressByDiscipline } = await import('../src/agent/controlAnswers.js');
const ES = await import('../src/agent/evalset.js');
const { routeAnswer } = await import('../src/agent/answers.js');
for (const c of ES.CONTROL_CASES) ok(c.route === 'draft' ? routeControl(c.q) === null && routeAnswer(c.q) === 'draft' : routeControl(c.q) === c.route, `"${c.q}" -> ${c.route} (got ${routeControl(c.q) || routeAnswer(c.q)})`);
for (const c of [...ES.ANSWER_CASES, ...ES.CATALOGUE_CASES, ...ES.DASH_CASES, ...ES.EVAL_CASES]) ok(routeControl(c.q) === null, `not taken by the controls routes: "${c.q}" (got ${routeControl(c.q)})`);
for (const q of ['make a KPI dashboard', 'add an S-curve to the dashboard', 'Show the manpower histogram for next 3 months', 'Where is the trend window?', 'Open the portfolio', 'why is SPI red']) ok(routeControl(q) === null, `left to the dashboard / catalogue: "${q}" (got ${routeControl(q)})`);
ok(new Set(CONTROL_ROUTES.map(r => r.key)).size === CONTROL_ROUTES.length && CONTROL_ROUTES.every(r => r.tool), 'route keys unique, each names its tool');

console.log('weighted progress and follow-up wording');
const WQ = 'Set the weights: piping erect 60, weld 30, test 10. What is the overall progress?';
eq(parseWeights(WQ), { ok: true, key: 'piping', steps: [{ name: 'erect', w: 60 }, { name: 'weld', w: 30 }, { name: 'test', w: 10 }] }, 'piping erect 60, weld 30, test 10 is the credit rule (credit.js)');
ok(!parseWeights('Set the weights: erect 50, weld 40.').ok, 'weights that do not add to 100 are refused');
// Upd 2, no cost: A complete 4 d, B active remain 3 of 4 (share 0.25), C complete 2 d. Earned 4 + 1 + 2 = 7 of 10 = 70%.
eq(progressByDiscipline(net(6, S2)), { basis: 'duration', overall: 70, rows: [{ discipline: 'Works', weight: 10, earned: 7, pct: 70 }] }, 'duration-weighted progress 70, one WBS');
eq([controlFollow('Which KPI is the worst?'), controlFollow('Show it per discipline.'), controlFollow('Which of those thresholds are breached now?'), controlFollow('Is the actual behind the planned at the end?'), controlFollow('When is the peak?'), controlFollow('Which project is the worst?'), controlFollow('Which milestone moved the most?'), controlFollow('Add the decisions needed slide at the end.')], ['worst-kpi', 'by-discipline', 'breach', 'scurve-end', 'peak-when', 'worst-project', 'most-moved', 'decisions-slide'], 'follow-up wording');
ok(controlFollow('KPI dashboard this week') === null && controlFollow('Make progress request sheets per discipline') === null && controlFollow('when is the manpower peak in the next 3 months?') === null && routeControl(WQ) === 'weights', 'a full question keeps its own route; the weight sentence is weights');

console.log('the chat turn (agent/controlChat.js through the app mixins)');
const mem = new Map();
globalThis.localStorage = { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
const { loadKit } = await import('./agent-harness.mjs');
const here = (p) => JSON.stringify(fileURLToPath(new URL('../src/' + p, import.meta.url)));
const kit = await loadKit({ extra: `export * as CC from ${here('agent/controlChat.js')};\n` });
const { CC } = kit;
const appOf = (p) => kit.makeApp(p, { custom: true, startDate: '2024-07-01' });
const ask = async (a, q, deps) => { const r = await CC.controlTurn(a, q, deps); return r && r.reply; };
const has = (r, re, m) => ok(re.test(r.text), m + ' :: ' + r.text);
{ const a = appOf(net(6, S2)), revs = V();
  const r = await ask(a, 'trend over the updates', { revs });
  has(r, /\*\*Trend over 3 versions\*\* in data-date order · baseline Base/, 'trend answer: heading');
  ok(r.text.includes('| Upd 2 | 07/07/2024 | 09/07/2024 | +1 | +1 | 1.00 | 0.67 | 1 | 0 |'), 'trend answer: the Upd 2 row, hand-computed :: ' + r.text);
  ok(r.text.includes('slipped in 1 of 2 updates') && r.opens[0].feature === 'F62' && /Source: Trend/.test(r.text), 'trend answer: reading line, opens F62, cites its source');
  const back = await ask(a, 'trend over the updates', { revs: [revs[2], revs[0], revs[1]] });
  ok(/not stored in data-date order/.test(back.text) && back.text.includes('| Upd 2 | 07/07/2024 | 09/07/2024 | +1 |'), 'versions stored newest first: said, and read in data-date order');
  const one = await ask(a, 'trend over the updates', { revs: [revs[2]] });
  ok(/needs at least two saved versions/.test(one.text) && /save this as a new version/.test(one.text) && !/\d\.\d\d/.test(one.text), 'one version: says how to add one, no number invented');
  const k = await ask(a, 'KPI dashboard this week', { revs: [revs[1], revs[2]] });
  has(k, /\*\*Finish:\*\* 09\/07\/2024 \(Structure\), no baseline dates in the file; moved \+1 working days since Upd 1/, 'KPI: finish and its move');
  ok(/SPI \/ CPI:\*\* not stated: the activities carry no cost/.test(k.text) && /\*\*BEI\*\* 1\.00 \(against the first saved version/.test(k.text) && /\*\*Critical:\*\* 1 open activity/.test(k.text) && /Look-ahead \(3 weeks\):\*\* 1 activity in the window, 1 critical/.test(k.text), 'KPI: SPI/CPI not stated, BEI, critical, look-ahead :: ' + k.text);
  ok(k.refs.some(x => x.kind === 'screen' && x.to[0] === 'dash') && /Sources: /.test(k.text), 'KPI: chip opens the Dashboard, sources listed');
  // warning rules: proposal, Accept stores, the KPI answer then carries the warning line; Undo takes it back
  const w = await ask(a, 'warn me when SPI(t) < 0.9 or float erodes', { revs }); // SPI(t) against Base 0.67 (against Upd 1 alone it is 1.00)
  ok(w.proposal && w.proposal.action.kind === 'kpi_thresholds' && /crossed now: SPI\(t\) 0\.67/.test(w.text), 'warn: a proposal, already crossed now (SPI(t) 0.67) :: ' + w.text);
  a.state.agent.msgs.push({ t: 1, role: 'agent', proposal: w.proposal }); let undo = null; a.histSide = (l, s) => { undo = s; };
  CC.controlDecide(a, 1, true, w.proposal, 'planner');
  eq(CC.rulesFor(a).map(r => r.measure), ['spit', 'floatLoss'], 'Accept stored both rules for this project');
  const k2 = await ask(a, 'KPI dashboard this week', { revs });
  ok(/^\*\*KPIs at the data date[^\n]*\n\*\*Warning:\*\* SPI\(t\) 0\.67 is below 0\.9/.test(k2.text) && k2.warn, 'the KPI answer leads with the warning line :: ' + k2.text);
  const h = await CC.warningsFor(a, { revs });
  eq(h.breaches.map(b => b.measure), ['spit'], 'Home warning check: SPI(t) crossed; no float lost in Upd 2');
  undo.undo(); eq(CC.rulesFor(a), [], 'Undo removes the rules');
  CC.controlDecide(a, 1, true, w.proposal, 'auto'); eq(CC.rulesFor(a), [], 'an automatic apply never stores rules');
  const m = await ask(appOf(net(6, S2, { ms: true })), 'milestone trend analysis', { revs: V({ ms: true }) });
  ok(/\*\*Milestone trend\*\* over 3 versions/.test(m.text) && /\| M Handover \|[^\n]*\| \+1 \| \+1 \|/.test(m.text) && m.opens[0].props.tab === 'trend', 'MTA answer: M moved +1 cd, opens the trend table :: ' + m.text);
  const s = await ask(appOf(net(6, S2, { bDur: 40, cost: true })), 'S-curve planned vs actual', { revs: V({ bDur: 40, cost: true }) });
  ok(s.text.includes('| 2024-07 | 150 | 33.3% |') && s.text.includes('| Upd 1 | 05/07/2024 | 150 | 100 | 33.3% | 22.2% |') && s.refs[0].to.join('/') === 'forensics/trend', 'S-curve answer: monthly plan, earned at each data date, opens the chart :: ' + s.text); }
{ const stub = { portfolio: async () => ({ snapshots: [{ code: 'P1', name: 'North', rag: 'red', slipWd: 12, score: 61, version: { label: 'Rev 3', dataDate: '2024-09-30' }, next: { name: 'Roof', date: '2024-11-01' } }, { code: 'P2', name: 'South', rag: 'green', slipWd: 0, score: 90, version: { label: 'Rev 1', dataDate: '2024-09-30' }, next: null }] }) }; // projects/store.js portfolio() -> { snapshots, failures }
  const p = await ask(appOf(net(6, S2)), 'portfolio status', { store: stub });
  ok(/2 projects in your Projects store: 1 red, 0 amber, 1 green/.test(p.text) && p.text.includes('| P1 North | Rev 3 | 30/09/2024 | 61/100 | +12 | Roof 01/11/2024 | red |') && p.opens[0].feature === 'F75', 'portfolio answer from the store snapshots, opens F75 :: ' + p.text); }
{ const pr = net(6, S2); pr.resources = [{ id: 'R1', name: 'Carpenters', cap: 2 }]; pr.activities[1].req = { R1: 3 }; // B needs 3 carpenters, 6-9 -> peak 3 on 07 Jul
  const r = await ask(appOf(pr), 'manpower histogram peak');
  ok(r.text.includes('| Carpenters (over) | 3 | 07/07/2024 | 2 |') && /All resources together peak at 3 units on 07\/07\/2024/.test(r.text) && r.opens[0].feature === 'F14', 'manpower answer: peak 3 on 07 Jul over 2 available, opens F14 :: ' + r.text);
  const when = await ask(appOf(pr), 'When is the peak?');
  ok(/^\*\*Peak:\*\*/.test(when.text) && /3/.test(when.text) && /07\/07\/2024/.test(when.text) && !/I can query the schedule or propose edits/.test(when.text), 'peak follow-up: 3 on 07 Jul :: ' + when.text); }

console.log('follow-ups the grader asks after the control answer');
const HELP = /I can query the schedule or propose edits/;
const lead = (r, re, m) => ok(r && /^\*\*/.test(r.text) && re.test(r.text) && !HELP.test(r.text), m + ' :: ' + (r && r.text));
{ const a = appOf(net(6, S2)), revs = V();
  const worst = await ask(a, 'Which KPI is the worst?', { revs });
  lead(worst, /SPI\(t\) 0\.67 is the lowest/, 'worst KPI is SPI(t) 0.67 (BEI 1.00 is higher)');
  ok(/red /.test(worst.text), 'SPI(t) below 1 is called red');
  const w = await ask(a, WQ);
  lead(w, /progress/i, 'weights question names progress');
  ok(/weight/i.test(w.text) && /70/.test(w.text) && /60/.test(w.text), 'overall progress 70 with weights 60, 30, 10 :: ' + w.text);
  a.state.agent.msgs.push({ role: 'user', text: WQ }, { role: 'agent', text: w.text, record: { key: 'weights' } });
  const disc = await ask(a, 'Show it per discipline.');
  lead(disc, /discipline|WBS/i, 'per discipline');
  ok(/Works/.test(disc.text) && /70/.test(disc.text), 'the only WBS is Works at 70% :: ' + disc.text);
  const warnQ = 'Warn me when CPI drops below 0.95, SPI below 0.9, or a key milestone loses more than 10 days of float.';
  const warn = await ask(a, warnQ, { revs });
  a.state.agent.msgs.push({ role: 'user', text: warnQ }, { role: 'agent', text: warn.text, proposal: warn.proposal, record: { key: 'warn' } });
  const br = await ask(a, 'Which of those thresholds are breached now?', { revs });
  lead(br, /breach|Breach|CPI|SPI|none|None|no |[0-9]/, 'thresholds follow-up');
  ok(/none are breached/.test(br.text) && /CPI/.test(br.text) && /SPI/.test(br.text), 'no cost and no float loss over 10: none breached :: ' + br.text);
  const end = await ask(appOf(net(6, S2, { bDur: 40, cost: true })), 'Is the actual behind the planned at the end?', { revs: V({ bDur: 40, cost: true }) });
  lead(end, /actual/i, 'S-curve end names actual');
  ok(/not behind/.test(end.text) && /33\.3/.test(end.text), 'at Upd 2 earned 33.3% equals planned 33.3%, so not behind :: ' + end.text);
  const proj = await ask(a, 'Which project is the worst?', { store: { portfolio: async () => ({ snapshots: [{ code: 'P1', name: 'North', rag: 'red', slipWd: 12 }, { code: 'P2', name: 'South', rag: 'green', slipWd: 0 }] }) } });
  lead(proj, /project|worst|[0-9]|portfolio/i, 'worst project');
  ok(/P1 North/.test(proj.text) && /\+12/.test(proj.text), 'red P1 with slip 12 is ahead of green P2 :: ' + proj.text);
  const moved = await ask(appOf(net(6, S2, { ms: true })), 'Which milestone moved the most?', { revs: V({ ms: true }) });
  lead(moved, /milestone/i, 'most moved milestone');
  ok(/M Handover/.test(moved.text) && /\+1/.test(moved.text), 'M moved +1 calendar day :: ' + moved.text);
  const missing = await ask(appOf(net(6, S2, { ms: true })), 'Which milestone moved the most?', { revs: [rev('Only', net(6, S2, { ms: true }))] });
  lead(missing, /version|Import|[0-9]/, 'one version names the import step');
  ok(/Import/.test(missing.text), 'says Import :: ' + missing.text);
  const slide = await ask(a, 'Add the decisions needed slide at the end.');
  lead(slide, /decision/i, 'decisions slide');
  ok(/slide/i.test(slide.text), 'names the slide :: ' + slide.text); }

console.log(`test-control-kpis: ${n} checks passed`);
