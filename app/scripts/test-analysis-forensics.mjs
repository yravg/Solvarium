// Forensics area (F12–F18, F43): logic checks on revisions built from the Riverside demo network.
import * as E from '../src/engine/engine.js';
import { RIVERSIDE } from '../src/analysis/demo/riverside.js';
import { prep, cloneProject, finishIso, tfWd, wdDiff } from '../src/analysis/forensics/rev.js';
import { diffRevisions } from '../src/analysis/forensics/diff.js';
import { milestoneGrid, finishMovements, snapshotMatrix } from '../src/analysis/forensics/history.js';

let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };

// Riverside as an engine project: Std 5d, Site 6d, Curing 7d; day 0 = Mon 15/07/2024.
const H = 320;
function riverside() {
  const cal = (id, week) => E.makeCalendar(id, id, week, 0, H);
  return {
    key: 'riverside', name: 'Riverside · 30', unit: 'd', horizon: H, defaultCal: 'Std',
    calendars: { Std: cal('Std', [1, 1, 1, 1, 1, 0, 0]), Site: cal('Site', [1, 1, 1, 1, 1, 1, 0]), Curing: cal('Curing', [1, 1, 1, 1, 1, 1, 1]) },
    resources: [], activities: RIVERSIDE.activities.map(a => ({ id: a.id, name: a.name, wbs: a.wbs, dur: a.dur, cal: a.cal, preds: a.preds.map(p => ({ ...p })), req: {} })),
    dataDate: 0,
  };
}
const rev = (label, project, options) => ({ label, project, startDate: '2024-07-15', options });
const edit = (p, fn) => { const q = cloneProject(p); fn(q, id => q.activities.find(a => a.id === id)); return q; };

console.log('F12 forensic diff');
const base = riverside();
const r1 = rev('rev 01', base, { retainedLogic: true });
const renum = edit(base, (q, A) => {
  A('A1210').id = 'A1215';
  for (const a of q.activities) for (const p of a.preds) if (p.id === 'A1210') p.id = 'A1215';
});
const d1 = diffRevisions(r1, rev('rev 02', renum, { retainedLogic: true }));
const acts = d1.changes.filter(c => c.cat === 'activities');
ok(acts.length === 1 && acts[0].flag === 'renumbered' && acts[0].a === 'A1210' && acts[0].b === 'A1215', 'one code change → one renumber, not delete + add');
ok(d1.changes.filter(c => c.cat === 'relationships').length === 0, 'links follow the renumber (no link delete/add)');
const d2 = diffRevisions(r1, rev('rev 02', base, { progressOverride: true }));
const red = d2.changes.find(c => c.flag === 'red');
ok(red && red.a === 'Retained logic' && red.b === 'Progress override' && d2.changes[0] === red, 'retained logic → progress override is a red-flag row, first');
const q3 = edit(base, (q, A) => { A('A1200').dur = 14; A('A1270').preds.find(p => p.id === 'A1240').type = 'SS'; A('A1220').preds[0].lag = 3; });
const d3 = diffRevisions(r1, rev('rev 02', q3, { retainedLogic: true }));
ok(d3.changes.some(c => c.cat === 'inputs' && c.field === 'Original duration' && c.a === '9 d' && c.b === '14 d'), 'duration change in Inputs');
ok(d3.changes.some(c => c.cat === 'relationships' && c.field === 'Type' && c.a === 'FS' && c.b === 'SS'), 'relationship type change');
ok(d3.changes.some(c => c.cat === 'lags' && c.b === '3 d'), 'lag change in Leads & lags');
ok(d3.changedIds.includes('A1200') && d3.changes.every(c => c.cat), 'changed activity ids feed "show in Gantt"');
{ const crit = d3.changes.filter(c => c.fkey === 'crit'); const pr = (r) => prep(r); const P1 = pr(r1), P3 = pr(rev('rev 02', q3, { retainedLogic: true }));
  const flips = P3.project.activities.filter(x => P1.byId.has(x.id) && ((tfWd(P1, x.id) ?? 1) <= 0) !== ((tfWd(P3, x.id) ?? 1) <= 0)).map(x => x.id);
  ok(crit.length === flips.length && crit.every(c => flips.includes(c.id) && (c.b === 'yes') === ((tfWd(P3, c.id) ?? 1) <= 0)), `critical flag changes listed (${crit.length}: ${crit.map(c => c.id + ' ' + c.a + '→' + c.b).join(', ')})`);
  ok(!diffRevisions(r1, r1).changes.some(c => c.fkey === 'crit'), 'no critical rows when comparing a revision with itself'); }
{ const P1 = prep(r1); let hit = null;
  for (const x of P1.project.activities.filter(x => x.dur > 1 && tfWd(P1, x.id) === 0)) { const q = rev('rev 02', edit(base, (q, A) => { A(x.id).dur = 1; }), { retainedLogic: true }); const d = diffRevisions(r1, q); const c = d.changes.find(c => c.fkey === 'crit' && c.id === x.id); if (c) { hit = { c, t: tfWd(prep(q), x.id) }; break; } }
  ok(hit && hit.c.a === 'yes' && hit.c.b === 'no' && hit.t > 0, `a critical activity shortened until it gains float shows Critical yes → no${hit ? ' (' + hit.c.id + ', TF ' + hit.t + ' wd)' : ''}`); }
ok(d3.total === Object.values(d3.counts).reduce((a, b) => a + b, 0), 'category counts add up to the total');
const hid = diffRevisions(r1, rev('rev 02', q3, { retainedLogic: true }), { ...Object.fromEntries(['dur'].map(k => [k, { shown: true, compared: false }])) });
ok(!hid.changes.some(c => c.field === 'Original duration'), 'a field set to "not compared" is not diffed');

console.log('F13 milestone history + snapshot matrix');
const revs = [r1, rev('rev 02', q3, { retainedLogic: true }), rev('rev 03', edit(q3, (q, A) => { A('A1250').dur = 8; }), { retainedLogic: true })];
const g = milestoneGrid(revs, ['A1010', 'A1300']);
ok(g.cols.length === 3 && g.rows.every(r => r.cells.length === 3), 'one column per revision');
const P = revs.map(prep);
const hand = () => { const f = finishIso(P[1], 'A1300'), t = finishIso(P[2], 'A1300'); return f !== t; };
ok(g.rows[1].cells[2].moved === hand(), 'moved flag = finish differs from previous revision');
const mv = finishMovements(revs[0], revs[1]);
ok(mv.length > 0 && mv.every((r, i) => i === 0 || Math.abs(mv[i - 1].dF) >= Math.abs(r.dF)), 'movements sorted by |Δ finish|');
const sm = snapshotMatrix(revs, 'critical', 0);
let exact = true;
for (const row of sm.rows) row.cells.forEach((c, i) => { const t = P[i].byId.has(row.id) ? tfWd(P[i], row.id) : null; if ((c === 'present') !== (t != null && t <= 0)) exact = false; });
ok(sm.rows.length > 0 && exact, 'snapshot "critical" = present exactly where TF ≤ threshold');
const sm5 = snapshotMatrix(revs, 'critical', 5);
ok(sm5.rows.length >= sm.rows.length, 'a higher threshold never marks fewer activities');

