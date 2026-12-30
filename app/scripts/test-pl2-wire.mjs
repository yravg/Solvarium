// PlanLab PRD wave 2, wiring (pl2-wire): SCN-003 chat builds several scenarios + the comparison table, TLC-004 "make TL chart" as a chat skill,
// TLC-010 the chart embedded in the agent's report, OPT-002 progress overlay numbers and Cancel, OPT-005 levers kept on the schedule, CMP-001 screen wiring.
// Pure logic, node; the screens are walked by scripts/test-pl2-wire-ui.mjs. Usage: npm run test:pl2-wire
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as E from '../src/engine/engine.js';
import * as W from '../src/workspace/logic/chatWire.ts';
import { scheduleApi } from '../src/agent/scheduleApi.ts';
import * as O from '../src/workspace/logic/optRun.ts';
import { progressOf, sparkPoints } from '../src/workspace/logic/optOverlay.js';
import { normalizeLevers } from '../src/workspace/logic/optSoft.ts';
import { libraryOf } from '../src/analysis/tlchart/derive.ts';
import { keyOutputs } from '../src/agent/keyOutputs.ts';

let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; };
const src = (f) => readFileSync(new URL('../src/' + f, import.meta.url), 'utf8');
const clone = (p) => ({ ...p, activities: p.activities.map(a => ({ ...a, preds: a.preds.map(l => ({ ...l })), req: { ...a.req } })) });
// the part of App the chat skills use
const fakeApp = (project) => {
  const app = { project, E, state: { startDate: '2024-07-15', anim: { phase: 'idle' } }, scenarios: [], saved: 0, order: [], orderRule: 'LST', activeScenarioId: null,
    span: (r) => r.makespanWd, unit: () => 'wd', cloneProject: clone, saveScenarios() { this.saved++; }, setState() {}, curSchedule: () => E.solveCPM(app.project),
    schedule: () => scheduleApi(app), // AGT-001: the chat reaches the engine through the typed schedule API
    wsSetExt(id, data) { app.project = { ...app.project, ext: { ...(app.project.ext || {}), [id]: data } }; return { ok: true }; } };
  return app;
};
const p0 = E.buildConstruction();
const chatSrc = (src('state/agentChat.ts') + src('state/agentChatTurns.ts'));
// the agentSend gate = compare / TL-chart wordings (kept inline in agentChat.js) OR the imported WANTS_GENERATIVE (generativeGate.js, checked in test-generative.mjs)
const gate = { test: (m) => /^\s*(compare|what\s+if)\b.*(\svs\.?\s|\sversus\s|;)|\b(tl|time[- ]location)\s+chart\b/i.test(m) || W.WANTS_GENERATIVE.test(m) };

