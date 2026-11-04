// DSH step 6 (PRD 7.5 DSH-030..033): the dashboard tools (dashboard/tools.js), the chat parser and its argument normalisation
// (agent/dashChat.js) and the chat wiring (state/agentChat.js: proposal card, Accept, Discard, one named undo step) on the construction demo.
// Node, no browser. Usage: node scripts/test-dashboard-agent.mjs
import assert from 'node:assert/strict';
import * as E from '../src/engine/engine.js';
import { TEMPLATES } from '../src/dashboard/templates.js';
import { runDashTool, dashHash } from '../src/dashboard/tools.js';
import { WANTS_DASH, parseDashIntent, normalizeDashArgs, resolveDash, dashTurn } from '../src/agent/dashChat.js';
import { openDashProposal, dashRevise } from '../src/agent/dashApp.js';
import { DASH_TOOLS } from '../src/agent/intents.js';
import { DASH_CASES, dashEvalBoard, dashCaseBoard, dashAnswer, scoreDashCase, EVAL_CASES, CATALOGUE_CASES } from '../src/agent/evalset.js';
import { BROAD_CASES } from '../src/agent/evalset.broad.js';
import { ANALYSIS_PRESETS } from '../src/agent/analysisTools.js';
import { priceProject, emptyInputs } from '../src/analysis/timecost/costs.js';
import { loadKit } from './agent-harness.mjs';

let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; };
const freeze = (x) => { if (x && typeof x === 'object') { Object.freeze(x); Object.values(x).forEach(freeze); } return x; };

const P = E.buildConstruction(), cpm = E.solveCPM(P);
const rate = Object.fromEntries(P.resources.map(r => [r.id, r.rate || 0]));
const lumpSums = P.activities.map(a => ({ act: a.id, amount: Object.entries(a.req || {}).reduce((s, [k, u]) => s + u * (rate[k] || 0) * a.dur, 0) / 1000 })).filter(l => l.amount > 0);
const ctx = { priced: priceProject(P, cpm, { ...emptyInputs(), lumpSums }, null).per, startIso: '2024-07-15', day0: Date.UTC(2024, 6, 15) };
const env = { project: P, schedule: cpm, ctx };
const EXEC = freeze(dashEvalBoard());
const pageOf = (dash) => dash.boards.pages[0], wOf = (dash, id) => pageOf(dash).widgets.find(w => w.id === id);

