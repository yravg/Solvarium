// F08 Acceptance suite runner: the register of numbered acceptance tests (id, requirement, source checkpoint, script, check, expected, class, basis),
// the runner (pure, async, no state) and the figures the window shows (summary, success-metric gauges, requirement resolver, licence record).
// Every runner reads the numbers from the engines the app already has (Spider minute CPM, day-grid CPM, engine self-tests, DCMA, RSC parity bench); a test
// that needs a fixture the machine does not have is SKIP, never PASS. Expectations are the PRD figures of the golden "House A s1" set (hand-computed
// for the synthetic stand-in in goldenSet.js; the real file is scored by the same checks) and are never derived from the code under test.
//
//   REGISTER                       -> [{ id, req, source, script, check, expected, cls, basis, test, run(ctx) }]: AT-001..AT-110 (SP-20-38) plus 003b, the workflow rows AT-W01..W03 and the engine rows AT-S01..S05.
//                                     A row with `run` measures in process; a row with `test` ({ script, marker }) is covered by that test script (status from ctx.testResults,
//                                     SKIP in the browser, where scripts cannot run); a row with neither is TODO, 'not yet automated', and never PASS (integrity()).
//   runAll(ctx, { ids })           -> Promise<[{ id, status: 'pass'|'fail'|'skip'|'warn', detail, ms }]>
//   ctx = { golden (Spider JSON object, default houseALike()), files: { sw001, finmat, cf2, cf3 } (Spider JSON objects the user loaded),
//           testResults { script: boolean } (test:acceptance runs the cited scripts), readText(rel) -> Promise<string|null> (public/ files: j12051_2.sm, best-order-227.json), tick() (yield to the UI) }
//   gridVsMinute(project)          -> { n, tfDiff, critDiff, critical, makespanWd }
//   summarize(results) / metrics(results, rcsRows) / resolveReq(id, features, retired) / LICENCES / toMarkdown(results)
import * as E from '../../engine/engine.js';
import { spiderToProject, parseSpiderDate, spiderLoad } from '../../io/spider.js';
import { spiderAnalysis } from '../../analysis/parity/api.ts';
import { runHealth } from '../../agent/dcma.js';
import { houseALike } from './goldenSet.ts';
import { matrixGrid, CLASS_LETTER } from './stakeholderMatrix.ts';
import { benchSynthetic, benchHouseA, goalMeter } from './levelBench.ts';
import { replayJ12051 } from './levelResults.ts';
import { CATALOGUE } from './acceptanceCatalogue.ts';
import { centsText as money } from '../../util/money.ts';

const n0 = (x?: any) => Math.round(x).toLocaleString('en-US');
const pad = (n?: any) => String(n).padStart(2, '0');
export const fmtMs = (ms?: any) => { const d = new Date(ms); return pad(d.getUTCDate()) + '/' + pad(d.getUTCMonth() + 1) + '/' + d.getUTCFullYear() + ' ' + pad(d.getUTCHours()) + ':' + pad(d.getUTCMinutes()); };

// ---- expectations (PRD section 20.1; designed and hand-computed for the synthetic stand-in)
export const EXPECT = {
  items: 31, activities: 23, milestones: 8, hammocks: 2, fs: 32, ss: 2, ff: 3, resources: 7, assigns: 46, cal: '08:00-12:00 / 13:00-17:00',
  start: Date.UTC(2009, 5, 1, 8), finish: Date.UTC(2009, 8, 22, 17), wd: 82,
  hammock: [{ days: 62, hours: 1984 }, { days: 34, hours: 816 }],
  hours: { A: 4208, B: 6248, C: 1264 }, rates: { A: 42.75, B: 38.5, C: 64.6 }, totalCents: 50209440,
  sw: { start: Date.UTC(2010, 0, 11, 8), finishDay: Date.UTC(2010, 10, 2), wd: 212, items: 29, spans: [76, 37, 72, 185] },
  mp: { activities: 54, milestones: 15, resources: 9, assigns: 137 }, dataDate: Date.UTC(2010, 4, 31, 8),
};

