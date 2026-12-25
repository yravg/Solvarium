// Strict review 2026-10-05, what-if track (T-04-10): FEAT-01 (the chat what-if table scores on the levelled plan of the Scenarios window, CPM beside it),
// UX-03 (productivity down p% = duration / (1 - p), the proposal impact quoted against the levelled plan on screen), FEAT-02 (single what-ifs keep the
// SIMOPS exclusion groups and report time windows), FEAT-19 (the table and notes of the what-if reply follow the UI locale).
// Pure node, synthetic data only. Usage: npm run test:whatif-review
import { readFileSync } from 'node:fs';
import * as E from '../src/engine/engine.js';
import { applyIntent, whatIfRows, whatIfTable, enforceSpace } from '../src/workspace/logic/generative.js';
import { resolveEditIntent, productivityFactor, parseDurationIntent, parseConstraintIntent, parseCalendarDate } from '../src/agent/agent.js';
import { BROAD_CASES } from '../src/agent/evalset.broad.js';
import * as W from '../src/workspace/logic/chatWire.js';
import { planFor, PLAN_NAME } from '../src/workspace/logic/scenarioPlan.js';
import { scheduleApi } from '../src/agent/scheduleApi.js';
import { normalizeExclusion, exclusionViolations } from '../src/workspace/logic/optSoft.js';
import { setLocale, loadTable } from '../src/i18n/index.js';
await loadTable('id'); // the Indonesian table loads on demand (bundle plan step 2)
import { buildOffshore } from './fixture-offshore.mjs';
import { loadKit } from './agent-harness.mjs';

let n = 0, fails = 0;
const ok = (c, m) => { n++; if (!c) { fails++; console.log('  FAIL ' + m); } else console.log('  ok   ' + m); };
const src = (f) => readFileSync(new URL('../src/' + f, import.meta.url), 'utf8');
const clone = (p) => ({ ...p, activities: p.activities.map(a => ({ ...a, preds: a.preds.map(l => ({ ...l })), req: { ...a.req } })), resources: p.resources.map(r => ({ ...r })) });
const fakeApp = (project) => { const app = { project, E, state: { startDate: '2024-07-15', anim: { phase: 'idle' } }, scenarios: [], saved: 0, order: E.makeOrder(project, 'LST'), orderRule: 'LST', activeScenarioId: null,
  span: (r) => r.makespanWd, unit: () => 'd', cloneProject: clone, saveScenarios() { this.saved++; }, setState() {}, levelPlan: (o, p) => E.airl(p, o), schedule: () => scheduleApi(app) }; return app; };
const rowsOf = (text) => text.split('\n').filter(l => l.startsWith('|')).map(l => l.split('|').slice(1, -1).map(c => c.trim()));
const off = buildOffshore();
const levelled = (p) => E.airl(p, E.makeOrder(p, 'LST'));

console.log('FEAT-01 the chat what-if table scores on the levelled plan (AIRL by default), the CPM finish beside it');
{
  const app = fakeApp(off), r = W.chatWire(app, 'gandakan HLV');
  const t = rowsOf(r.text), head = t[0], base = t[2], sc = t[3];
  ok(head.includes('CPM finish') && /SolvaLevel \(AIRL\) plan/.test(r.text), 'the header names the AIRL plan and the table has a CPM finish column');
  const fi = head.indexOf('Finish'), ci = head.indexOf('Change (days)');
  ok(Number(base[fi]) === app.span(levelled(off)), 'the open schedule row is its AIRL levelled finish (' + base[fi] + '), not CPM (' + E.solveCPM(off).makespanWd + ')');
  ok(Number(sc[ci]) < 0, 'a second HLV gives a negative change in the chat table (' + sc[ci] + ')');
  ok(src('workspace/logic/chatWire.js').includes('planFor(') && src('workspace/windows/F80Window.jsx').includes('planFor('), 'chat and F80 share one plan function (scenarioPlan.planFor)');
  const cpmApp = fakeApp(off), x = planFor(cpmApp, off, { engine: 'cpm' });
  ok(x.used === 'cpm' && x.res.makespanWd === E.solveCPM(off).makespanWd, 'the CPM engine choice of F80 still scores on CPM');
  ok(PLAN_NAME.airl === 'SolvaLevel (AIRL)' && PLAN_NAME.spider === 'SolvaSpider · RSC', 'plan names for the header');
}