console.log('tools: every tool on the construction demo, the input never mutated');
{
  const r = runDashTool('create_from_template', null, { template: 'tpl-exec' }, env);
  ok(r.ok && r.proposal, 'create_from_template proposes');
  const pr = r.proposal;
  eq(pr.before, null, 'create: before = no ext.DASH');
  ok(pr.after.boards.pages.length === 1 && pr.after.boards.pages[0].widgets.length === TEMPLATES[0].widgets.length, 'create: one page with the template widgets');
  ok(pr.after.boards.pages[0].title === 'Executive project summary' && /^Dashboard: /.test(pr.label), 'create: page title and a named undo step', pr.label);
  ok(pr.diff[0].startsWith('+ page') && pr.diff.length > 3, 'create: diff lines', pr.diff.join(' | '));
  const again = runDashTool('create_from_template', EXEC, { template: 'tpl-exec' }, env);
  ok(again.ok && again.proposal.after.boards.pages.length === 2 && again.proposal.after.boards.pages[1].id !== again.proposal.after.boards.pages[0].id, 'create twice: a second page with its own id');
}
{
  const r = runDashTool('add_widget', EXEC, { catalogue: 'C08', owner: { type: 'wbs', id: 'Groundworks & foundations' } }, env);
  ok(r.ok, 'add_widget proposes', r.error);
  const after = pageOf(r.proposal.after), w = after.widgets.find(x => x.catalogue === 'C08' && x.query.owner);
  ok(w && w.form === 'banana' && w.query.owner.id === 'Groundworks & foundations' && /Groundworks/.test(w.title), 'add: banana for the WBS, titled for it', w && w.title);
  ok(after.widgets.length === pageOf(EXEC).widgets.length + 1, 'add: one more widget');
  ok(r.proposal.diff.some(l => l === '+ form: banana · source: cost') && r.proposal.diff.some(l => l === '+ filter: WBS = Groundworks & foundations'), 'add: D11 diff lines', r.proposal.diff.join(' | '));
  eq(w.layout, { x: 0, y: 2, w: 12, h: 4 }, 'add: under the KPI strip, full width (canvas D11)');
  ok(r.proposal.diff.includes('+ place: row 3, column 1, 12 columns') && r.proposal.diff.some(l => /^~ move ".+" to row 7/.test(l)), 'add: the place and the tiles it moves down are in the diff', r.proposal.diff.join(' | '));
  const byDesc = runDashTool('add_widget', EXEC, { description: { v: 1, id: 'mine', title: 'My line', form: 'line', query: { source: 'cost', period: 'week' }, options: {} } }, env);
  ok(byDesc.ok && pageOf(byDesc.proposal.after).widgets.some(x => x.id === 'mine' && x.form === 'line'), 'add by description');
  ok(!runDashTool('add_widget', EXEC, { description: { id: 'x', form: 'rocket', query: { source: 'cost' } } }, env).ok, 'add: an invalid description is refused');
  const empty = runDashTool('add_widget', null, { catalogue: 'C17', period: 'month', cumulative: true }, env);
  ok(empty.ok && empty.proposal.after.boards.pages.length === 1 && empty.proposal.diff.some(l => l.startsWith('+ page')), 'add on an empty board makes a page first');
  ok(empty.proposal.diff.some(l => /^! no data yet: /.test(l)), 'add: the missing data is named (no financing on the demo)', empty.proposal.diff.join(' | '));
}
{
  const r = runDashTool('remove_widget', EXEC, { widget: 'w6' }, env);
  ok(r.ok && !wOf(r.proposal.after, 'w6') && r.proposal.diff[0].startsWith('- '), 'remove_widget', r.proposal && r.proposal.diff.join(' | '));
  ok(!runDashTool('remove_widget', EXEC, { widget: 'nope' }, env).ok, 'remove: an unknown widget is refused');
}
{
  const m = runDashTool('move_widget', EXEC, { widget: 'w9', x: 0, y: 0 }, env);
  ok(m.ok && wOf(m.proposal.after, 'w9').layout.y === 0 && wOf(m.proposal.after, 'w1').layout.y > 0, 'move_widget: the widget keeps its cell, the others move down');
  ok(m.proposal.diff.some(l => l.startsWith('~ ')), 'move: diff lines', m.proposal.diff.join(' | '));
  const z = runDashTool('resize_widget', EXEC, { widget: 'w5', w: 12, h: 5 }, env);
  ok(z.ok && wOf(z.proposal.after, 'w5').layout.w === 12 && wOf(z.proposal.after, 'w5').layout.h === 5, 'resize_widget');
  const g = runDashTool('resize_widget', EXEC, { widget: 'w5', dw: -2 }, env);
  ok(g.ok && wOf(g.proposal.after, 'w5').layout.w === 6, 'resize by a step');
  ok(!runDashTool('resize_widget', EXEC, { widget: 'w5', w: 8, h: 4 }, env).ok, 'resize to the same size: nothing to propose');
}
{
  const q = runDashTool('set_query', EXEC, { widget: 'w5', period: 'month', form: 'scurve' }, env);
  const w = q.ok && wOf(q.proposal.after, 'w5');
  ok(w && w.query.period === 'month' && w.form === 'scurve' && w.id === 'w5', 'set_query: period and form, same widget');
  ok(q.proposal.diff.includes('~ period: week -> month') && q.proposal.diff.includes('~ form: banana -> scurve'), 'set_query: diff', q.proposal.diff.join(' | '));
  const w5 = wOf(EXEC, 'w5'), byDesc = runDashTool('set_query', EXEC, { widget: 'w5', description: { ...w5, id: 'other', layout: { x: 5, y: 9, w: 1, h: 1 }, form: 'line', title: 'Spend', options: { ...w5.options, units: 'k' } } }, env);
  const nw = byDesc.ok && wOf(byDesc.proposal.after, 'w5');
  ok(nw && nw.form === 'line' && nw.title === 'Spend' && nw.options.units === 'k' && JSON.stringify(nw.layout) === JSON.stringify(w5.layout), 'set_query by description (the D04 editor): the widget changes, its id and cell stay');
  ok(['~ form: banana -> line', '~ title: ' + w5.title + ' -> Spend', '~ units: none -> k'].every(l => byDesc.proposal.diff.includes(l)), 'set_query by description: one diff line per changed field', byDesc.proposal.diff.join(' | '));
  ok(!runDashTool('set_query', EXEC, { widget: 'w5', description: { ...w5, form: 'rocket' } }, env).ok, 'set_query: an invalid description is refused');
  ok(!runDashTool('set_query', EXEC, { widget: 'w5', description: w5 }, env).ok, 'set_query: the same description is no change');
  const f = runDashTool('set_filters', EXEC, { wbs: 'Superstructure', period: 'month' }, env);
  ok(f.ok && pageOf(f.proposal.after).filters.wbs === 'Superstructure' && pageOf(f.proposal.after).filters.period === 'month', 'set_filters');
  ok(!runDashTool('set_filters', EXEC, { period: 'week' }, env).ok, 'set_filters to what is set: nothing to propose');
}
{
  const x = runDashTool('explain_widget', EXEC, { widget: 'w3', colour: 'red', measure: 'spi' }, env);
  ok(x.ok && !x.proposal && /SPI/.test(x.text) && /0\.95/.test(x.text) && /0\.9\b/.test(x.text), 'explain: SPI, its thresholds', x.text);
  ok(/not red/.test(x.text) && /earned value|EV/.test(x.text), 'explain: says it is not red and why (no EV on the demo)', x.text);
  // with progress: EV exists, SPI = EV / PV at the data date
  const prog = { ...P, dataDate: 40, activities: P.activities.map(a => (cpm.F[a.id] <= 40 ? { ...a, status: 'Complete', pct: 100 } : a)) };
  const y = runDashTool('explain_widget', EXEC, { widget: 'w3', colour: 'red', measure: 'spi' }, { ...env, project: prog });
  ok(y.ok && /SPI is \d/.test(y.text), 'explain with progress: SPI value', y.text);
  const d = runDashTool('explain_widget', EXEC, { widget: 'w4' }, env);
  ok(d.ok && /DCMA 14/.test(d.text) && /Pass share/.test(d.text), 'explain: a KPI tile lists its values', d.text);
}
{
  for (const t of DASH_TOOLS) ok(typeof t === 'string', 'tool name ' + t);
  ok(!runDashTool('rm_rf', EXEC, {}, env).ok, 'an unknown tool is refused');
  const a = runDashTool('add_widget', EXEC, { catalogue: 'C08' }, env), b = runDashTool('add_widget', EXEC, { catalogue: 'C08' }, env);
  ok(dashHash(a) === dashHash(b) && /^[0-9a-f]{8}$/.test(dashHash(a)), 'determinism: the same input gives the same hash', dashHash(a));
  ok(dashHash({ a: 1, b: 2 }) === dashHash({ b: 2, a: 1 }), 'hash ignores key order');
  ok(dashHash(a) !== dashHash(runDashTool('add_widget', EXEC, { catalogue: 'C01' }, env)), 'a different input, a different hash');
}