// ---- helpers over a Spider JSON object (cached by object)
const cache = new WeakMap();
function loaded(json?: any) {
  let c = cache.get(json);
  if (!c) { const project = spiderToProject(json).project; c = { project, a: spiderAnalysis(project) }; cache.set(json, c); }
  return c;
}
const rowsOf = (j?: any, k?: any) => j[k] || [];
const isMs = (r?: any) => String(r.DPH) === 'Milestone';
const num = (x?: any) => { const v = parseFloat(x); return Number.isFinite(v) ? v : 0; };
function shiftsOf(json?: any) {
  const byDay: Record<string, any> = {};
  for (const d of rowsOf(json, 'days')) { const k = d.WeekCode + '/' + d.DayNumber; (byDay[k] = byDay[k] || []).push(String(d.Start).padStart(5, '0') + '-' + String(d.Fin).padStart(5, '0')); }
  return [...new Set(Object.values(byDay).map((v?: any) => v.sort().join(' / ')))];
}
export function importCounts(json?: any) {
  const acts = rowsOf(json, 'activities'), t = (x?: any) => rowsOf(json, 'links').filter((l?: any) => l.TypeSF === x).length;
  return { items: acts.length, milestones: acts.filter(isMs).length, activities: acts.filter((r?: any) => !isMs(r)).length, hammocks: acts.filter((r?: any) => r.DPH === 'Hammock').length,
    fs: t('Finish-Start'), ss: t('Start-Start'), ff: t('Finish-Finish'), resources: rowsOf(json, 'resources').length, assigns: rowsOf(json, 'assigns').length, cal: shiftsOf(json).join(' | ') };
}
// Spider's own exported start / finish of every item (what the real file carries), UTC wall-clock ms
function exportedDates(json?: any) {
  const out: Record<string, any> = {};
  for (const r of rowsOf(json, 'activities')) { const s = parseSpiderDate(r.AsapStart), f = parseSpiderDate(r.AsapFin); if (s && f) out[r.Code] = { s: s.getTime(), f: f.getTime() }; }
  return out;
}
function hoursOfAssignments(json?: any, a?: any) {
  const dur: Record<string, any> = {}; for (const r of rowsOf(json, 'activities')) dur[r.Code] = r.DPH === 'Hammock' ? ((a.byCode.get(r.Code) || {}).numDays || 0) * ((a.byCode.get(r.Code) || {}).dayH || 8) : num(r.DurPlan);
  const byRes: Record<string, any> = {}, byAct: Record<string, any> = {};
  for (const s of rowsOf(json, 'assigns')) {
    const h = (dur[s.OperCode] || 0) * num(s.Number) * spiderLoad(s) / 100;
    byRes[s.ResCode] = (byRes[s.ResCode] || 0) + h; byAct[s.OperCode] = (byAct[s.OperCode] || 0) + h;
  }
  return { byRes, byAct };
}
const classOf = (code?: any) => { const m = /^R([A-Z])/.exec(String(code)); return m ? m[1] : null; };

/** day-grid CPM against the Spider minute CPM on the same project: total float (working days) of every activity and the critical flag of every
 * activity except hammocks (the day grid carries a hammock as level of effort and never flags it critical; Spider does: counted in `loe`, not a defect) */
export function gridVsMinute(project?: any) {
  const c = E.solveCPM(project), a = spiderAnalysis(project);
  let tfDiff = 0, critDiff = 0, critical = 0, n = 0, loe = 0;
  for (const act of project.activities) {
    const r = a.byCode.get(act.id); if (!r) continue; n++;
    if (c.TF[act.id] !== r.tfD) tfDiff++;
    if (r.hammock) { loe++; continue; }
    if (c.critical.has(act.id) !== !!r.critical) critDiff++;
    if (r.critical) critical++;
  }
  return { n, tfDiff, critDiff, critical, loe, makespanWd: c.makespanWd };
}

