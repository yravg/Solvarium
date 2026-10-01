// Forensics / time-cost exports and small calculators (Hub cards T-3x, T-4x). Runs under npm run test:analysis.
import { rowsCsv, rowsMd } from '../src/analysis/forensics/xlsx.js';
import { eotRows, noticeDeadlines, withNoticeDefault } from '../src/analysis/forensics/eot.js';
import { tiaRows } from '../src/analysis/forensics/tia.js';
import { validateCrashInputs } from '../src/crash/validate.js';
import { logRows } from '../src/analysis/timecost/model.js';

let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };

console.log('CSV and Markdown writers');
ok(rowsCsv([['a', 'b'], ['x, y', 'say "hi"']]) === 'a,b\r\nx, y,"say ""hi"""\r\n'.replace('x, y', '"x, y"'), 'CSV quotes commas and doubles quotes');
ok(rowsMd([['A', 'B'], ['1|2', 3]]) === '| A | B |\n| --- | --- |\n| 1\\|2 | 3 |\n', 'Markdown table escapes pipes');

console.log('T-36-10 EoT register CSV / Markdown');
const reg = { milestones: [{ id: 'M060', name: 'Handover', act: 'A1300', contract: '2024-11-29', claims: [{ ev: 'EV-01', claimed: 2, awarded: 2, notice: 'N-002' }, { ev: 'EV-04', claimed: 4, awarded: null, notice: 'N-009' }] }] };
const er = eotRows(reg), csv = rowsCsv(er), md = rowsMd(er);
ok(csv.split('\r\n').filter(Boolean).length === er.length && /2024-12-03/.test(csv) && /pending/.test(csv), 'CSV has one line per register row, the LD date and pending award');
ok(md.split('\n').filter(Boolean).length === er.length + 1 && /\| M060 Handover \|/.test(md), 'Markdown has the same rows plus the separator');

console.log('T-34-09 TIA impact CSV / Markdown');
const run = { mip: 'MIP 3.7', rows: [
  { ev: { id: 'EV-04', title: 'Roof plant', date: '2024-07-16' }, window: { n: 1, a: 'rev 01', b: 'rev 02' }, into: { label: 'rev 01' }, rows: [{ id: 'M040', days: 2 }, { id: 'A1300', days: 3 }], finish: { before: '2024-11-20', after: '2024-11-25', days: 3 }, sum: 3 },
  { ev: { id: 'EV-05', title: 'Late drawings', date: '2024-08-15' }, window: null, into: { label: 'rev 02' }, rows: [{ id: 'M040', days: 0 }, { id: 'A1300', days: 1 }], finish: { before: '2024-11-25', after: '2024-11-26', days: 1 }, sum: 4 }] };
const tr = tiaRows(run);
ok(tr.length === 3 && tr[0].includes('M040 (wd)') && tr[0].at(-1) === 'Running total (wd)', 'one header and one row per window, milestone columns, running total');
ok(tr[1][5] === '+2' && tr[2].at(-1) === '+4' && tr[1].at(-3) === '2024-11-25', 'signed days, running sum and completion dates carried over');
ok(!/[$€£]|\bIDR\b|\bUSD\b/.test(rowsCsv(tr) + rowsMd(tr)), 'no currency in the impact report');

console.log('T-40-04 crash input validator');
const vp = { activities: [{ id: 'A1', status: 'Not Started', dur: 10 }, { id: 'A2', status: 'Complete', dur: 5 }, { id: 'M1', status: 'Not Started', dur: 0 }] };
const good = validateCrashInputs(vp, { money: { ldRate: 100, indirectRateWeek: 50 }, indirectEndMilestone: 'M1', crashLimitPct: 20, activities: { A1: { slope: 10 } }, crashOptions: [{ act: 'A1', daysSaved: 2, totalCost: 500 }] });
ok(good.ok && !good.warnings.length, 'clean inputs pass with no messages');
const bad = validateCrashInputs(vp, { money: { ldRate: -1 }, crashLimitPct: 150, activities: { A1: { slope: -5 }, A2: { slope: 3 }, ZZ: { slope: 1 } }, crashOptions: [{ act: 'NOPE', daysSaved: 0 }] });
const all = [...bad.errors, ...bad.warnings].map(m => m.msg).join(' | ');
ok(!bad.ok && bad.errors.length === 5, 'limit, LD rate, negative slope, unknown option activity, zero days are errors');
ok(/between 0 and 100/.test(all) && /A2 is complete/.test(all) && /ZZ .*not in this schedule/.test(all) && /No indirect end milestone/.test(all), 'messages are plain English and name the activity');

