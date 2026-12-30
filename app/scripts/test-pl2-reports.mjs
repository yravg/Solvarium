// PlanLab PRD wave 2, reporting cluster (docs/prds/planlabai.prd.md): agentic reporting (RPT-001, 002, 003, 006), the QSRA chart, grouping and agent report
// (QSR-004, 008, 013), the TIA pack (TIA-007), the background runs tray (AGT-004) and the accept scenario (AST-005). Pure logic against the real modules,
// plus static wiring checks of the screens. No DOM, no client data.
import fs from 'fs';
import * as E from '../src/engine/engine.js';
import { simulate } from '../src/analysis/risk/mc.js';
import { expandTemplate } from '../src/analysis/risk/uncertainty.ts';
import { facts, simFacts, narrative, traced, stamp } from '../src/analysis/reports/pack.ts';
import * as A from '../src/analysis/reports/audience.ts';
import { lobDemo } from '../src/workspace/logic/lob.ts';
import * as TIA from '../src/analysis/forensics/tia.ts';
import * as AC from '../src/workspace/logic/activity.js';
import { scenarioNameFrom } from '../src/agent/wording.ts';
import { riverside, rev, edit } from './forensics-fixture.mjs';
import * as Q from '../src/analysis/risk/qsra.ts';
import * as MS from '../src/workspace/logic/mcSetup.ts';
import * as L from '../src/agent/analysisLive.ts';
import { detectAnalysisIntent } from '../src/agent/analysisTools.ts';

let fails = 0;
const ok = (c, m, got) => { console.log((c ? '  ✓ ' : '  ✗ ') + m + (!c && got !== undefined ? '  → ' + got : '')); if (!c) fails++; };
const section = (s) => console.log(s);
const read = (f) => fs.readFileSync(new URL(f, import.meta.url), 'utf8');

const p = E.datasets.construction(), cpm = E.solveCPM(p), START = '2024-07-01';
const meta = { name: 'Tower', rev: 'rev 02', dataDate: '01/07/2024', startDate: START };
const crit = p.activities.filter(a => a.dur > 2 && cpm.TF[a.id] === 0), host = crit[Math.floor(crit.length / 2)];
// the previous revision: the same plan with the host activity 4 wd shorter, so this revision slipped
const prevP = { ...p, activities: p.activities.map(a => (a.id === host.id ? { ...a, dur: a.dur - 4 } : a)) };
const F = facts(E, p, START, { project: prevP, label: 'rev 01' }), F0 = facts(E, p, START, null);
const res = simulate(p, { inputs: expandTemplate(p), events: [{ id: 'R-01', acts: [host.id], prob: 0.4, o: 2, ml: 5, p: 10 }], groups: [], branches: [], weather: null, cost: null, mode: 'pre' }, { iterations: 1000, seed: 42 });
const sim = simFacts(res, START);
const X = { project: p, meta, F, sim, nar: narrative(p, meta, F, sim, null), rows: traced(p, F, sim) };
const X0 = { project: p, meta, F: F0, sim: null, nar: narrative(p, meta, F0, null, null), rows: traced(p, F0, null) };
const st = stamp(meta, { state: 'unknown' }, Date.UTC(2026, 9, 4), false, 'Planner');

section('RPT-001 report templates per audience (PMO, client, board, custom) with sections and rules set by the team');
ok(A.AUDIENCES.join() === 'pmo,client,board,custom' && ['pmo', 'client', 'board'].every(a => A.resolveAudience([], a).builtin), 'four audiences; PMO, client and board each have a starter template');
ok(A.resolveAudience([], 'custom') === null, 'a custom audience has no template until the team saves one');
const s1 = A.saveAudience([], { name: 'Steering group', audience: 'custom', sections: ['decision', 'kpi', 'bogus', 'decision'], rules: { maxLines: 1, hideNotRun: true, drivers: 99 } }, { by: 'Planner', at: '2026-10-04T08:00:00Z' });
ok(s1.template && s1.template.sections.join() === 'decision,kpi' && s1.template.rules.maxLines === 1 && s1.template.rules.drivers === A.MAX_DRIVERS && s1.template.updatedBy === 'Planner', 'the team saves a custom template: its sections (unknown and repeated ones dropped) and its rules (clamped)', JSON.stringify(s1));
ok(A.resolveAudience(s1.list, 'custom').id === s1.template.id, 'the custom audience now resolves to the team template');
const s2 = A.saveAudience(s1.list, { name: 'Board short', audience: 'board', sections: ['decision'], rules: { maxLines: 1 } }, { at: '2026-10-04T09:00:00Z' });
ok(A.resolveAudience(s2.list, 'board').name === 'Board short' && A.resolveAudience(s2.list, 'pmo').builtin, 'a team template for the board replaces the starter for that audience only');
ok(A.saveAudience(s2.list, { name: 'steering GROUP', audience: 'custom', sections: ['moved'] }).list.length === 2, 'saving the same name again replaces the template');
ok(A.saveAudience([], { name: ' ', audience: 'pmo', sections: ['moved'] }).error === 'name' && A.saveAudience([], { name: 'x', audience: 'press', sections: ['moved'] }).error === 'audience'
  && A.saveAudience([], { name: 'x', audience: 'pmo', sections: ['bogus'] }).error === 'sections' && A.saveAudience([], { id: 'starter:pmo', name: 'x', audience: 'pmo', sections: ['moved'] }).error === 'builtin', 'no name, an unknown audience, no section and a built-in are refused');