/** everything the golden card of the window shows, from one Spider JSON: counts, span, hammock hours, hours and cost per resource class */
export function goldenReport(json?: any) {
  const { project, a } = loaded(json), counts = importCounts(json);
  if (!a || !a.ok) return { ok: false, error: a && a.error, counts };
  const { byRes, byAct } = hoursOfAssignments(json, a), cls: Record<string, any> = {};
  for (const [res, h] of Object.entries(byRes)) { const k = classOf(res); if (k) cls[k] = (cls[k] || 0) + h; }
  const classes = Object.keys(cls).sort().map((k?: any) => ({ k, hours: cls[k], rate: (EXPECT.rates as Record<string, any>)[k] || 0, costCents: Math.round(cls[k] * ((EXPECT.rates as Record<string, any>)[k] || 0) * 100) }));
  const names = Object.fromEntries(rowsOf(json, 'activities').map((r?: any) => [r.Code, r.Name]));
  const hammocks = a.rows.filter((r?: any) => r.hammock).map((r?: any) => ({ code: r.code, name: names[r.code] || r.code, days: r.numDays, hours: byAct[r.code] || 0 })).sort((x?: any, y?: any) => y.days - x.days);
  const ex = exportedDates(json); let datesOk = 0; for (const r of a.rows) { const e = ex[r.code]; if (e && r.ES === e.s && r.EF === e.f) datesOk++; }
  return { ok: true, counts, start: Math.min(...a.rows.map((r?: any) => r.ES)), finish: a.finish, wd: a.project.numDays, items: a.rows.length, datesOk, hammocks, classes,
    totalCents: classes.reduce((s?: any, c?: any) => s + c.costCents, 0), grid: gridVsMinute(project) };
}

const R = (status?: any, detail?: any) => ({ status, detail });
const skip = (why?: any) => R('skip', why);
const needFile = (ctx?: any, k?: any, label?: any) => (ctx.files && ctx.files[k]) ? null : skip(label + ' fixture absent');
const tick = (ctx?: any) => (ctx.tick ? ctx.tick() : Promise.resolve());

function spanOf(json?: any) { const { a } = loaded(json); return a; }