console.log('T-41-03 step log CSV rows');
const lg = [{ step: 0, type: 'normal', acts: [], cut: 0, wd: 100, total: 900 },
  { step: 1, type: 'auto', kind: 'auto', acts: ['A1'], cut: 1, slope: 2.5, wd: 99, total: 895.25 },
  { step: 2, type: 'auto', kind: 'auto', acts: ['A2', 'A3'], cut: 1, slope: 6, wd: 98, total: null }];
const lr = logRows(lg, 2, r => 'd' + r.wd, ['h']);
ok(lr.length === 3 && lr[1].join() === '1,auto,A1,1,1,2.5,99,d99,895.3,applied,,,,', 'one row per step after Normal, applied step carries its figures');
ok(lr[2][3] === 2 && lr[2][2] === 'A2 + A3' && lr[2][8] === '' && lr[2][9] === 'projected', 'parallel step counts both paths, unpriced total left blank, projected labelled');
ok(rowsCsv(lr).split('\r\n').filter(Boolean).length === 3, 'CSV has the same rows');

console.log('T-36-03 notice period and deadline banner');
const nreg = { noticeLimitDays: 10, milestones: [{ id: 'M1', contract: '2024-10-25', claims: [{ ev: 'EV-1', claimed: 2, awarded: null }, { ev: 'EV-2', claimed: 1, awarded: null, limitDays: 3 }, { ev: 'EV-3', noticeDays: 2 }, { ev: 'EV-9' }] }] };
const evs = [{ id: 'EV-1', date: '2024-10-01' }, { id: 'EV-2', date: '2024-10-01' }, { id: 'EV-3', date: '2024-10-01' }];
const dl = noticeDeadlines(nreg, evs, '2024-10-10');
ok(dl.length === 2 && dl[0].ev === 'EV-2' && dl[0].left === -4 && dl[0].due === '2024-10-04', 'own limit wins; overdue claim listed first with its due date');
ok(dl[1].ev === 'EV-1' && dl[1].due === '2024-10-15' && dl[1].left === 3, 'register notice period fills claims with no limit; served notices and undated events left out');
ok(withNoticeDefault(nreg).milestones[0].claims[0].limitDays === 10 && nreg.milestones[0].claims[0].limitDays === undefined, 'default applied to a copy, register itself unchanged');
ok(eotRows({ noticeLimitDays: 5, milestones: [{ id: 'M', name: 'x', contract: '2024-10-25', claims: [{ ev: 'E', awarded: 1, noticeDays: 7 }] }] }).at(-1)[7] === 'time-barred', 'register notice period time-bars a late notice');

// Riverside revisions (same fixture as test-analysis-forensics.mjs)
const E = await import('../src/engine/engine.js');
const { RIVERSIDE } = await import('../src/analysis/demo/riverside.js');
const RV = await import('../src/analysis/forensics/rev.js');
const cal = (id, week) => E.makeCalendar(id, id, week, 0, 320);
const riv = () => ({ key: 'riverside', name: 'Riverside', unit: 'd', horizon: 320, defaultCal: 'Std',
  calendars: { Std: cal('Std', [1, 1, 1, 1, 1, 0, 0]), Site: cal('Site', [1, 1, 1, 1, 1, 1, 0]), Curing: cal('Curing', [1, 1, 1, 1, 1, 1, 1]) },
  resources: [], activities: RIVERSIDE.activities.map(a => ({ id: a.id, name: a.name, wbs: a.wbs, dur: a.dur, cal: a.cal, preds: a.preds.map(p => ({ ...p })), req: {} })), dataDate: 0 });
const rv = (label, project) => ({ label, project, startDate: '2024-07-15', options: { retainedLogic: true } });
const edit = (p, fn) => { const q = RV.cloneProject(p); fn(q, id => q.activities.find(a => a.id === id)); return q; };
const TR = await import('../src/analysis/forensics/trend.js');
const b0 = riv(), R1 = rv('rev 01', b0);
const R2 = rv('rev 02', edit(b0, (q, A) => { A('A1200').dur += 12; }));