console.log('SCN-003 several scenarios from one chat prompt');
{
  const msg = 'Compare: add 10% to the duration of all #concrete activities vs add 40% to the duration of all #concrete activities; delay #nosuchthing by 5 days';
  ok(gate.test(msg) && W.WANTS_SCENARIOS.test(msg), 'SCN-003: agentSend sends this wording to chatWire (lazy import)');
  ok(!gate.test('Compare critical path') && !gate.test('Add 20% to the duration of all #Piling activities'), 'a query and a plain edit keep the normal chat path');
  ok(gate.test('What if we delay #Roof by 5 days'), 'GEN-014: one "what if" is a scenario too (test:generative)');
  const app = fakeApp(p0), before = JSON.stringify(p0.activities);
  const r = W.chatWire(app, msg);
  eq(app.scenarios.length, 2, 'one prompt makes two scenarios'); eq(app.saved, 1, 'and stores them');
  ok(app.scenarios.every(s => s.creator === 'agent' && s.parent === null && s.dataDate === '2024-07-15' && s.id && s.base.length === p0.activities.length), 'each carries id, name, parent, creator, data date and the parent copy for Review edits');
  eq(r.scenarios, app.scenarios.map(s => s.name), 'the reply names them');
  const rows = r.text.split('\n').filter(l => l.startsWith('|'));
  ok(rows.length === 5 && /\| Scenario \| Finish \| Change \(days\) \| Cost \| Peak use \|/.test(rows[0]) && rows[2].startsWith('| Open schedule |'), 'the reply carries the comparison table: open schedule + one row per scenario (+ peak use, GEN-014)');
  const cell = (i, k) => rows[i].split('|')[k].trim();
  // FEAT-01 (2026-10-05 review): rows are scored on the plan of the Scenarios window (AIRL by default, LST order), the CPM finish in its own column
  const f = (p) => { const q = { ...p, calendars: p0.calendars }; return E.airl(q, E.makeOrder(q, 'LST')).makespanWd; };
  eq([cell(3, 2), cell(4, 2)], app.scenarios.map(s => String(f(s.project))), 'finish of each row = the AIRL levelled plan of that scenario');
  eq([cell(3, 6), cell(4, 6)], app.scenarios.map(s => String(E.solveCPM({ ...s.project, calendars: p0.calendars }).makespanWd)), 'the CPM finish column = the CPM of that scenario');
  eq(cell(4, 3), '+' + (f(app.scenarios[1].project) - f(p0)), 'delta days against the open schedule'); ok(Number(cell(4, 4)) > Number(cell(2, 4)), 'cost column filled');
  ok(/Not made:\n- "delay #nosuchthing by 5 days"/.test(r.text), 'a what-if that matches nothing is reported, not guessed');
  eq(JSON.stringify(app.project.activities), before, 'the open schedule is unchanged');
  eq(W.chatWire(fakeApp(p0), 'Compare: tidy the site vs paint it blue'), null, 'nothing parses: the normal chat path answers');
  const again = fakeApp(p0); W.chatWire(again, msg); W.chatWire(again, msg);
  eq(new Set(again.scenarios.map(s => s.name)).size, 4, 'a repeat makes new scenarios with new names');
}

console.log('TLC-004 make TL chart as a chat skill, TLC-010 chart in the report');
{
  ok(gate.test('make TL chart') && gate.test('Create a time-location chart from chainage 0 to 1200 in 12 spans') && W.WANTS_TLCHART.test('make a TL chart'), 'TLC-004: the wording reaches the skill');
  const none = fakeApp(p0), r0 = W.chatWire(none, 'make TL chart');
  ok(r0.warn && /records no position/.test(r0.text) && !libraryOf(none.project.ext).charts.length, 'no position data: one question, no chart, nothing saved');
  const spans = { ...p0, activities: p0.activities.map((a, i) => (i > 3 && i < 16 ? { ...a, name: a.name + ' Span ' + ((i % 4) + 1) } : a)) };
  const app = fakeApp(spans), r = W.chatWire(app, 'make a TL chart from chainage 0 to 400 in 4 spans');
  const lib = libraryOf(app.project.ext);
  eq(lib.charts.length, 1, 'the chart is saved to the library'); eq(r.chartId, lib.charts[0].id, 'and the reply names it');
  ok(/\| Activity \| Position from \| Start \| Finish \|/.test(r.text) && /name: Span 1 \| 0 \| 100 \|/.test(r.text), 'the mapping used is shown (source, token, positions from the geometry sentence)');
  ok(/Left off \(\d+\): .*\((no position data|milestone \(no length\))\)/.test(r.text), 'exclusions are listed with the reason');
  const first = JSON.stringify(lib.charts[0]);
  const r2 = W.chatWire(app, 'make a TL chart from chainage 0 to 400 in 4 spans'), lib2 = libraryOf(app.project.ext);
  ok(lib2.charts.length === 2 && JSON.stringify(lib2.charts[0]) === first && lib2.charts[1].id !== lib2.charts[0].id && lib2.charts[1].name !== lib2.charts[0].name && r2.chartId === lib2.charts[1].id, 'a second run saves a NEW chart; the first is never overwritten');
  // TLC-010: the report of the run embeds the chart
  const md = r.skillRun.markdown, m = /!\[[^\]]+\]\(data:image\/svg\+xml;base64,([A-Za-z0-9+/=]+)\)/.exec(md);
  ok(m, 'TLC-010: the report embeds the chart as an image');
  const svg = Buffer.from(m[1], 'base64').toString('utf8');
  ok(svg.startsWith('<svg') && svg.includes('</svg>') && svg.includes(lib.charts[0].name) && svg === W.chartSvg(app.project, E.solveCPM(spans), lib.charts[0]), 'it is the SVG the time-location window draws for this chart');
  ok((svg.match(/<(line|polyline|path|polygon|rect)\b/g) || []).length > lib.charts[0].activities.length, 'with a mark per charted activity');
  const out = keyOutputs({ role: 'agent', ...r }).find(o => o.kind === 'documents' && o.label.startsWith('Time-location chart report'));
  ok(out && out.open.feature === 'F72' && out.download.name === 'time-location-chart.md' && out.download.text === md, 'the reply offers the report as a document: Open the chart window, Download the Markdown');
}