// ---- the register
const T = (id?: any, req?: any, source?: any, script?: any, check?: any, expected?: any, cls?: any, basis?: any, run?: any) => ({ id, req, source, script, check, expected, cls, basis, run });
const INPROC = [
  T('AT-001', 'SP-20-01', '20.1 import counts', 'test-ws-c10.mjs', 'import counts', '31 items, 37 links, 7 res, 46 asg', 'exact', 'RUN', (ctx?: any) => {
    const c = importCounts(ctx.golden), e = EXPECT;
    const bad = ['items', 'milestones', 'activities', 'hammocks', 'fs', 'ss', 'ff', 'resources', 'assigns'].filter((k?: any) => (c as Record<string, any>)[k] !== (e as Record<string, any>)[k]);
    if (c.cal !== e.cal) bad.push('calendar ' + c.cal);
    const text = `${c.items} items (${c.activities}+${c.milestones}), ${c.fs + c.ss + c.ff} links (${c.fs} FS / ${c.ss} SS / ${c.ff} FF), ${c.resources} res, ${c.assigns} asg, ${c.hammocks} hammocks, ${c.cal}`;
    return bad.length ? R('fail', text + ' · differs: ' + bad.join(', ')) : R('pass', text);
  }),
  T('AT-002', 'SP-20-02', '20.1 project span', 'test-ws-c10.mjs', 'finish and working days', '22/09/2009 17:00 · 82 wd', 'exact', 'RUN', (ctx?: any) => {
    const a = spanOf(ctx.golden); if (!a.ok) return R('fail', 'CPM error ' + a.error);
    const st = Math.min(...a.rows.map((r?: any) => r.ES)), wd = a.project.numDays, ok = a.finish === EXPECT.finish && st === EXPECT.start && wd === EXPECT.wd;
    return R(ok ? 'pass' : 'fail', `${fmtMs(st)} -> ${fmtMs(a.finish)} · ${wd} wd`);
  }),
  T('AT-003', 'SP-20-02', '20.1 starts and finishes', 'test-ws-c10.mjs', '31 starts + 31 finishes, minute CPM', '31 of 31 to the minute', 'exact', 'RUN', (ctx?: any) => {
    const a = spanOf(ctx.golden); if (!a.ok) return R('fail', 'CPM error ' + a.error);
    const ex = exportedDates(ctx.golden), bad: any[] = [];
    for (const r of a.rows) { const e = ex[r.code]; if (!e || r.ES !== e.s || r.EF !== e.f) bad.push(r.code); }
    return R(bad.length ? 'fail' : 'pass', `${a.rows.length - bad.length} of ${a.rows.length} starts and finishes to the minute` + (bad.length ? ' · differs: ' + bad.slice(0, 6).join(', ') : ''));
  }),
  T('AT-003b', 'SP-20-05', '20.1 and OURS', 'test-ws-c10.mjs', 'critical flags and float, day grid = minute CPM', 'TF and critical agree on every activity', 'exact', 'OURS', (ctx?: any) => {
    const g = gridVsMinute(loaded(ctx.golden).project);
    return R(g.tfDiff || g.critDiff ? 'fail' : 'pass', `${g.n - g.tfDiff} of ${g.n} floats agree · critical flag differs on ${g.critDiff} of ${g.n - g.loe} · ${g.critical} critical · ${g.loe} hammocks are level of effort on the day grid`);
  }),
  T('AT-004', 'SP-20-03', '20.1 hammocks', 'test-ws-c10.mjs', 'hammock days and hours', '62 d 1,984 h · 34 d 816 h', 'exact', 'RUN', (ctx?: any) => {
    const r = goldenReport(ctx.golden), ham = r.hammocks;
    const ok = ham.length === EXPECT.hammock.length && ham.every((h?: any, i?: any) => h.days === EXPECT.hammock[i].days && Math.abs(h.hours - EXPECT.hammock[i].hours) < 1e-6);
    return R(ok ? 'pass' : 'fail', ham.map((h?: any) => `${h.code} ${h.days} d ${n0(h.hours)} h`).join(' · ') || 'no hammock');
  }),
  T('AT-005', 'SP-20-03', '20.1 costs', 'test-ws-c10.mjs', 'hours x rate per resource', 'R$ 502,094.40', 'exact', 'RUN', (ctx?: any) => {
    const r = goldenReport(ctx.golden);
    const ok = Object.entries(EXPECT.hours).every(([k, h]: any) => Math.abs((((r as any).classes.find((c?: any) => c.k === k) || {}).hours || 0) - h) < 1e-6) && r.totalCents === EXPECT.totalCents;
    return R(ok ? 'pass' : 'fail', (r as any).classes.map((c?: any) => `${c.k} ${n0(c.hours)} h`).join(' · ') + ' · R$ ' + money(r.totalCents));
  }),
  T('AT-010', 'SP-20-06', '18.1 sw001 v1', 'test-ws-c10.mjs', 'span and item count', '11/01/2010 - 02/11/2010 · 212 d · 29', 'exact', 'RUN', (ctx?: any) => {
    const s = needFile(ctx, 'sw001', 'sw001-v1'); if (s) return s;
    const j = ctx.files.sw001, a = spanOf(j); if (!a.ok) return R('fail', 'CPM error ' + a.error);
    const st = Math.min(...a.rows.map((r?: any) => r.ES)), fin = a.finish, e = EXPECT.sw;
    const ok = st === e.start && Math.floor(fin / 86400000) * 86400000 === e.finishDay && a.project.numDays === e.wd && a.rows.length === e.items;
    return R(ok ? 'pass' : 'fail', `${fmtMs(st)} -> ${fmtMs(fin)} · ${a.project.numDays} d · ${a.rows.length} items`);
  }),
  T('AT-011', 'SP-20-06', '18.1 sw001 v1', 'test-ws-c10.mjs', 'delivery and production spans', '76 / 37 / 72 d · production 185 d', 'exact', 'RUN', (ctx?: any) => {
    const s = needFile(ctx, 'sw001', 'sw001-v1'); if (s) return s;
    const a = spanOf(ctx.files.sw001), days = new Set(a.rows.filter((r?: any) => !r.milestone).map((r?: any) => r.numDays)), miss = EXPECT.sw.spans.filter((d?: any) => !days.has(d));
    return R(miss.length ? 'fail' : 'pass', 'spans ' + EXPECT.sw.spans.join(' / ') + (miss.length ? ' · missing ' + miss.join(', ') : ' all present'));
  }),
  T('AT-W01', 'SP-20-47', 'U1 project properties', 'test-ws-c10.mjs', 'data date of sw001 v1', '31/05/2010 08:00', 'exact', 'RUN', (ctx?: any) => {
    const s = needFile(ctx, 'sw001', 'sw001-v1'); if (s) return s;
    const t = num(ctx.files.sw001.project && ctx.files.sw001.project.CurTime) * 1000;
    return R(t === EXPECT.dataDate ? 'pass' : 'fail', 'data date ' + (t ? fmtMs(t) : 'missing'));
  }),
  T('AT-W02', 'SP-20-47', 'U2 stakeholder matrix', 'test-ws-c10.mjs', '10 x 30 = 300 class S, 30 x 30 = 900 class C', 'matrix sizes', 'exact', 'RUN', () => { // the matrix screen (F49) is the evidence; the Spider export has no stakeholder table
    const a = matrixGrid().flatMap((r?: any) => r.cells), s = a.find((c?: any) => c.score === 300), c = a.find((x?: any) => x.score === 900);
    return R(s && s.cls === 2 && c && c.cls === 3 ? 'pass' : 'fail', `10 x 30 = ${s && s.score} class ${s && (CLASS_LETTER as Record<string, any>)[s.cls]}, 30 x 30 = ${c && c.score} class ${c && (CLASS_LETTER as Record<string, any>)[c.cls]}`);
  }),
  T('AT-W03', 'SP-20-47', 'FinMat import', 'test-ws-c10.mjs', 'import counts', '54 activities, 15 milestones, 9 res, 137 asg', 'exact', 'RUN', (ctx?: any) => {
    const s = needFile(ctx, 'finmat', 'FinMat'); if (s) return s;
    const c = importCounts(ctx.files.finmat), e = EXPECT.mp, bad = ['activities', 'milestones', 'resources', 'assigns'].filter((k?: any) => (c as Record<string, any>)[k] !== (e as Record<string, any>)[k]);
    return R(bad.length ? 'fail' : 'pass', `${c.activities} activities, ${c.milestones} milestones, ${c.resources} res, ${c.assigns} asg` + (bad.length ? ' · differs: ' + bad.join(', ') : ''));
  }),
  T('AT-040', 'none yet', 'book, RCS scenarios 2 and 3', 'test-ws-c10.mjs', 'levelled duration vs the published book values', 'not worse than the book by 5 %', 'tolerance', 'BOOK', (ctx?: any) => {
    const sc = [['cf2', 's2'], ['cf3', 's3']].filter(([k]: any) => ctx.files && ctx.files[k]); if (!sc.length) return skip('House A scenario 2 / 3 fixtures absent');
    const rows = sc.flatMap(([k, s]: any) => benchHouseA(loaded(ctx.files[k]).project, s)).filter((r?: any) => r.result !== 'skip');
    const bad = rows.filter((r?: any) => r.result === 'fail');
    return R(bad.length ? 'warn' : 'pass', `${rows.length - bad.length} of ${rows.length} rows within tolerance` + (bad.length ? ' · BOOK only, never fails the build: ' + bad.map((r?: any) => r.id).join(', ') : ''));
  }),
  T('AT-S01', 'SP-19-05', 'j30.sm (PSPLIB j301_1)', 'test-engine.mjs', 'CPM bound and optimum', 'CPM 38 · optimum 43', 'exact', 'OURS', async (ctx?: any) => {
    const p = E.buildJ30(), cpm = E.solveCPM(p).makespan, opt = E.createOptimizer(p, { objective: 'time', seed: 12, iters: 20000 });
    while (opt.iter < (opt as any).total) { for (let i = 0; i < 400 && opt.iter < (opt as any).total; i++) opt.step(); await tick(ctx); }
    const best = opt.best.res.makespan;
    return R(best === 43 && cpm === 38 ? 'pass' : 'fail', `CPM ${cpm} · optimum ${best}`);
  }),
  T('AT-S02', 'SP-19-05', 'j12051_2.sm', 'test-engine.mjs', 'stored order replay', '227 d', 'exact', 'OURS', async (ctx?: any) => {
    const [sm, bo] = await Promise.all([ctx.readText('uploads/j12051_2.sm'), ctx.readText('best-order-227.json')]);
    if (!sm || !bo) return skip('j12051_2.sm / best-order-227.json not served');
    const stored = JSON.parse(bo), r = replayJ12051(E, sm, stored.order);
    return R(r.ok && r.mk === 227 && stored.mk === 227 ? 'pass' : 'fail', `replay ${r.mk} d (stored ${stored.mk}) · audit ${r.ok ? 'clean' : 'failed'}`);
  }),
  T('AT-S03', 'SP-19-05', 'engine self-tests', 'test-engine.mjs', 'engine self-tests', 'all pass', 'exact', 'OURS', () => {
    const t = E.runSelfTests(), bad = t.filter((x?: any) => !x.pass);
    return R(bad.length ? 'fail' : 'pass', `${t.length - bad.length} of ${t.length}` + (bad.length ? ' · ' + bad.map((x?: any) => x.id).join(', ') : ''));
  }),
  T('AT-S04', 'SP-19-05', 'DCMA suite', 'test-agent.mjs', 'DCMA health checks', 'strict DCMA 14: checks #1-#14 + 4 Solvarium extras', 'exact', 'OURS', () => {
    const p = E.buildConstruction(), f = runHealth(p, E.solveCPM(p)), n = f.filter((x?: any) => x.group === 'dcma').map((x?: any) => x.no).join();
    return R(n === '1,2,3,4,5,6,7,8,9,10,11,12,13,14' && f.length === 18 ? 'pass' : 'fail', '14 DCMA checks + ' + (f.length - 14) + ' extras');
  }),
  T('AT-S05', 'SP-19-05', 'synthetic Spider RSC examples', 'test-spider-rsc.mjs', 'levelling parity on synthetic networks', 'every row passes', 'exact', 'OURS', () => {
    const rows = benchSynthetic(), bad = rows.filter((r?: any) => r.result !== 'pass');
    return R(rows.length && !bad.length ? 'pass' : 'fail', `${rows.length - bad.length} of ${rows.length} rows` + (bad.length ? ' · ' + bad.map((r?: any) => r.id).join(', ') : ''));
  }),
];