console.log('UX-03 productivity down p% means duration / (1 - p)');
{
  ok(productivityFactor(20) === 1.25 && productivityFactor(50) === 2, 'factor: 20% -> x1.25, 50% -> x2');
  const d = parseDurationIntent('Piling productivity drops 20%');
  ok(d && d.value === 1.25 && d.source === 'productivity_down', 'the parser maps 20% to x1.25');
  const p0 = E.buildConstruction(), r = resolveEditIntent(p0, 'What if #Piling productivity drops 20%?');
  ok(r.ok && r.value === 1.25, 'resolveEditIntent: x1.25');
  ok(/Productivity −20% ⇒ duration ×1\.25/.test(r.summary), 'the step trace states the mapping: ' + r.summary.split('\n')[0]);
  const e = r.proposal.edits.find(x => x.activityId === 'A7');
  ok(e && e.before === 9 && e.after === 11, 'A7 9 -> 11 (9 x 1.25 = 11.25)');
  ok(parseDurationIntent('productivity down 100%') === null || parseDurationIntent('productivity down 100%').source !== 'productivity_down', 'a 100% drop is not turned into an infinite duration');
}

console.log('UX-03 the proposal impact is quoted against the levelled plan on screen');
{
  const K = await loadKit(), app = K.makeApp(E.buildConstruction());
  app.leveled = app.levelPlan(); app.leveled.ok = app.leveled.ok !== false;
  const lev = app.span(app.leveled), cpm = app.span(E.solveCPM(app.project));
  await app.agentSend('Productivity of all #Piling activities is down 20%');
  const p = app.state.agent.msgs.at(-1).proposal;
  ok(p && p.impact && p.impact.plan === 'AIRL' && p.impact.before === lev, 'impact before = the levelled span on screen (' + lev + '), CPM ' + cpm);
  ok(p.impact.cpm && p.impact.cpm.before === cpm, 'the CPM before/after rides along for the second line');
  const app2 = K.makeApp(E.buildConstruction()); app2.leveled = null;
  await app2.agentSend('Productivity of all #Piling activities is down 20%');
  const p2 = app2.state.agent.msgs.at(-1).proposal;
  ok(p2 && p2.impact && !p2.impact.plan && p2.impact.before === cpm, 'with no levelled plan on screen the impact stays CPM');
  ok(src('views/AgentTab.jsx').includes("tr('agenttab.impact_vs_plan'"), 'the card prints the levelled label and the CPM delta');
  // UX-17: finish / cost / overload mini table, the Accept tooltip says what it does, Show on Gantt, the scenario name wraps
  ok(p.impact.kpi && p.impact.kpi.before.cost > 0 && p.impact.kpi.after.cost >= p.impact.kpi.before.cost && Number.isInteger(p.impact.kpi.after.over), 'UX-17: the impact carries cost and overload before/after');
  const tab = src('views/AgentTab.jsx');
  ok(tab.includes('data-testid="agent-impact-table"') && tab.includes("tr('agenttab.show_on_gantt')") && tab.includes("title={tr('agenttab.accept_tip')}") && tab.includes("flexWrap: 'wrap'") && !/textOverflow: 'ellipsis', maxWidth: 160/.test(tab), 'UX-17: mini table, Show on Gantt, Accept tooltip, buttons wrap, no truncated scenario name');
  ok(tab.includes('data-testid="agent-accept"') && tab.indexOf('agent-accept"') < tab.indexOf('agent-accept-draft'), 'Accept stays the primary (first) action');
  const en = src('i18n/en.json'), idt = src('i18n/id.json');
  ok(['accept_tip', 'show_on_gantt', 'kpi_finish', 'kpi_cost', 'kpi_over', 'impact_vs_plan'].every(k => en.includes('"agenttab.' + k + '"') && idt.includes('"agenttab.' + k + '"')), 'EN + ID strings');
}

