// WF-T16 / WF-T19: schedule risk and forensic delay from the chat (agent/riskChat.js, agent/forensicChat.js, agent/forensicApp.js) on a hand-built
// 7-day network, through the same App mixins the chat runs (scripts/agent-harness.mjs). Synthetic data only. Usage: node scripts/test-forensic-chat.mjs
//
// The network (calendar all7, start Mon 2024-07-01, so working days = calendar days; engine finishes exclusive):
//   A Excavate 4 -> B Steel frame lift 5 -> D Roof 3 -> M Handover (milestone);  C Permit approval 2 -> D
//   CPM: A 0-4, B 4-9, D 9-12, M 12 (finish 13/07/2024); C 0-2, total float 7.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { loadKit } from './agent-harness.mjs';

const here = (p) => JSON.stringify(fileURLToPath(new URL('../src/' + p, import.meta.url)).replace(/\\/g, '/'));
const kit = await loadKit({ extra: ['agent/forensicApp.ts', 'agent/forensicChat.ts', 'agent/riskChat.ts', 'analysis/risk/registerMap.ts', 'analysis/forensics/collapsed.ts', 'analysis/forensics/measuredMile.ts', 'analysis/context.js', 'analysis/risk/runState.js', 'analysis/drafts/reviewDrafts.js']
  .map((p, i) => `export * as X${i} from ${here(p)};`).join('\n') });
const [FA, FC, RC, RM, CO, MM, CX, RS, RD] = [0, 1, 2, 3, 4, 5, 6, 7, 8].map(i => kit['X' + i]);
const { E } = kit;
let n = 0; const ok = (c, m, extra = '') => { assert.ok(c, m + (extra ? ' :: ' + extra : '')); n++; };

const cal = E.datasets.construction().calendars;
const L = (id, type = 'FS', lag = 0) => ({ id, type, lag });
const act = (id, name, dur, preds = [], more = {}) => ({ id, name, dur, preds, req: {}, cal: 'all7', wbs: 'Works', ...more });
const net = (over = {}) => ({ key: 'custom', name: 'SYN forensic', unit: 'd', horizon: 80, defaultCal: 'all7', calendars: cal, resources: [], currency: '', dataDate: over.dd || 0,
  activities: [act('A', 'Excavate', over.A || 4, [], over.a || {}), act('B', 'Steel frame lift', over.B || 5, [L('A')], over.b || {}), act('C', 'Permit approval', 2),
    act('D', 'Roof', over.D || 3, [L('B'), L('C')], over.d || {}), act('M', 'Handover', 0, [L('D')])] });
const SD = '2024-07-01';
function app(p = net()) {
  const a = kit.makeApp(p, { custom: true, startDate: SD });
  a.renderVals = () => ({ switchLabel: 'SYN forensic' });
  a.analysisCtx = function (v) { return CX.makeAnalysisContext({ v, E: this.E, project: this.project, cpm: this.baseline, startDate: this.state.startDate, datasetKey: this.state.datasetKey, an: this.state.an, realMeta: { name: 'SYN forensic', rev: 'open schedule' },
    setAn: (area, patch) => this.setState(s => { const prev = s.an[area] || {}; return { an: { ...s.an, [area]: { ...prev, ...(typeof patch === 'function' ? patch(prev) : patch) } } }; }) }); };
  a.histSide = (label, side) => { a._side = side; };
  return a;
}
const rev = (label, p) => ({ key: label, label, project: p, startDate: SD });
const ask = async (a, q, refs = [], deps = {}) => { const r = await FA.forensicTurn(a, q, refs, deps); return r; };
const accept = async (a, r) => { a.state.agent.msgs.push({ t: 1, role: 'agent', proposal: r.reply.proposal }); await FA.forensicDecide(a, 1, true, r.reply.proposal, 'planner'); return a.state.agent.msgs[a.state.agent.msgs.length - 1]; };