console.log('normalizeDashArgs: the trust boundary for every door');
{
  eq(normalizeDashArgs(P, 'set_query', { widget: 'w5', period: 'monthly', form: 'doughnut', cumulative: 'yes' }).args, { widget: 'w5', period: 'month', form: 'pie', cumulative: true }, 'period, form and boolean coercions');
  eq(normalizeDashArgs(P, 'move_widget', { widget: 'w5', x: 99, y: -3 }).args, { widget: 'w5', x: 11, y: 0 }, 'numbers clamped to the grid');
  for (const [w, f] of [['bridge', 'waterfall'], ['waterfall', 'waterfall'], ['finish bridge', 'waterfall'], ['stage bar', 'stagebar'], ['status strip', 'statusstrip'], ['milestone trend', 'mta'], ['MTA', 'mta'], ['milestone trend analysis', 'mta']])
    eq(normalizeDashArgs(P, 'set_query', { widget: 'w5', form: w }).args.form, f, 'AUTO-DASH form alias "' + w + '" -> ' + f);
  ok(normalizeDashArgs(P, 'drop_table', {}) === null, 'an unknown tool is dropped');
  ok(!normalizeDashArgs(P, 'add_widget', { owner: { type: 'wbs', id: 'Nowhere' } }).args.owner, 'an unknown WBS owner is dropped');
  ok(normalizeDashArgs(P, 'add_widget', { catalogue: 'C99' }).args.catalogue === undefined, 'an unknown catalogue row is dropped');
  ok(normalizeDashArgs(P, 'create_from_template', { template: 'cash flow' }).args.template === 'tpl-cash', 'template words map to a template id');
  eq(normalizeDashArgs(P, 'set_filters', { wbs: 'superstructure', responsible: 'Nobody', period: 'weekly' }).args, { wbs: 'Superstructure', period: 'week' }, 'filters checked against the project');
  const w = normalizeDashArgs(P, 'add_widget', { catalogue: 'C01', period: 'day' }, 'show the banana curve monthly');
  ok(w.args.catalogue === 'C08' && w.args.period === 'month', 'the wording wins over the model args', JSON.stringify(w.args));
  eq(w.words, { catalogue: 'banana curve', period: 'monthly' }, 'the words that set each argument (D11 "From your words")');
  eq(normalizeDashArgs(P, 'add_widget', { catalogue: 'C01' }).words, {}, 'no wording: no words');
  ok(normalizeDashArgs(P, 'add_widget', { title: 'x'.repeat(500) }).args.title.length === 120, 'strings capped');
}