console.log('F14 update windows');
const W = await import('../src/analysis/forensics/windows.js');
const HS = await import('../src/analysis/forensics/halfStep.js');
const EOT = await import('../src/analysis/forensics/eot.js');
const TIA = await import('../src/analysis/forensics/tia.js');
const pb = prep(r1);
const lp = W.longestPath(pb);
ok(lp[lp.length - 1] === 'A1300' && lp[0] === 'A1010', 'longest path runs from the start to the finish activity');
const one = prep(rev('std', edit(base, q => q.activities.forEach(a => { a.cal = 'Std'; }))));
ok(W.longestPath(one).every(id => (tfWd(one, id) ?? 0) <= 0), 'on one calendar every longest-path activity has zero float');
ok(lp.slice(1).every((id, i) => pb.byId.get(id).preds.some(p => p.id === lp[i])), 'each step follows a real link');
// progressed update: A1010, A1020 complete as planned; A1030 started, behind; data date 3 d after A1020 finish
const c0 = pb.cpm, dd = c0.F.A1020 + 3;
const progOnly = edit(base, (q, A) => {
  q.dataDate = dd;
  Object.assign(A('A1010'), { status: 'Complete', actStart: c0.S.A1010, actFinish: c0.F.A1010 });
  Object.assign(A('A1020'), { status: 'Complete', actStart: c0.S.A1020, actFinish: c0.F.A1020 });
  Object.assign(A('A1030'), { status: 'Active', actStart: c0.S.A1030, remain: 5 });
});
const r2 = rev('rev 02', progOnly, { retainedLogic: true });
const wp = W.windowPaths(r1, r2);
ok(wp.before.length > 0 && wp.after.length > 0 && wp.mip === 'MIP 3.3', 'window shows the longest path before and after as activity lists');
ok(wp.before.filter(c => c.cls === 'done').map(c => c.id).join() === 'A1010,A1020', 'activities completed in the window are marked completed');
const reg = { milestones: [{ id: 'M060', name: 'Handover', act: 'A1300', contract: finishIso(pb, 'A1300'), claims: [] }] };
const er = W.floatErosion(r1, r2, reg);
ok(er.length === 1 && er[0].tfA === 0 && er[0].erosion === er[0].tfB, 'float erosion to the typed contract date');
{ // T-32-05: a milestone flagged in the Data tab joins the erosion table; one the register already names does not repeat
  const flagged = { ...r2, project: { ...r2.project, activities: r2.project.activities.map(a => a.id === 'A1300' ? { ...a, contract: true, contractDate: finishIso(pb, 'A1300') } : a) } };
  const e1 = W.floatErosion(r1, flagged, null), e2 = W.floatErosion(r1, flagged, reg);
  ok(e1.length === 1 && e1[0].act === 'A1300' && e1[0].tfB === er[0].tfB && e2.length === 1 && e2[0].id === 'M060', 'Data-tab contract milestone flag + date feed float erosion, register rows win (T-32-05)');
}
const ft = W.floatTrend([r1, r2], reg);
ok(ft.length === 1 && ft[0].points.map(p => p.label).join() === 'rev 01,rev 02' && ft[0].points[0].tf === er[0].tfA && ft[0].points[1].tf === er[0].tfB, 'per-milestone float trend: one point per version, matching the erosion table (T-32-03)');
const evs = [
  { id: 'EV-1', title: 'x', date: '2024-07-15', from: '2024-07-15', to: '2024-08-30', tag: 'employer', via: 'A1030' },
  { id: 'EV-2', title: 'y', date: '2024-07-20', from: '2024-07-20', to: '2024-08-10', tag: 'contractor', via: 'A1040' },
];
const cc = W.concurrency(r1, r2, evs);
ok(cc.flag && /flag · for review/.test(cc.wording) && /does not state responsibility/.test(cc.note), 'two parties on the path in one window: flag worded "for review", no responsibility');
ok(!W.concurrency(r1, r2, evs.slice(0, 1)).flag, 'one party alone raises no flag');
{ // T-32-04 · delay list of a window
  const we = W.windowEvents(r1, r2, [...evs, { id: 'EV-0', title: 'z', date: '2024-01-01', tag: 'neutral' }, { id: 'EV-3', title: 'n', date: '2024-07-16', tag: 'neutral', via: '' }]);
  ok(we.map(e => e.id).join() === 'EV-1,EV-3,EV-2', 'delay list: events dated inside the window, date order, any party (' + we.map(e => e.id).join() + ')');
  ok(we.find(e => e.id === 'EV-1').onPath && we.find(e => e.id === 'EV-2').onPath && !we.find(e => e.id === 'EV-3').onPath, 'events whose via activity is on the longest path are marked');
  ok(!W.concurrency(r1, r2, evs.map(e => (e.id === 'EV-2' ? { ...e, tag: 'employer' } : e))).flag, 'retagging the contractor event as employer clears the concurrent delay flag');
}

console.log('F15 half-step');
const h1 = HS.halfStep(r1, r2);
ok(h1.rows.every(x => x.revision === 0), 'progress-only update: revision effect 0 everywhere');
ok(h1.finish && h1.finish.progress === h1.finish.total, 'progress-only update: progress effect = total');
const revB = edit(progOnly, (q, A) => { A('A1250').dur = 9; A('A1290').preds.push({ id: 'A1270', type: 'FS', lag: 2 }); });
const r3 = rev('rev 03', revB, { progressOverride: true });
const h2 = HS.halfStep(r1, r3);
ok(h2.rows.length > 0 && h2.rows.every(x => x.progress + x.revision === x.total), 'progress + revision = total, to the day, at every milestone');
ok(h2.finish.revision > 0 && h2.finish.progress === h1.finish.progress, 'revisions land in the revision effect only');
ok(h2.mip === 'MIP 3.4' && /Responsibility not assigned/.test(h2.note) && h2.optionsChanged, 'MIP 3.4 label, responsibility note, option change reported');
ok(r1.project.activities.every(a => !a.status), 'A* never changes update A');

console.log('F16 time impact analysis');
const ev = { id: 'EV-04', title: 'Roof plant platform', date: '2024-07-16', tag: 'employer', fragnet: {
  acts: [{ id: 'F-01', name: 'Design', dur: 4 }, { id: 'F-02', name: 'Fabricate', dur: 6 }, { id: 'F-03', name: 'Install', dur: 3 }],
  links: [{ from: 'F-01', to: 'F-02' }, { from: 'F-02', to: 'F-03' }],
  ties: [{ from: 'A1120', to: 'F-03' }, { from: 'F-03', to: 'A1210' }], snet: { act: 'F-01', iso: '2024-07-16' } } };
const before = JSON.stringify(r1.project.activities);
const im = TIA.impact(r1, ev, ['A1300']);
ok(JSON.stringify(r1.project.activities) === before, 'inserting a fragnet never changes the source update');
ok(im.impacted.project.activities.length === r1.project.activities.length + 3 && im.impacted.tia, 'impacted copy holds the fragnet (a proposal)');
const hand2 = wdDiff(prep(r1), finishIso(prep(r1), 'A1300'), finishIso(im.impacted, 'A1300'));
ok(im.finish.days === hand2 && im.finish.days >= 0, 'days of impact at completion = impacted minus unimpacted finish (wd)');
const run = TIA.tiaRun([r1, r2], [ev, { ...ev, id: 'EV-05', date: '2024-08-15', fragnet: { ...ev.fragnet, snet: null } }], ['A1300']);
ok(run.mip === 'MIP 3.7' && run.rows.length === 2 && run.rows[1].sum === run.rows[0].finish.days + run.rows[1].finish.days, 'sequential run: each window into its own update, running sum');
const pack = TIA.tiaPackHtml(run, 'TIA');
ok(/<table>/.test(pack) && !/[$€£]|\bIDR\b|\bUSD\b|\brate\b/i.test(pack.replace(/<style>.*<\/style>/s, '')), 'TIA pack is printable HTML with no currency in the days table');

