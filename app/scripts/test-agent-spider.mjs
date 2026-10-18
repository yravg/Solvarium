// The chat agent on a Spider project: its answers, the grounding catalog and the before / after of a proposal come from the SAME Spider minute CPM the Gantt
// shows (and from the Spider RSC plan when that is on screen), formatted by the same functions as the Gantt cells. On every other project the agent
// is byte-identical to before (golden hashes taken before the change). Synthetic Spider JSON, no client data (2024-01-01 is a Monday).
//
// Usage: npm run test:agent-spider
import { createHash } from 'node:crypto';
import * as Agent from '../src/agent/agent.js';
import * as SP from '../src/io/spider.js';
import { buildGrounding } from '../src/agent/models.js';
import { spiderAnalysis } from '../src/analysis/parity/api.js';
import { runSpiderLevel, runSpiderRscDrag } from '../src/analysis/parity/spiderLevel.js';
import { computeSpiderDrag } from '../src/analysis/parity/spiderDrag.js';
import { spiderCell } from '../src/analysis/gantt/spiderCols.js';
import { fmtDate as fmtMoment } from '../src/analysis/parity/units.js';
import { runHealth } from '../src/agent/dcma.js';
import { syncSpiderSource } from '../src/io/spiderEdit.js';
import { loadKit } from './agent-harness.mjs';
import { build, act, link } from './spider-synth.mjs';

const { makeApp, E } = await loadKit();
let fails = 0, passes = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); c ? passes++ : fails++; };
const eq = (a, b, m) => ok(a === b, `${m}${a === b ? '' : `  [got ${JSON.stringify(a)}, want ${JSON.stringify(b)}]`}`);
const t = async (name, fn) => { console.log(name); try { await fn(); } catch (e) { ok(false, name + ' threw: ' + String((e && e.stack) || e).split('\n').slice(0, 4).join(' | ')); } };
const res = (code, number) => ({ Code: code, Name: 'Res ' + code, Number: String(number), Calen: 'CAL' });
const asg = (op, rc, number = 1) => ({ OperCode: op, ResCode: rc, Number: String(number), Load: '100' });
const hash = (s) => createHash('sha256').update(s).digest('hex').slice(0, 16);

// S (milestone) -> A 16 h (R1) -> C 8 h -> E 8 h ; S -> B 8 h (R1) -> D 8 h -> E ; F 8 h alone (R2)   (the project of test-spider-ui.mjs)
// CPM from Mon 1 Jan 08:00: A Mon-Tue, C Wed, E Thu 17:00 (critical, TF 0); B Mon, D Tue (TF 8 h); F Mon (TF 24 h); drag A = C = E = 8 h
// Spider RSC (R1 capacity 1): B Mon, A Tue-Wed (held by B), C Thu, D Tue, E Fri 17:00
const mainFile = () => build({
  acts: [act('S', 0, { Name: 'Notice to proceed' }), act('A', 16, { Name: 'Bulk excavation' }), act('B', 8, { Name: 'Site clearing' }), act('C', 8, { Name: 'Piling works' }), act('D', 8, { Name: 'Drainage trenching' }), act('E', 8, { Name: 'Handover' }), act('F', 8, { Name: 'Fencing' })],
  links: [link('S', 'A'), link('S', 'B'), link('A', 'C'), link('B', 'D'), link('C', 'E'), link('D', 'E')],
  over: { resources: [res('R1', 1), res('R2', 2)], assigns: [asg('A', 'R1'), asg('B', 'R1'), asg('F', 'R2')] },
});
const open = (spj = mainFile()) => { const { project } = SP.spiderToProject(spj); return makeApp(project, { custom: true }); };
const ask = (app, msg) => { const q = Agent.matchQuery(app.project, msg, { lastDiagnoseId: app.state.agent.lastDiagnoseId }); if (!q) return { text: '(no query)' }; return app.agentAnswerQuery(q); };
// what the Gantt prints (state/ganttView.js): the header's moment format and spiderCell
const gantt = (app, unit = 'h') => {
  const fmt = app.spiderFmt(), a = spiderAnalysis(app.project), run = app.spiderRunOf(app.leveled);
  const dragMap = run ? run.drag : app.spiderDragNow().map;
  return { fmt, a, run, sd: (id) => fmt.date(run ? run.rows.get(id).S : a.byCode.get(id).ES), fd: (id) => fmt.date(run ? run.rows.get(id).F : a.byCode.get(id).EF),
    tf: (id) => spiderCell('tf', a.byCode.get(id), { unit }).text, rcf: (id) => spiderCell('rcf', a.byCode.get(id), { unit, rc: run && run.rows }).text, drag: (id) => spiderCell('drag', a.byCode.get(id), { unit, drag: dragMap }).text };
};