console.log('parser: wording -> tool');
{
  ok(WANTS_DASH.test('make me an executive dashboard') && WANTS_DASH.test('remove the pie') && WANTS_DASH.test('why is SPI red'), 'the gate takes dashboard wording');
  const stolen = EVAL_CASES.filter(c => parseDashIntent(P, c.q));
  ok(!stolen.length, 'no schedule-edit eval case parses as a dashboard request', stolen.map(c => c.q).join(' | '));
  for (const q of ['Show critical path', 'Run DCMA checks', 'Level resources', 'When is #Superstructure planned to start?', 'Show SPI(t) this month', 'Why is the start of Excavation in Building 2 starting so late?']) ok(!parseDashIntent(P, q), 'not a dashboard request: ' + q);
  const asked = [...ANALYSIS_PRESETS.map(x => x.q || x.question || x.prompt || x.text || ''), ...BROAD_CASES.map(c => c.q), ...CATALOGUE_CASES.map(c => c.q)].filter(q => q && parseDashIntent(P, q));
  ok(!asked.length, 'no analysis preset, broad or catalogue case parses as a dashboard request', asked.join(' | '));
  const r = resolveDash({ ...env, dash: EXEC }, parseDashIntent(P, 'show the banana curve monthly'));
  ok(r.tool === 'set_query' && r.args.widget === 'w5' && r.args.period === 'month', '"show" an existing widget changes it', JSON.stringify(r));
  const r2 = resolveDash({ ...env, dash: EXEC }, parseDashIntent(P, 'change the pie to a bar chart'));
  ok(r2.tool === 'set_query' && r2.args.widget === 'w6' && r2.args.form === 'histogram', 'change a form', JSON.stringify(r2));
  const r3 = resolveDash({ ...env, dash: EXEC }, parseDashIntent(P, 'add a banana curve for groundworks to the executive page'));
  ok(r3.tool === 'add_widget' && r3.args.owner.id === 'Groundworks & foundations' && r3.args.page === 'page-tpl-exec', 'D11 wording: WBS and page', JSON.stringify(r3));
  eq(r3.words, { catalogue: 'banana curve', page: 'executive page', owner: 'groundworks' }, 'D11 wording: the words behind each argument');
  eq(r.words, { widget: 'banana curve', period: 'monthly' }, '"show" an existing widget: its words name the widget');
  const t = dashTurn({ ...env, dash: EXEC }, 'add a banana curve for groundworks to the executive page');
  eq(t.reply.proposal.dash.words, r3.words, 'the proposal card carries the words');
  ok(t.reply.proposal.dash.source === 'cost', 'and the source the values recompute from');
}