console.log('T-34-06 TIA store');
{
  const { createStore } = await import('../src/projects/store.js');
  const S = createStore({ E, fetchText: async () => '' });
  const pr = await S.createProject({ project: riverside(), cutoff_date: '2024-07-15' });
  const c1 = pr.cutoffs[0].id;
  const t = TIA.tiaStore('p' + pr.id, { store: S, cid: c1 });
  const ev2 = { ...ev, id: 'EV-05', date: '2024-08-15' };
  ok(t.saveEvents([ev, ev2]) && t.events().map(e => e.id).join() === ev.id + ',EV-05' && t.events()[0].fragnet.acts.length === ev.fragnet.acts.length, 'events with their fragnets saved as version records');
  ok(t.saveEvent({ ...ev2, title: 'Late access' }) && t.events().find(e => e.id === 'EV-05').title === 'Late access' && t.events().length === 2, 'saveEvent updates one event in place');
  ok(t.deleteEvent(ev.id) && t.events().map(e => e.id).join() === 'EV-05', 'deleteEvent removes one event');
  const a = t.saveAnalysis(run, { name: 'Two windows', mode: 'sequential', milestones: ['A1300'], at: '2024-09-01T10:00:00Z' });
  ok(a.id === 1 && a.events.join() === ev.id + ',EV-05' && a.rows.length === 3 && a.total === run.rows[1].sum && t.analyses().length === 1, 'analysis saved with events, rows and running total');
  const v2 = await S.saveVersion(c1, { cutoff_date: '2024-08-19' });
  const t2 = TIA.tiaStore('p' + pr.id, { store: S, cid: v2.id });
  ok(t2.events().map(e => e.id).join() === 'EV-05' && t2.analyses().length === 0, 'next version carries the events, not the analyses');
  ok(t.deleteAnalysis(1) && t.analyses().length === 0, 'deleteAnalysis');
  // T-34-04: the chosen milestones are part of the schema: stored on the version, carried, cleared
  ok(t.milestones() === null && t.saveMilestones(['A1300', 'A1300', '', 'M060']) && t.milestones().join() === 'A1300,M060', 'milestone choice saved once per id');
  const t3 = TIA.tiaStore('p' + pr.id, { store: S, cid: (await S.saveVersion(c1, { cutoff_date: '2024-08-26' })).id });
  ok(t3.milestones().join() === 'A1300,M060' && t2.milestones() === null, 'the next version carries the milestone choice; an older copy is left alone');
  ok(t.saveMilestones([]) && t.milestones() === null, 'an empty choice clears it (back to automatic)');
  // T-32-06: delay party tags: normalised on save, migrated from the old browser library into a version
  ok(t.saveEvent({ ...ev, id: 'EV-09', tag: 'owner?' }) && t.events().find(e => e.id === 'EV-09').tag === 'neutral' && TIA.PARTIES.join() === 'employer,contractor,neutral', 'party tag outside employer / contractor / neutral is stored as neutral');
  const m = new Map(); globalThis.localStorage = { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) };
  try {
    TIA.saveEvents('p-old', [{ ...ev, id: 'EV-01', tag: 'employer', via: 'A1300' }, { ...ev, id: 'EV-02', tag: undefined }]);
    const pr2 = await S.createProject({ project: riverside(), cutoff_date: '2024-07-15' });
    const tm = TIA.tiaStore('p-old', { store: S, cid: pr2.cutoffs[0].id });
    const got = tm.events();
    ok(got.length === 2 && got[0].tag === 'employer' && got[0].via === 'A1300' && got[1].tag === 'neutral', 'existing project: old library events migrate with their party tags');
    ok(S.loadRecords(pr2.cutoffs[0].id, 'tia-event').length === 2, 'migrated events are now records of the version');
  } finally { delete globalThis.localStorage; }
  const loose = TIA.tiaStore('no-store');
  ok(loose.events().length === 0 && loose.saveAnalysis(run).id === 1 && loose.analyses().length === 1, 'without a store version: library fallback, analyses kept in memory');
}

console.log('F18 EoT register');
const ms = { id: 'M060', name: 'Handover', contract: '2024-11-29', claims: [
  { ev: 'EV-01', claimed: 2, awarded: 2, notice: 'N-002' }, { ev: 'EV-02', claimed: 2, awarded: 2, notice: 'N-004' },
  { ev: 'EV-03', claimed: 1, awarded: 1, notice: 'N-007', noticeDays: 41, limitDays: 28 }, { ev: 'EV-04', claimed: 4, awarded: null, notice: 'N-009' }] };
ok(EOT.ldDate(ms).iso === '2024-12-05' && EOT.ldDate(ms).awarded === 4, 'LD date = contract 29/11 + 4 wd = 05/12 (time-barred and pending excluded)');
ok(EOT.ldDate({ ...ms, claims: ms.claims.map(c => c.ev === 'EV-04' ? { ...c, status: 'time-barred', awarded: 3 } : c) }).iso === '2024-12-05', 'marking a claim time-barred leaves the LD date unchanged');
ok(EOT.ldDate({ ...ms, claims: [{ ev: 'x', awarded: 5, status: 'non-compliant' }] }).iso === '2024-11-29', 'non-compliant claims excluded');
{
  const reg = { milestones: [{ ...ms, act: 'A1300' }, { id: 'M040', name: 'Structure', act: 'A1100', contract: '2024-10-25', claims: [] }] };
  const before = JSON.stringify(reg);
  const c = EOT.contractSelector(reg, 'A1300');
  ok(c.milestone.id === ms.id && c.ldDate === '2024-12-05' && c.cpliDate === '2024-11-29' && c.deadline === '2024-12-05', 'selector: LD date, CPLI contract date and time–cost deadline from the finish milestone');
  ok(EOT.contractSelector({ ...reg, governing: 'M040' }, 'A1300').cpliDate === '2024-10-25', 'selector: the governing milestone wins over the finish link');
  const none = EOT.contractSelector(null, 'A1300');
  ok(none.milestone === null && none.ldDate === null && none.cpliDate === null && none.all.length === 0, 'selector: no register → nulls, nothing guessed');
  let threw = false; try { c.milestone.contract = '2030-01-01'; } catch { threw = true; }
  ok(Object.isFrozen(c) && Object.isFrozen(c.milestone) && JSON.stringify(reg) === before && (threw || c.milestone.contract === '2024-11-29'), 'selector is read-only: frozen copies, register unchanged');
}
ok(EOT.addWd('2024-10-25', 3) === '2024-10-30', 'M040 25/10 + 3 wd = 30/10');

console.log('F17 trend');
const TR = await import('../src/analysis/forensics/trend.js');
const ts = TR.trendSeries([r1, r2, r3]);
ok(ts.points.length === 3 && ts.basis === 'activity-count basis', 'one point per revision, activity-count basis without cost');
ok(ts.points.every(p => p.bei == null || Math.abs(p.bei - p.actual / p.planned) < 1e-9), 'BEI = actual ÷ planned');
{ const Ps = [r1, r2, r3].map(prep); const cp = (i, id) => { const t = tfWd(Ps[i], id); return t != null && t <= 0; };
  ok(ts.points[0].entered.length === 0 && ts.points.slice(1).every((q, i) => (q.entered.length + q.left.length === 0) === (q.volatility === 0) && q.entered.every(x => cp(i + 1, x.id) && !cp(i, x.id)) && q.left.every(x => !cp(i + 1, x.id))), 'critical path change list: entered are critical now and not before, left are not critical now, empty exactly when volatility is 0 (' + ts.points.map(q => q.entered.length + '/' + q.left.length).join(' ') + ')'); }
ok(ts.points.every(p => p.spit == null || Math.abs(p.spit - p.es / p.at) < 1e-9) && ts.points[1].spit > 0, 'SPI(t) = ES ÷ AT');
ok(ts.points[0].volatility == null && ts.points.slice(1).every(p => p.volatility >= 0 && p.volatility <= 1), 'volatility is a share, blank on the baseline');
ok(ts.points[0].dFinish === 0 && ts.points[2].dFinish === h2.finish.total, 'finish Δ vs baseline matches the half-step total');
ok(!ts.contractFromRegister && TR.trendSeries([r1], '2024-12-31').contractFromRegister, 'contract date from register when given, else baseline finish');