ok(A.removeAudience(s2.list, s2.template.id).length === 1 && A.normalizeList([{ id: 'starter:pmo', name: 'x', audience: 'pmo', sections: ['moved'] }, { id: 'aud:y', name: 'y', audience: 'nope', sections: ['moved'] }, null]).length === 0, 'remove works; a stored list is untrusted and is forced into shape');
const board = A.audienceReport(A.resolveAudience([], 'board'), X), pmo = A.audienceReport(A.resolveAudience([], 'pmo'), X), client = A.audienceReport(A.resolveAudience([], 'client'), X);
ok(board.sections[0].key === 'decision' && board.sections.every(s => !s.lines || s.lines.length <= 2) && board.drivers.length === 0, 'board rules apply: decision first, at most 2 statements per section, no drivers table', board.sections.map(s => s.key).join());
ok(pmo.sections.map(s => s.key).join() === A.resolveAudience([], 'pmo').sections.join() && pmo.drivers.length > 0 && pmo.sections.length > client.sections.length, 'the PMO report prints every section of its template in the template order, with the drivers table', pmo.sections.map(s => s.key).join());
const quiet = A.audienceReport(A.resolveAudience([], 'client'), X0), loud = A.audienceReport(A.resolveAudience([], 'pmo'), X0);
const notRun = (r) => r.sections.flatMap(s => s.lines || [s.visual]).filter(l => l.status === 'not run').length;
ok(notRun(quiet) === 0 && notRun(loud) > 0, 'rule "hide what has not run": the client report leaves out modules that did not run, the PMO report states them', notRun(quiet) + ' / ' + notRun(loud));
const one = A.audienceReport(s1.template, X);
ok(one.sections.map(s => s.key).join() === 'decision,kpi' && one.sections[0].lines.length === 1, 'the team template drives the report: its two sections, one statement');

section('RPT-002 decision-first: what moved, what caused it, what decision is needed, with a basis for every material statement');
const df = A.decisionFirst(p, meta, F, sim);
ok(A.DECISION_FIRST.join() === 'moved,caused,decision' && A.DECISION_FIRST.every(k => df[k].length > 0), 'the three parts are always present');
ok(df.moved[0].text.includes(F.finish) && df.moved[1].text.includes('+' + F.slipWd + ' wd') && F.slipWd === 4, 'what moved: the forecast finish and the movement since rev 01 (+4 wd, the engine\'s own slip)', df.moved.map(l => l.text).join(' | '));
ok(df.moved.some(l => l.ids.includes(host.id)), 'the activities that moved are named with their ids');
ok(df.caused[0].ids.includes(host.id) && df.caused[0].text.includes(host.id) && /\+4 wd/.test(df.caused[0].text) && df.caused[0].cite === 'Slip attribution · rev 01→02', 'what caused it: the activity that added the 4 wd on the driving path, from the slip attribution', df.caused[0].text);
ok(df.decision.some(l => /recover the 4 wd or to accept the forecast finish/.test(l.text)) && df.decision.some(l => l.text.includes(sim.p80) && l.cite === 'Risk · rev 02'), 'what decision is needed: recover or accept the slip; commit to the forecast or the P80', df.decision.map(l => l.text).join(' | '));
const all = [...df.moved, ...df.caused, ...df.decision];
ok(all.every(l => l.cite && / · /.test(l.cite) && ['run', 'not run'].includes(l.status)), 'every statement has a basis: module and revision');
ok([pmo, board, client, quiet, loud, one].every(r => A.uncited(r).length === 0), 'no report of any audience has a statement or a visual without a basis');
const df0 = A.decisionFirst(p, meta, F0, null);
ok(df0.moved.some(l => l.status === 'not run') && df0.caused[0].status === 'not run' && df0.decision.some(l => /risk analysis/.test(l.text) && l.cite === 'Risk · not run'), 'no earlier revision and no simulation: nothing is made up, the statements say what did not run');
const same = A.decisionFirst(p, meta, facts(E, p, START, { project: p, label: 'rev 01' }), null);
ok(same.moved[1].text.includes('moved 0 wd') && /did not move/.test(same.caused[0].text), 'an unchanged revision reports no movement and no cause');
ok(JSON.stringify(A.basisTarget(df.caused[0])) === JSON.stringify({ module: 'Slip attribution', feature: null, tab: 'gantt', ids: df.caused[0].ids }) && A.basisTarget({ cite: 'Risk · rev 02', ids: [] }).feature === 'F66' && A.basisTarget({ cite: 'DCMA · rev 02' }).feature === 'F85', 'the source link of a statement opens its basis: the Gantt on its activities, or the window of the module');
const html = A.audienceHtml(pmo, st);
ok(html.indexOf('Decision needed') < html.indexOf('What moved') && html.indexOf('What moved') < html.indexOf('What caused it') && all.every(l => html.includes(l.cite.replace(/&/g, '&amp;'))), 'the printed report keeps the template order and prints the basis next to every statement');
ok(html.includes('rev 02') && html.includes('by Planner'), 'the page footer carries the revision stamp and the author');

section('RPT-003 visuals embedded from the live views: Gantt snapshot, TL chart, QSRA chart, KPI tables');
const V = A.visuals(X);
ok(/^<svg/.test(V.gantt.html.trim()) && V.gantt.html.includes(host.name.slice(0, 8)) && V.gantt.status === 'run', 'Gantt snapshot: the SVG of the print model the F47 preview draws, with the activities of the open plan');
ok(/<svg/.test(V.qsra.html) && V.qsra.cite === 'Risk · rev 02' && ['P50', 'P80', 'P90'].every(k => V.qsra.html.includes(k)), 'QSRA chart: the distribution and S-curve of the saved run with its P-values');
ok(V.kpi.html.includes(F.finish) && V.kpi.html.includes(sim.p50 + ' / ' + sim.p80 + ' / ' + sim.p90) && V.kpi.html.includes('+4 wd') && V.kpi.html.includes(String(F.score)), 'KPI table: finish, duration, critical count, movement, quality score and P-values, each with its basis');
ok(V.tl.status === 'not run' && /No activity has a location/.test(V.tl.html), 'TL chart: a project with no locations says so, nothing is drawn');
const lob = lobDemo(), LP = { ...lob.project, ext: lob.ext }, LF = facts(E, LP, START, null), LV = A.visuals({ project: LP, meta, F: LF, sim: null });
ok(LV.tl.status === 'run' && /^<svg/.test(LV.tl.html.trim()) && LV.tl.html.includes('Piscina'),'TL chart: a project with the chart set up embeds the SVG the F72 window draws', LV.tl.html.slice(0, 80));
ok(LV.qsra.status === 'not run', 'QSRA chart with no run: stated as not run');
const withVis = A.audienceHtml(A.audienceReport(A.resolveAudience([], 'pmo'), { project: LP, meta, F: LF, sim: null, nar: narrative(LP, meta, LF, null, null), rows: [] }), st);
ok((withVis.match(/<svg/g) || []).length >= 2 && withVis.includes('Time-location chart') && withVis.includes('Gantt snapshot') && withVis.includes('Key figures'), 'the report page embeds the visuals in the sections the template names');
const aud = read('../src/analysis/reports/audience.ts');
ok(/from '\.\.\/\.\.\/workspace\/logic\/printModel\.ts'/.test(aud) && /from '\.\.\/\.\.\/workspace\/logic\/lob\.ts'/.test(aud) && /from '\.\/charts\.ts'/.test(aud), 'the visuals are drawn by the modules of the live views (print model, TL chart, report charts), not redrawn');