console.log('FEAT-02 single what-ifs keep the SIMOPS exclusion groups');
{
  const groups = normalizeExclusion(off.ext.OPT.exclusion, off);
  const r = applyIntent(off, { kind: 'parallelise', ids: ['PLTB-JKT', 'PLTB-PL'] });
  ok(r.ok && r.space && r.space.groups === 3, 'the result carries a space report');
  ok(exclusionViolations(groups, levelled(r.project)).length === 0, 'the levelled plan of the scenario has no SIMOPS clash');
  ok(r.space.resolved.some(v => v.group === 'SIMOPS PLTB'), 'the PLTB clash is reported as serialised');
  const hard = (p) => p.activities.flatMap(a => a.preds.filter(l => !l.soft).map(l => l.id + '>' + a.id)).sort().join();
  ok(hard(r.project) === hard(off), 'hard logic is untouched (soft links only)');
  const w = W.chatWire(fakeApp(off), 'run #PLTB-JKT and #PLTB-PL in parallel'), head = rowsOf(w.text)[0];
  ok(head.includes('SIMOPS clashes') && /SIMOPS: PLTB-JKT and PLTB-PL share SIMOPS PLTB; serialised/.test(w.text), 'the chat reply has the SIMOPS column and the caveat');
  // a plain edit (resolveEditIntent) inside a compare also passes the space check
  const c = W.chatWire(fakeApp(off), 'Compare: gandakan HLV vs assume 30% monsoon downtime for the HLV');
  ok(c && c.scenarios && c.scenarios.length === 2, 'Compare: second HLV vs monsoon downtime makes two scenarios (downtime no longer read as an empty delay)');
  // time windows (domain.timeWindows)
  const tw = { ...clone(off), domain: { timeWindows: { 'PLTB-HUC': { due: 5 } } } };
  const t = applyIntent(tw, { kind: 'scale_resource', res: 'HLV', cap: 2 });
  ok(t.ok && t.space.windows.some(x => x.id === 'PLTB-HUC' && x.due === 5), 'a missed due day is reported');
  const plain = enforceSpace(E.buildConstruction(), { ok: true, project: E.buildConstruction(), changeSet: [] });
  ok(!plain.space, 'no groups and no windows: no space report, nothing changes');
}

console.log('FEAT-19 the what-if reply follows the UI locale');
{
  setLocale('id');
  const r = W.chatWire(fakeApp(off), 'gandakan HLV');
  setLocale('en');
  ok(/skenario dibuat dari satu permintaan/.test(r.text) && rowsOf(r.text)[0].includes('Selesai') && rowsOf(r.text)[0].includes('Bentrok SIMOPS'), 'Indonesian header, table columns and SIMOPS column');
  ok(/diurutkan dengan tautan FS lunak/.test(r.text), 'Indonesian SIMOPS caveat');
  const t = whatIfTable(whatIfRows([{ name: 'a', project: off }], (p) => { const c = E.solveCPM(p); return { makespan: c.makespanWd, res: c }; }));
  ok(t.startsWith('| Scenario | Finish |'), 'whatIfTable keeps English defaults for callers without labels');
}

console.log('FEAT-13 calendar dates in constraint prompts (EN + ID)');
{
  const ctx = { startDate: '2024-07-15' };
  const c = (q) => (parseConstraintIntent(q, ctx) || {}).cstr;
  ok(JSON.stringify(c('Set #A5 to start no earlier than 15 Jan 2027')) === JSON.stringify({ type: 'SNET', day: 914 }), '15 Jan 2027 -> SNET day 914');
  ok(JSON.stringify(c('#A5 mulai tidak lebih awal dari 15/01/2027')) === JSON.stringify({ type: 'SNET', day: 914 }), 'ID dd/mm/yyyy -> SNET day 914');
  ok(JSON.stringify(c('#A5 harus selesai pada 3 Maret 2025')) === JSON.stringify({ type: 'MFO', day: 231 }), 'ID month name -> MFO');
  ok(JSON.stringify(c('#A5 must finish on Jan 5, 2025')) === JSON.stringify({ type: 'MFO', day: 174 }), 'Mon d, yyyy');
  ok(JSON.stringify(c('delay #A5 until 2024-08-01')) === JSON.stringify({ type: 'SNET', day: 17 }), 'delay until a date = SNET');
  ok(JSON.stringify(c('#A5 start no earlier than day 40')) === JSON.stringify({ type: 'SNET', day: 40 }), 'grid days still work');
  ok(parseConstraintIntent('Delay #A5 by 5 days', ctx) === null && parseCalendarDate('31/02/2025') === null, 'a relative delay is no constraint; an impossible date is null');
  ok(c('#A5 must start on 1 Aug 2024').day === 17 && parseConstraintIntent('#A5 must start on 1 Aug 2024', { startDate: '2024-08-01' }).cstr.day === 0, 'the start date of the app is day 0');
  const p0 = E.buildConstruction(), r = resolveEditIntent(p0, 'Set #A16 to start no earlier than 3 Aug 2024', null, null, ctx);
  ok(r.ok && r.proposal.edits.length && r.warnings.some(w => /not a working day/.test(w)), 'a Saturday is flagged as a non-working day, the proposal still stands');
  ok(BROAD_CASES.filter(x => x.kind === 'set_constraint').length >= 4, 'eval cases for dates in EN + ID');
  ok((src('state/agentChat.js') + src('state/agentChatTurns.js')).includes('{ startDate: this.state.startDate }'), 'the chat passes the start date of the app');
}