console.log('OPT-002 progress overlay numbers and Cancel');
{
  const app = { conv: [{ i: 1, v: 52, b: 50 }, { i: 2, v: 50, b: 50 }, { i: 3, v: 48, b: 48 }, { i: 4, v: 51, b: 48 }, { i: 5, v: 47, b: 47 }], _opt: { iter: 5 }, _optTarget: 900, state: { anim: { phase: 'searching' } } };
  eq(progressOf(app), { searching: true, tried: 5, total: 900, improvements: 2, best: 47, spark: [50, 48, 47] }, 'OPT-002: tried, improvements, best value and the sparkline series');
  eq(sparkPoints([50, 48, 47], 120, 24), '0,1 60,16 120,23', 'sparkline: best after each improvement, falling to the right');
  ok(!progressOf({ ...app, state: { anim: { phase: 'idle' } } }).searching && !progressOf({ conv: [], _opt: null, state: { anim: { phase: 'searching' } } }).searching, 'no search: the overlay closes');
  // the real search, driven as state/schedule.js drives it, stopped part way (Cancel = completeSearch takes opt.best)
  const j30 = E.buildJ30(), opt = E.createOptimizer(j30, { objective: 'time', seed: 12, iters: 400 }), live = { conv: [], _opt: opt, _optTarget: 400, state: { anim: { phase: 'searching' } } };
  let strict = 0, last = null;
  for (let k = 0; k < 150; k++) { const e = opt.step(); if (last != null && e.bestMakespan < last) strict++; last = e.bestMakespan; live.conv.push({ i: e.iter, v: e.makespan, b: e.bestMakespan }); }
  const pr = progressOf(live);
  ok(pr.tried === opt.iter && pr.tried > 0 && pr.best === last && pr.improvements === strict, 'on the engine search: tried = evaluations, improvements = times the best got better (' + pr.improvements + '), best = best so far (' + pr.best + ')');
  ok(pr.spark.every((v, i) => !i || v < pr.spark[i - 1]), 'the best never worsens');
  eq(E.airl(j30, opt.best.order).makespan, opt.best.res.makespan, 'Cancel keeps the best so far: a valid plan that replays through airl');
  const ov = src('workspace/logic/optOverlay.js');
  ok(/opt-overlay-cancel/.test(ov) && /app\.completeSearch\(\)/.test(ov) && /import\('\.\.\/workspace\/logic\/optOverlay\.js'\)\.then\(\(?m\)? => m\.showOverlay\(this\)/.test(src('state/schedule.ts')), 'runOptimize opens the overlay; its Cancel calls completeSearch');
}

console.log('OPT-005 levers kept on the schedule, CMP-001 screen wiring');
{
  const f80 = src('workspace/windows/F80Window.tsx');
  ok(/api\.setExt\('OPT', \{ \.\.\.opt, levers: next,/.test(f80) && /normalizeLevers\(opt\.levers, live\)/.test(f80) && /optimiseAsync\(withCal\(live\), \{[^}]*levers, exclusion: excl, cfg: opt\.cfg/.test(f80), 'OPT-005: F80 saves the levers on the project and Optimize as scenario passes them to the run');
  const kept = normalizeLevers({ modeChange: ['A7', 'nope'], softLinks: ['A1>A2', 'A2>A1'], scaleResources: ['LAB', 'XX'] }, p0);
  eq(kept, { modeChange: ['A7'], softLinks: ['A1>A2'], scaleResources: ['LAB'] }, 'unknown activities, links and resources are dropped on save');
  const links = (p) => p.activities.flatMap(a => a.preds.filter(l => !l.soft).map(l => l.id + '>' + a.id));
  const x = O.optimiseScenario(p0, { run: 'r1', seed: 12, maxEvals: 150, engine: 'anneal', levers: kept });
  const gone = links(p0).filter(k => !links(x.scenario.project).includes(k));
  ok(gone.every(k => kept.softLinks.includes(k)), 'the run relaxes no link outside the saved levers (relaxed: ' + (gone.join(', ') || 'none') + ')');
  eq(x.scenario.project.resources.map(r => r.cap), p0.resources.map(r => r.cap), 'and scales no resource without a scale config');
  ok(/compareTwo\(withCal\(pair\[0\]\.project\), withCal\(pair\[1\]\.project\)/.test(f80) && /f80-two-kpi/.test(f80) && /two\.critical\.gained/.test(f80) && /two\.shifts/.test(f80), 'CMP-001: F80 shows compareTwo (KPI with effort, critical path diff, date shifts) for two ticked scenarios or the selected one and its parent');
}

console.log('OPT-006 exclusion groups from the levers screen');
{
  const { normalizeExclusion, exclusionViolations } = await import('../src/workspace/logic/optSoft.ts');
  const cpm = E.solveCPM(p0), w = p0.activities.filter(x => x.dur > 0);
  const [a, b] = w.flatMap((x, i) => w.slice(i + 1).map(y => [x.id, y.id])).find(([x, y]) => cpm.S[x] < cpm.F[y] && cpm.S[y] < cpm.F[x]);
  const groups = normalizeExclusion(`${a}, ${b}, ZZ; ${a}; `, p0);
  eq(groups, [{ name: '', ids: [a, b] }], 'OPT-006: groups from the screen text; unknown ids and one-member groups are dropped');
  eq(normalizeExclusion(groups, p0), groups, 'a stored list reads back the same');
  const x = O.optimiseScenario(p0, { run: 'e1', seed: 12, maxEvals: 150, exclusion: groups });
  ok(exclusionViolations(groups, cpm).length === 1 && exclusionViolations(groups, x.res).length === 0, a + ' and ' + b + ' overlap before the run and never after');
  ok(/exclusion: normalizeExclusion\(exText, live\)/.test(src('workspace/windows/F80Window.tsx')),'F80 keeps the groups on the schedule and Optimize as scenario passes them');
}

console.log('BLK-006 a large Accept streams into the schedule');
{
  const { streamAccept } = await import('../src/workspace/logic/editStream.ts');
  const { applyEdits } = await import('../src/agent/agent.ts');
  const base = clone(p0), edits = [];
  for (let i = 0; i < 600; i++) edits.push({ activityId: base.activities[1 + (i % 10)].id, field: 'duration', after: 3 + (i % 7) });
  const app = fakeApp(base); app.baseline = E.solveCPM(base);
  const cpm0 = app.baseline, live = [];
  app.setState = () => { live.push(app.project.activities.map(a => a.dur).join()); };
  const done = await streamAccept(app, edits, { chunk: 100, yieldFn: async () => {} });
  ok(done === true && live.length === 7 && new Set(live.slice(0, 6)).size > 1, 'BLK-006: 600 edits reach the schedule on screen in six steps');
  eq(live[5], applyEdits(base, edits).activities.map(a => a.dur).join(), 'the last step shows what Accept applies');
  ok(app.project === base && app.baseline === cpm0, 'the open schedule is handed back untouched, so Accept (undo, scenario) applies the set once');
  let k = 0; const stopped = await streamAccept(app, edits, { chunk: 100, yieldFn: async () => {}, shouldStop: () => k++ >= 2 });
  ok(stopped === false && app.project === base && app.baseline === cpm0, 'Cancel between chunks puts the schedule back, nothing is applied');
  ok(/this\._stream === 1\) return;/.test(chatSrc) && /\(prop\.edits \|\| \[\]\)\.length >= 100[^\n]+\n\s+this\._stream = 1; import\('\.\.\/workspace\/logic\/editStream\.[jt]s'\)\.then\(m => m\.streamAccept\(this, prop\.edits\)\)/.test(chatSrc), 'agentDecide streams an Accept of 100 edits or more (lazy), then accepts as usual');
}

console.log('\n' + n + ' checks OK');