const idKey = (id?: any) => { const m = /^AT-(\d+)(.*)$/.exec(id); return m ? [0, +m[1], m[2]] : [1, 0, id]; };
const idCmp = (a?: any, b?: any) => { const x = idKey(a), y = idKey(b); return x[0] - y[0] || x[1] - y[1] || (x[2] < y[2] ? -1 : x[2] > y[2] ? 1 : 0); };
const covered = (c?: any) => T(c.id, c.req, c.source, c.test ? c.test.script : 'not yet written', c.check, c.expected, c.cls, c.basis, (ctx?: any) => {
  if (c.id === 'AT-027') return { status: 'retired', detail: 'retired requirement, the id is kept' };
  if (!c.test) return R('todo', 'not yet automated');
  const done = ctx.testResults && ctx.testResults[c.test.script];
  if (done === undefined) return skip('covered by ' + c.test.script + ' (' + c.test.marker.slice(0, 40) + '): npm run test:acceptance runs it');
  return R(done ? 'pass' : 'fail', c.test.script + (done ? ' passes' : ' FAILS') + ' (' + c.test.marker.slice(0, 40) + ')');
});
const withTest = (t?: any) => ({ ...t, test: t.test || null, inproc: true });
export const REGISTER = [...INPROC.map(withTest), ...CATALOGUE.map((c?: any) => ({ ...covered(c), test: c.test, inproc: false }))].sort((a?: any, b?: any) => idCmp(a.id, b.id));