section('RPT-006 decision tracker: pending decisions with first-visible, informed and approved dates, age and an estimated cost of waiting');
{
  const NOW = Date.UTC(2026, 9, 30);
  let L = A.saveDecision([], { title: 'Crane type', firstVisible: '2026-10-10', informed: '2026-10-14', costPerDay: '1500' }).list;
  L = A.saveDecision(L, { title: 'Facade supplier', firstVisible: '2026-10-20' }).list;
  L = A.saveDecision(L, { title: 'Piling method', firstVisible: '2026-09-01', informed: '2026-09-02', approved: '2026-09-11', costPerDay: 1000 }).list;
  const tr = A.decisionTracker(L, NOW), d1 = tr.rows[0];
  ok(L.map(d => d.id).join() === 'D1,D2,D3' && tr.pending === 2 && tr.rows.map(r => r.id).join() === 'D1,D2,D3', 'pending decisions first, the oldest first; an approved one after them');
  ok(d1.firstVisible === '2026-10-10' && d1.informed === '2026-10-14' && d1.approved === null && d1.ageDays === 20 && d1.informedAfterDays === 4, 'each row carries first-visible, informed and approved dates and its age (20 d, informed after 4 d)');
  ok(d1.waitCost === 30000 && d1.costIsEstimate && tr.rows[1].waitCost === null && tr.totalWaitCost === 30000, 'estimated cost of waiting = the planner\'s cost per day x age (30,000), flagged as an estimate; no figure, no estimate');
  ok(tr.rows[2].ageDays === 10 && !tr.rows[2].pending, 'an approved decision stops ageing at its approval');
  const ap = A.saveDecision(L, { ...L[0], approved: '2026-10-15' });
  ok(ap.list.length === 3 && A.decisionTracker(ap.list, NOW).pending === 1 && A.decisionTracker(ap.list, NOW).rows.find(r => r.id === 'D1').waitCost === 7500, 'entering the approved date closes the decision: age and cost stop at 5 d');
  ok(A.saveDecision(L, { title: '', firstVisible: '2026-10-10' }).error === 'title' && A.saveDecision(L, { title: 'x', firstVisible: '10/10/2026' }).error === 'first'
    && A.saveDecision(L, { title: 'x', firstVisible: '2026-10-10', approved: '2026-10-01' }).error === 'order' && A.saveDecision(L, { title: 'x', firstVisible: '2026-10-10', costPerDay: -5 }).error === 'cost', 'no title, a bad date, an approval before first visible and a negative cost are refused');
  ok(A.removeDecision(L, 'D2').length === 2 && A.normalizeDecisions([{ id: 'D9', title: 'x' }, null, { id: 'D8', title: 'y', firstVisible: '2026-01-01', approved: 'soon' }]).map(d => d.id + d.approved).join() === 'D8', 'remove works; a stored list is untrusted and is forced into shape');
}

section('the F47 Audience tab: templates, report, source links and the decision tracker on the screen (static wiring)');
{
  const win = read('../src/workspace/windows/F47Window.tsx'), tab = read('../src/workspace/windows/F47Audience.tsx'), S = (await import('../src/i18n/ws/pl2r.json', { with: { type: 'json' } })).default;
  ok(/const TABS(?:: any)? = \[[^\]]*'audience'\]/.test(win) && /audience: \(\) => <F47Audience api=\{api\} \/>/.test(win) && S.en['ws.f47.tab_audience'], 'F47 has an Audience tab that renders the screen');
  ok(/A\.saveAudience\(store\.templates as never, draft as never/.test(tab) && /api\.setExt\(EXT, next, label\)/.test(tab) && /A\.SECTIONS\.map/.test(tab) && ['maxLines', 'drivers', 'hideNotRun'].every(k => tab.includes(`rule('${k}'`)), 'the team sets the sections and the three rules and saves the template on the project');
  ok(/A\.audienceReport\(tpl as never, x as never\)/.test(tab) && /facts\(api\.engine\(\), proj, startDate, prev\)/.test(tab) && /projApi\.loadVersion\(prevCut\.id\)/.test(tab), 'the report is built from the open plan, the saved version before it and the saved risk run');
  ok(/const b = A\.basisTarget\(l\); if \(b\.feature\) api\.open\(b\.feature\); else showInGantt\(api, b\.ids\)/.test(tab) && /onClick=\{\(\) => source\(l\)\}/.test(tab), 'every statement has a Source button that opens its basis');
  ok(/dangerouslySetInnerHTML=\{\{ __html: s\.visual\.html \}\}/.test(tab), 'the visuals are embedded in the report on screen');
  ok(/A\.decisionTracker\(store\.decisions, Date\.now\(\)\)/.test(tab) && ['first', 'informed', 'approved', 'age', 'cost'].every(k => tab.includes(`'${k}'`)) && /A\.saveDecision\(store\.decisions as never, d as never\)/.test(tab), 'the decision tracker screen lists the dates, the age and the cost of waiting, and edits them');
  const lit = [...new Set(tab.match(/ws\.f47a\.[a-z_]+[a-z]/g) || [])].filter(k => !/_$/.test(k) && !['ws.f47a.aud', 'ws.f47a.s', 'ws.f47a.err', 'ws.f47a.th'].includes(k));
  const fam = [...A.AUDIENCES.map(k => 'aud_' + k), ...A.SECTIONS.map(k => 's_' + k), ...['name', 'audience', 'sections', 'builtin', 'title', 'first', 'order', 'cost', 'popup', 'unsolved'].map(k => 'err_' + k), ...['id', 'title', 'first', 'informed', 'approved', 'age', 'after', 'rate', 'cost'].map(k => 'th_' + k)].map(k => 'ws.f47a.' + k);
  const missing = [...lit, ...fam].filter(k => !(S.en[k] && S.id[k]));
  ok(lit.length > 25 && missing.length === 0 && Object.keys(S.en).join() === Object.keys(S.id).join(), 'every string of the screen exists in English and Indonesian', missing.join());
}