console.log('T-35-08 float bands and float losers');
{
  const ts = TR.trendSeries([R1, R2]), P1 = RV.prep(R1), P2 = RV.prep(R2);
  const open = P2.project.activities.filter(a => !RV.isLOE(a) && !RV.isDone(a) && RV.tfWd(P2, a.id) != null);
  ok(ts.points.every(p => p.bands.length === TR.FLOAT_BANDS.length) && ts.points[1].bands.reduce((a, b) => a + b, 0) === open.length, 'every open activity sits in exactly one float band');
  ok(TR.bandOf(-3) === 0 && TR.bandOf(0) === 1 && TR.bandOf(10) === 2 && TR.bandOf(11) === 3 && TR.bandOf(44) === 4 && TR.bandOf(45) === 5, 'band edges: <0, 0, 1–10, 11–20, 21–44, >44');
  const L = ts.points[1].losers;
  ok(ts.points[0].losers.length === 0 && L.length > 0 && L.length <= TR.LOSERS_MAX, 'losers blank on the baseline, capped at ' + TR.LOSERS_MAX);
  ok(L.every((x, i) => x.loss === x.from - x.to && x.loss > 0 && x.from === RV.tfWd(P1, x.id) && x.to === RV.tfWd(P2, x.id) && (i === 0 || L[i - 1].loss >= x.loss)), 'each loser: TF before and after, loss = difference, largest first');
  const same = TR.trendSeries([R1, rv('rev 02', b0)]);
  ok(same.points[1].losers.length === 0 && same.points[1].bands.join() === same.points[0].bands.join(), 'identical revisions: same bands, no losers');
}

console.log('T-35-03 S-curve count / cost basis');
{
  const ts = TR.trendSeries([R1, R2]);
  ok(!ts.hasCost && ts.totalCost === 0 && ts.points.every(p => p.actualCost === 0), 'no cost loading → hasCost false (Cost option greyed out)');
  const costed = (r) => ({ ...r, project: { ...r.project, activities: r.project.activities.map((a, i) => ({ ...a, cost: i % 3 ? 100 : 0 })) } });
  const R2done = rv('rev 02', edit(b0, (q) => { q.dataDate = 40; for (const a of q.activities.slice(0, 4)) Object.assign(a, { status: 'Complete', actStart: 0, actFinish: 3 }); }));
  const tc = TR.trendSeries([costed(R1), costed(R2done)]);
  const want = costed(R2done).project.activities.slice(0, 4).reduce((s, a) => s + a.cost, 0);
  ok(tc.hasCost && tc.totalCost === tc.curve.at(-1).c && tc.curve.every((c, k) => k === 0 || c.c >= tc.curve[k - 1].c), 'cost curve is cumulative and ends at the total cost');
  ok(tc.points[1].actualCost === want && tc.points[1].actual === 4, 'actual cost = cost of completed activities (' + want + '), count basis unchanged');
  ok(tc.points[1].plannedCost === tc.curve.filter(c => c.t <= tc.points[1].at).reduce((m, c) => c.c, 0), 'planned cost = baseline cost curve at the data date');
}

console.log('T-35-10 trend report .md');
{
  const ts = TR.trendSeries([R1, R2], '2024-12-31'), md = TR.trendMd(ts, 'Trend report · Riverside');
  const lines = md.split('\n'), p1 = ts.points[1];
  ok(lines[0] === '# Trend report · Riverside' && md.includes('contract date 2024-12-31') && md.includes('## Per version'), 'title, baseline and contract line, per-version section');
  ok(lines.some(l => l.startsWith('| rev 02 | ' + p1.dd + ' |') && l.includes(p1.finish) && l.includes(p1.bei == null ? '—' : p1.bei.toFixed(2))), 'rev 02 row carries data date, BEI and forecast finish as on screen');
  ok(md.includes('## Float bands') && md.includes('| rev 02 | ' + p1.bands.join(' | ') + ' |'), 'float band counts per version');
  ok(md.includes('## Float losers, rev 02 vs rev 01') && p1.losers.every(x => md.includes('| ' + x.id + ' |')) && md.includes('## Critical path changes'), 'latest version: critical path changes and every float loser');
  ok(!TR.trendMd(TR.trendSeries([R1])).includes('## Float losers'), 'one version: no comparison sections');
}