/** the register's own honesty rules: unique ids, the whole range AT-001..AT-110, a cited test file exists and holds its marker, and no row
 * reports PASS from nothing (a PASS needs a runner or a cited test). readScript(name) -> text | null. Returns the list of violations. */
export function integrity(results?: any, readScript?: any, register = REGISTER) {
  const bad: any[] = [], seen = new Set<any>();
  for (const t of register) { if (seen.has(t.id)) bad.push(t.id + ': id used twice'); seen.add(t.id); }
  for (let i = 1; i <= 110; i++) { const id = 'AT-' + String(i).padStart(3, '0'); if (!seen.has(id)) bad.push(id + ': missing from the register'); }
  const by = Object.fromEntries((results || []).map((r?: any) => [r.id, r]));
  for (const t of register) {
    if (t.test) { const text = readScript(t.test.script); if (text == null) bad.push(t.id + ': test ' + t.test.script + ' not found'); else if (!text.includes(t.test.marker)) bad.push(t.id + ': marker not found in ' + t.test.script); }
    if (by[t.id] && by[t.id].status === 'pass' && !t.test && !t.inproc) bad.push(t.id + ': marked passed but has no test');
  }
  return bad;
}

export async function runAll(ctx0: any = {}, { ids = null, onResult = null }: any = {}) {
  const ctx = { golden: houseALike(), files: {}, readText: async () => null, ...ctx0 };
  const out: any[] = [];
  for (const t of REGISTER) {
    if (ids && !ids.includes(t.id)) continue;
    const t0 = Date.now();
    let r: any;
    try { r = await t.run(ctx); } catch (e: any) { r = R('fail', 'error: ' + ((e && e.message) || e)); }
    const row = { id: t.id, ...r, ms: Date.now() - t0 };
    out.push(row); if (onResult) onResult(row);
    await tick(ctx);
  }
  return out;
}