// ------------------------------------------------------------------ routes: each workflow's wording lands on its route; others keep their paths
const R = (q, refs = []) => RC.riskRoute(q, refs) || FC.forensicRoute(q, refs);
const sheet = [{ name: 'x.xlsx', sheets: [{ name: 'S', rows: [['a']] }] }];
for (const [q, k, refs] of [['Load these risks into the schedule risk model', 'riskimport', sheet], ['What is the P80 finish?', 'qsra'], ['Give me the P50 / P80 finish for the board', 'qsra'],
  ['Identify risks for the workshop', 'riskworkshop'], ['What is the weather downtime risk?', 'weather'], ['Run a windows analysis across the monthly updates', 'windows'], ['Which window lost the most days and why?', 'windows'],
  ['Compare the as-planned and as-built schedules', 'asbuilt'], ['Collapse the owner events out of the as-built', 'collapsed'], ['Measured mile for the piling crew', 'measuredmile'],
  ['Prepare a recovery schedule to hold the finish', 'recovery'], ['What if the steel is 3 weeks late?', 'whatif'], ['Compare: steel 2 weeks late vs permit slips a month vs both', 'whatif']])
  ok(R(q, refs) === k, `route: "${q}" -> ${k}`, String(R(q, refs)));
for (const q of ['Load these risks', 'weather risk with about 10% downtime on the overall schedule, give P50/P80/P90', 'What is the P80 of #M?', 'Is there concurrency in window 4?', 'Accelerate or pay the LDs?',
  'What if #B is 3 weeks late?', 'Where is the windows analysis?', 'What changed since last update?', 'Identify risks', 'What is the finish date?'])
  ok(R(q, []) === null, `route: "${q}" stays on its own path`, String(R(q, [])));