console.log('T-30-10 change list Markdown / CSV');
{
  const DF = await import('../src/analysis/forensics/diff.js');
  const R3 = rv('rev 03', edit(b0, (q, A) => { q.dataDate = 10; A('A1200').dur += 4; A('A1220').preds[0].lag = 3; }));
  const d = DF.diffRevisions(R1, R3), md = DF.changeListMd(d), csv = DF.changeListCsv(d);
  const groups = DF.CATS.filter(([k]) => d.counts[k]);
  ok(md.startsWith('# Change list: rev 01 (DD 2024-07-15) → rev 03 (DD ' + d.compareDd + ')') && md.includes(d.total + ' changes'), 'Markdown names both revisions with data dates and the total');
  ok(groups.every(([k, l]) => md.includes('## ' + l + ' (' + d.counts[k] + ')')) && DF.CATS.filter(([k]) => !d.counts[k]).every(([, l]) => !md.includes('## ' + l + ' (')), 'one heading per non-empty group with its count, no empty headings');
  ok(md.split('\n').filter(l => l.startsWith('| ') && !l.startsWith('| Flag') && !l.startsWith('| ---')).length === d.total, 'Markdown carries every change row');
  const cl = csv.split('\r\n').filter(Boolean);
  ok(cl.length === d.total + 2 && cl[0].includes('rev 01 (DD 2024-07-15)') && cl[0].includes('rev 03 (DD '), 'CSV: revision line, header, one line per change');
  const same = DF.diffRevisions(R1, rv('rev 01b', b0));
  ok(same.total === 0 && DF.changeListMd(same).includes('No differences between these revisions') && !DF.changeListMd(same).includes('## '), 'identical revisions: message, no group headings');
}

console.log('T-33-04 update-pair validation');
{
  const HS = await import('../src/analysis/forensics/halfStep.js');
  const at = (label, dd, fn) => rv(label, edit(b0, (q, A) => { q.dataDate = dd; if (fn) fn(q, A); }));
  const u1 = at('Update 1', 10), u2 = at('Update 2', 25);
  ok(HS.validatePair(u1, u2).ok && !HS.validatePair(u1, u2).errors.length, 'same project, later Current data date, shared IDs → valid');
  const rev = HS.validatePair(u2, u1);
  ok(!rev.ok && rev.errors[0].code === 'reversed' && rev.errors[0].msg === 'Current data date (25 Jul 2024) is earlier than Baseline (9 Aug 2024)', 'reversed dates: exact message with both dates');
  ok(HS.validatePair(u1, at('Update 1b', 10)).errors.map(e => e.code).join() === 'same-date', 'equal data dates are refused');
  const other = { ...u2, projectId: 'p2' }, mine = { ...u1, projectId: 'p1' };
  ok(HS.validatePair(mine, other).errors.some(e => e.code === 'project' && /different projects/.test(e.msg)), 'different projects are refused');
  const renamed = at('Other', 25, (q) => { for (const a of q.activities) { a.id = 'X' + a.id; for (const p of a.preds) p.id = 'X' + p.id; } });
  ok(HS.validatePair(u1, renamed).errors.some(e => e.code === 'no-shared'), 'no shared activity IDs is refused');
  ok(HS.validatePair(u1, null).errors[0].code === 'missing', 'an empty picker is refused, nothing throws');
}