section('TIA-007 supporting narrative and exhibits exported as a TIA pack');
{
  const base = riverside(), r1 = rev('rev 01', base), r2 = rev('rev 02', edit(base, (q, a) => { q.dataDate = 20; a('A1250').dur += 2; }));
  const ev = { id: 'EV-04', title: 'Roof plant platform', date: '2024-07-16', tag: 'employer', fragnet: { acts: [{ id: 'F-01', name: 'Design', dur: 40 }, { id: 'F-02', name: 'Fabricate', dur: 60 }, { id: 'F-03', name: 'Install', dur: 30 }],
    links: [{ from: 'F-01', to: 'F-02' }, { from: 'F-02', to: 'F-03' }], ties: [{ from: 'A1120', to: 'F-03' }, { from: 'F-03', to: 'A1290' }], snet: { act: 'F-01', iso: '2024-07-16' } } };
  const run = TIA.tiaRun([r1, r2], [ev, { ...ev, id: 'EV-00', title: 'Too early', date: '2024-01-02' }], ['A1300']);
  const nar = TIA.tiaNarrative(run), good = run.rows.find(x => x.ev.id === 'EV-04'), pack = TIA.tiaPackHtml(run, 'Riverside · TIA pack');
  ok(nar.length === 2 && good.finish.days > 0, 'one narrative statement per event of the run');
  const s = nar.find(x => x.startsWith('EV-04'));
  ok(s.includes('Roof plant platform') && s.includes('inserted into rev 01') && s.includes('window 1, rev 01 to rev 02') && s.includes(`from ${good.finish.before} to ${good.finish.after}, +${good.finish.days} wd`) && s.includes(`running total +${good.sum} wd`), 'the statement gives the event, the update it went into, completion before and after and the days, all from the run', s);
  ok(/not analysed: no update on or before the event date/.test(nar.find(x => x.startsWith('EV-00'))), 'an event that could not be analysed is stated, not dropped');
  const iN = pack.indexOf('<h2>Narrative</h2>'), iD = pack.indexOf('<h2>Days of impact per window</h2>'), iC = pack.indexOf('<h2>Completion before / after insertion</h2>');
  ok(iN > 0 && iN < iD && iD < iC && pack.includes('AACE 29R-03 MIP 3.7'), 'the pack holds the method note, the narrative, then the two exhibits');
  ok(pack.includes(`<td>${good.finish.before}</td><td>${good.finish.after}</td><td class="n">+${good.finish.days}</td>`) && pack.includes('A1300 (wd)'), 'exhibits: days per window at each milestone, completion before and after insertion');
  ok(/download\('tia-pack\.html', tiaPackHtml\(r, title\), 'text\/html'\)/.test(read('../src/views/analysis/forensics/Tia.tsx')), 'the TIA screen exports that pack as a file');
}

section('AGT-004 background runs tray and notifications');
{
  const jobs = AC.runningJobs({ mc: { done: 6200, total: 10000, mode: 'pre' }, drag: null, opt: { running: true, paused: false, iter: 400 }, workers: 4, jobs: [{ id: 'imp', kind: 'import', label: 'plan.xer', cancel: false }] });
  ok(jobs.length === 3 && jobs.find(j => j.id === 'mc').pct === 62 && jobs.find(j => j.id === 'imp').cancel === false, 'the tray lists every running background job with its progress and whether it can be cancelled', JSON.stringify(jobs.map(j => [j.id, j.pct])));
  const nf = AC.notifications({ problems: { error: 0, warn: 5 }, over: 29, proposal: { status: 'pending', summary: 'A12 duration +20%' } });
  ok(nf.map(n => n.key).join() === 'warnings,proposal' && AC.badgeCount({ running: jobs.length, notes: nf.length }) === 5, 'notifications: schedule warnings and a pending agent proposal; the bell badge counts jobs and notifications');
  ok(AC.notifications({ problems: { error: 0, warn: 5 }, over: 29, dismissed: new Set([nf[0].id]) }).length === 0, 'a dismissed notification stays dismissed');
  const tray = read('../src/workspace/shell/ActivityList.tsx');
  ok(/data-testid=\{'act-job-' \+ j\.id\}/.test(tray) && /data-testid=\{'act-cancel-' \+ j\.id\}/.test(tray) && /role="progressbar"/.test(tray) && /data-testid="act-proposal-accept"/.test(tray) && /data-testid=\{'act-note-' \+ n\.key\}/.test(tray), 'the tray screen draws the jobs (progress bar, Cancel) and the notifications (agent proposal with Accept / Reject)');
}