console.log('FEAT-18 export the comparison to Excel from chat');
{
  const { WANTS_GENERATIVE } = await import('../src/workspace/logic/generativeGate.js');
  for (const q of ['export the comparison to Excel', 'ekspor perbandingan ke Excel', 'download the scenarios as an xlsx workbook'])
    ok(W.WANTS_BOOK.test(q) && WANTS_GENERATIVE.test(q), 'the book wording reaches chatWire: ' + q);
  ok(!W.WANTS_BOOK.test('export the schedule to XER') && !W.WANTS_BOOK.test('Compare: gandakan HLV vs tambah PLB'), 'other wording does not');
  const app = fakeApp(off); let got = null;
  app.downloadBlob = (name, blob) => { got = { name, blob }; }; app.fmtDate = (t) => 'D' + t; app.exportBase = () => 'offshore'; app.day0ISO = () => '2024-07-15';
  const none = await W.chatWire(app, 'export the comparison to Excel');
  ok(none.warn && /no scenarios/.test(none.text), 'no scenario yet: a pointer, no file');
  W.chatWire(app, 'Compare: gandakan HLV vs assume 30% monsoon downtime for the HLV');
  const r = await W.chatWire(app, 'export the comparison to Excel');
  ok(r && r.book && r.book.bytes > 2000 && got && got.name === 'offshore-scenarios.xlsx' && got.blob.size === r.book.bytes, 'a workbook is built and downloaded (' + (r.book && r.book.bytes) + ' bytes)');
  ok(r.scenarios.length === 2 && /SolvaLevel \(AIRL\) plan/.test(r.text), 'it books the two scenarios of the last turn on the AIRL plan');
  const { unzipSync, strFromU8 } = await import('fflate');
  const files = unzipSync(new Uint8Array(await got.blob.arrayBuffer())), wb = strFromU8(files['xl/workbook.xml']);
  ok(/Impact/i.test(wb) && (wb.match(/<sheet /g) || []).length >= 5, 'the book has the Impact summary and one sheet per scenario');
}

console.log('FEAT-14 the model can propose a what-if and a constraint');
{
  const ML = await import('../src/agent/models.js');
  const oa = ML.parseChatResponse('openai', { choices: [{ message: { content: null, tool_calls: [{ function: { name: 'propose_what_if', arguments: '{"kind":"scale_resource","res":"HLV","cap":2}' } }] } }] });
  const gi = ML.generativeFromModel(oa.text);
  ok(oa.toolArgs === null && gi && gi.kind === 'scale_resource' && gi.res === 'HLV' && gi.cap === 2, 'openai propose_what_if -> a generative intent for applyIntent');
  const an = ML.parseChatResponse('anthropic', { content: [{ type: 'tool_use', name: 'propose_what_if', input: { kind: 'parallelise', ids: ['PLTB-JKT', 'PLTB-PL'] } }] });
  ok(ML.generativeFromModel(an.text).kind === 'parallelise', 'anthropic propose_what_if too');
  ok(ML.WHATIF_TOOL.function.parameters.properties.kind.enum.includes('weather_downtime'), 'the what-if tool schema lists the intents.js kinds');
  const app = fakeApp(off), w = W.chatIntentScenario(app, gi, 'two HLVs');
  ok(w && app.scenarios.length === 1 && /SIMOPS/.test(w.text), 'it lands as a scenario through chatIntentScenario (SIMOPS checked)');
  const p0 = E.buildConstruction();
  const norm = ML.normalizeArgs(p0, { op: 'set_constraint', constraint_type: 'SNET', date: '2024-09-02', value: 0, activity_ids: ['A16'] }, 'hold the roof structure until early September', '2024-07-15');
  ok(norm.kind === 'set_constraint' && norm.cstr.day === 49 && norm.date === '2024-09-02', 'normalizeArgs: model set_constraint with a date -> SNET day 49');
  const r = resolveEditIntent(p0, 'hold the roof structure until early September', norm.filter, norm);
  ok(r.ok && r.kind === 'set_constraint' && r.proposal.edits.some(e => e.activityId === 'A16'), 'resolveEditIntent takes the model set_constraint op');
}