console.log('T-35-07 trend snapshot per version');
{
  const { createStore } = await import('../src/projects/store.js');
  const S = createStore({ E, fetchText: async () => '' });
  const pr = await S.createProject({ project: riverside(), cutoff_date: '2024-07-15' });
  const c1 = pr.cutoffs[0].id;
  const sn = TR.trendSnapshot(r2), p2 = ts.points[1];
  ok(sn.v === 1 && sn.id === 1 && sn.label === r2.label && sn.dataDate === p2.dd && sn.finish === p2.finish && sn.complete === p2.actual && sn.total === p2.total && sn.critical.length === p2.critical && sn.cost === null,
    'snapshot shape: label, data date, finish, complete / total and critical ids match the trend point; no cost loading → cost null');
  const st = TR.versionSnapshot(S, c1, r2);
  ok(JSON.stringify(S.loadRecords(c1, TR.SNAPSHOT_KIND)) === JSON.stringify([st]) && JSON.stringify(st) === JSON.stringify(sn), 'first read stores the snapshot as a record of the version');
  ok(TR.versionSnapshot(S, c1, r3).finish === sn.finish, 'later reads come from the store, not from re-solving');
  ok(TR.versionSnapshot(S, c1, r3, { fresh: true }).label === r3.label && S.loadRecords(c1, TR.SNAPSHOT_KIND).length === 1, 'fresh rebuilds the open version in place (one record per version)');
  const v2 = await S.saveVersion(c1, { cutoff_date: '2024-08-19' });
  ok(S.loadRecords(v2.id, TR.SNAPSHOT_KIND).length === 0, 'a new version starts without a snapshot (not carried)');
  const costed = { ...r2, project: { ...r2.project, activities: r2.project.activities.map((a, i) => (i === 1 ? { ...a, cost: 12.5 } : a)) } };
  ok(TR.trendSnapshot(costed).cost === 12.5, 'cost-loaded activities → cost is their sum');
}