console.log('eval cases (PRD 7.5)');
{
  const bad = [];
  for (const c of DASH_CASES) { const s = scoreDashCase(c, dashAnswer(P, cpm, c.cost ? dashCaseBoard(c) : EXEC, c.q)); if (!s.pass) bad.push(c.q + ' — ' + s.why); }
  ok(!bad.length, `eval: dashboard cases ${DASH_CASES.length - bad.length}/${DASH_CASES.length}`, bad.join(' | '));
  for (const q of ['make me an executive dashboard', 'add a banana curve for phase 2', 'show cash flow monthly, cumulative', 'remove the pie', 'why is SPI red']) ok(DASH_CASES.some(c => c.q === q), 'PRD case listed: ' + q);
}

console.log('chat: proposal card, nothing before Accept, Discard, Accept + one named undo step');
{
  const kit = await loadKit({ extra: `export { dashboardActions } from ${JSON.stringify(new URL('../src/state/dashboard.js', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'))};
export { ganttViewHelpers } from ${JSON.stringify(new URL('../src/state/ganttViewHelpers.js', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'))};
export { workspaceActions } from ${JSON.stringify(new URL('../src/state/workspace.js', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'))};
` });
  const app = kit.makeApp(kit.E.datasets.construction(), { startDate: '2024-07-15' });
  kit.mixin(app, kit.ganttViewHelpers, kit.dashboardActions);
  const snaps = [];
  Object.assign(app, {
    wsSetExt: kit.workspaceActions.wsSetExt, wsApi() { return { setExt: (id, d, l) => this.wsSetExt(id, d, l), role: () => 'planner' }; },
    snapUndo(label) { snaps.push({ label, project: this.project }); }, undo() { const s = snaps.pop(); if (s) this.project = s.project; },
  });
  const last = () => app.state.agent.msgs.filter(m => m.role === 'agent').pop();
  const dashOf = () => (app.project.ext || {}).DASH;

  await app.agentSend('make me an executive dashboard');
  let m = last();
  ok(m.proposal && m.proposal.dash && m.proposal.status === 'pending', 'chat: a dashboard proposal card', m.text);
  ok(dashOf() === undefined && !snaps.length, 'chat: nothing changes before Accept');
  ok(m.tool === 'dash' && m.tier === 'T1', 'chat: the turn names its tool and tier', m.tool + ' ' + m.tier);
  await app.agentDecide(m.t, false);
  ok(m.t && app.state.agent.msgs.find(x => x.t === m.t).proposal.status === 'rejected' && dashOf() === undefined && !snaps.length, 'chat: Discard leaves the board unchanged');

  await app.agentSend('make me an executive dashboard');
  m = last(); await app.agentDecide(m.t, true);
  ok(app.state.agent.msgs.find(x => x.t === m.t).proposal.status === 'accepted', 'chat: Accept marks the card');
  ok(dashOf() && dashHash(dashOf()) === dashHash(m.proposal.dash.after), 'chat: Accept writes the proposed ext.DASH');
  ok(snaps.length === 1 && snaps[0].label === m.proposal.dash.label && /^Dashboard: /.test(snaps[0].label), 'chat: one named undo step', snaps.map(s => s.label).join());
  const reply = last();
  ok(/One undo step/.test(reply.text) && reply.refs.some(r => r.kind === 'undo'), 'chat: the reply names the undo step and offers Undo', reply.text);
  app.undo();
  ok(dashOf() === undefined, 'chat: undo restores the board');

  await app.agentDecide(m.t, true); // the card is accepted already: nothing happens twice
  ok(dashOf() === undefined && !snaps.length, 'chat: an answered card does not apply again');

  await app.agentSend('make me an executive dashboard'); await app.agentDecide(last().t, true); snaps.length = 0;
  await app.agentSend('remove the pie');
  m = last(); const before = dashHash(dashOf());
  ok(m.proposal && m.proposal.dash.diff[0].startsWith('- '), 'chat: remove proposes', m.text);
  await app.agentSend('add a banana curve for phase 2');
  const m2 = last();
  await app.agentDecide(m.t, true);
  ok(!pageOf(dashOf()).widgets.some(w => w.form === 'pie'), 'chat: the pie is gone');
  await app.agentDecide(m2.t, true);
  ok(dashHash(dashOf()) !== before && pageOf(dashOf()).widgets.some(w => w.form === 'pie') === false && !pageOf(dashOf()).widgets.some(w => w.form === 'banana' && w.query.owner), 'chat: a stale proposal (the board changed since) is not applied');
  ok(/changed since/.test(last().text) && last().warn, 'chat: and says so', last().text);

  // canvas D11: the open proposal the Board draws as a ghost, Change… to the widget editor, the editor's description back into the card
  await app.agentSend('add a banana curve for phase 2');
  m = last();
  const open = () => openDashProposal(app.state.agent.msgs, dashOf());
  ok(open() && open().t === m.t && open().dash.widget === m.proposal.dash.widget, 'ghost: the pending proposal is reachable from the board state');
  await app.agentDecide(m.t, 'change');
  ok(app.state.tab === 'dash' && app.state.dashEdit === m.t && app.state.agent.msgs.find(x => x.t === m.t).proposal.status === 'pending' && dashHash(dashOf()) === dashHash(m.proposal.dash.before), 'Change…: the Dashboard opens the editor on the proposal, nothing written');
  const pw = pageOf(m.proposal.dash.after).widgets.find(w => w.id === m.proposal.dash.widget);
  const rv = dashRevise(app, m.t, { ...pw, form: 'line', title: 'Phase spend' });
  const card = app.state.agent.msgs.find(x => x.t === m.t).proposal;
  ok(rv.ok && app.state.dashEdit === null && pageOf(card.dash.after).widgets.find(w => w.id === pw.id).form === 'line' && card.dash.diff.includes('+ widget "Phase spend"'), 'the editor updates the proposal and its diff', JSON.stringify(rv));
  ok(dashHash(dashOf()) === dashHash(card.dash.before) && card.status === 'pending' && card.dash.words.catalogue === 'banana curve', 'still nothing on the board before Accept; the words stay');
  ok(!dashRevise(app, m.t, { ...pw, form: 'rocket' }).ok, 'an invalid edit is refused, the card unchanged');
  await app.agentDecide(m.t, true);
  ok(pageOf(dashOf()).widgets.some(w => w.title === 'Phase spend' && w.form === 'line') && !open(), 'Accept applies the edited widget; no proposal is open after');
  await app.agentSend('remove the milestone tracker');
  m = last(); ok(m.proposal && m.proposal.dash, 'remove proposes'); await app.agentSend('add a banana curve for phase 1');
  ok(open().t === last().t, 'the newest pending proposal is the one drawn');
  await app.agentDecide(last().t, false);
  ok(open().t === m.t, 'Discard clears it; an older open one shows again');
  app.wsSetExt('DASH', { ...dashOf(), boards: { pages: dashOf().boards.pages.map(p => ({ ...p, title: p.title + ' 2' })) } }, 'rename');
  ok(!open(), 'a proposal made on another board is not drawn (Accept would refuse it too)');
  app.undo();

  await app.agentSend('why is SPI red');
  m = last();
  ok(!m.proposal && /SPI/.test(m.text) && m.tool === 'dash:explain' && m.tier === 'T0', 'chat: explain answers, no proposal, read tier', m.text);
  await app.agentSend('write me a custom javascript chart for crane lifts');
  m = last();
  ok(!m.proposal && /never code/.test(m.text) && (m.opens || []).some(o => o.feature === 'F171'), 'chat: a code tile is refused with the add-in path (DSH-032)', m.text);

  await app.agentSend('Add 20% to the duration of all #Piling activities');
  m = last();
  ok(m.proposal && !m.proposal.dash && m.proposal.edits.length === 2, 'chat: a schedule edit still goes to the edit rules');
}
console.log('DFS-010: format through the proposal card');
{
  const turn = (msg) => dashTurn({ ...env, dash: EXEC }, msg);
  const t = turn('make the late curve red'), p = t.reply.proposal;
  ok(p && p.dash.tool === 'format_widget' && /Nothing changes before Accept/.test(t.reply.text), 'a format request makes a proposal card');
  eq(p.dash.diff, ['~ format series "Late (ALAP) cumulative" color: style -> #DC2626', '= data, filters and layout unchanged'], 'the card lists the format change');
  eq(wOf(EXEC, 'w5').format, undefined, 'nothing changes before Accept (the board is frozen)');
  const after = wOf(p.dash.after, 'w5'), before = wOf(EXEC, 'w5');
  eq([after.query, after.layout, after.options], [before.query, before.layout, before.options].map(x => JSON.parse(JSON.stringify(x))), 'data, layout and options unchanged');
  ok(/Which tile\? "% complete", "DCMA 14 check bar"/.test(turn('top 5 only').reply.text), 'two tiles fit: Skedy asks which one');
  ok(/No series "pink" on "Banana curve, total spending" \(series: "Early \(ASAP\) cumulative", "Late \(ALAP\) cumulative"\)/.test(turn('make the pink curve red on the banana curve').reply.text), 'an unknown series: the answer names the series there are');
  const second = runDashTool('format_widget', p.dash.after, { widget: 'w5', format: { series: { 'Late (ALAP) cumulative': { color: '#DC2626' } } } }, env);
  ok(!second.ok && /already looks that way/.test(second.error), 'the same format again is refused');
  const bad = normalizeDashArgs(P, 'format_widget', { widget: 'w5', format: { glow: 1, legend: { position: 'sideways' }, series: { Late: { color: 'red' } } } });
  eq(bad.args, { widget: 'w5' }, 'door args: unknown keys, bad enums and non-hex colours dropped at normalizeFormat');
  ok(!runDashTool('format_widget', EXEC, bad.args, env).ok, 'an empty format is refused with what can be set');
  const keep = runDashTool('format_widget', p.dash.after, normalizeDashArgs(P, 'format_widget', { widget: 'w5', format: { legend: { position: 'hidden' } } }).args, env);
  eq(wOf(keep.proposal.after, 'w5').format, { series: { 'Late (ALAP) cumulative': { color: '#DC2626' } }, legend: { position: 'hidden' } }, 'a second format merges into the first');
  ok(!WANTS_DASH.test('make A14 three days longer') && WANTS_DASH.test('hide the legend') && WANTS_DASH.test('make the late curve red'), 'format wording reads as a dashboard request, schedule edits do not');
}
console.log('DFS-009 / DFS-020 / format removal: the painter, the page style and a null that removes a format key');
{
  const COST = freeze(dashEvalBoard(true)), turn = (dash, msg) => dashTurn({ ...env, dash }, msg), pg = (dash, id) => dash.boards.pages.find(p => p.id === id);
  // a source tile with a look of its own: the banana curve with a red late curve and the legend at the bottom
  const styled = runDashTool('format_widget', COST, { widget: 'w5', format: { series: { 'Late (ALAP) cumulative': { color: '#DC2626' } }, legend: { position: 'bottom' } } }, env).proposal.after;
  const t = turn(styled, 'paint the banana curve onto the cost page'), p = t.reply.proposal;
  ok(p && p.dash.tool === 'paint_format' && /Nothing changes before Accept/.test(t.reply.text), 'painter: a proposal card');
  const c1 = pg(p.dash.after, 'page-cost').widgets[0];
  eq(c1.format, { legend: { position: 'bottom' } }, 'painter: the legend goes over; the red second series has no second series on the target to go to (colours go by role)');
  eq(pg(styled, 'page-cost').widgets[0].format, undefined, 'painter: nothing changes before Accept');
  eq([c1.query, c1.layout, c1.options], (({ query, layout, options }) => [query, layout, options])(JSON.parse(JSON.stringify(pg(styled, 'page-cost').widgets[0]))), 'painter: data, layout and options unchanged');
  ok(p.dash.diff.some(l => /^~ paint "Cost to date with trend": 1 format change$/.test(l)) && p.dash.diff[p.dash.diff.length - 1] === '= data, filters and layout unchanged', 'painter: the card lists what changes', p.dash.diff.join(' | '));
  ok(/^Which tile do I paint from\? /.test(turn(styled, 'paint this tile onto the cost page').reply.text), 'painter: "this tile" without a tile asks which one');
  ok(/has no format of its own/.test(turn(COST, 'paint the banana curve onto the cost page').reply.text), 'painter: a source without a format says so');
  ok(/No page "nowhere"/.test(runDashTool('paint_format', styled, { widget: 'w5', to: 'nowhere' }, env).error), 'painter: an unknown target page is refused');
  const same = runDashTool('paint_format', styled, { widget: 'w5' }, env);
  ok(same.ok && pg(same.proposal.after, 'page-tpl-exec').widgets.filter(w => w.format && w.format.legend).length > 1, 'painter: no target page = every other tile on the source page');

  const s1 = turn(COST, 'use the Ledger style').reply.proposal;
  ok(s1 && s1.dash.tool === 'set_page_style', 'style: a proposal card');
  eq(pg(s1.dash.after, 'page-tpl-exec').style, { name: 'A2', skin: 'sol', mode: 'light' }, 'style: Ledger on a Classic page is A2 (the A family)');
  eq(pg(COST, 'page-tpl-exec').style, undefined, 'style: nothing changes before Accept');
  eq(s1.dash.diff, ['~ style: Classic · sol · light -> A2 Ledger · sol · light', '= tiles, data and layout unchanged'], 'style: the card shows old and new style');
  const bPage = { boards: { pages: COST.boards.pages.map(p => (p.id === 'page-cost' ? { ...p, style: { name: 'B1', skin: 'neutral', mode: 'light' } } : p)) } };
  eq(pg(runDashTool('set_page_style', bPage, normalizeDashArgs(P, 'set_page_style', { page: 'page-cost', style: { name: 'ledger' } }).args, env).proposal.after, 'page-cost').style, { name: 'B2', skin: 'neutral', mode: 'light' }, 'style: Ledger on a B page is B2, the skin stays');
  const dark = resolveDash({ ...env, dash: COST }, parseDashIntent(P, 'make the cost page dark'));
  eq(pg(runDashTool(dark.tool, COST, dark.args, env).proposal.after, 'page-cost').style.mode, 'dark', 'style: "make the cost page dark" darkens that page');
  ok(/already uses/.test(runDashTool('set_page_style', COST, { style: { mode: 'light' } }, env).error), 'style: the style it has is no change');
  ok(/No style "Gothic"/.test(runDashTool('set_page_style', COST, { style: { name: 'Gothic' } }, env).error), 'style: an unknown style name is refused by the tool');
  eq(normalizeDashArgs(P, 'set_page_style', { style: { name: 'gothic', skin: 'neon', mode: 'dim', x: 1 } }).args, {}, 'style door args: unknown name, skin and mode dropped at the boundary');
  ok(['use the Ledger style', 'make this page dark', 'switch the dashboard to the tide skin', 'paint this tile onto the cost page'].every(q => WANTS_DASH.test(q)) && !WANTS_DASH.test('How do I change the theme?') && !WANTS_DASH.test('paint A14 red in the Gantt'), 'painter and style wording reads as a dashboard request; the app theme question does not');

  const removal = normalizeDashArgs(P, 'format_widget', { widget: 'w5', format: { legend: null, series: { 'Late (ALAP) cumulative': { color: null } }, glow: null, axes: { y: { min: null, wobble: null } } } });
  eq(removal.args.format, { legend: null, series: { 'Late (ALAP) cumulative': { color: null } }, axes: { y: { min: null } } }, 'removal: a null on a known format key survives the boundary, unknown keys still drop');
  const rm = runDashTool('format_widget', styled, normalizeDashArgs(P, 'format_widget', { widget: 'w5', format: { legend: null } }).args, env);
  ok(rm.ok, 'removal: a null makes a proposal', rm.error);
  eq(pg(rm.proposal.after, 'page-tpl-exec').widgets.find(w => w.id === 'w5').format, { series: { 'Late (ALAP) cumulative': { color: '#DC2626' } } }, 'removal: format_widget legend: null removes the legend key, the rest stays');
  ok(rm.proposal.diff.includes('~ format legend position: bottom -> style'), 'removal: the card says the key goes back to the style', rm.proposal.diff.join(' | '));
}
console.log(`\nAll ${n} dashboard agent checks passed`);