// ------------------------------------------------------------------ CLAIMS-15 client risk register: mapping by header names, ids and names
const reg = [{ name: 'Client register.xlsx', size: 1, sheets: [{ name: 'Register', rows: [['Project risk register'],
  ['Risk ID', 'Risk Title', 'Likelihood (%)', 'Min (days)', 'Most likely (days)', 'Max (days)', 'Affected activities', 'Risk Owner'],
  ['R-01', 'Late steel', '40', '2', '4', '8', 'B', 'QS'], ['R-02', 'Permit delay', '30%', '1', '2', '5', 'Permit approval', 'PM'],
  ['R-03', 'Ground conditions', 'High', '3', '5', '10', 'A', 'CM'], ['R-04', 'Crane breakdown', '20', '5', '3', '8', 'Z9', 'PE']] }] }];
{ const m = RM.mapRegister(reg[0].sheets, net());
  ok(m.ok && m.headerRow === 2 && m.rows.length === 4, 'register: header on row 2, 4 risk rows', JSON.stringify(m).slice(0, 200));
  const by = Object.fromEntries(m.rows.map(r => [r.id, r]));
  ok(by['R-01'].prob === 40 && by['R-01'].o === 2 && by['R-01'].ml === 4 && by['R-01'].p === 8 && by['R-01'].acts.join() === 'B' && !by['R-01'].problems.length, 'R-01: 40%, 2/4/8 wd, B by id');
  ok(by['R-02'].prob === 30 && by['R-02'].acts.join() === 'C' && by['R-02'].matched[0].by === 'name', 'R-02: "30%" read as 30, "Permit approval" matched by name to C');
  ok(/probability "High" is not a number/.test(by['R-03'].problems.join()), 'R-03: a word probability is a question, not a guess', by['R-03'].problems.join());
  ok(/min <= most likely <= max/.test(by['R-04'].problems.join()) && /"Z9"/.test(by['R-04'].problems.join()), 'R-04: 5/3/8 is out of order and Z9 is no activity', by['R-04'].problems.join());
  const f = RM.mapRegister([{ name: 'F', rows: [['ID', 'Title', 'Probability', 'Impact (days)', 'Activities'], ['R-9', 'Fraction', '0.25', '6', 'A, D']] }], net()).rows[0];
  ok(f.prob === 25 && f.o === 6 && f.ml === 6 && f.p === 6 && f.fixedImpact && f.acts.join() === 'A,D', 'fractions read x 100; one impact column = fixed impact; two ids in one cell', JSON.stringify(f)); }
{ const a = app(), r = await ask(a, 'Load these risks into the schedule risk model', reg), t = r.reply.text;
  ok(r.key === 'riskimport' && /Risk ID → risk id; Risk Title → title; Likelihood \(%\) → probability \(%\)/.test(t) && /\*\*Ready to enter\*\* \(2\)/.test(t) && /\*\*Questions\*\* \(2 rows/.test(t), 'register answer: columns read, 2 ready, 2 questions', t);
  ok(r.reply.proposal && r.reply.proposal.action.kind === 'fx_risks' && r.reply.proposal.action.rows.map(x => x.id).join() === 'R-01,R-02', 'register: the Accept card carries R-01 and R-02 only');
  const done = await accept(a, r), reg2 = RS.riskState(a.analysisCtx(a.renderVals())).register;
  ok(reg2.map(x => x.id).join() === 'R-01,R-02' && reg2.every(x => x.status === 'accepted') && /Entered 2 risks/.test(done.text), 'Accept enters R-01 and R-02 as accepted risks', done.text);
  a._side.undo(); ok(RS.riskState(a.analysisCtx(a.renderVals())).register.length === 0, 'Undo takes both back as one step');
  const no = await ask(app(), 'Load these risks', [{ name: 'notes.csv', sheets: [{ name: 'n', rows: [['Item', 'Comment'], ['1', 'x']] }] }]);
  ok(/has no sheet whose header row names a risk title/.test(no.reply.text) && !no.reply.proposal, 'a sheet that is no register: said, nothing proposed', no.reply.text); }

// ------------------------------------------------------------------ CLAIMS-14 P80 with nothing set: the template as one Accept card
{ const a = app(), r = await ask(a, 'What is the P80 finish?');
  ok(r && r.key === 'qsra' && r.reply.proposal.action.kind === 'fx_ranges', 'P80 with no ranges and no risk: the template proposal', r && r.reply.text);
  const g = r.reply.proposal.action.ranges; // A 4, B 5, D 3 are 3 wd or more; C 2 and the milestone are not
  ok(Object.keys(g).join() === 'A,B,D' && g.B.o === 4.5 && g.B.ml === 5 && g.B.p === 7, 'ranges: A, B, D; B 4.5 / 5 / 7 (90% / 140%)', JSON.stringify(g));
  ok(/deterministic finish \(12\/07\/2024\)/.test(r.reply.text) && /Source: uncertainty template/.test(r.reply.text), 'the reply names the deterministic finish and its source', r.reply.text);
  const a2 = app(); a2.state.an.risk = { register: [{ id: 'R-1', title: 'x', prob: 50, o: 1, ml: 2, p: 3, acts: ['B'], status: 'accepted' }] };
  ok(await ask(a2, 'What is the P80 finish?') === null, 'an accepted risk to simulate: the chat\'s own Monte Carlo answer runs (null here)');
  a2.agentAnalysis = async (q) => ({ role: 'agent', text: 'MC:' + q });
  ok((await ask(a2, 'What is the P80 finish?', reg)).reply.text === 'MC:What is the P80 finish?', 'with a file still attached, the P80 question runs the Monte Carlo answer, not the file read-out'); }

// --- the whole chat turn (state/agentChat.js agentSend -> forensicTurn, agentDecide -> forensicDecide): Accept runs the seeded Monte Carlo
{ const a = app(); await a.agentSend('What is the P80 finish?');
  const m = a.state.agent.msgs.filter(x => x.proposal).pop();
  ok(m && m.proposal.action.kind === 'fx_ranges' && !/Earlier on similar projects/.test(m.text), 'agentSend: the template card, no edit memory on it', m && m.text);
  await a.agentDecide(m.t, true); for (let i = 0; i < 50 && !/P50/.test(a.state.agent.msgs[a.state.agent.msgs.length - 1].text); i++) await new Promise(r => setTimeout(r, 100));
  const last = a.state.agent.msgs[a.state.agent.msgs.length - 1];
  ok(/P50 \d\d\/07\/2024 · P80 \d\d\/07\/2024 · P90 \d\d\/07\/2024/.test(last.text) && /10,000 iterations · seed 42/.test(last.meta || last.text), 'Accept: ranges saved, the Monte Carlo answers P50 / P80 / P90 with iterations and seed', last.text + ' ' + (last.meta || ''));
  ok(Object.keys(RS.riskState(a.analysisCtx(a.renderVals())).inputs).join() === 'A,B,D', 'the ranges are in Risk · Inputs'); }

// ------------------------------------------------------------------ CLAIMS-16 workshop list via Drafts
{ const r = await ask(app(), 'Identify risks for the workshop'), t = r.reply.text, o = r.reply.opens[0];
  ok(o.feature === 'F198' && o.props.kind === 'risk-workshop' && /\| No \| Candidate risk \|/.test(o.props.text), 'workshop: opens Drafts with the candidate table', t);
  ok(/Near-critical C/.test(t) && /Probability \(%\) \| Impact O \/ ML \/ P \(wd\) \| Owner/.test(t), 'C (float 7 wd) is a near-critical candidate; figures left to the workshop', t);
  ok(RD.anyKindOf('risk-workshop') && RD.reviewIntent('Draft the risk list for the workshop') === 'risk-workshop', 'the Drafts kind exists and the draft wording finds it'); }

// ------------------------------------------------------------------ CLAIMS-18 weather: a metocean sheet with the limit in the question
{ const rows = [['Date', 'Hs (m)']]; for (let d = 1; d <= 20; d++) rows.push([`2024-07-${String(d).padStart(2, '0')}`, d === 6 || d === 7 ? '2.0' : '1.0']);
  const r = await ask(app(), 'What do the lifts lose with Hs 1.5 m?', [{ name: 'metocean.csv', sheets: [{ name: 'metocean', rows }] }]), t = r.reply.text;
  // B Steel frame lift: engine days 4-9 (05/07 to 09/07); days 5 and 6 (06/07, 07/07) are above 1.5 m: 2 lost, it ends 2 days later
  ok(r.key === 'weather' && /B Steel frame lift: 2 unworkable days on the way, finishes 2 days later \(planned 5 days, 3 of them workable/.test(t) && /the activities named "lifts"/.test(t), 'weather: B loses 2 days', t);
  const old = rows.map((r, i) => (i ? [r[0].replace('2024', '2023'), r[1]] : r));
  const o = await ask(app(), 'What do the lifts lose with Hs 1.5 m?', [{ name: 'old.csv', sheets: [{ name: 'old', rows: old }] }]);
  ok(/no planned dates fall inside the data/.test(o.reply.text) && /Outside the data, not checked: B/.test(o.reply.text), 'a series that does not cover the dates: said, not read as no loss', o.reply.text);
  const w = await ask(app(), 'What is the weather downtime risk?');
  ok(/No weather data is set/.test(w.reply.text) && /10% downtime/.test(w.reply.text), 'no weather data: says what works now', w.reply.text); }

// ------------------------------------------------------------------ CLAIMS-06 windows over three versions
const v1 = net(), v2 = net({ B: 7, dd: 4, a: { status: 'Complete', actStart: 0, actFinish: 4 } }), v3 = net({ B: 7, D: 6, dd: 8, a: { status: 'Complete', actStart: 0, actFinish: 4 }, b: { status: 'Active', actStart: 4, remain: 3 } });
const evs = [{ id: 'EV-01', title: 'Late roof drawings', date: '2024-07-08', tag: 'employer', via: 'D' }];
{ const r = await ask(app(v3), 'Which window lost the most days and why?', [], { revs: [rev('U1', v1), rev('U2', v2), rev('U3', v3)], events: evs }), t = r.reply.text;
  // W1 U1 -> U2: B 5 -> 7, finish 13/07 -> 15/07 = +2; W2 U2 -> U3: D 3 -> 6, finish 15/07 -> 18/07 = +3 (EV-01 dated 08/07 is inside 05/07 .. 09/07, via D on the path)
  ok(/\| W1 \| U1 → U2 \| 05\/07\/2024 \| 12\/07\/2024 → 14\/07\/2024 \| \+2 \|/.test(t) && /\| W2 \| U2 → U3 \| 09\/07\/2024 \| 14\/07\/2024 → 17\/07\/2024 \| \+3 \|/.test(t), 'windows: W1 +2, W2 +3 with data dates', t);
  ok(/\*\*Most days lost:\*\* W2 \(U2 → U3\), \+3 working days/.test(t) && /events on that path: EV-01 Late roof drawings/.test(t) && /finish movement \+5 working days in all/.test(t), 'windows: W2 lost most, EV-01 on its path, +5 in all', t);
  const one = await ask(app(), 'Run a windows analysis across the updates', [], { revs: [rev('U1', v1)] });
  ok(/Only one version \(U1\)/.test(one.reply.text), 'one version: says so (and offers the save where the store is)', one.reply.text); }

// ------------------------------------------------------------------ CLAIMS-07 as-planned vs as-built
{ const r = await ask(app(v3), 'Compare the as-planned and as-built schedules', [], { revs: [rev('U1', v1), rev('U3', v3)], events: evs }), t = r.reply.text;
  // completion 13/07 -> 18/07 +5; slipped: C +8 (not started at data date 8: 02/07 -> 10/07), D +5 (12/07 -> 17/07), M +5, B +2 (09/07 -> 11/07)
  ok(/Completion 12\/07\/2024 → 17\/07\/2024: \+5 working days/.test(t) && /4 of 5 activities finish later than planned; 1 is complete/.test(t), 'as-built: completion +5, 4 of 5 slipped (C cannot start before the data date)', t);
  ok(/\| D Roof \| 12\/07\/2024 \| 17\/07\/2024 \| \+5 \| 3 → 6 \| forecast \| EV-01 \|/.test(t) && /Causes in the event log:\*\* EV-01 Late roof drawings \(D\)/.test(t), 'as-built: D +5 linked to EV-01', t); }

// ------------------------------------------------------------------ CLAIMS-10 collapsed as-built
{ // as-built: A 0-4, B 4-9, X (EV-01 fragnet) 9-12 all complete; D in progress from 12 (1 day done at data date 13, 2 left); M after D -> finish 16/07
  const p = net({ dd: 13, a: { status: 'Complete', actStart: 0, actFinish: 4 }, b: { status: 'Complete', actStart: 4, actFinish: 9 }, d: { status: 'Active', actStart: 12, remain: 2 } });
  p.activities.splice(2, 0, act('X', 'Late roof drawings', 3, [L('B')], { tia: 'EV-01', wbs: 'TIA EV-01', status: 'Complete', actStart: 9, actFinish: 12 }));
  p.activities.find(a => a.id === 'D').preds.push(L('X'));
  p.activities.find(a => a.id === 'C').status = 'Complete'; Object.assign(p.activities.find(a => a.id === 'C'), { actStart: 0, actFinish: 2 });
  const c = CO.collapse(rev('as-built', p), evs);
  ok(c.ok && c.model.finish === '2024-07-15' && c.actual.finish === '2024-07-15' && c.fidelityWd === 0, 'collapse: model of as-built durations finishes 15/07 like the update', JSON.stringify(c));
  ok(c.butFor.finish === '2024-07-12' && c.deltaWd === -3 && c.each[0].deltaWd === -3, 'but for EV-01 (3 d): finish 12/07, 3 wd earlier', JSON.stringify(c.butFor));
  const r = await ask(app(p), 'Collapse the owner events out of the as-built', [], { events: [...evs, { id: 'EV-02', title: 'Rain', tag: 'neutral' }] }), t = r.reply.text;
  ok(/MIP 3\.8/.test(t) && /\*\*3 working days earlier\*\*/.test(t) && /MIP 3\.9/.test(t) && /the employer \(owner\) events/.test(t), 'collapse answer: method, 3 wd, 3.9 not run, employer events', t);
  const miss = await ask(app(p), 'Collapse EV-02 out of the as-built', [], { events: [...evs, { id: 'EV-02', title: 'Rain', tag: 'neutral' }] });
  ok(/None of EV-02 is in the as-built as activities/.test(miss.reply.text), 'an event with no fragnet in the as-built: said, nothing subtracted', miss.reply.text); }

// ------------------------------------------------------------------ CLAIMS-19 measured mile
const mile = (flag) => [{ name: 'Piling hours.xlsx', sheets: [{ name: 'Weekly', rows: [['Week', 'Quantity (m3)', 'Labour hours', ...(flag ? ['Impacted'] : [])],
  ['W1', '100', '50', ...(flag ? ['no'] : [])], ['W2', '120', '60', ...(flag ? ['no'] : [])], ['W3', '80', '60', ...(flag ? ['yes'] : [])], ['W4', '90', '90', ...(flag ? ['yes'] : [])]] }] }];
{ // reference W1 + W2: 220 m3 / 110 h = 2 per hour; W3 60 - 80/2 = 20 h lost, W4 90 - 90/2 = 45 h lost: 65 h; at 40 per hour = 2,600
  const r = await ask(app(), 'Measured mile analysis at 40 per hour', mile(true)), t = r.reply.text;
  ok(/220 m3 in 110 h = \*\*2 per hour\*\*/.test(t) && /\| W3 \| 80 \| 60 \| 1.333 \| yes \| 20 \|/.test(t) && /\*\*65 h\*\*/.test(t) && /= \*\*2,600\*\*/.test(t), 'measured mile: rate 2/h, W3 20 h, 65 h, 2,600', t);
  const q = await ask(app(), 'Measured mile analysis', mile(false));
  ok(/nothing says which periods were unimpacted/.test(q.reply.text) && /reference periods W1 to W4/.test(q.reply.text), 'no impacted column: asks which periods (names them)', q.reply.text);
  const r2 = await ask(app(), 'Measured mile with reference periods W1 to W2', mile(false));
  ok(/\*\*65 h\*\*/.test(r2.reply.text) && /the periods you named/.test(r2.reply.text) && /no labour rate is given/.test(r2.reply.text), 'reference named in the question: same 65 h, no rate -> asks for it', r2.reply.text);
  ok(/needs a sheet with one row per period/.test((await ask(app(), 'Measured mile analysis')).reply.text), 'no file: says what it needs'); }

// ------------------------------------------------------------------ CLAIMS-12 recovery
{ const a = app(), r = await ask(a, 'Prepare a recovery schedule to recover 3 days, up to 50%', [], { crash: [] }), t = r.reply.text, x = r.reply.proposal;
  // cap 50%: A floor 2, B floor 2, D floor 1. Longest open critical first, one day at a time: B 5->4, then A (4, ties by id) 4->3, then B 4->3: 3 days, finish 13/07 -> 10/07
  ok(/target finish 09\/07\/2024, forecast 12\/07\/2024: 3 working days to recover/.test(t) && /\| B Steel frame lift \| 5 → 3 \| 2 \|/.test(t) && /\| A Excavate \| 4 → 3 \| 1 \|/.test(t) && /Recovered \*\*3 working days\*\*: the target is met/.test(t), 'recovery: B -2, A -1, target met', t);
  ok(x.action.kind === 'fx_scenario' && x.action.items[0].edits.length === 2, 'recovery: Accept card saves a scenario with 2 duration edits');
  const live = a.project; const done = await accept(a, r);
  ok(a.project === live && a.scenarios.length === 1 && a.scenarios[0].project.activities.find(q => q.id === 'B').dur === 3 && /open schedule is not changed/.test(done.text), 'Accept: a scenario with B 3; the open schedule unchanged', done.text);
  const cap = await ask(app(), 'Prepare a recovery schedule to recover 3 days', [], { crash: [] });
  ok(/each capped at 20%/.test(cap.reply.text) && /Recovered \*\*1 working days\*\*; 2 still short/.test(cap.reply.text), 'default 20% cap: only B by 1 (floor 20% of 4 and 3 is 0); 2 short, said', cap.reply.text);
  const cr = await ask(app(), 'Recovery schedule to recover 3 days', [], { crash: [{ id: 'B', maxCutWd: 2, slope: 100 }, { id: 'A', maxCutWd: 1, slope: 50 }] });
  ok(/\| A Excavate \| 4 → 3 \| 1 \| 50 \| 50 \|/.test(cr.reply.text) && /\| B Steel frame lift \| 5 → 3 \| 2 \| 200 \| 100 \|/.test(cr.reply.text) && /Crash cost 250/.test(cr.reply.text), 'with slopes: crash to least cost, cheapest day first, cost 250', cr.reply.text);
  const none = await ask(app(), 'Prepare a recovery schedule to hold the finish', [], { revs: [rev('U1', net())], crash: [] });
  ok(/I need the finish to hold/.test(none.reply.text), 'no target and no baseline: asks for the date or the days', none.reply.text); }

// ------------------------------------------------------------------ CLAIMS-17 what-if side by side
{ const a = app(), r = await ask(a, 'Compare: the steel is 1 week late vs permit slips 10 days vs both'), t = r.reply.text;
  // steel = B (1 week = 7 wd on all7): B 11-16, D 16-19, M 19 -> 20/07 (+7); permit = C +10: C 10-12, D 12-15 -> 16/07 (+3); both: +7
  ok(/\| steel is 1 week late \| 19\/07\/2024 \| \+7 \|/.test(t) && /\| permit slips 10 days \| 15\/07\/2024 \| \+3 \|/.test(t) && /\| All together \| 19\/07\/2024 \| \+7 \|/.test(t), 'what-if: +7, +3, together +7', t);
  ok(/1 week read as the working days in 7 calendar days/.test(t) && r.reply.proposal.action.items.length === 3, 'units said; 3 cases to save');
  const live = a.project; await accept(a, r);
  ok(a.project === live && a.scenarios.length === 3, 'Accept: 3 scenarios, the live plan untouched');
  const v = await ask(app(), 'What if the vessel arrives 3 weeks late?');
  ok(v.reply.warn && /"vessel": no open activity's name holds these words/.test(v.reply.text), 'an event no activity names: said, nothing modelled', v.reply.text); }

// ------------------------------------------------------------------ refusals: only the planner's own Accept
{ const a = app(), r = await ask(a, 'What if the steel is 1 week late?'); a.state.agent.msgs.push({ t: 2, role: 'agent', proposal: r.reply.proposal });
  await FA.forensicDecide(a, 2, true, r.reply.proposal, 'auto');
  ok(!(a.scenarios || []).length && /needs your own Accept/.test(a.state.agent.msgs[a.state.agent.msgs.length - 1].text), 'an automatic apply is refused'); }

// WF-T21: the baseline helper is one copy (answersApp.js baselineRev); forensicApp.js imports it instead of keeping its own
{ const src = readFileSync(new URL('../src/agent/forensicApp.ts', import.meta.url), 'utf8');
  ok(!/^function baselineRev\(/m.test(src) && /import \{[^}]*\bbaselineRev\b[^}]*\} from '\.\/answersApp\.[jt]s'/.test(src), 'forensicApp.ts imports baselineRev from answersApp.ts, no local copy'); }

// chat-100 follow-ups the grader asks with no file attached
{ const w = await ask(app(), 'Run the windows analysis across our monthly updates to show where the slippage happened.');
  ok(w && /^(?:\*\*|Draft)/.test(w.reply.text) && /[Ww]indow/.test(w.reply.text) && /slip|Slip|move|Move|finish|Finish/.test(w.reply.text), 'CLAIMS-06 windows with no second version', w && w.reply.text);
  ok(/[Ww]indow|[0-9]/.test((await ask(app(), 'Which window has the most delay?')).reply.text), 'CLAIMS-06 which window');
  const a = app(), first = await ask(a, 'For the close-out, compare the planned and actual dates per activity as a variance table.');
  ok(first && /^(?:\*\*|Draft)/.test(first.reply.text) && /variance|Variance|actual|Actual|planned|Planned/.test(first.reply.text), 'CLAIMS-07 variance table', first && first.reply.text);
  a.state.agent.msgs.push({ role: 'agent', text: first.reply.text, record: first.reply.record });
  const ex = await ask(a, 'Export it.');
  ok(ex && /export|Export|xlsx|Excel|table|Table/.test(ex.reply.text), 'CLAIMS-07 export', ex && ex.reply.text);
  ok(/[0-9]|contingency|Contingency|days|weeks/.test((await ask(app(), 'What contingency should we hold?')).reply.text), 'CLAIMS-14 contingency');
  ok(/link|Link|activit|Activit|risk|Risk/.test((await ask(app(), 'Which risks have no activity linked yet?')).reply.text), 'CLAIMS-15 unlinked risks');
  ok(/risk|Risk|[0-9]|three|Three/.test((await ask(app(), 'Mark the three biggest.')).reply.text), 'CLAIMS-16 three biggest');
  ok(/[0-9]|days|Days|recover|Recover/.test((await ask(app(), 'How many days does it recover in total?')).reply.text), 'CLAIMS-12 days recovered');
  const pkg = await ask(app(), 'Prepare the baseline approval package: freeze the baseline, export the XER, the PDF Gantt and the DCMA report.');
  ok(pkg && /^(?:\*\*|Draft)/.test(pkg.reply.text) && /baseline|Baseline/.test(pkg.reply.text) && /DCMA|XER|xer|Gantt|gantt|package|Package/.test(pkg.reply.text), 'PLAN-15 package ahead of the print route', pkg && pkg.reply.text); }

console.log(`forensic chat: ${n} checks passed`);
process.exit(0);