console.log('FEAT-28 the scenario cap keeps pinned, active and parent scenarios and says what it drops');
{
  const { pruneScenarios } = await import('../src/state/scenarios.js');
  const L = Array.from({ length: 14 }, (_, i) => ({ id: 's' + i, name: 'S' + i }));
  L[0].pinned = true; L[13].parent = 's2'; L[12].variantOf = 's3';
  const { keep, dropped } = pruneScenarios(L, 10, 's1');
  const ids = keep.map(s => s.id);
  ok(['s0', 's1', 's2', 's3'].every(x => ids.includes(x)) && ids.includes('s13') && ids.includes('s12'), 'pinned, active, parent and weather twin survive: ' + ids.join(','));
  ok(dropped.length + keep.length === 14 && dropped.every(s => !s.pinned) && ids.join() === L.filter(s => ids.includes(s.id)).map(s => s.id).join(), 'the rest is dropped, list order kept');
  ok(pruneScenarios(L.slice(0, 5), 10).dropped.length === 0, 'under the cap nothing is dropped');
  ok(src('workspace/windows/F80Window.jsx').includes("'f80-pin-' + s.id") && src('i18n/en.json').includes('"scenarios.pruned"') && src('i18n/id.json').includes('"scenarios.pruned"'), 'F80 has a Pin box; the prune line is EN + ID');
  ok(src('workspace/windows/F80Window.jsx').includes('data-testid="f80-base"'), 'F80 offers a way back to the base schedule');
  const K = await loadKit(), app = K.makeApp(E.buildConstruction()), base = app.project;
  app.scenarios = [];
  await app.agentSend('What if we run two steel crews in parallel?');
  app.restoreScenario(app.scenarios[0].id);
  ok(app.activeScenarioId && app.project.resources.find(x => x.id === 'STL').cap === 6, 'switched into the scenario');
  ok(app.restoreBase() === true && app.activeScenarioId === null && app.project === base && app.project.resources.find(x => x.id === 'STL').cap === 3, 'restoreBase brings back the open schedule, scenarios kept (' + app.scenarios.length + ')');
  ok(app.restoreBase() === false, 'a second restoreBase does nothing');
}

console.log('FEAT-03 weather downtime reads the hindcast workability by start month when it is stored');
{
  const months = (v) => Array(12).fill(v);
  const hlvActs = off.activities.filter(a => (a.req || {}).HLV > 0).map(a => a.id);
  const jul = months(0.9); jul[6] = 0.5; // start month July (day 0 = 15 Jul 2024)
  const weather = { perAct: { 'PLTB-JKT': jul }, startMonth: () => 6, source: { dataset: 'ERA5', location: 'Block B' } };
  const r = applyIntent(off, { kind: 'weather_downtime', pct: 30, res: 'HLV' }, { weather });
  const d = (id) => r.project.activities.find(a => a.id === id).dur, d0 = (id) => off.activities.find(a => a.id === id).dur;
  ok(r.ok && d('PLTB-JKT') === Math.ceil(d0('PLTB-JKT') / 0.5), 'PLTB-JKT (July 50% workable): ' + d0('PLTB-JKT') + ' -> ' + d('PLTB-JKT'));
  ok(d('PLTD-JKT') === Math.ceil(d0('PLTD-JKT') / 0.7), 'an HLV activity with no hindcast row keeps the 30% downtime');
  ok(r.weather && r.weather.hindcast === 1 && r.weather.percent === hlvActs.length - 1 && /Hindcast \(ERA5, Block B\)/.test(r.notes[0]) && /Jul 50%/.test(r.notes[0]), 'the notes say which activities used the hindcast and which the percentage');
  const plain = applyIntent(off, { kind: 'weather_downtime', pct: 30, res: 'HLV' });
  ok(!plain.weather && plain.project.activities.find(a => a.id === 'PLTB-JKT').dur === Math.ceil(d0('PLTB-JKT') / 0.7), 'no hindcast: the percentage, as before');
  // the chat reads the Weather screen's in-memory store (no version open)
  const app = fakeApp(off); app.startUTC = () => Date.UTC(2024, 6, 15);
  app.state.an = { risk: { wxMem: { 'wx-hindcast': [{ id: 1, monthly: { 'PLTB-JKT': jul }, source: { dataset: 'ERA5', location: 'Block B' } }], 'wx-limit': [{ id: 1, actId: 'PLTB-JKT', hs: 1.5, alpha: 0.8, hours: 24 }] } } };
  const w = W.weatherOf(app);
  ok(w && w.perAct['PLTB-JKT'] && w.startMonth('PLTB-JKT') === 6, 'weatherOf reads the stored rows and the start month on CPM');
  const c = W.chatWire(app, 'assume 30% monsoon downtime for the HLV');
  ok(c && /Hindcast \(ERA5, Block B\)/.test(c.text), 'the chat what-if uses it and says so');
}

console.log(`\n${n - fails} / ${n} checks OK`);
await import('./test-whatif-file.mjs');
await import('./test-whatif-template.mjs');
await import('./test-whatif-agents.mjs');
process.exit(fails ? 1 : 0);