export function summarize(results?: any) {
  const c = { pass: 0, fail: 0, skip: 0, warn: 0, todo: 0, retired: 0 };
  for (const r of results) (c as Record<string, any>)[r.status] = ((c as Record<string, any>)[r.status] || 0) + 1;
  return { ...c, run: c.pass + c.fail + c.warn, total: results.length, ms: results.reduce((s?: any, r?: any) => s + (r.ms || 0), 0) };
}

/** a requirement id (SP-nn-nn) resolved against the feature descriptors: a Hub card, 'none yet', or Retired (id -> reason) */
export function resolveReq(id?: any, features?: any, retired: any = {}) {
  if (retired && retired[id] != null) return { state: 'retired', reason: retired[id] };
  const cards = (features || []).filter((f?: any) => (f.stories || []).includes(id)).map((f?: any) => f.id);
  return cards.length ? { state: 'card', cards } : { state: 'none' };
}

/** success-metric gauges (PRD 1.4). value null = not measured by the app. rcsRows = rows of levelBench */
export function metrics(results?: any, rcsRows: any = [], ci: any = null) {
  const run = results.filter((r?: any) => r.status === 'pass' || r.status === 'fail'), pass = run.filter((r?: any) => r.status === 'pass').length;
  const gm = goalMeter(rcsRows);
  return {
    pass: { value: run.length ? Math.floor(pass / run.length * 1000) / 10 : null, target: 100, note: `${pass} of ${run.length} run` },
    rcs: { value: gm.evaluated ? gm.pct : null, target: 90, note: `${gm.pass + gm.within} of ${gm.evaluated}` + (gm.worst ? ` · worst ${gm.worst.id} ${gm.worst.pct}%` : '') },
    first: { value: null, target: 30, note: 'not measured by the app: the first-project tutorial run measures it' },
    ci: { value: ci ? ci.suites.length - ci.missing.length : null, target: ci ? ci.suites.length : null, note: ci ? `${ci.suites.length - ci.missing.length} of ${ci.suites.length} suites in .github/workflows/test.yml have their npm script` + (ci.build ? ' + build' : '') + ' (green on the last push: read it on the repository)' : 'not read' },
    tsv: { value: null, target: 0, note: 'TSV import fidelity needs the 12-table file and the importer' },
  };
}

export const LICENCES = [
  { dataset: 'Golden set (synthetic stand-in)', origin: 'generated in goldenSet.js, seeded', licence: 'project licence, no vendor text or data' },
  { dataset: 'Riverside construction demo', origin: 'engine.js buildConstruction', licence: 'project licence' },
  { dataset: 'PSPLIB j30 / j120 (j301_1, j12051_2)', origin: 'PSPLIB benchmark library', licence: 'public benchmark, free for research use' },
  { dataset: 'Real Spider / P6 exports (House A, sw001, FinMat)', origin: 'the owner, loaded in the window only', licence: 'client data: never stored in the repository' },
];

export function toMarkdown(results?: any) {
  const by = Object.fromEntries(results.map((r?: any) => [r.id, r])), s = summarize(results);
  const rows = REGISTER.map((t?: any) => { const r = by[t.id]; return `| ${t.id} | ${t.req} | ${t.check} | ${t.expected} | ${t.cls} | ${t.basis} | ${r ? r.status.toUpperCase() : '-'} | ${r ? r.detail.replace(/\|/g, '/') : ''} |`; });
  return ['# Acceptance run', '', `${s.pass} pass, ${s.fail} fail, ${s.warn} warn, ${s.skip} skip of ${s.total}`, '', '| AT | Req | Check | Expected | Class | Basis | Status | Detail |', '|---|---|---|---|---|---|---|---|', ...rows].join('\n');
}