section('AST-005 on Accept the change set lands in a new scenario named from the request, or in the current draft if the user chose so');
{
  const chat = (read('../src/state/agentChat.ts') + read('../src/state/agentChatTurns.ts')), agent = read('../src/agent/agent.ts');
  ok(/scenarioNameFrom\(message, \{ fallback: 'Agent edits' \}\)/.test(agent), 'the proposal carries a scenario name made from the request wording');
  ok(scenarioNameFrom('Add 20% to all concrete activities', { fallback: 'Agent edits' }) !== 'Agent edits' && scenarioNameFrom('', { fallback: 'Agent edits' }) === 'Agent edits', 'the name comes from the request; an empty request falls back to "Agent edits"', scenarioNameFrom('Add 20% to all concrete activities', { fallback: 'Agent edits' }));
  ok(/prop\.scenarioName \|\| .*'Agent edits'/.test(chat) && /creator: 'agent'/.test(chat), 'Accept creates a scenario with that name, created by the agent');
  const { isDeepStrictEqual } = await import('node:util');
  const { acceptInto } = await import('../src/agent/wording.ts');
  const base = { id: 's1', name: 'Recovery A', project: { v: 1 }, order: [1], orderRule: 'LST', base: 'b0', parent: null, creator: 'user', changeBaseline: 'cb0', wasLeveled: false };
  const entry = { id: 's2', name: 'Concrete 20% Longer', project: { v: 2 }, order: [2], orderRule: 'LFT', base: 'b1', parent: 's1', creator: 'agent', changeBaseline: 'cb1', wasLeveled: true };
  const def = acceptInto([base], 's1', entry);
  ok(def.scenarios.length === 2 && isDeepStrictEqual(def.scenarios[1], entry) && def.activeId === 's2' && def.name === 'Concrete 20% Longer' && isDeepStrictEqual(def.scenarios[0], base), 'default: a new scenario named from the request becomes the active one, the earlier scenario is untouched');
  const dr = acceptInto([base], 's1', entry, true), cur = dr.scenarios[0];
  ok(dr.scenarios.length === 1 && dr.activeId === 's1' && dr.name === 'Recovery A', 'current draft chosen: no new scenario, the active scenario stays active');
  ok(isDeepStrictEqual(cur.project, entry.project) && isDeepStrictEqual(cur.order, entry.order) && cur.orderRule === 'LFT' && cur.wasLeveled === true, 'the active scenario takes the edited plan, order and levelled state');
  ok(cur.id === 's1' && cur.name === 'Recovery A' && cur.base === 'b0' && cur.creator === 'user' && cur.changeBaseline === 'cb0' && base.project.v === 1, 'it keeps its id, name, base, creator and change baseline (review and merge still compare against its own base)');
  const none = acceptInto([base], null, entry, true);
  ok(none.scenarios.length === 1 && isDeepStrictEqual(none.scenarios[0], base) && none.activeId === null && none.name === null, 'current draft with no scenario open: the working plan is the draft, no scenario is made or changed');
  const tab = read('../src/views/AgentTab.tsx');
  ok(chat.includes('agentDecide(this: any, msgT: number, accept: boolean, draft = false, by = ') && chat.includes('acceptInto(this.scenarios, this.activeScenarioId, entry, draft)') && chat.includes('this.agentDecide(msgT, true, draft, by, undefined, rationale)'),'Accept routes through acceptInto with the choice, also after a large set streamed in (static wiring)');
  ok(/const accept = \(draft(?:: boolean)?\) => onDecide\(p\.t, true, !!draft/.test(tab) && tab.includes('onClick={() => accept(true)}') && tab.includes('agent-accept-draft') && tab.includes('onDecide(p.t, true)}'),'the proposal card has Accept (new scenario) and Into current draft (static wiring)');
}

// ------------------------------------------------------------------ QSRA chart, grouping, agent report
const evs = [
  { id: 'R-01', type: 'Supply', acts: [host.id], prob: 40, postProb: 10, o: 2, ml: 5, p: 10 },
  { id: 'R-02', type: 'Ground', acts: [crit[0].id], prob: 50, o: 1, ml: 3, p: 6 },
  { id: 'R-03', type: 'Supply', acts: [crit[1].id], prob: 30, postProb: 0, o: 1, ml: 4, p: 8 },
  { id: 'R-04', acts: [crit[crit.length - 1].id], prob: 20, o: 1, ml: 2, p: 4 },
];
const pQ = { ...p, ext: { F66: { base: 'template', events: evs } } }, cfgQ = MS.buildCfg(pQ), soQ = { iterations: 1000, seed: 42 };
const pre = simulate(p, cfgQ, soQ), post = simulate(p, { ...cfgQ, mode: 'post' }, soQ);
const wdOf = (r, t) => r.wdIdx[Math.max(0, Math.min(t, r.wdIdx.length - 1))], swd = (r) => Array.from(r.finish[0], t => wdOf(r, t)).sort((a, b) => a - b);
const pw = (r, q) => { const s = swd(r); return s[Math.max(0, Math.ceil(q * s.length) - 1)]; };

section('QSR-004 CDF chart: Deterministic, Pre P90 and Post P90 markers, Density, zoom, Chart / Grid');
{
  ok(cfgQ.events[0].postProb === 0.1 && cfgQ.events[2].postProb === 0 && !('postProb' in cfgQ.events[1]), 'the F66 register carries the probability after mitigation into the run (percent to fraction; none = no change)');
  ok(Q.hasPost(cfgQ) && !Q.hasPost({ events: [{ id: 'x', prob: 0.2 }] }), 'a post-mitigation pass exists only when a risk has values after mitigation');
  const ch = Q.cdfChart(pre, post);
  ok(ch.markers.map(m => m.key).join() === 'det,pre90,post90', 'three markers: Deterministic, Pre P90, Post P90');
  ok(ch.markers[0].wd === wdOf(pre, pre.det.EF[pre.tracked[0]]) && ch.markers[1].wd === pw(pre, 0.9) && ch.markers[2].wd === pw(post, 0.9), 'each marker is the engine value: deterministic finish, P90 of the pre run, P90 of the post run', JSON.stringify(ch.markers));
  ok(ch.markers[2].wd < ch.markers[1].wd && ch.markers[0].wd <= ch.markers[2].wd, 'mitigation brings P90 forward; the deterministic finish is not later than either');
  ok(JSON.stringify(ch.pre) === JSON.stringify(Q.cdfPoints(pre)) && JSON.stringify(ch.post) === JSON.stringify(Q.cdfPoints(post)) && ch.pre[ch.pre.length - 1].p === 1, 'the two curves are the cumulative distributions of the two runs');
  const one = Q.cdfChart(pre);
  ok(one.markers.map(m => m.key).join() === 'det,pre90' && one.post === null && one.density.post === null, 'without a post run: no Post P90 marker and no post curve');
  const sum = (b) => Math.round(b.reduce((s, x) => s + x.share, 0) * 1e6) / 1e6;
  ok(ch.density.pre.length === ch.density.post.length && ch.density.pre.length <= 24 && sum(ch.density.pre) === 1 && sum(ch.density.post) === 1, 'Density: the share of runs per bin, same bins for both runs, each adding up to 1', sum(ch.density.pre) + ' ' + sum(ch.density.post));
  ok(ch.density.pre[0].from === ch.range[0] && ch.density.pre[ch.density.pre.length - 1].to >= ch.range[1], 'the bins cover the range drawn');
  const all = swd(pre).concat(swd(post)).sort((a, b) => a - b), q = (x) => all[Math.max(0, Math.ceil(x * all.length) - 1)];
  const tail = Q.cdfChart(pre, post, { zoom: 'tail' }), body = Q.cdfChart(pre, post, { zoom: 'body' });
  ok(Q.ZOOMS.join() === 'full,body,tail' && tail.range[0] === q(0.8) && tail.range[1] === all[all.length - 1] && body.range[0] === q(0.05) && body.range[1] === q(0.95), 'zoom: full, the body (P5 to P95) and the tail (P80 to the latest run)', JSON.stringify([tail.range, body.range]));
  ok(tail.pre.every(x => x.wd >= tail.range[0] && x.wd <= tail.range[1]) && tail.pre[0].wd === tail.range[0] && tail.pre.length < ch.pre.length && tail.pre[tail.pre.length - 1].p === 1, 'a zoomed curve is cut to the range and starts on its left edge with the probability reached there');
  ok(tail.markers.find(m => m.key === 'det').inRange === false && tail.markers.find(m => m.key === 'pre90').inRange === true, 'a marker outside the zoomed range is flagged, not drawn at a wrong place');
  ok(sum(tail.density.pre) < 1 && tail.density.pre.every(b => b.from >= tail.range[0]), 'the zoomed density counts only the runs in the range');
  ok(ch.grid.map(r => r.p).join() === '10,20,30,40,50,60,70,80,90' && ch.grid[8].preWd === pw(pre, 0.9) && ch.grid[8].postWd === pw(post, 0.9) && ch.grid[4].preWd === pw(pre, 0.5), 'Grid: one row per percentile with the pre and post working days');
  ok(ch.grid.every((r, i) => !i || (r.preWd >= ch.grid[i - 1].preWd && r.postWd >= ch.grid[i - 1].postWd)) && ch.grid.every(r => r.deltaWd === r.postWd - r.preWd) && one.grid[0].postWd === null, 'the grid rises with the percentile and gives the difference; no post column without a post run');
  const scr = read('../src/workspace/windows/F66Qsra.tsx'), win = read('../src/workspace/windows/F66Window.tsx');
  ok(['"f66-cdf"', 'testid="f66-cdf-density"', 'testid="f66-cdf-zoom"', 'testid="f66-cdf-view"', '"f66-cdf-grid"', "'f66-cdf-m-' + m.key"].every(k => scr.includes(k)), 'the F66 results screen draws the chart, the markers, the Density switch, the zoom and the Chart / Grid switch');
  ok(/view\.post/.test(scr) && /cfg: \{ \.\.\.payload\.cfg, mode: 'post' \}/.test(read('../src/workspace/logic/mcSetup.ts')),'the post curve is the same run in post-mitigation mode (same inputs, same seed)');
  ok(win.includes('testid="f66-ev-post"') && win.includes('testid="f66-ev-type"'), 'the F66 risk table takes the type of a risk and its probability after mitigation');
}

section('QSR-008 removal rows grouped: none / by type');
{
  const rows = Q.removalInfluence(p, cfgQ, soQ, pre);
  const none = Q.groupRemoval(rows, evs, 'none'), byType = Q.groupRemoval(rows, evs, 'type');
  ok(Q.GROUPINGS.join() === 'none,type' && none.length === 1 && none[0].rows === rows && none[0].type === null, 'none: one list in the order of the run');
  ok(byType.map(g => g.type).join('|') === 'Ground|Supply||' && byType.map(g => g.rows.map(r => r.id).join('+')).join('|') === 'R-02|R-01+R-03|R-04|ALL', 'by type: one group per risk type in name order, risks without a type after them, every risk removed last', JSON.stringify(byType.map(g => [g.type, g.rows.map(r => r.id)])));
  ok(byType[3].all === true && byType.flatMap(g => g.rows).length === rows.length && byType.every(g => g.rows.every(r => rows.includes(r))), 'every row is in exactly one group; the rows are the removal rows themselves');
  const scr = read('../src/workspace/windows/F66Qsra.tsx');
  ok(scr.includes('testid="f66-group"') && /groupRemoval\(rows, view\.setup\.events, group\)/.test(scr) && scr.includes("'f66-grp-' +"), 'the removal table has the None / By type switch and a header row per group');
  const s = (await import('../src/i18n/ws/pl2r.json', { with: { type: 'json' } })).default;
  const keys = ['ws.qs.c_title', 'ws.qs.c_det', 'ws.qs.c_pre90', 'ws.qs.c_post90', 'ws.qs.c_density', 'ws.qs.c_chart', 'ws.qs.c_grid', 'ws.qs.c_zoom_full', 'ws.qs.c_zoom_body', 'ws.qs.c_zoom_tail', 'ws.qs.c_nopost', 'ws.qs.g_none', 'ws.qs.g_type', 'ws.qs.g_untyped', 'ws.qs.e_type', 'ws.qs.e_post'];
  ok(keys.every(k => s.en[k] && s.id[k] && s.en[k] !== s.id[k]), 'every new string has its English and Indonesian text', keys.filter(k => !(s.en[k] && s.id[k] && s.en[k] !== s.id[k])).join());
}

section('QSR-013 agent report: what changed, impact on the decision, assumptions to check, follow-up actions; rerun and revise on change');
{
  const reg = evs.map(e => ({ ...e, title: e.id, status: 'accepted' })), contract = { contractDate: '2025-06-30' };
  const mk = (r) => ({ inputs: cfgQ.inputs, events: r.filter(e => e.status === 'accepted').map(e => ({ id: e.id, acts: e.acts, prob: e.prob / 100, o: e.o, ml: e.ml, p: e.p })), groups: [], branches: [], weather: null, cost: null, mode: 'pre' });
  let runs = 0;
  const run = ({ project, cfg, opts }) => { runs++; return simulate(project, cfg, opts); };
  const env = { project: p, meta }, flat = (a) => a.text.map(x => (typeof x === 'string' ? x : x.b)).join('');
  const ask1 = await L.qsra('Give me the QSRA report with the P80 finish', env, { register: reg, mk, opts: soQ, run, contract });
  const r1 = ask1.live.report, t1 = flat(ask1.live);
  ok(detectAnalysisIntent('Give me the QSRA report with the P80 finish') === 'pdate' && detectAnalysisIntent('QSRA report with P80: R-01 probability 5% and without R-02') === 'pdate', 'the chat routes a QSRA report request that names a P-level to the live QSRA answer');
  ok(runs === 1 && r1 && ['changed', 'impact', 'assumptions', 'actions'].every(k => Array.isArray(r1[k]) && r1[k].length), 'a report request runs the QSRA and answers with four parts, none empty', JSON.stringify(r1));
  ok(['What changed', 'Impact on the decision', 'Assumptions to check', 'Follow-up actions'].every(h => t1.includes(h)) && r1.changed.concat(r1.impact, r1.assumptions, r1.actions).every(l => t1.includes(l)), 'the four parts are in the answer text under their headings');
  ok(/first assessment/.test(r1.changed.join(' ')), 'first run: stated as the first assessment, nothing to compare with');
  const dRun = simulate(p, mk(reg), soQ), detDay = dRun.det.EF[dRun.tracked[0]], pcR = simFacts(dRun, START, null, { contract }).contract.pContract, gap = ask1.sim.raw[80] - detDay;
  ok(r1.impact[0].includes(ask1.sim.p80) && r1.impact[0].includes(`${gap} d`), 'impact: the P80 finish and its distance from the deterministic finish, from the run', r1.impact[0]);
  const pc = Math.round(pcR * 100);
  ok(r1.impact.some(l => l.includes('30/06/2025') && l.includes(pc + ' %')), 'impact: the chance of meeting the contract date, from the run', r1.impact.join(' | '));
  ok(r1.assumptions.some(l => l.includes(Object.keys(cfgQ.inputs).length + ' duration range')) && r1.assumptions.some(l => /R-01 40%/.test(l) && /R-04 20%/.test(l)) && r1.assumptions.some(l => /no correlation/i.test(l)) && r1.assumptions.some(l => /± [\d.]+ wd/.test(l)), 'assumptions: the ranges, the risk figures used, independence of the draws, the precision of P80', r1.assumptions.join(' | '));
  const top = ask1.sim.crit[0];
  ok(r1.actions.some(l => l.includes(top[0]) && l.includes(Math.round(top[1] * 100) + ' %')), 'actions: the activity that is critical most often, with its share', r1.actions.join(' | '));
  const plain = await L.qsra('What is the P80 finish?', env, { register: reg, mk, opts: soQ, run, contract });
  ok(!plain.live.report && !flat(plain.live).includes('What changed'), 'a plain P-date question gets no report');
  // rerun and revise on change
  const before = runs, ask2 = await L.qsra('QSRA report with P80: R-01 probability 5% and without R-02', env, { register: reg, mk, opts: soQ, run, contract, saved: ask1.sim });
  const r2 = ask2.live.report, d = ask2.sim.raw[80] - ask1.sim.raw[80];
  ok(runs === before + 1 && r2.changed.some(l => l.includes('R-01 probability 40% → 5%')) && r2.changed.some(l => l.includes('R-02 removed')), 'a register change reruns the QSRA and the report names the change');
  ok(d < 0 && r2.changed.some(l => l.includes(ask1.sim.p80) && l.includes(ask2.sim.p80) && l.includes(`${-d} d earlier`)), 'revised: P80 against the earlier assessment, in days', r2.changed.join(' | '));
  ok(r2.impact[0] !== r1.impact[0] && r2.impact[0].includes(ask2.sim.p80) && !r2.assumptions.join(' ').includes('R-02') && r2.actions.some(l => /not saved/i.test(l) && /register/i.test(l)), 'the impact, the assumptions and the actions are those of the new run; the what-if is not in the register until the planner puts it there');
  const again = await L.qsra('QSRA report with P80', env, { register: reg, mk, opts: soQ, run, contract, saved: ask1.sim });
  ok(runs === before + 2 && /no change/i.test(again.live.report.changed.join(' ')) && again.live.report.changed.some(l => /same/i.test(l)), 'no change since the earlier assessment: said so, P80 the same');
}

section('AST-012 thread auto-title; tags');
{
  const { createSessions, bucketSessions, parseTags } = await import('../src/agent/sessions.ts');
  const mem = new Map(), storage = { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, v) };
  let t = Date.UTC(2026, 9, 4, 9);
  const S = createSessions(storage, () => ++t);
  const a = S.create({ project: 'Tower' }), b = S.create({ project: 'Tower' });
  S.save(a.id, [{ role: 'user', text: 'Shorten the fit-out by 10 % and tell me what the finish does after that change' }]);
  S.save(b.id, [{ role: 'user', text: 'When does the roof start?' }]);
  ok(S.get(a.id).title === 'Shorten the fit-out by 10 % and tell me what the finish does'.slice(0, 60) && S.get(a.id).title.length <= 60, 'the thread titles itself from the first request (60 characters)', S.get(a.id).title);
  ok(JSON.stringify(parseTags(' Claim,  recovery plan ,claim,, ' + 'x'.repeat(40))) === JSON.stringify(['claim', 'recovery plan', 'x'.repeat(24)]), 'tags: trimmed, lower case, no duplicates, no empties, 24 characters each', JSON.stringify(parseTags(' Claim,  recovery plan ,claim,, ')));
  ok(parseTags(Array.from({ length: 12 }, (_, i) => 't' + i).join(',')).length === 8, 'at most 8 tags on a thread');
  S.setTags(a.id, 'Claim, recovery plan');
  ok(JSON.stringify(S.get(a.id).tags) === '["claim","recovery plan"]' && !S.get(b.id).tags, 'setTags stores the tags on that thread only');
  S.save(a.id, [...S.get(a.id).turns, { role: 'agent', text: 'Proposal ready.' }]);
  ok(S.get(a.id).tags.length === 2 && createSessions(storage).get(a.id).tags[0] === 'claim', 'the tags survive the next turn and a reload of the store');
  const hits = (q) => bucketSessions(S.list(), q, t).flatMap(g => g.items.map(s => s.id));
  ok(hits('recovery').join() === a.id && hits('#claim').join() === a.id && hits('roof').join() === b.id && hits('').length === 2, 'history search finds a thread by its tag (with or without #), still by title and text', hits('#claim').join());
  ok(S.fork(a.id, 0).tags.join() === 'claim,recovery plan', 'a fork keeps the tags');
  S.setTags(a.id, '');
  ok(S.get(a.id).tags.length === 0 && hits('recovery').length === 1, 'clearing the field removes the tags (only the fork still matches)');
  const chat = (read('../src/state/agentChat.ts') + read('../src/state/agentChatTurns.ts')), tab = read('../src/views/AgentTab.tsx');
  ok(/tags: s\.tags/.test(chat) && /onTags: /.test(chat) && /agentSessionTags/.test(read('../src/state/agent.ts')), 'the history rows carry the tags and the handler (static wiring)');
  ok(/hist-tags/.test(tab) && /agenttab\.tags/.test(tab) && /s\.onTags\(/.test(tab), 'the Agent tab shows the tags and edits them on the open thread (static wiring)');
}

section('ADM-002 bulk updates of constraints by prompt');
{
  const Ag = await import('../src/agent/agent.ts');
  const ask = (proj, q) => Ag.resolveEditIntent(proj, q);
  const env = p.activities.filter(a => a.wbs === 'Envelope'), late = Math.max(...env.map(a => cpm.ES[a.id])) + 15;
  const q1 = 'Set #Envelope to start no earlier than day ' + late, r1 = ask(p, q1);
  ok(r1.ok && r1.kind === 'set_constraint' && r1.proposal.edits.length === env.length && r1.proposal.edits.every(e => e.field === 'constraint' && e.before === 'none' && e.after === 'SNET day ' + late), 'one prompt proposes SNET on every activity of the WBS, before / after per activity', r1.kind + ' ' + (r1.proposal ? r1.proposal.edits.length : 0) + '/' + env.length);
  ok(/SNET/.test(r1.summary) && /Envelope/i.test(r1.summary) && Ag.matchQuery(p, q1) == null && !Ag.parseStructural(p, q1), 'the summary names the constraint and the scope; the prompt is not read as a question or a structural edit', r1.summary);
  const p1 = Ag.applyEdits(p, r1.proposal.edits), c1 = E.solveCPM(p1);
  ok(c1.ok && env.every(a => c1.ES[a.id] >= late) && env.some(a => c1.ES[a.id] === late) && p.activities.every(a => !a.cstr), 'accepted: the engine holds every one of them to that day (the open project is not touched before Accept)');
  const types = [['start no later than', 'SNLT'], ['finish no earlier than', 'FNET'], ['finish no later than', 'FNLT'], ['must start on', 'MSO'], ['must finish on', 'MFO'], ['SNET', 'SNET'], ['fnlt', 'FNLT']];
  ok(types.every(([w, t]) => { const r = ask(p, 'Constrain #A18 to ' + w + ' day 90'); return r.ok && r.proposal.edits.length === 1 && r.proposal.edits[0].cstr.type === t && r.proposal.edits[0].cstr.day === 90; }), 'the P6 constraint types are read from their wording or their code (SNET SNLT FNET FNLT MSO MFO)');
  const al = ask(p, 'Make #A18 as late as possible');
  ok(al.ok && al.proposal.edits[0].after === 'ALAP' && Ag.applyEdits(p, al.proposal.edits).activities.find(a => a.id === 'A18').cstr.type === 'ALAP', 'as late as possible sets ALAP');
  const again = ask(p1, q1);
  ok(!again.ok && again.warnings.some(w => /changes nothing/.test(w)), 'the same constraint again changes nothing and says so');
  const p2 = { ...p1, activities: p1.activities.map(a => (a.id === env[0].id ? { ...a, cstr2: { type: 'FNLT', day: 400 } } : a)) };
  const rm = ask(p2, 'Remove the constraints from #Envelope'), p3 = Ag.applyEdits(p2, rm.proposal.edits), c3 = E.solveCPM(p3);
  ok(rm.ok && rm.proposal.edits.length === env.length && rm.proposal.edits.every(e => e.after === 'none') && rm.proposal.edits[0].before === 'SNET day ' + late + ' + FNLT day 400', 'remove: every constrained activity of the scope, both constraints listed as before', rm.proposal ? rm.proposal.edits[0].before : rm.kind);
  ok(p3.activities.every(a => !a.cstr && !a.cstr2) && env.every(a => c3.ES[a.id] === cpm.ES[a.id]) && c3.makespan === cpm.makespan, 'accepted: no constraint is left and the dates are the logic dates again');
  ok(ask(p, 'Set #Envelope to start no earlier than soon').kind === 'unknown' && ask(p, 'Delay #Envelope by 4 days').kind === 'delay_start', 'no day given: not guessed; a delay stays a lag edit');
  const noScope = ask(p, 'Remove all constraints');
  ok(!noScope.ok && noScope.warnings.some(w => /scope/i.test(w)), 'no scope named: nothing proposed, the planner is asked for one');
}

console.log(fails ? `\n${fails} FAILED` : '\nall passed');
process.exit(fails ? 1 : 0);