await t('Spider CPM on screen: when / float / critical / duration / zero float / drag equal the Gantt', () => {
  const app = open(); const g = gantt(app);
  ok(app.spiderOn(), 'the project runs on the Spider profile');
  const w = ask(app, 'When does #A finish?').text;
  ok(w.includes(g.fd('A')) && w.includes(g.sd('A')) && /Spider CPM/.test(w), 'when: ' + w);
  eq(g.fd('A'), '02/01/24 17:00', 'the Gantt itself: A finishes Tue 02/01/24 17:00 (hand-computed)');
  const w2 = ask(app, 'When does #E start?').text;
  ok(w2.includes('starts on ' + g.sd('E')) && w2.includes('finish ' + g.fd('E')), 'when (start): ' + w2);
  const f = ask(app, 'What is the total float of #B?').text;
  ok(f.includes('total float is ' + g.tf('B')) && f.includes('8h (1d)'), 'float: ' + f);
  eq(g.tf('B'), '8h', 'the Gantt itself: B has 8 h of float (hand-computed)');
  const f0 = ask(app, 'What is the total float of #A?').text;
  ok(/total float is 0h \(0d\) — critical path/.test(f0), 'critical activity: ' + f0);
  app.state.gantt = { floatUnit: 'd' };
  const fd = ask(app, 'What is the total float of #F?').text;
  ok(fd.includes('total float is ' + gantt(app, 'd').tf('F') + ' (24h)') && fd.includes('3d'), 'the unit of the Gantt (days) leads, hours follow: ' + fd);
  app.state.gantt = {};
  const grp = ask(app, 'When does #R1 start?').text;
  ok(/^Res R1: 2 activities, 01\/01\/24 08:00 → 02\/01\/24 17:00 \(Spider CPM\)\.$/.test(grp), 'a group (the two activities on R1): earliest start → latest finish with the time: ' + grp);
  const k = ask(app, 'Show critical path').text, a = spiderAnalysis(app.project);
  const crit = app.project.activities.filter(x => a.byCode.get(x.id).critical && !a.byCode.get(x.id).hammock).map(x => x.id);
  ok(k.startsWith(crit.length + ' critical activities') && crit.every(id => k.includes(id)), 'critical: the Spider critical set (' + crit.join(',') + '): ' + k.split('\n')[0]);
  const dur = ask(app, 'What is the project duration?').text;
  const kpis = [{ key: 'dur', value: '', unit: '', sub: '' }, { key: 'finish', value: '', sub: '' }, { key: 'cpm', value: '', unit: '', sub: '' }];
  app.spiderKpiPatch(kpis, app.spiderDisplay(app.displayData()));
  ok(dur.includes(kpis[0].value + ' wd') && dur.includes(kpis[1].value.replace(/\/(\d\d) /, '/20$1 ')) , 'duration equals the KPI card (' + kpis[0].value + ' wd, finish ' + kpis[1].value + '): ' + dur);
  const z = ask(app, 'Which activities have zero float?').text;
  ok(/^4 activities have zero total float/.test(z) && /S, A, C, E/.test(z), 'zero float (the start milestone counts, as on the day grid): ' + z);
  const d = ask(app, 'Which activity has the most drag?').text;
  ok(d.includes('Spider CPM') && d.includes('A Bulk excavation: +' + g.drag('A')) && d.includes('8h (1d)'), 'drag equals the Gantt column (' + g.drag('A') + '): ' + d.replace(/\n/g, ' | '));
  ok(/drag counted in the activity's own calendar/.test(d), 'and says which calendar the drag is counted in');
  app.state.gantt = { dragCal: '24h' };
  const d24 = ask(app, 'Which activity has the most drag?').text, g24 = gantt(app);
  ok(d24.includes('a 24 h day') && d24.includes('+' + g24.drag('A')) && g24.drag('A') === '24h', 'drag calendar 24 h follows the Gantt setting: ' + d24.split('\n')[1]);
  app.state.gantt = {};
  eq(ask(app, 'How many activities match #Piling?').text, '1 activities match your filters.', 'count is the filter count (schedule independent)');
});

await t('the CPM drag (one CPM per activity) is computed only when the question is about drag', () => {
  const app = open();
  ask(app, 'When does #A finish?'); ask(app, 'What is the total float of #B?'); ask(app, 'Show critical path');
  ok(!app._spDrag, 'when / float / critical never ask for the drag');
  ask(app, 'Which activity has the most drag?');
  ok(app._spDrag && !app._spDrag.pending && app._spDrag.map && app._spDrag.map.size > 0, 'a drag question computes it now, and the Gantt column shares the result');
});

await t('Spider RSC plan on screen: dates, critical set, RC float, duration and drag equal the Gantt', () => {
  const app = open();
  app.spiderLevelRun({}, { silent: true });
  ok(!!app.spiderRunOf(app.leveled) && app.state.display === 'airl', 'a Spider RSC plan is on screen');
  const g = gantt(app);
  eq(g.sd('A'), '02/01/24 08:00', 'the Gantt itself: A levelled to Tue 08:00 (R1 has capacity 1, B holds it on Monday)');
  const w = ask(app, 'When does #A start?').text;
  ok(w.includes('starts on ' + g.sd('A')) && w.includes('finish ' + g.fd('A')) && /Spider RSC/.test(w), 'when: ' + w);
  const f = ask(app, 'What is the total float of #D?').text;
  ok(f.includes('total float is ' + g.tf('D')) && f.includes('Resource-constrained float on the levelled plan: ' + g.rcf('D')), 'float + RC float: ' + f);
  const run = app.spiderRunOf(app.leveled);
  const k = ask(app, 'Show critical path').text;
  ok(k.startsWith(run.resourceCritical.length + ' critical activities') && /Spider RSC plan/.test(k) && run.resourceCritical.every(c => k.includes(c + ' ')), 'critical = resource-critical set (' + run.resourceCritical.join(',') + '): ' + k.split('\n')[0]);
  const d = ask(app, 'What is the project duration?').text;
  ok(d.includes(String(Math.round(run.summary.durPlanD * 10) / 10) + ' wd') && d.includes(app.spiderFmt().dateLong(run.finish)) && /Spider RSC leveled/.test(d), 'duration of the plan: ' + d);
  const rc = ask(app, 'What is the resource-constrained duration?').text;
  ok(rc.includes('Spider RSC') && rc.includes(app.spiderFmt().dateLong(run.finish)) && /Spider CPM logic bound: \d+(\.\d)? wd/.test(rc), 'rc duration: ' + rc);
  const nd = ask(app, 'Which activity has the most drag?').text;
  ok(/not computed yet/.test(nd) && /Compute RSC drag/.test(nd), 'RSC drag not computed yet: the agent says how to get it (like the Gantt\'s empty column): ' + nd);
  run.drag = runSpiderRscDrag(run);
  const g2 = gantt(app);
  const dr = ask(app, 'Which activity has the most drag?').text;
  ok(/Spider RSC, removal and re-levelling/.test(dr) && dr.includes('B Site clearing: +' + g2.drag('B')) && g2.drag('B') === '8h', 'RSC drag equals the Gantt column (B ' + g2.drag('B') + '): ' + dr.replace(/\n/g, ' | '));
  const ov = ask(app, 'How many overloaded resource-days are there?').text;
  ok(/Zero overloaded resource-days/.test(ov), 'a levelled plan has no overloaded day: ' + ov);
});

await t('the model grounding carries the Spider facts (minutes, floats with units), not day-grid numbers', () => {
  const app = open(); const g = gantt(app);
  const cpm = app.agentCpm();
  const sys = buildGrounding({ project: app.project, message: 'Double the duration of #A', projectCode: 'SYN', cpm }).system;
  ok(sys.includes('Spider CPM finish ' + app.spiderFmt().dateLong(spiderAnalysis(app.project).finish)), 'head: the Spider finish to the minute');
  ok(sys.includes('A Bulk excavation') && sys.includes('ES ' + g.sd('A') + ' EF ' + g.fd('A') + ' · TF 0h (0d) critical'), 'A: ES / EF with the time, TF with its unit, critical');
  ok(sys.includes('ES ' + g.sd('B') + ' EF ' + g.fd('B') + ' · TF 8h (1d)') && sys.includes('TF 24h (3d)'), 'B and F floats in hours and days');
  ok(!/ES \d+ EF \d+ TF/.test(sys), 'no day-grid "ES 3 EF 5 TF 2" line');
  app.spiderLevelRun({}, { silent: true });
  const sys2 = buildGrounding({ project: app.project, message: 'x', projectCode: 'SYN', cpm: app.agentCpm() }).system, g2 = gantt(app);
  ok(sys2.includes('Spider RSC leveled finish') && sys2.includes('start ' + g2.sd('A') + ' finish ' + g2.fd('A') + ' (Spider RSC)') && sys2.includes('RC float ' + g2.rcf('A')), 'RSC plan: levelled start / finish and the RC float');
});

await t('a proposal: before / after are Spider numbers (working days, finish with the time), CPM and RSC', () => {
  const app = open();
  const before = spiderAnalysis(app.project);
  const q = Agent.resolveEditIntent(app.project, 'Set the duration of #A to 3 days');
  ok(q.ok, 'the edit is understood: ' + q.summary);
  const edited = SP.spiderToProject(mainFile()).project;
  const e2 = { ...edited, activities: edited.activities.map(a => (a.id === 'A' ? { ...a, dur: 3 } : a)) };
  const sy = syncSpiderSource(e2);
  const after = spiderAnalysis(sy.project);
  const p = app.attachProposalImpact(q.proposal);
  ok(p.impact && p.impact.engine === 'spider', 'impact computed on the Spider engine');
  eq(p.impact.before, Math.round(before.project.durPlanD * 10) / 10, 'before = Spider project duration (wd)');
  eq(p.impact.after, Math.round(after.project.durPlanD * 10) / 10, 'after = Spider project duration of the edited, re-synced source');
  eq(p.impact.unit, 'wd', 'unit wd');
  eq(p.impact.delta, Math.round((p.impact.after - p.impact.before) * 10) / 10, 'delta');
  eq(p.impact.finishLabel, app.spiderFmt().dateLong(after.finish), 'finish with the time of day: ' + p.impact.finishLabel);
  eq(p.impact.before, 4, 'hand-computed: Mon 08:00 to Thu 17:00 is 4 working days');
  eq(p.impact.after, 5, 'hand-computed: A of 3 d moves the finish to Fri 17:00 = 5 working days');
  // the RSC plan on screen: the edited project is levelled again
  app.spiderLevelRun({}, { silent: true });
  const r0 = app.spiderRunOf(app.leveled), r1 = runSpiderLevel(sy.project, {});
  const p2 = app.attachProposalImpact(Agent.resolveEditIntent(app.project, 'Set the duration of #A to 3 days').proposal);
  eq(p2.impact.before, Math.round(r0.summary.durPlanD * 10) / 10, 'RSC: before = the levelled plan on screen');
  eq(p2.impact.after, Math.round(r1.summary.durPlanD * 10) / 10, 'RSC: after = the edited project levelled again with the same options');
  eq(p2.impact.finishLabel, app.spiderFmt().dateLong(r1.finish), 'RSC: finish of the re-levelled plan');
});

await t('Accept: the replan message, the toast and the update line state the Spider before / after', () => {
  const accept = (app, msg) => {
    const q = Agent.resolveEditIntent(app.project, msg);
    const proposal = app.attachProposalImpact({ ...q.proposal, status: 'pending' });
    app.state.agent.msgs = [{ t: 1, role: 'agent', text: q.summary, chips: [], proposal }];
    app.agentDecide(1, true);
    return { text: (app.state.agent.msgs[app.state.agent.msgs.length - 1] || {}).text || '', proposal };
  };
  const app = open();
  const r = accept(app, 'Set the duration of #A to 3 days');
  ok(/Time impact: 4wd → 5wd \(\+1wd\), finish 05\/01\/2024 17:00\./.test(r.text) && /CPM schedule replanned/.test(r.text), 'CPM accept: ' + r.text.replace(/\n/g, ' | '));
  ok(app.toasts.some(x => /Accepted · 4 → 5 wd/.test(x)), 'toast: ' + app.toasts.join(' / '));
  ok(r.proposal.impact.before === 4 && r.proposal.impact.after === 5 && /05\/01\/2024 17:00/.test(r.proposal.impact.finishLabel), 'the pending card showed the same before / after / finish');
  ok(!spiderAnalysis(app.project).stale && app.agentSpider() !== null, 'the Spider view follows the accepted edit (not stale)');
  const g = gantt(app);
  ok(r.text.includes('finish ' + app.spiderFmt().dateLong(spiderAnalysis(app.project).finish)) && g.fd('A') === '03/01/24 17:00', 'and the Gantt shows A (3 d) finishing Wed 03/01/24 17:00 (' + g.fd('A') + ')');
  // with the Spider RSC plan on screen the plan is levelled again and the numbers are those of the new plan
  const app2 = open(); app2.spiderLevelRun({}, { silent: true });
  const r0 = app2.spiderRunOf(app2.leveled);
  const before = Math.round(r0.summary.durPlanD * 10) / 10;
  const r2 = accept(app2, 'Set the duration of #A to 3 days');
  const run2 = app2.spiderRunOf(app2.leveled), after = Math.round(run2.summary.durPlanD * 10) / 10;
  ok(!!run2 && run2 !== r0, 'the Spider plan was levelled again');
  ok(r2.text.includes('Spider RSC leveled schedule replanned') && r2.text.includes(`Time impact: ${before}wd → ${after}wd`) && r2.text.includes('finish ' + app2.spiderFmt().dateLong(run2.finish)), 'RSC accept: ' + r2.text.replace(/\n/g, ' | '));
});

await t('DCMA and the assurance narrative read the Spider CPM (cpmForView)', () => {
  const app = open();
  const view = app.cpmForView();
  ok(view !== app.baseline && view.critical.has('A') && !view.critical.has('B'), 'cpmForView is the Spider CPM in the day-grid shape');
  const r = app.runDcmaChecks();
  ok(r && r.findings && r.findings.length === 18, 'the strict DCMA 14 checks and the 4 Solvarium extras run on it');
  const direct = runHealth(app.project, app.cpmForView(), app.activeScheme());
  eq(JSON.stringify(r.findings.map(f => [f.id, f.status])), JSON.stringify(direct.map(f => [f.id, f.status])), 'the chat answer = the Validation tab run');
  const ans = ask(app, 'Show schedule assurance').text;
  ok(/Schedule assurance/.test(ans), 'assurance narrative renders from the Spider view: ' + ans.split('\n')[0]);
});

await t('a stale Spider view is answered from the day grid, and says so', () => {
  const app = open();
  const p = { ...app.project, activities: app.project.activities.map(a => (a.id === 'B' ? { ...a, cstr: { type: 'MSO', day: 2 } } : a)) };
  app.project = app.spiderSyncEdit(p); // an MSO constraint cannot be written into the Spider source
  ok(spiderAnalysis(app.project).stale, 'the view is stale');
  const w = ask(app, 'When does #A finish?').text;
  ok(/Spider view is stale/.test(w) && /CPM schedule/.test(w) && !/Spider CPM;/.test(w), 'day-grid answer with a note: ' + w);
});

await t('every other project: the agent is byte-identical to before the change (golden)', () => {
  const p = E.buildConstruction(), app = makeApp(p);
  const QS = ['When does #A14 finish?', 'When does #A14 start?', 'Show critical path', 'What is the project duration?', 'Which activities have zero float?', 'What is the total float of #A7?', 'What is the total float of #Piling?', 'Which activity has the most drag?', 'What is the excavator EXC capacity?', 'How many activities match #Piling?', 'Compare the critical path', 'Show schedule assurance', 'Run DCMA checks', 'Fix open ends', 'How many overloaded resource-days are there?', 'What is the resource-constrained duration?', 'When does the Piling start?', 'Show piling activities for next month', 'Show the driving path', 'Why does #A14 start late?'];
  const out = [];
  const runAll = () => { for (const q of QS) { const m = Agent.matchQuery(p, q, { lastDiagnoseId: app.state.agent.lastDiagnoseId }); let a; try { a = m ? app.agentAnswerQuery(m) : { text: '(no query: ' + q + ')' }; } catch (e) { a = { text: 'ERR ' + e.message }; } out.push(q + ' => ' + (a.text || '')); } };
  runAll();
  const r = E.airl(p, app.order); app.leveled = r; app.levelEvents = r.events; app.state.display = 'airl';
  runAll();
  eq(out.length + ':' + hash(out.join('\n')), '40:e3daa926e88c68de', 'the 40 answers (CPM and AIRL leveled) on the construction project');
  // AUD2-C10: hash re-taken. Only the #10 line of 'Show schedule assurance' and 'Run DCMA checks' changed (4 lines): "INFO — Unassigned work"
  // now reads "INFO — Resources · work without resources", so DCMA's informational #10 is no longer named like the scored extra EX4.
  // AUD2-C1: hash re-taken. Only 'Show schedule assurance' and 'Run DCMA checks' changed: the default health set is now the strict
  // DCMA 14 (lags 3 / 41 FAIL, #11 / #13 / #14 N/A without a baseline, n / N (%) text). The other 36 answers are byte-identical.
  // UX-03 / UX-17 (2026-10-05 review): with the AIRL plan on screen the impact is quoted on it, CPM beside it, plus cost / overload
  const im = app.attachProposalImpact({ edits: [{ activityId: 'A7', field: 'duration', before: 5, after: 9 }] }).impact;
  ok(im && im.plan === 'AIRL' && im.before === app.span(r) && im.cpm && im.cpm.before === app.span(E.solveCPM(p)) && im.kpi && im.kpi.before.cost > 0, 'the proposal impact: levelled plan, CPM beside it, cost / overload');
  const cpm = E.solveCPM(p);
  // grounding hashes re-taken on 4d9fb738. The 40 answers above are unchanged (same hash); the prompt diff vs 550fad9d is three intentional additions
  // and nothing else: the SolvaAgent identity line (f6c2a572 rebrand), the GENERATIVE WHAT-IFS block (c6af2c6e, propose_what_if from 47b7685a) and
  // the line that mc_what_if is decided by the rules (aac2b718). The Spider facts this suite is about are untouched.
  eq(hash(buildGrounding({ project: p, message: 'Double the duration of #A7', projectCode: 'CONSTRUCTION', cpm }).system), 'ee913c3bbe759bf8', 'the model grounding with a CPM');
  eq(hash(buildGrounding({ project: p, message: 'Double the duration of #A7', projectCode: 'CONSTRUCTION' }).system), 'a8d97e9d56acd1fb', 'the model grounding without one');
  eq(app.agentCpm(), app.baseline, 'agentCpm() is the baseline itself');
  // a Spider project on the day grid profile keeps the day-grid answers too
  const sp = open(); sp.setCalcProfile = undefined;
  sp.calcState().profile = 'day';
  ok(!sp.spiderOn() && /CPM schedule/.test(ask(sp, 'When does #A finish?').text), 'a Spider project switched to the day-grid profile answers from the day grid');
});

console.log(`\n${fails ? '✗' : '✓'} agent-spider suite ${fails ? 'FAILED' : 'passed'} (${passes} checks${fails ? ', ' + fails + ' failed' : ''})`);
process.exit(fails ? 1 : 0);