console.log('US-ES01 earned schedule: cost basis, WBS phases, one cumulative plan');
{
  // Mon 15/07/2024 = day 0, Mon–Fri. X (5 d, USD 1 m) and Y (10 d, USD 3 m) start together, Z (5 d, USD 2 m) follows both.
  // Baseline finishes (end of day offset): X 5, Y 12 (10 wd over a weekend), Z 19 → cumulative cost 1 m @5, 4 m @12, 6 m @19.
  const cal = E.makeCalendar('Std', 'Std', [1, 1, 1, 1, 1, 0, 0], 0, 200);
  const mk = (label, dataDate, acts) => rev(label, { key: 'es', name: 'es', unit: 'd', horizon: 200, defaultCal: 'Std', calendars: { Std: cal }, resources: [], dataDate, currency: 'USD',
    activities: acts.map(a => ({ name: a.id, preds: (a.after || []).map(x => ({ id: x, type: 'FS', lag: 0 })), req: {}, cal: 'Std', ...a })) }, { retainedLogic: true });
  const act = (id, dur, cost, wbs, after, x) => ({ id, dur, cost, wbs, after, ...x });
  const plan = [act('X', 5, 1e6, 'Ph1 / civil'), act('Y', 10, 3e6, 'Ph2 / steel'), act('Z', 5, 2e6, 'Ph1 / civil', ['X', 'Y'])];
  const b0 = mk('base', 0, plan);
  // data date Mon 29/07 (day 14): Y complete, X still running with 2 wd left (out of baseline order), Z not started
  const r2 = mk('upd', 14, [act('X', 5, 1e6, 'Ph1 / civil', [], { status: 'Active', actStart: 0, remain: 2 }), act('Y', 10, 3e6, 'Ph2 / steel', [], { status: 'Complete', actStart: 0, actFinish: 12 }), act('Z', 5, 2e6, 'Ph1 / civil', ['X', 'Y'])]);
  const cc = TR.cumulativePlan(b0, 'count'), cm = TR.cumulativePlan(b0, 'cost');
  ok(cc.curve.map(x => x.t).join() === '5,12,19' && cc.curve.map(x => x.n).join() === '1,2,3' && cc.curve.map(x => x.w).join() === '1,2,3' && cc.total === 3 && cc.hasCost && cc.totalCost === 6e6, 'cumulativePlan(count): baseline finishes 5, 12, 19, cumulative count 1, 2, 3, total cost 6 m');
  ok(cm.curve.map(x => x.w).join() === '1000000,4000000,6000000' && cm.curve.map(x => x.t).join() === '5,12,19' && cm.basis === 'cost', 'cumulativePlan(cost): the same finishes weighted by cost, 1 m, 4 m, 6 m');
  ok(TR.cumulativePlan(b0.project, 'cost').curve.map(x => x.t + ':' + x.c).join() === cm.curve.map(x => x.t + ':' + x.c).join(), 'one function for revision or bare project: same curve');
  ok(TR.earnedScheduleAt(cm, 0) === 0 && TR.earnedScheduleAt(cm, 1e6) === 5 && TR.earnedScheduleAt(cm, 4e6) === 12 && Math.abs(TR.earnedScheduleAt(cm, 2.5e6) - 8.5) < 1e-9 && TR.earnedScheduleAt(cm, 9e9) === 19, 'ES on the cost curve: linear between finishes (2.5 m → 5 + 1.5/3 × 7 = 8.5), capped at the last finish');
  ok(TR.earnedScheduleAt(cc, 1) === 5 && TR.earnedScheduleAt(cc, 2) === 12, 'ES on the count curve: the finish of the n-th activity');
  const t = TR.trendSeries([b0, r2]), p = t.points[1];
  ok(t.hasCost && t.totalCost === 6e6 && t.currency === 'USD' && t.phaseNames.join() === 'Ph1,Ph2', 'result: cost loaded (6 m USD), phases Ph1 and Ph2');
  ok(p.es === 5 && Math.abs(p.spit - 5 / 14) < 1e-12, 'count basis: 1 activity complete → ES 5, SPI(t) = 5 ÷ 14');
  ok(Math.abs(p.esCost - (5 + (2 / 3) * 7)) < 1e-9 && Math.abs(p.spitCost - (5 + (2 / 3) * 7) / 14) < 1e-9, 'cost basis: earned cost 3 m → ES 5 + 2/3 × 7 = 9.667, SPI(t) cost = 9.667 ÷ 14 (differs from the count basis)');
  const ph = Object.fromEntries(p.phases.map(x => [x.phase, x]));
  ok(ph.Ph1.actual === 0 && ph.Ph1.es === 0 && ph.Ph1.spit === 0 && ph.Ph2.actual === 1 && ph.Ph2.es === 12 && Math.abs(ph.Ph2.spit - 12 / 14) < 1e-12 && Math.abs(ph.Ph2.spitCost - 12 / 14) < 1e-12, 'by WBS phase: Ph1 earned nothing (ES 0); Ph2 is complete against its own curve: ES 12, SPI(t) 12 ÷ 14 on both bases');
  ok(ph.Ph1.total === 2 && ph.Ph1.planned === 1 && ph.Ph2.planned === 1, 'phase plan: Ph1 holds X and Z (X planned by day 14), Ph2 holds Y');
  const lg = TR.sCurveLegend(t);
  ok(TR.usdM(6e6) === '6.00 USD m' && lg.unit === 'USD m' && lg.total === '6.00 USD m' && lg.items.every(i => /\(USD m\)/.test(i.label)), 'S-curve legend and total in USD m');
  const md = TR.trendMd(t);
  ok(/MIP 3\.3/.test(md) && md.includes(TR.SPIT_TREND) && md.includes('Monthly PMR') && /## Cost basis \(USD m\)/.test(md) && /## By WBS phase/.test(md), 'trend Markdown: MIP label, which SPI(t) it shows, cost-basis and by-phase tables');
  ok(TR.SPIT_TREND.includes('ES ÷ AT') && TR.SPIT_PMR.includes('Σ baseline duration') && TR.SPIT_TREND !== TR.SPIT_PMR, 'the two SPI(t) definitions are labelled apart (Trend ES ÷ AT, Monthly PMR Σ BL ÷ Σ (AD + RD))');
  const nocost = TR.trendSeries([mk('b', 0, plan.map(a => ({ ...a, cost: 0 }))), r2]);
  ok(!nocost.hasCost && nocost.points[1].esCost === null && nocost.points[1].spitCost === null && nocost.points[1].phases.every(x => x.spitCost === null), 'no cost loaded: no cost basis (null, never a guess)');
}

console.log('US-MS01 spread days per revision');
{
  const { ganttToProject } = await import('../src/io/xlsxGantt.js');
  const SP = await import('../src/analysis/forensics/spread.js');
  const { createStore } = await import('../src/projects/store.js');
  const gantt = (rows) => ({ sheetName: 'REV00', rows, warnings: [], meta: {} });
  const sp = (label, start, end, c0) => ({ label, start, end, days: Math.round((Date.parse(end) - Date.parse(start)) / 864e5) + 1, col: c0, colEnd: c0 + 1, colorRgb: 'FF0000' });
  const v = (label, spans, totalDays) => ({ kind: 'vessel', row: 8, label, spans, markers: [], totalDays });
  const g0 = gantt([v('PLB', [sp('Lay A', '2024-07-15', '2024-07-19', 1), sp('Lay B', '2024-07-22', '2024-07-23', 8)], 7), v('DSV', [sp('Dive', '2024-07-17', '2024-07-18', 3), sp('Dive overlap', '2024-07-18', '2024-07-19', 4)], null)]);
  const imp = ganttToProject(g0);
  const vs = SP.spreadFromImport(imp.project, imp.meta);
  ok(vs.length === 2 && vs[0].vessel === 'PLB' && vs[0].activeDays === 7 && vs[0].counterDays === 7 && vs[0].first === '2024-07-15' && vs[0].last === '2024-07-23', 'vessel PLB: 5 + 2 active days over two spans, sheet counter 7');
  ok(vs[1].vessel === 'DSV' && vs[1].activeDays === 3 && vs[1].counterDays === null && vs[1].spans === 2, 'overlapping spans of one vessel count each calendar day once (17–19/07 = 3 days)');
  ok(SP.spreadFromImport({ resources: [], activities: [] }, {}).length === 0, 'an import without vessel rows has no spread');
  const S = createStore({ E, fetchText: async () => '' });
  const pr = await S.createProject({ project: riverside(), cutoff_date: '2024-07-15' });
  const c1 = pr.cutoffs[0].id;
  const rec = SP.recordSpreadDays(S, c1, imp.project, imp.meta, 'REV00');
  ok(rec && rec.v === 1 && rec.totalVesselDays === 10 && S.loadRecords(c1, SP.SPREAD_KIND).length === 1, 'import stores one spread-days record on the version: total 7 + 3 = 10 vessel-days');
  const v2 = await S.saveVersion(c1, { cutoff_date: '2024-08-19' });
  ok(S.loadRecords(v2.id, SP.SPREAD_KIND).length === 0 && SP.recordSpreadDays(S, v2.id, { resources: [], activities: [] }, {}, 'x') === null, 'a new version starts without a spread record (each version keeps its own import); a non-offshore import stores nothing');
  const imp2 = ganttToProject(gantt([v('PLB', [sp('Lay A', '2024-07-15', '2024-07-19', 1), sp('Lay B', '2024-07-22', '2024-07-26', 8)], 10), v('Crane', [sp('Lift', '2024-07-22', '2024-07-22', 8)], 1)]));
  SP.recordSpreadDays(S, v2.id, imp2.project, imp2.meta, 'REV01');
  const by = SP.spreadDaysByRevision(S, pr.cutoffs.concat((await S.projects()).find(x => x.id === pr.id).cutoffs).filter((x, i, a) => a.findIndex(y => y.id === x.id) === i));
  ok(by.revisions.length === 2 && by.revisions[0].totalVesselDays === 10 && by.revisions[1].totalVesselDays === 11, 'spreadDaysByRevision: total vessel-days per revision, oldest first (10 → 11)');
  ok(by.matrix.vessels.join() === 'PLB,DSV,Crane' && by.matrix.rows[0].days.join() === '7,10' && by.matrix.rows[1].days.join() === '3,0' && by.matrix.rows[2].days.join() === '0,1', 'vessel × revision matrix: PLB 7 → 10, DSV 3 → 0 (left the spread), Crane 0 → 1');
  ok(SP.spreadDaysByRevision(S, [c1, 999999]).matrix.rows[0].days.join() === '7,' , 'a version with no record reads as no data (null), not zero');
}

console.log('F43 monthly metrics');
const MO = await import('../src/analysis/forensics/monthly.js');
const { startIso: sIso, addDaysIso } = await import('../src/analysis/forensics/rev.js');
// updates that progress exactly as the plan says, at day D
const asPlanned = (D, label, options) => rev(label, edit(base, (q, A) => {
  q.dataDate = D;
  for (const a of q.activities) {
    const S = c0.S[a.id], F = c0.F[a.id];
    if (F <= D) Object.assign(a, { status: 'Complete', actStart: S, actFinish: F });
    else if (S < D) Object.assign(a, { status: 'Active', actStart: S, remain: Math.max(1, a.dur - wdDiff(pb, sIso(pb, a.id), addDaysIso('2024-07-15', D), a.cal)) });
  }
}), options || { retainedLogic: true });
const chain = [asPlanned(16, 'm1'), asPlanned(30, 'm2'), asPlanned(47, 'm3'), asPlanned(77, 'm4', { progressOverride: true })];
const mlog = MO.controlLog(chain), per = MO.periodsOf(mlog);
ok(per.map(p => p.label).join() === 'Jul 2024,Aug 2024,Sep 2024' && per[1].idx === 2, 'month-end revision per month (Aug → the 31/08 update, not 14/08)');
{ // hand-checked SPI(t): Mon 15/07/2024 is day 0 on a 5-day calendar; the update is at day 14 (Mon 29/07)
  const cal = E.makeCalendar('Std', 'Std', [1, 1, 1, 1, 1, 0, 0], 0, 60);
  const mk = (dataDate, acts) => rev('r' + dataDate, { key: 's', name: 's', unit: 'd', horizon: 60, defaultCal: 'Std', calendars: { Std: cal }, resources: [], dataDate, activities: acts.map(a => ({ name: a.id, preds: [], req: {}, ...a })) });
  const bl = mk(0, [{ id: 'A', dur: 4 }, { id: 'B', dur: 6 }, { id: 'C', dur: 5 }, { id: 'M', dur: 0 }, { id: 'L', dur: 3, kind: 'LOE' }]);
  // A complete days 0-7 (6 wd: Mon-Fri + Mon 22/07), B active since day 7 (5 wd to the data date) with 3 wd left, C not started
  const cur = mk(14, [{ id: 'A', dur: 4, status: 'Complete', actStart: 0, actFinish: 8 }, { id: 'B', dur: 6, status: 'Active', actStart: 7, remain: 3 }, { id: 'C', dur: 5 }, { id: 'M', dur: 0, status: 'Complete', actStart: 3, actFinish: 3 }, { id: 'L', dur: 3, kind: 'LOE', status: 'Active', actStart: 0, remain: 2 }]);
  const m = MO.periodMetrics(cur, bl), sp = m.metrics.find(x => x.key === 'spit');
  ok(m.spit.bl === 10 && m.spit.cur === 14 && Math.abs(sp.v - 10 / 14) < 1e-12 && sp.ids.join() === 'A,B', 'SPI(t): Σ BL 4 + 6 over Σ (6 + 5 + 3) = 0.714; not-started, milestone and LOE work stay out');
  const noBl = MO.periodMetrics(cur, mk(0, [{ id: 'A', dur: 0 }, { id: 'B', dur: 6 }, { id: 'C', dur: 5 }]));
  ok(noBl.spit.bl === 6 && noBl.metrics.find(x => x.key === 'spit').ids.join() === 'B', 'an activity whose baseline duration is 0 (or is not in the baseline) is left out');
}
ok(mlog[0].same === null && mlog[1].same === true && mlog[3].same === false, 'control log flags a period whose scheduling options differ');
const mrun = MO.runPeriod(chain, 2);
ok(mrun.base.label === 'm3' && mrun.cur.label === 'm4' && mrun.last && mrun.last.cur === 'm3' && mrun.last.base === 'm1', 'baseline = previous month-end revision; last period measured the same way');
ok(MO.runPeriod(chain, 2, 1).base.label === 'm2', 'baseline override');
const P3 = prep(chain[2]), P4 = prep(chain[3]), mfrom = '2024-08-31', mto = '2024-09-30';
const planS = P3.project.activities.filter(a => { const x = sIso(P3, a.id); return x >= mfrom && x <= mto; }).map(a => a.id);
const M = Object.fromEntries(mrun.this.metrics.map(m => [m.key, m]));
ok(mrun.this.metrics.filter(m => m.tier === 'primary').map(m => m.key).join() === MO.PRIMARY_KEYS.join() && MO.PRIMARY_KEYS.length === 18 && M.ps.v === planS.length && M.ps.v > 0, `planned starts = baseline starts in the inclusive period (${planS.length})`);
const tfs = P4.project.activities.filter(a => a.status !== 'Complete').map(a => Math.round(tfWd(P4, a.id) ?? 0));
ok(M.near.v === tfs.filter(x => x <= 30).length && M.neg.v === tfs.filter(x => x < 0).length, 'near-critical = rounded TF ≤ 30 d on own calendar, incomplete work only');
ok(Math.abs(M.spit.v - mrun.this.spit.bl / mrun.this.spit.cur) < 1e-9 && M.spit.v > 0.8 && M.spit.v <= 1.25, 'SPI(t) = Σ baseline duration ÷ Σ (actual + remaining)');
ok(M.cps.ids.every(id => planS.includes(id)) && M.fin.kind === 'date', 'critical planned starts ⊂ planned starts; finish forecast listed');
ok(MO.workbookSheets(mrun).map(s => s.name).join() === 'Control_Log,Ribbon_Input,Fuse_Tables,Dashboard', 'workbook sheets Control_Log, Ribbon_Input, Fuse_Tables, Dashboard');
{ // T-38-02: the Dashboard sheet holds the nine chart series, one row per period (at most 12)
  const dash = MO.workbookSheets(mrun)[3].rows, keys = MO.DASHBOARD_CHARTS.map(c => c[0]);
  ok(MO.DASHBOARD_CHARTS.length === 9 && keys.every(k => M[k]) && dash[0].length === 11 && dash.length - 1 === Math.min(12, mrun.trends.length), 'Dashboard sheet: 9 chart series (all ribbon metrics) × ' + (dash.length - 1) + ' periods');
  const lastRow = dash[dash.length - 1], cur = mrun.trends[mrun.trends.length - 1];
  ok(lastRow[2] === cur.vals.spit && lastRow[3] === cur.vals.neg && lastRow[10] === cur.vals.pf, 'Dashboard rows carry the same values the nine mini charts draw');
  const many = { ...mrun, trends: Array.from({ length: 15 }, (_, i) => ({ label: 'P' + i, rev: 'r' + i, vals: { spit: i } })) };
  ok(MO.workbookSheets(many)[3].rows.length === 13 && MO.workbookSheets(many)[3].rows[1][0] === 'P3', 'only the most recent 12 periods');
}
{ // T-38-07 / T-38-10: SchedMate's default monthly template fills four sheets and nine native Dashboard charts
  const { writeXlsx } = await import('../src/analysis/forensics/xlsx.js');
  const { unzipSync, strFromU8 } = await import('fflate');
  const sheets = MO.fillMonthlyTemplate(MO.MONTHLY_TEMPLATE, mrun), n = sheets[3].rows.length;
  ok(sheets.map(s => s.name).join() === 'Control_Log,Ribbon_Input,Fuse_Tables,Dashboard' && sheets[1].rows.length === 1 + mrun.this.metrics.length && sheets[1].rows.filter(r => r[4] === 'primary').length === 18, 'template filler: Control log, Ribbon input (18 primary + secondary + context rows), Fuse_Tables, Dashboard');
  const zip = unzipSync(writeXlsx(sheets)), charts = Object.keys(zip).filter(k => /^xl\/charts\/chart\d+\.xml$/.test(k)).sort();
  ok(charts.length === 9, 'workbook holds nine chart parts (' + charts.length + ')');
  const ct = strFromU8(zip['[Content_Types].xml']), sh4 = strFromU8(zip['xl/worksheets/sheet4.xml']);
  ok(charts.every(k => ct.includes('/' + k)) && ct.includes('/xl/drawings/drawing4.xml') && sh4.includes('<drawing r:id="rId1"/>') && zip['xl/worksheets/_rels/sheet4.xml.rels'], 'charts are registered and drawn on the Dashboard sheet');
  const c1 = strFromU8(zip['xl/charts/chart1.xml']), c2 = strFromU8(zip['xl/charts/chart2.xml']);
  ok(c1.includes('<c:lineChart>') && c1.includes(`Dashboard!$C$2:$C$${n}`) && c1.includes(`Dashboard!$A$2:$A$${n}`) && c2.includes('<c:barChart>') && c2.includes(`Dashboard!$D$2:$D$${n}`), 'SPI(t) line reads column C, negative float bars read column D, over the period rows');
  const anchors = strFromU8(zip['xl/drawings/drawing4.xml']).match(/<xdr:from><xdr:col>\d+<\/xdr:col><xdr:colOff>0<\/xdr:colOff><xdr:row>(\d+)/g) || [];
  ok(anchors.length === 9 && anchors.every(a => +a.match(/row>(\d+)$/)[1] >= n), 'the nine charts sit below the 12-period table');
  let err = null; try { MO.fillMonthlyTemplate(null, mrun); } catch (e) { err = e; }
  ok(err && err.code === 'template-missing' && err.missing.length === 4, 'no template: export stops with template-missing (all four sheets named)');
  err = null; try { MO.fillMonthlyTemplate({ ...MO.MONTHLY_TEMPLATE, sheets: ['Control_Log', 'Fuse_Tables'] }, mrun); } catch (e) { err = e; }
  ok(err && err.code === 'template-missing' && err.missing.join() === 'Ribbon_Input,Dashboard', 'template missing two sheets: the error names Ribbon_Input and Dashboard');
}
{ // T-38-08 · pinned sample period. There is no reference-tool data for this project (owner decision 30 Sep 2026),
  // so this pins a period SchedMate computed and that was checked by hand: Sep 2024 (m4 against m3, 31 Aug → 30 Sep)
  // of the as-planned chain. Hand check: 19 incomplete non-LOE activities; 15 with TF ≤ 30 d → 15/19 = 78.9 %;
  // none negative; 1 with TF > 44 wd → 1/19; progress follows the plan, so Σ baseline = Σ actual+remaining = 26 wd
  // and SPI(t) = 1.00, every planned start / finish happened, and the finish (2024-12-17, the last day of the work M060 closes;
  // WF-T21: it read 2024-12-18, M060's exclusive index, a day after the status bar) did not move.
  // Fuse rules (PRD US-PMR01): completed work has a blank TF that counts as 0, so every planned start / finish that already
  // happened is critical: cps = ps = 3 and cpf = pf = 2 (the earlier build left completed work out and read 1 and 0).
  const PIN = { ps: 3, pss: 3, psn: 0, pf: 2, pff: 2, pfn: 0, spit: 1, avgf: 256 / 19, cps: 3, cpss: 3, cpsn: 0, cpf: 2, cpff: 2, cpfn: 0, avgn: 6, near: 15, neg: 0, score: 73.21428571428571,
    pnear: 15 / 19, pneg: 0, crit: 11, fin: '2024-12-17', hf: 1 / 19, hard: 0 };
  const got = Object.fromEntries(mrun.this.metrics.map(m => [m.key, m.v]));
  const off = Object.keys(PIN).filter(k => typeof PIN[k] === 'number' ? Math.abs(got[k] - PIN[k]) > 1e-9 : got[k] !== PIN[k]);
  ok(mrun.this.from === '2024-08-31' && mrun.this.to === '2024-09-30' && Object.keys(PIN).length === mrun.this.metrics.length && !off.length, 'pinned sample period Sep 2024: all 18 primary + 2 secondary + 4 context metrics match the hand-checked values' + (off.length ? ' (off: ' + off.map(k => k + '=' + got[k]).join(', ') + ')' : ''));
  const under = P4.project.activities.filter(a => (a.status === 'Active' || a.status === 'Complete') && a.dur > 0 && a.kind !== 'LOE');
  ok(M.fin.dv === 0 && under.length === 11 && mrun.this.spit.bl === 78 && mrun.this.spit.cur === 78 && under.reduce((n, a) => n + P3.byId.get(a.id).dur, 0) === 78, 'pinned: SPI(t) over the 11 activities under way with a duration = 78 / 78 wd, finish movement 0 wd');
}

{ // US-PMR01 · synthetic month-end pair that exercises each Fuse rule. Mon 15/07/2024 = day 0 on a Mon–Fri calendar;
  // baseline update at day 0, current update at day 28 (Mon 12/08/2024), window 15/07 → 12/08 inclusive at both ends.
  const cal = E.makeCalendar('Std', 'Std', [1, 1, 1, 1, 1, 0, 0], 0, 300);
  const pr = (id, type) => (type ? { p6: { type } } : {});
  const mk = (label, dataDate, acts) => rev(label, { key: 's', name: 's', unit: 'd', horizon: 300, defaultCal: 'Std', calendars: { Std: cal }, resources: [], dataDate,
    activities: acts.map(a => ({ name: a.id, preds: (a.after || []).map(x => ({ id: x, type: 'FS', lag: 0 })), req: {}, ...a, ...pr(a.id, a.type) })) });
  const A = (id, dur, after, x) => ({ id, dur, after, ...x });
  const baseS = mk('Jul-end', 0, [A('A', 5), A('B', 5, ['A']), A('C', 10, ['B']), A('D', 5, ['C']), A('E', 60, ['D']), A('F', 3, ['A']), A('X', 3, ['A']),
    A('MS', 0, [], { type: 'TT_Mile' }), A('MF', 0, ['B'], { type: 'TT_FinMile' }), A('L', 5, [], { kind: 'LOE' })]);
  const curS = mk('Aug-end', 28, [A('A', 5, [], { status: 'Complete', actStart: 0, actFinish: 5 }), A('B', 5, ['A'], { status: 'Complete', actStart: 7, actFinish: 12 }),
    A('C', 10, ['B'], { status: 'Active', actStart: 15, remain: 4 }), A('D', 5, ['C']), A('E', 60, ['D']), A('F', 3, ['A']),
    A('MS', 0, [], { type: 'TT_Mile', status: 'Complete', actStart: 0, actFinish: 0 }), A('MF', 0, ['B'], { type: 'TT_FinMile' }), A('L', 5, [], { kind: 'LOE', status: 'Active', actStart: 0, remain: 2 }), A('N', 4)]);
  const sm = MO.periodMetrics(curS, baseS), g = (k) => sm.metrics.find(m => m.key === k), ids = (k) => g(k).ids.slice().sort().join();
  ok(sm.from === '2024-07-15' && sm.to === '2024-08-12', 'window = baseline data date → current data date, both ends inclusive');
  ok(ids('ps') === 'A,B,C,D,F,MS', 'planned starts: window ends inclusive (D starts on the data date 12/08), E starts after it, the finish milestone MF is left out, the start milestone MS counts; X (gone from the current file), N (new) and the LOE are not in the population');
  ok(ids('pss') === 'A,B,C,MS' && ids('psn') === 'D,F', 'planned starts split by actual start present in the current file: 4 started (A, B, C, MS), 2 not (D, F)');
  ok(ids('pf') === 'A,B,C,F,MF', 'planned finishes: the start milestone MS is left out, the finish milestone MF counts, D finishes after the window');
  ok(ids('pff') === 'A,B' && ids('pfn') === 'C,F,MF', 'planned finishes split by complete in the current file: 2 finished, 3 not');
  ok(ids('cps') === 'A,B,C,D,MS' && ids('cpss') === 'A,B,C,MS' && ids('cpsn') === 'D', 'critical planned starts: completed work has a blank TF read as 0 so counts critical (A, B, MS); F has TF 66 wd > 30 and is out');
  ok(ids('cpf') === 'A,B,C' && ids('cpff') === 'A,B' && ids('cpfn') === 'C', 'critical planned finishes: A and B complete (blank TF = 0), C TF 0; F (66 wd) and the finish milestone MF (69 wd) are not critical');
  ok(ids('near') === 'C,D,E' && g('near').v === 3 && g('avgn').v === 0 && g('neg').v === 0, 'near-critical = rounded TF ≤ 30 d over incomplete non-LOE work (C, D, E); completed work and the LOE stay out of the float metrics');
  ok(Math.abs(g('avgf').v - 200 / 6) < 1e-9 && Math.abs(g('pnear').v - 3 / 6) < 1e-12, 'average float over the 6 incomplete activities = (0+0+0+66+69+65)/6; % near-critical = 3 of 6');
  ok(sm.spit.bl === 20 && sm.spit.cur === 23 && Math.abs(g('spit').v - 20 / 23) < 1e-12, 'SPI(t) (PMR) = Σ baseline 5+5+10 over Σ actual+remaining 5+5+(9+4) = 20 / 23');
  ok(g('spit').def === MO.SPIT_PMR && /Monthly PMR/.test(MO.SPIT_PMR) && MO.workbookSheets({ ...mrun, this: sm, last: null })[1].rows.every((r, i) => i === 0 || r[6] === 'MIP 3.3'), 'the monthly SPI(t) names its definition; every Ribbon_Input row carries the method tag MIP 3.3');
  ok(sm.metrics.filter(m => m.tier === 'primary').map(m => m.key).join() === MO.PRIMARY_KEYS.join() && sm.mip === 'MIP 3.3', 'the 18 primary metrics come first in the PRD order; the output is labelled MIP 3.3');
  // a baseline-started activity takes its actual start as the planned start; a negative-float activity is counted
  const baseH = mk('Jul-end', 14, [A('H', 12, [], { status: 'Active', actStart: 7, remain: 6 }), A('J', 4, ['H'])]); // H started 22/07, before a 29/07 window
  const curH = mk('Aug-end', 28, [A('H', 12, [], { status: 'Active', actStart: 7, remain: 3 }), A('J', 4, ['H'], { cstr: { type: 'FNLT', day: 33 } })]);
  const mh = MO.periodMetrics(curH, baseH), gh = (k) => mh.metrics.find(m => m.key === k);
  ok(gh('ps').ids.join() === 'J' && gh('pf').ids.join() === 'H,J', 'planned start uses the baseline ACTUAL start: H started 22/07, before the window, so it is not a planned start (J is); both finish in the window');
  ok(gh('neg').ids.join() === 'H,J' && gh('neg').v === 2 && gh('avgn').v === -2 && gh('pneg').v === 1, 'a finish-no-later-than constraint (day 33) gives J and its driver H −2 wd of float: both counted negative, average −2, 2 of 2 open');
}

console.log('US-PMR01 control log baseline status');
{
  const P = [{ ym: '2024-07', dd: '2024-07-31' }, { ym: '2024-08', dd: '2024-08-30' }];
  const st = MO.baselineStatus;
  ok(st('2024-07-31', '2024-08', P) === 'Confirmed', 'baseline data date = previous month-end update data date → Confirmed');
  ok(st('2024-07-26', '2024-08', P) === 'Probable' && st('2024-08-03', '2024-08', P) === 'Unknown', 'within 7 days of the previous month last day → Probable; a baseline inside the current month → Unknown');
  ok(st('2024-07-15', '2024-08', P) === 'Unknown' && st(null, '2024-08', P) === 'Unknown', 'a mid-month baseline far from month-end, or no baseline → Unknown');
  ok(st('2024-06-20', '2024-08', [{ ym: '2024-06', dd: '2024-06-20' }]) === 'Probable' && st('2024-06-05', '2024-08', [{ ym: '2024-06', dd: '2024-06-20' }]) === 'Unknown', 'previous calendar month has no update: the latest earlier measured update is Probable, any other is Unknown');
  ok(mlog[0].blStatus === 'Unknown' && mlog[0].blDd === null && mlog[1].blRev === 'm1' && mlog[1].blDd === '2024-07-31' && mlog[1].blStatus === 'Confirmed' && mlog[3].blRev === 'm3' && mlog[3].blDd === '2024-08-31' && mlog[3].blStatus === 'Confirmed', 'control log: baseline file and data date per row (previous month-end update), first month Unknown');
  ok(MO.runPeriod(chain, 2).this.blStatus === 'Confirmed' && MO.runPeriod(chain, 2, 1).this.blStatus === 'Unknown' && MO.runPeriod(chain, 0).this.blStatus === 'Unknown', 'run status follows the baseline actually used: default Confirmed, a mid-month override Unknown, first month Unknown');
  const sh = MO.workbookSheets(mrun)[0].rows;
  ok(sh[0].slice(4, 7).join() === 'Baseline file,Baseline data date,Baseline status' && sh[sh.length - 1][4] === 'm3' && sh[sh.length - 1][5] === '2024-08-31' && sh[sh.length - 1][6] === 'Confirmed', 'Control_Log sheet carries baseline file, baseline data date and baseline status');
  const rec = MO.periodRecord(mrun);
  ok(rec.mip === 'MIP 3.3' && rec.log.blStatus === 'Confirmed' && rec.log.blFile === 'm3', 'the stored period record keeps the baseline and the MIP label');
  // scheduling options identical: every option the importer provides, not a fixed four
  const withOpt = (label, o) => ({ ...asPlanned(16, label), options: { retainedLogic: true, lagEarlyStart: 'N', useExpectEnd: 'Y', ...o } });
  const lg = MO.controlLog([withOpt('o1', {}), { ...asPlanned(30, 'o2'), options: { retainedLogic: true, lagEarlyStart: 'N', useExpectEnd: 'Y' } }, { ...asPlanned(47, 'o3'), options: { retainedLogic: true, lagEarlyStart: 'Y', useExpectEnd: 'Y' } }]);
  ok(lg[1].same === true && lg[2].same === false, 'scheduling options identical: a changed lag-calculation flag with the same progress mode is a difference');
}

// ---- screens: demo ctx and a real ctx (revisions primed) both render
console.log('screens');
const { build } = await import('esbuild');
const { mkdtempSync, writeFileSync, rmSync } = await import('fs');
const { join, dirname } = await import('path');
const { fileURLToPath, pathToFileURL } = await import('url');
const { makeAnalysisContext } = await import('../src/analysis/context.js');
const here = dirname(fileURLToPath(import.meta.url));
const tmp = mkdtempSync(join(here, '../node_modules/.an-fx-'));
const src = (f) => JSON.stringify(join(here, '../src/views/analysis/forensics/', f).split(String.fromCharCode(92)).join('/'));
writeFileSync(join(tmp, 'entry.jsx'), `export { default as registry } from ${src('index.js')};
export { primeRevisions } from ${src('useRevisions.js')};
export { renderToString } from 'react-dom/server';
export { createElement } from 'react';`);
await build({ entryPoints: [join(tmp, 'entry.jsx')], bundle: true, format: 'esm', platform: 'node', outfile: join(tmp, 'b.mjs'), jsx: 'automatic', loader: { '.js': 'jsx' }, external: ['react', 'react/*', 'react-dom', 'react-dom/*'], logLevel: 'error' });
const V = await import(pathToFileURL(join(tmp, 'b.mjs')).href);
rmSync(tmp, { recursive: true, force: true });
const realProject = revs[2].project;
V.primeRevisions(realProject, revs);
for (const [key, C] of Object.entries(V.registry)) {
  for (const demo of [true, false]) {
    const ctx = makeAnalysisContext({ tab: key === 'monthly' ? 'reports' : 'forensics', subState: {}, go: () => {}, v: {}, E, project: demo ? null : realProject, startDate: '2024-07-15', datasetKey: demo ? 'construction' : 'custom', realMeta: { name: 'Riverside', rev: 'rev 03', dataDate: '2024-07-15' }, an: {}, setAn: () => {}, toast: () => {} });
    let html = '';
    try { html = V.renderToString(V.createElement(C, { ctx })); } catch (e) { html = 'THROW ' + e.stack; }
    ok(!html.startsWith('THROW') && html.length > 200, `${key} renders (${demo ? 'demo' : 'real'})` + (html.startsWith('THROW') ? ' ' + html.slice(0, 300) : ''));
  }
}
{ const c = makeAnalysisContext({ tab: 'forensics', subState: {}, go: () => {}, v: {}, E, project: realProject, startDate: '2024-07-15', datasetKey: 'custom', realMeta: { name: 'Riverside', rev: 'rev 03', dataDate: '2024-07-15' }, an: {}, setAn: () => {}, toast: () => {} });
  const h = V.renderToString(V.createElement(V.registry.trend, { ctx: c })).replace(/<!-- -->/g, ''), tiles = h.slice(h.indexOf('fx-trend-tiles')).split('class="ui-kpi"').length - 1;
  ok(h.includes('fx-trend-tiles') && tiles >= 5 && h.includes('SPI(t)') && h.includes('Forecast finish') && h.includes('vs baseline'), 'Trends headline tiles: SPI(t), BEI, CPLI, forecast finish, critical (' + tiles + ')');
  const helps = h.split('class="fx-help"').length - 1;
  ok(helps === 6 && h.includes('earned schedule ÷ actual time') && h.includes('critical path length + total float'), 'every index chart has an explanation popover (' + helps + ')');
  const cp = ts.points[ts.points.length - 1];
  ok(h.includes('data-testid="fx-trend-losers-gantt"') && h.includes('data-testid="fx-trend-cp-gantt"') === (cp.entered.length + cp.left.length > 0), 'T-35-11 float losers and critical path changes of the selected version open in the Gantt'); }
{ // T-36-04 · governing-milestone selector and the linked-activity variance column (demo register, mock forecasts)
  const c = makeAnalysisContext({ tab: 'forensics', subState: {}, go: () => {}, v: {}, E, project: null, startDate: '2024-07-15', datasetKey: 'construction', an: {}, setAn: () => {}, toast: () => {} });
  const h = V.renderToString(V.createElement(V.registry.eot, { ctx: c })).replace(/<!-- -->/g, '');
  const vars = [...h.matchAll(/data-testid="fx-eot-var"><span class="num ?([a-z]*)">([^<]*)</g)].map(m => m[2] + (m[1] ? ':' + m[1] : ''));
  ok(vars.join('|') === '0 wd:dn|—:mut|+1 wd:up', 'variance column: forecast vs current contract date per milestone, + late in red (' + vars.join('|') + ')');
  ok(h.includes('data-testid="fx-eot-governing"') && h.includes('automatic: none linked to the finish'), 'governing milestone selector with the automatic choice named');
}

console.log(fails ? `\n${fails} FAILED` : '\nall passed');
process.exit(fails ? 1 : 0);