console.log('T-33-06 plan changes, Half-step vs Current');
{
  const HS = await import('../src/analysis/forensics/halfStep.js');
  const A = rv('Update 1', edit(b0, (q) => { q.dataDate = 10; }));
  const prog = (q, A) => { q.dataDate = 25; Object.assign(A(q.activities[0].id), { status: 'Complete', actStart: 0, actFinish: q.activities[0].dur }); };
  const onlyProgress = rv('Update 2', edit(b0, prog));
  ok(HS.planChanges(A, onlyProgress).changes.length === 0, 'progress-only pair: no plan changes');
  const B = rv('Update 2', edit(b0, (q, X) => {
    prog(q, X);
    X('A1200').dur += 3;
    X('A1270').preds.push({ id: 'A1220', type: 'FS', lag: 0 });
    X('A1260').cstr = { type: 'SNET', day: 60 };
    X('A1240').cal = 'Std';
    q.activities.push({ id: 'A1305', name: 'Extra works', wbs: 'Externals & handover', dur: 2, cal: 'Std', preds: [{ id: 'A1260', type: 'FS', lag: 0 }], req: {} });
    q.activities = q.activities.filter(a => a.id !== 'A1290'); for (const a of q.activities) a.preds = a.preds.filter(p => p.id !== 'A1290');
  }));
  const pc = HS.planChanges(A, B), kinds = pc.changes.map(c => c.kind);
  ok(HS.PLAN_KINDS.every(k => pc.counts[k] > 0), 'every kind found: ' + HS.PLAN_KINDS.map(k => k + ' ' + pc.counts[k]).join(', '));
  ok(kinds.every((k, i) => i === 0 || HS.PLAN_KINDS.indexOf(kinds[i - 1]) <= HS.PLAN_KINDS.indexOf(k)), 'listed in kind order');
  ok(pc.changes.some(c => c.kind === 'duration' && c.id === 'A1200') && pc.changes.some(c => c.kind === 'added' && c.id === 'A1305') && pc.changes.some(c => c.kind === 'deleted' && c.id === 'A1290'), 'duration, added and deleted rows name the activity');
  ok(!pc.changes.some(c => /Actual|Status|Data date/i.test(c.field)), 'no progress field reported as a plan change');
}

console.log('T-33-09 half-step Markdown report');
{
  const HS = await import('../src/analysis/forensics/halfStep.js');
  const A = rv('Update 1', edit(b0, (q) => { q.dataDate = 10; }));
  const B = rv('Update 2', edit(b0, (q, X) => { q.dataDate = 25; X('A1200').dur += 3; }));
  const h = HS.halfStep(A, B), pc = HS.planChanges(A, B, h.S), md = HS.halfStepMd(h, pc), f = h.finish;
  ok(md.startsWith('# Half-step analysis: Update 1 → Update 2') && md.includes('| Update 1 | Baseline | 2024-07-25 |') && md.includes('| Update 2 | Current | 2024-08-09 |'), 'both update names with their data dates');
  ok(md.includes('| ' + f.a + ' | ' + f.s + ' | ' + f.b + ' |') && md.includes('= total '), 'three finish dates and the progress + revision = total line');
  ok(h.rows.every(r => md.includes('| ' + r.id + ' ' + r.name + ' |')), 'one row per tracked milestone');
  ok(md.includes('## Plan changes (' + pc.changes.length + ')') && pc.changes.length > 0 && pc.changes.every(c => md.includes('| ' + c.kind + ' | ' + c.id + ' |')), 'full plan-change list');
  ok(HS.halfStepMd(h, pc) === md, 'same analysis → identical report');
}

console.log('T-33-03 half-step records, 200 cap');
{
  const HS = await import('../src/analysis/forensics/halfStep.js');
  const { createStore } = await import('../src/projects/store.js');
  const St = createStore({ E, fetchText: async () => '' });
  const pr = await St.createProject({ project: riv(), cutoff_date: '2024-07-15' }), c1 = pr.cutoffs[0].id;
  const A = rv('Update 1', edit(b0, (q) => { q.dataDate = 10; })), B = rv('Update 2', edit(b0, (q, X) => { q.dataDate = 25; X('A1200').dur += 3; }));
  const h = HS.halfStep(A, B), pc = HS.planChanges(A, B, h.S);
  const rec = HS.halfStepRecord(h, pc, { baselineCid: 'x1', currentCid: c1, at: '2026-09-29T10:00:00Z' });
  ok(rec.v === 1 && rec.baseline.label === 'Update 1' && rec.current.dataDate === '2024-08-09' && rec.finish.total === h.finish.total && rec.changes.length === pc.changes.length, 'record carries both updates, finish split and plan changes');
  ok(JSON.stringify(JSON.parse(JSON.stringify(rec))) === JSON.stringify(rec), 'record is plain JSON (survives a reload)');
  const first = HS.saveHalfStep(St, c1, rec);
  ok(JSON.stringify(HS.loadHalfSteps(St, c1)[0]) === JSON.stringify(first), 'saved and read back unchanged');
  for (let k = 0; k < HS.HALFSTEP_CAP + 4; k++) HS.saveHalfStep(St, c1, { ...rec, at: 'n' + k });
  const list = HS.loadHalfSteps(St, c1);
  ok(list.length === HS.HALFSTEP_CAP && list[0].at === 'n' + (HS.HALFSTEP_CAP + 3) && !list.some(r => r.id === first.id), 'capped at ' + HS.HALFSTEP_CAP + ', newest first, oldest dropped');
  const v2 = await St.saveVersion(c1, { cutoff_date: '2024-08-19' });
  ok(HS.loadHalfSteps(St, v2.id).length === HS.HALFSTEP_CAP, 'the list carries into the next saved version');
}

console.log('T-33-02 past analyses reopen and export');
{
  const HS = await import('../src/analysis/forensics/halfStep.js');
  const { HALFSTEP_PAST } = await import('../src/analysis/forensics/demo.js');
  const { createStore } = await import('../src/projects/store.js');
  const St = createStore({ E, fetchText: async () => '' });
  const pr = await St.createProject({ project: riv(), cutoff_date: '2024-07-15' }), c1 = pr.cutoffs[0].id;
  const A = rv('Update 1', edit(b0, (q) => { q.dataDate = 10; })), B = rv('Update 2', edit(b0, (q, X) => { q.dataDate = 25; X('A1200').dur += 3; }));
  const h = HS.halfStep(A, B), pc = HS.planChanges(A, B, h.S);
  HS.saveHalfStep(St, c1, HS.halfStepRecord(h, pc, { currentCid: c1 }));
  const back = HS.loadHalfSteps(St, c1)[0];
  ok(back && HS.halfStepRecordMd(back) === HS.halfStepMd(h, pc), 'reopened from the store: same report as the live analysis');
  ok(HALFSTEP_PAST.length === 2 && HALFSTEP_PAST.every(r => /^# Half-step analysis: rev 0\d → rev 0\d/.test(HS.halfStepRecordMd(r))), 'demo past analyses export as reports');
}

console.log('T-34-05 fragnet validation');
{
  const TIA = await import('../src/analysis/forensics/tia.js');
  const U = rv('Update 1', edit(b0, (q, X) => { q.dataDate = 20; Object.assign(X(q.activities[0].id), { status: 'Complete', actStart: 0, actFinish: 5 }); }));
  const done = U.project.activities[0].id;
  const ev = (fr) => ({ id: 'EV-1', title: 'Late drawings', date: '2024-08-01', fragnet: fr });
  const good = { acts: [{ id: 'F1', name: 'Redesign', dur: 5 }, { id: 'F2', name: 'Approve', dur: 2 }], links: [{ from: 'F1', to: 'F2', type: 'FS', lag: 0 }], ties: [{ from: 'A1200', to: 'F1', type: 'FS', lag: 0 }, { from: 'F2', to: 'A1270', type: 'FS', lag: 0 }] };
  ok(TIA.validateFragnet(U, ev(good)).ok, 'a tied-in fragnet with no loop passes');
  const codes = (fr) => TIA.validateFragnet(U, ev(fr)).errors.map(e => e.code);
  ok(codes({ acts: [] }).includes('empty'), 'no activities → empty');
  ok(codes({ ...good, ties: [{ from: 'F2', to: 'A1270' }] }).join() === 'no-tie-in', 'nothing drives the fragnet → missing tie-in');
  const cm = TIA.validateFragnet(U, ev({ ...good, ties: [...good.ties, { from: 'F2', to: done }] })).errors;
  ok(cm[0].code === 'completed' && cm[0].msg.includes(done + ' is already complete'), 'tie into a completed activity is refused and named (' + cm.map(e => e.code).join() + ')');
  const lp = TIA.validateFragnet(U, ev({ ...good, ties: [...good.ties, { from: 'A1270', to: 'F1' }] })).errors;
  ok(lp.length === 1 && lp[0].code === 'loop' && /F1 → F2 → A1270 → F1/.test(lp[0].msg), 'loop through the host logic is found with its path: ' + (lp[0] || {}).msg);
  ok(codes({ ...good, ties: [...good.ties, { from: 'NOPE', to: 'F1' }] }).includes('unknown'), 'unknown activity in a tie is refused');
  { const before = JSON.stringify(U.project); TIA.validateFragnet(U, ev({ ...good, ties: [...good.ties, { from: 'A1270', to: 'F1' }] })); ok(JSON.stringify(U.project) === before, 'validation leaves the update unchanged'); }
}

console.log(fails ? `\n${fails} FAILED` : '\nall passed');
process.exit(fails ? 1 : 0);
