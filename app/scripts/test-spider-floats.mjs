// Spider Project float set on the minute CPM (engine roadmap step 3): total / finish / free / super / flex float in hours AND
// days, negative families, criticality, calendar-day counts, project / WBS duration, and the plumbing the app calls
// (the Spider source kept on the project, spiderAnalysis(project)).
//
// Part 1  synthetic Spider JSON with hand-computed numbers (2024-01-01 is a Monday; CAL = Mon-Fri 8-12 + 13-17, RC = 8-16, so
//         CAL AND RC works 7 h a day). Every expectation below was worked out on paper first (the comments show how).
// Part 2  the plumbing: reduced source on the project, versions clone it, scenarios drop it, spiderAnalysis(project).
// Part 3  optional gate against the owner's real Spider exports (AIRL_SPIDER_DIR + AIRL_SPIDER_MAP / fixtures.local.json, the keys
//         in fixtures.mjs SPIDER_FLOAT_KEYS); SKIPs without them. Every [H] of the Spider notes that the data can settle is pinned here
//         with the evidence it stands on; what the data cannot settle is listed in HANDOFF.md ('Spider float set').
//
// Usage: npm run test:spider-floats
import { existsSync, readFileSync } from 'node:fs';
import * as NW from '../src/analysis/parity/network.js';
import { solveTimeCpm } from '../src/analysis/parity/timeCpm.js';
import * as API from '../src/analysis/parity/api.js';
import * as SP from '../src/io/spider.js';
import * as E from '../src/engine/engine.js';
import { createStore } from '../src/projects/store.js';
import { scenarioActions } from '../src/state/scenarios.js';
import { build, act, link, sd, iso } from './spider-synth.mjs';
import { spiderFloatFixture, SPIDER_FLOAT_KEYS, SPIDER_LEVELLED_KEYS, SPIDER_LEVELLED_GENDEP_KEYS } from './fixtures.mjs';

const SPF_CACHE = {}; let spfErr = null;
try { SPF_CACHE.m = await import('../src/analysis/parity/spiderFloats.js'); } catch (e) { spfErr = e; }
function SPF() { if (!SPF_CACHE.m) throw new Error('analysis/parity/spiderFloats.js is missing: ' + (spfErr && spfErr.message)); return SPF_CACHE.m; }

let fails = 0, passes = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); c ? passes++ : fails++; };
const t = async (name, fn) => {
  console.log(name);
  try { await fn(); } catch (e) { ok(false, name + ' threw: ' + String((e && e.message) || e).split('\n')[0]); }
};
const eq = (a, b, m) => ok(a === b, `${m}${a === b ? '' : `  [got ${a}, want ${b}]`}`);
const near = (a, b, m, tol = 1e-6) => ok(typeof a === 'number' && Math.abs(a - b) <= tol, `${m}${typeof a === 'number' && Math.abs(a - b) <= tol ? '' : `  [got ${a}, want ${b}]`}`);

// run: solve a synthetic Spider export; F(code) = the float row of an activity, R(code) = its dates
function run(spj, o) {
  const net = NW.networkFromSpider(spj, o);
  const res = solveTimeCpm(net);
  const ix = {}; net.tasks.forEach((tk, i) => { ix[tk.code] = i; });
  const F = (code) => { if (!res.floats) throw new Error('solveTimeCpm returns no res.floats'); return res.floats[ix[code]]; };
  const R = (code) => ({ ES: iso(res.ES[ix[code]]), EF: iso(res.EF[ix[code]]), LS: iso(res.LS[ix[code]]), LF: iso(res.LF[ix[code]]) });
  return { net, res, F, R, ix };
}

// ---------------------------------------------------------------- 1. SS + FF links: the activity can stretch (Super / Flex)
// A(16) -> B(40) with SS 8 h and FF 8 h. 'w' = working hours after Mon 08:00 on CAL (Mon 0-8, Tue 8-16, Wed 16-24, Thu 24-32, Fri 32-40, Mon 8 Jan 40-48).
// Forward: B starts by the SS link at w8 (Tue 08:00), ends w48 (Mon 8 Jan 17:00); the FF link (A.EF w16 + 8 = 24) is slack. Backward: B terminal, LS w8;
// A: SS bounds its finish at w0 + 16 = 16, FF at w48 - 8 = 40, so LF = w16 and TF = 0 (critical through the SS link).
// Super reserve = the finish A can reach when the SS link is ignored (A starts at its ES and stretches): FF bound w40, so 40 - 16 = 24 h.
await t('stretch: A -> B (SS 8 h + FF 8 h): total float 0, free float 0, but flex finish 24 h and super reserve 24 h', () => {
  const { F, R } = run(build({ acts: [act('A', 16), act('B', 40)], links: [link('A', 'B', 'SS', 8), link('A', 'B', 'FF', 8)] }));
  eq(R('B').ES, '2024-01-02 08:00', 'B starts Tue 08:00 (SS 8 h after A starts)'); eq(R('B').EF, '2024-01-08 17:00', 'B ends Mon 8 Jan 17:00 = project finish');
  const a = F('A');
  near(a.tfH, 0, 'A total float 0'); eq(a.critical, true, 'A is critical (SS link)'); near(a.finFloatH, 0, 'A finish float 0');
  near(a.freeH, 0, 'A free float 0 (the SS link is tight)'); near(a.freeBy.SS, 0, 'A free float over the SS link 0'); near(a.freeBy.FF, 24, 'A free float over the FF link 24 h');
  near(a.flexFinH, 24, 'A flex finish 24 h (finish-type links only: FF slack B.EF - (A.EF + 8 h) = 48 - 24)');
  near(a.superH, 24, 'A super reserve 24 h (FF bound at w40, SS ignored)'); near(a.superOwnH, 24, 'A super reserve over the successors\' own late finish 24 h');
  near(a.flexStartH, 0, 'A flex start 0 (no predecessor)');
  const b = F('B'); near(b.superH, 0, 'B (terminal) super reserve 0'); near(b.flexFinH, 0, 'B flex finish 0'); near(b.flexStartH, 0, 'B flex start 0 (starts exactly at the SS bound)');
});

// ---------------------------------------------------------------- 2. the super reserve accumulates along FF links, SuperNeg (own) does not
// A(16) -> B(16) -> C(40), each pair SS 8 + FF 8. Forward: A w0-16, B w8-24, C w16-56 (finish Tue 9 Jan 17:00). All three are critical through the SS chain.
// Super: C terminal 0; B: FF bound = Super-LF(C) - 8 = 56 - 8 = 48, so 48 - 24 = 24; A: FF bound = Super-LF(B) - 8 = 48 - 8 = 40, so 40 - 16 = 24 (chained).
// Own (SuperNeg): A uses B's NORMAL late finish (w24): 24 - 8 = 16, so 16 - 16 = 0; B uses C's normal LF (56): 56 - 8 - 24 = 24.
await t('chain: the super reserve accumulates along FF links, the "own" super reserve does not', () => {
  const { F } = run(build({ acts: [act('A', 16), act('B', 16), act('C', 40)], links: [link('A', 'B', 'SS', 8), link('A', 'B', 'FF', 8), link('B', 'C', 'SS', 8), link('B', 'C', 'FF', 8)] }));
  for (const c of ['A', 'B', 'C']) near(F(c).tfH, 0, c + ' total float 0');
  near(F('C').superH, 0, 'C super 0'); near(F('B').superH, 24, 'B super 24 h'); near(F('A').superH, 24, 'A super 24 h (B\'s super reserve is passed on through the FF link)');
  near(F('B').superOwnH, 24, 'B super (own) 24 h'); near(F('A').superOwnH, 0, 'A super (own) 0: only B\'s normal late finish counts');
});

// ---------------------------------------------------------------- 3. milestones have no super / flex reserve
await t('milestone: super and flex reserves are 0 (free float is kept)', () => {
  const { F, R } = run(build({ acts: [act('A', 8), act('M', 0), act('L', 40)], links: [link('A', 'M')] }));
  eq(R('M').ES, '2024-01-01 17:00', 'M stays at 17:00');
  const m = F('M'); near(m.tfH, 32, 'M total float 32 h');
  near(m.superH, 0, 'M super 0'); near(m.superOwnH, 0, 'M super (own) 0'); near(m.flexFinH, 0, 'M flex finish 0'); near(m.flexStartH, 0, 'M flex start 0'); near(m.freeH, 32, 'M free float 32 h (terminal: project finish - EF)');
  near(F('A').superH, 32, 'A super 32 h (the milestone\'s late start is the bound)');
});

// ---------------------------------------------------------------- 4. effective calendar: total float in 7 h days, everything else in the plain calendar
// A(14 h, resource on RC) -> B(16) and L(80): A works 7 h a day. TF(A) = 42 h = 42 / 7 = 6 days; B (8 h calendar): TF 49 h = 6.125 days.
// Super(A) is counted in A's plain calendar (CAL, 8 h): Super-LF = plain finish at B's late start Thu 11 Jan 08:00 = Wed 10 Jan 17:00 = w64, EF(A) Tue 2 Jan 16:00 = w15, so 49 h = 6.125 days.
await t('effective calendar: total float counts 7 h days, super / flex / free count the plain calendar and 8 h days', () => {
  const { F } = run(build({ acts: [act('A', 14), act('B', 16), act('L', 80)], links: [link('A', 'B')], over: { assigns: [{ OperCode: 'A', ResCode: 'R1' }] } }));
  const a = F('A');
  near(a.tfH, 42, 'A total float 42 h'); near(a.tfD, 6, 'A total float 6 days (42 h / 7 h, the effective calendar)'); near(a.finFloatH, 42, 'A finish float 42 h'); near(a.finFloatD, 6, 'A finish float 6 days');
  near(a.superH, 49, 'A super reserve 49 h (plain calendar)'); near(a.superD, 6.125, 'A super reserve 6.125 days (49 h / 8 h)');
  const b = F('B'); near(b.tfH, 49, 'B total float 49 h'); near(b.tfD, 6.125, 'B total float 6.125 days'); near(b.superH, 49, 'B super 49 h'); near(b.flexFinH, 49, 'B flex finish 49 h (terminal)'); near(b.freeH, 49, 'B free float 49 h');
});

// A(16 h, RC) -> B(8 h) with StartDir Mon 15 Jan 08:00: the pattern of the 99-activity sample. Free float is the plain-calendar distance (62 h) capped by the total float (54 h, effective calendar); its days are 8 h days (6.75);
// the flex finish and the super reserve are in the plain calendar (62 h = 7.75 days); B's flex start is the gap its StartDir creates (62 h).
await t('free float: plain distance capped by the total float, days in the plain mean day; flex start sees the StartDir gap', () => {
  const { F, R } = run(build({ acts: [act('A', 16), act('B', 8, { StartDir: sd(2024, 1, 15, 8) })], links: [link('A', 'B')], over: { assigns: [{ OperCode: 'A', ResCode: 'R1' }] } }));
  eq(R('A').EF, '2024-01-03 10:00', 'A (7 h days) ends Wed 3 Jan 10:00'); eq(R('B').ES, '2024-01-15 08:00', 'B starts at its StartDir');
  const a = F('A');
  near(a.tfH, 54, 'A total float 54 h'); near(a.tfD, 54 / 7, 'A total float 54 / 7 days'); near(a.freeH, 54, 'A free float 54 h (effective calendar)'); near(a.freeD, 6.75, 'A free float 6.75 days (54 h / 8 h)');
  near(a.flexFinH, 62, 'A flex finish 62 h (plain calendar)'); near(a.flexFinD, 7.75, 'A flex finish 7.75 days'); near(a.superH, 62, 'A super 62 h'); near(a.superD, 7.75, 'A super 7.75 days');
  const b = F('B'); near(b.flexStartH, 62, 'B flex start 62 h (ES - the finish of A, plain calendar)'); near(b.flexStartD, 7.75, 'B flex start 7.75 days');
});

// ---------------------------------------------------------------- 5. hammock
// (the hammock test of test-spider-minute-cpm.mjs: H2 on RC, EF Tue 16:00, TF 21 h in the effective calendar, free float 25 h in the plain calendar)
await t('hammock: super / flex / free float are the plain-calendar distance to the project finish', () => {
  const { F } = run(build({
    acts: [act('A', 8), act('B', 8), act('LONG', 40), act('H2', 100, { DPH: 'Hammock' })],
    links: [link('A', 'B'), link('A', 'H2', 'SS'), link('B', 'H2', 'FF')], over: { assigns: [{ OperCode: 'H2', ResCode: 'R1' }] },
  }));
  const h = F('H2');
  near(h.tfH, 21, 'H2 total float 21 h'); near(h.tfD, 3, 'H2 total float 3 days (21 h / 7 h)'); near(h.finFloatH, 21, 'H2 finish float 21 h (late finish from B)');
  for (const k of ['superH', 'superOwnH', 'flexFinH', 'flexStartH']) near(h[k], 25, 'H2 ' + k + ' 25 h (Tue 16:00 -> Fri 17:00 in the plain calendar)');
  near(h.freeH, 21, 'H2 free float 21 h: the plain-calendar distance (25 h) capped by its total float (21 h)'); near(h.freeD, 21 / 8, 'H2 free float days = 21 h / 8 h (plain mean day)');
  eq(h.hammock, true, 'the row says it is a hammock');
  // the export fields: Spider writes a hammock's super / flex reserves in hours only (the days blank), its free float in both (FinMat X6: Super / SuperNeg / FlexStart /
  // FlexFin H = 91, their D blank, FreeD = 11.375 = 91 / 8)
  const x = SPF().spiderExportFields(h);
  ok(x.ReservSuperH === 25 && x.f_ReservSuperNegH === 25 && x.f_FlexStartH === 25 && x.f_FlexFinH === 25, 'H2 export: super / flex hours 25');
  ok(['ReservSuperD', 'f_ReservSuperNegD', 'f_FlexStartD', 'f_FlexFinD'].every(k => x[k] === ''), 'H2 export: super / flex days blank: ' + ['ReservSuperD', 'f_ReservSuperNegD', 'f_FlexStartD', 'f_FlexFinD'].map(k => x[k]).join(', '));
  near(x.f_FreeReservD, 21 / 8, 'H2 export: free float days written (21 h / 8 h)'); near(x.ReservD, 3, 'H2 export: total float days written');
});

// ---------------------------------------------------------------- 6. free float per link type
// P(16): P->X FS (X StartDir Fri 08:00): 32 - 16 = 16;  P->Y SS 8 h (Y StartDir Wed 08:00): 16 - (0 + 8) = 8;  P->Z FF (Z 8 h, StartDir Thu 08:00, EF w32): 32 - 16 = 16;
// P->W SF (W 8 h, StartDir Wed 08:00, EF w24): 24 - 0 = 24 (the successor's EARLY finish, not its late finish).
await t('free float per link type: FS 16, SS 8, FF 16, SF 24; the smallest wins', () => {
  const { F } = run(build({
    acts: [act('P', 16), act('X', 8, { StartDir: sd(2024, 1, 5, 8) }), act('Y', 8, { StartDir: sd(2024, 1, 3, 8) }), act('Z', 8, { StartDir: sd(2024, 1, 4, 8) }), act('W', 8, { StartDir: sd(2024, 1, 3, 8) })],
    links: [link('P', 'X', 'FS'), link('P', 'Y', 'SS', 8), link('P', 'Z', 'FF'), link('P', 'W', 'SF')],
  }));
  const p = F('P'); // freeBy: hours per link type
  near(p.freeBy.FS, 16, 'free float over the FS link 16 h'); near(p.freeBy.SS, 8, 'over the SS link 8 h'); near(p.freeBy.FF, 16, 'over the FF link 16 h'); near(p.freeBy.SF, 24, 'over the SF link 24 h (successor early finish)');
  near(p.freeH, 8, 'free float 8 h = the smallest');
});

// ---------------------------------------------------------------- 7. negative float under a FinDir ceiling
// A(16) FinDir Mon 17:00, L(40): EF(A) = Tue 17:00 (w16), the ceiling is w8: TF = (8 - 16) - 0 = -8 h. The signed families are -8 h, the clipped 'Reserv' is 0.
// [pinned by this test and by the Spider reference engine's unit test 'FinDir 01/05/26 16:00 on a 16 h activity -> TF -8 h'; no export has a binding FinDir]
await t('negative float: signed total / finish / start / super reserves under a FinDir ceiling, clipped export field', () => {
  const { F, R } = run(build({ acts: [act('A', 16, { FinDir: sd(2024, 1, 1, 17) }), act('L', 40)] }));
  eq(R('A').LF, '2024-01-01 17:00', 'A late finish = FinDir Mon 17:00'); eq(R('A').EF, '2024-01-02 17:00', 'A early finish unchanged (soft ceiling)');
  const a = F('A');
  near(a.tfH, -8, 'A total float -8 h'); near(a.finFloatH, -8, 'A finish float -8 h'); near(a.tfD, -1, 'A total float -1 day'); near(a.superH, -8, 'A super reserve -8 h (signed)'); near(a.superOwnH, -8, 'A super reserve (own) -8 h');
  eq(a.critical, true, 'A is critical'); eq(a.critType, 'M', 'critical type M (negative float: Spider probes CPM20_FNL / CPM48_FNL_pred_chain, test-sch003-nlt.mjs)');
  const ex = SPF().spiderExportFields(a);
  near(ex.Reserv, 0, 'export Reserv is clipped at 0'); near(ex.f_ReservNegStartH, -8, 'f_ReservNegStartH -8'); near(ex.f_ReservNegFinH, -8, 'f_ReservNegFinH -8'); near(ex.f_ReservSuperNegH, -8, 'f_ReservSuperNegH -8'); near(ex.ReservSuperH, 0, 'ReservSuperH clipped at 0');
  near(F('L').tfH, 0, 'L total float 0');
});

// ---------------------------------------------------------------- 8. criticality
await t('critical: float <= 0.01 h (36 s), type P; second resolution', () => {
  const { F } = run(build({ acts: [act('L', 40), act('A', 39.99), act('B', 39.98)] }), { unit: 1000 });
  near(F('A').tfH, 0.01, 'A float 0.01 h'); eq(F('A').critical, true, 'A (0.01 h float) is critical'); eq(F('A').critType, 'P', 'A is type P');
  near(F('B').tfH, 0.02, 'B float 0.02 h'); eq(F('B').critical, false, 'B (0.02 h float) is not critical'); eq(F('B').critType, null, 'B has no critical type');
  eq(F('L').critical, true, 'L critical');
});

// ---------------------------------------------------------------- 9. calendar days (f_ReservNumDays rule, NumDays)
// A(16), L(32): A ES Mon 08:00 EF Tue 17:00, LS Wed 08:00 (w16), LF = finish Thu 17:00 (w32). Days with working time in [ES, EF) = Mon, Tue (2); in [ES, LS) = Mon, Tue (2: Wed 08:00 is
// the end of the interval); in [EF, LF) = Wed, Thu (2).
await t('calendar days: days with working time in [ES, EF), [ES, LS) and [EF, LF)', () => {
  const { F } = run(build({ acts: [act('A', 16), act('L', 32), act('M', 0)], links: [link('A', 'M')] }));
  const a = F('A'); eq(a.numDays, 2, 'NumDays 2 (Mon, Tue)'); eq(a.reservNumDays, 2, 'f_ReservNumDays 2 (Mon, Tue; the LS day is not counted when LS is its first working instant)'); eq(a.reservFinNumDays, 2, 'f_ReservFinNumDays 2 (Wed, Thu)');
  eq(F('M').numDays, 0, 'a milestone has no NumDays');
  const l = F('L'); eq(l.reservNumDays, 0, 'critical activity: no reserve days');
});
await t('calendar days: a late start inside a shift counts that day', () => {
  // A(16) with L(37): LF w37 (Fri 5 Jan 17:00 is w40; w37 = Fri 14:00). Not needed: use a start inside the shift: A(15) LS = LF - 15
  const { F, R } = run(build({ acts: [act('A', 15), act('L', 32)] }));
  eq(R('A').LS, '2024-01-03 09:00', 'A late start Wed 09:00 (w17)');
  eq(F('A').reservNumDays, 3, 'Mon, Tue, and Wed (08:00-09:00 is before LS) = 3 days');
});

// ---------------------------------------------------------------- 10. project / WBS duration = the union of the working time of the activities
// P(16) and Q(14 h on RC, 7 h days) both run Mon 08:00 - Tue 17:00 / Tue 16:00; R(8) follows Q after an 8 h lag (Wed 16:00 - Thu 16:00).
// Union of their working time: Mon + Tue (16 h; Q's working time is inside P's) + R's 8 h = 24 h = 3 days, 4 days touched. Not the sum of durations (38 h) and not the elapsed span (31 h).
await t('project duration: the union of working time of all activities (24 h), not the sum (38 h) or the elapsed span (31 h)', () => {
  const { res, net, ix, R } = run(build({ acts: [act('P', 16), act('Q', 14), act('R', 8)], links: [link('Q', 'R', 'FS', 8)], over: { assigns: [{ OperCode: 'Q', ResCode: 'R1' }] } }));
  eq(R('R').ES, '2024-01-03 16:00', 'R starts Wed 16:00 (8 h after Q)'); eq(R('R').EF, '2024-01-04 16:00', 'R ends Thu 16:00');
  const p = res.project; if (!p) throw new Error('solveTimeCpm returns no res.project');
  near(p.durPlanH, 24, 'DurPlan 24 h'); near(p.durPlanD, 3, 'DurPlanD 3 days (24 h / project mean day 8)'); eq(p.numDays, 4, 'NumDays 4 (Mon-Thu)');
  eq(iso(p.ES), '2024-01-01 08:00', 'project start'); eq(iso(p.EF), '2024-01-04 16:00', 'project finish');
  const node = SPF().spiderSummary(net, res, ['Q', 'R'].map(c => ix[c]));
  near(node.durPlanH, 22, 'node {Q, R}: 14 + 8 = 22 h'); eq(node.numDays, 4, 'node {Q, R} touches 4 days');
});

// ---------------------------------------------------------------- 10b. WBS nodes, the BSC path and the Level order
// ROOT (BSC 0) holds everything, N1 (BSC 1) holds P and Q, N2 (BSC 2) holds R: N1 = 16 h (Q works inside P's hours), N2 = 8 h, ROOT = 24 h; 2 / 2 / 4 days.
const wbsOver = (bsc) => ({
  assigns: [{ OperCode: 'Q', ResCode: 'R1' }],
  wbs: [{ Code: 'S' }],
  wbsCont: [{ StructCode: 'S', Code: 'ROOT', Name: 'Project', Level: '1', ...(bsc ? { BSC: '0' } : {}) }, { StructCode: 'S', Code: 'N1', Name: 'First', Level: '2', ...(bsc ? { BSC: '1' } : {}) }, { StructCode: 'S', Code: 'N2', Name: 'Second', Level: '2', ...(bsc ? { BSC: '2' } : {}) }],
  wbsObjects: [{ StructCode: 'S', ObjCode: 'P', ParentCode: 'N1' }, { StructCode: 'S', ObjCode: 'Q', ParentCode: 'N1' }, { StructCode: 'S', ObjCode: 'R', ParentCode: 'N2' }],
});
for (const [what, bsc] of [['BSC path', true], ['Level order (no BSC)', false]]) {
  await t('WBS summaries by ' + what, () => {
    const { project } = SP.spiderToProject(build({ acts: [act('P', 16), act('Q', 14), act('R', 8)], links: [link('Q', 'R', 'FS', 8)], over: wbsOver(bsc) }));
    const a = API.spiderAnalysis(project);
    const w = Object.fromEntries(a.wbs.map(x => [x.code, x.summary]));
    near(w.ROOT.durPlanH, 24, 'ROOT 24 h'); near(w.N1.durPlanH, 16, 'N1 16 h (the union, not 30)'); near(w.N2.durPlanH, 8, 'N2 8 h');
    eq(w.ROOT.numDays, 4, 'ROOT touches 4 days'); eq(w.N1.numDays, 2, 'N1 2 days'); eq(w.N2.numDays, 2, 'N2 2 days (Wed 16:00-17:00 and Thu)');
    near(w.N1.durPlanD, 2, 'N1 2 days of 8 h'); near(w.ROOT.reservH, 0, 'ROOT reserve 0 (Q is critical)');
  });
}
await t('floats: false skips the float set and the summary, the dates do not change', () => {
  const spj = build({ acts: [act('A', 16), act('B', 8)], links: [link('A', 'B')] });
  const net = NW.networkFromSpider(spj), full = solveTimeCpm(net), lite = solveTimeCpm(net, { floats: false });
  ok(lite.ok && lite.floats === null && lite.project === null, 'no floats, no project summary');
  ok(JSON.stringify([...lite.ES]) === JSON.stringify([...full.ES]) && JSON.stringify([...lite.LF]) === JSON.stringify([...full.LF]) && lite.finish === full.finish, 'dates and finish identical');
  ok(Array.isArray(full.floats) && full.project && full.project.durPlanH > 0, 'the default run returns both');
});
await t('the reduced Spider source schedules exactly like the full file (calendars, resources, hammock, StartDir, FinDir kept)', () => {
  const spj = build({
    acts: [act('A', 16), act('B', 8, { StartDir: sd(2024, 1, 15, 8) }), act('H', 100, { DPH: 'Hammock' }), act('F', 16, { FinDir: sd(2024, 1, 3, 12) })],
    links: [link('A', 'B'), link('A', 'H', 'SS'), link('B', 'H', 'FF')],
    over: { assigns: [{ OperCode: 'A', ResCode: 'R1' }], excepts: [{ Code: 'XM', Name: 'Holiday', Start: sd(2024, 1, 9), Fin: sd(2024, 1, 10), WeekCode: '0', f_IsRisk: 'No' }], calendarsExcepts: [{ Except: 'XM', Calen: 'CAL' }], monteCarlo: [{ x: '1' }] },
  });
  const a = run(spj), b = run(SP.reduceSpiderSource(spj));
  for (const code of ['A', 'B', 'H', 'F']) {
    eq(JSON.stringify(b.R(code)), JSON.stringify(a.R(code)), code + ': ES / EF / LS / LF identical');
    eq(JSON.stringify(b.F(code), (k, v) => (k === 'name' ? undefined : v)), JSON.stringify(a.F(code), (k, v) => (k === 'name' ? undefined : v)), code + ': float set identical');
  }
});

// ---------------------------------------------------------------- 11. export-shaped fields
await t('spiderExportFields maps a row to the names of the Spider export (hours and days)', () => {
  const { F } = run(build({ acts: [act('A', 14), act('B', 16), act('L', 80)], links: [link('A', 'B')], over: { assigns: [{ OperCode: 'A', ResCode: 'R1' }] } }));
  const x = SPF().spiderExportFields(F('A'));
  near(x.Reserv, 42, 'Reserv 42'); near(x.ReservD, 6, 'ReservD 6'); near(x.ReservFinH, 42, 'ReservFinH 42'); near(x.ReservFinD, 6, 'ReservFinD 6'); near(x.ReservSuperH, 49, 'ReservSuperH 49'); near(x.ReservSuperD, 6.125, 'ReservSuperD 6.125');
  near(x.f_FreeReservH, 0, 'f_FreeReservH 0'); near(x.f_ReservNegStartH, 42, 'f_ReservNegStartH 42'); near(x.f_ReservNegFinH, 42, 'f_ReservNegFinH 42'); eq(x.f_ReservNumDays, 6, 'f_ReservNumDays 6 (Mon 1 - Fri 5 and Mon 8 Jan; LS is Tue 9 Jan 08:00)'); eq(x.NumDays, 2, 'NumDays');
  eq(x.f_Critical, '', 'f_Critical empty when not critical'); eq(SPF().spiderExportFields(F('L')).f_Critical, '1', 'f_Critical "1" when critical'); eq(SPF().spiderExportFields(F('L')).f_CritType, 'P', 'f_CritType P');
});

// ---------------------------------------------------------------- part 2: plumbing
console.log('\n--- plumbing: the Spider source on the open project ---');
const SYN = () => build({ acts: [act('A', 16, { Start: sd(2024, 1, 1, 8) }), act('B', 8, { Start: sd(2024, 1, 3, 8) }), act('L', 40)], links: [link('A', 'B')] });
await t('import keeps a reduced Spider source on the project (small, JSON-safe, no heavy tables)', () => {
  const big = SYN(); big.monteCarlo = Array.from({ length: 5000 }, (_, i) => ({ Iter: String(i), Fin: '01/01/24  00:00:00' })); big.reportLayouts = [{ x: 'y'.repeat(20000) }];
  const { project, meta } = SP.spiderToProject(big);
  const s = project.spiderSource;
  ok(!!s && Array.isArray(s.activities) && Array.isArray(s.links) && Array.isArray(s.calendars) && Array.isArray(s.weeks) && Array.isArray(s.days), 'project.spiderSource has activities, links, calendars, weeks and days');
  ok(!s.monteCarlo && !s.reportLayouts, 'the Monte Carlo and layout tables are not kept');
  ok(JSON.stringify(s).length < 20000, 'the kept source is small (' + JSON.stringify(s).length + ' chars)');
  ok(JSON.parse(JSON.stringify(s)).activities.length === 3, 'it survives a JSON round trip');
  ok(meta.spiderSource === s || (meta.spiderSource && meta.spiderSource.activities.length === 3), 'meta.spiderSource points at it too');
  ok(typeof project.spiderFp === 'string' && project.spiderFp.length > 0, 'a fingerprint of the day-grid project is kept to detect later edits');
});
await t('a very large Spider file is not kept in full: columns exported for display first, then nothing (size guard)', () => {
  const spj = SYN(); spj.activities.forEach((a, i) => { a.Reserv = '8'; a.f_FlexFinH = '4'; a.f_Critical = ''; });
  const full = SP.reduceSpiderSource(spj), logic = SP.reduceSpiderSource(spj, { soft: 1000, max: 1e9 }), none = SP.reduceSpiderSource(spj, { soft: 1000, max: 2000 });
  eq(full.kept, 'full', 'under the soft limit: kept in full'); ok(full.activities[0].Reserv === '8' && full.activities[0].f_FlexFinH === '4', 'the exported float columns are kept');
  eq(logic.kept, 'logic', 'over the soft limit: logic columns only'); ok(logic.activities[0].Reserv === undefined && logic.activities[0].DurPlan !== undefined && logic.calendars.length === full.calendars.length, 'no exported columns, durations and calendars kept');
  eq(none, null, 'over the hard limit: nothing is kept');
  const a = run(logic), b = run(full);
  for (const c of ['A', 'B', 'L']) eq(JSON.stringify(a.R(c)) + JSON.stringify(a.F(c).tf), JSON.stringify(b.R(c)) + JSON.stringify(b.F(c).tf), c + ': the logic-only source schedules identically');
  const big = SYN(); big.activities = Array.from({ length: 9000 }, (_, i) => act('X' + i, 8, { Name: 'Activity name that is long enough to make the retained source big ' + i, Start: sd(2024, 1, 1, 8), Reserv: '8', ReservD: '1', f_FlexFinH: '4', f_FreeReservH: '2', AlapStart: sd(2024, 2, 1, 8), AlapFin: sd(2024, 2, 2, 8), Fin: sd(2024, 1, 2, 17) })); big.links = [];
  const r = SP.spiderToProject(big);
  ok(r.project.spiderSource === undefined && r.project.spiderFp === undefined && r.meta.spiderSourceKept === 'none', '9000 activities: not kept (' + r.meta.spiderSourceKept + ')');
  ok(r.meta.warnings.some(w => /too large to keep/.test(w)), 'a warning says so'); eq(API.spiderAnalysis(r.project), null, 'spiderAnalysis -> null');
});
await t('spiderAnalysis(project): the full per-activity Spider result, null without a Spider source', () => {
  if (typeof API.spiderAnalysis !== 'function') throw new Error('api.js has no spiderAnalysis');
  eq(API.spiderAnalysis(E.datasets.construction()), null, 'a project without a Spider source -> null');
  eq(API.spiderAnalysis(null), null, 'no project -> null');
  const { project } = SP.spiderToProject(SYN());
  const a = API.spiderAnalysis(project);
  ok(a && a.ok && a.source === 'spider', 'result ok, source spider');
  const A = a.byCode.get('A'); ok(!!A, 'row for A');
  near(A.tfH, 16, 'A total float 16 h'); near(A.superH, 16, 'A super reserve 16 h'); eq(A.numDays, 2, 'A NumDays 2');
  ok(a.rows.length === 3 && a.rows.every(r => 'tfH' in r && 'tfD' in r && 'freeH' in r && 'flexFinH' in r && 'superH' in r && 'critical' in r), 'every row carries the float set');
  near(a.project.durPlanH, 40, 'project DurPlan 40 h'); ok(Array.isArray(a.wbs), 'wbs summaries (an array)');
  eq(a.stale, false, 'fresh import: not stale');
  eq(API.spiderAnalysis(project), a, 'cached per project object');
  const edited = { ...project, activities: project.activities.map(x => (x.id === 'A' ? { ...x, dur: x.dur + 1 } : x)) };
  eq(API.spiderAnalysis(edited).stale, true, 'a day-grid edit after the import marks the result stale');
});
await t('versions clone the Spider source (save version from the stored one and from a working state)', async () => {
  const mem = () => { const m = new Map(); return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) }; };
  const api = createStore({ E, storage: mem(), fetchText: async () => '' });
  const { project } = SP.spiderToProject(SYN());
  const p = await api.createProject({ project, code: 'SYN', name: 'Synthetic', industry: 'test', startDate: '2024-01-01' });
  const c1 = p.cutoffs[0];
  const l1 = (await api.loadVersion(c1.id)).project;
  ok(l1.spiderSource && l1.spiderSource.activities.length === 3 && l1.spiderFp === project.spiderFp, 'version 1 reloads with the Spider source');
  const v2 = await api.saveVersion(c1.id, {});
  const l2 = (await api.loadVersion(v2.id)).project;
  ok(l2.spiderSource && l2.spiderSource.activities.length === 3, 'a version saved from the stored one carries the source');
  const work = { ...l2, activities: l2.activities.map(a => ({ ...a })) };
  const v3 = await api.saveVersion(v2.id, { project: work, startDate: '2024-01-08' });
  const l3 = (await api.loadVersion(v3.id)).project;
  ok(l3.spiderSource && l3.spiderSource.activities.length === 3, 'a version saved from a working state carries the source');
  const dup = await api.duplicateProject(p.id);
  const l4 = (await api.loadVersion(dup.cutoffs[0].id)).project;
  ok(l4.spiderSource && l4.spiderSource.activities.length === 3, 'a duplicated project carries the source');
  const a3 = API.spiderAnalysis(l3); ok(a3 && a3.ok && !a3.stale, 'the analysis of the reloaded version works and is not stale');
});
await t('scenario store drops the Spider source (size limit), like the calendars', () => {
  const written = {}; const prev = globalThis.localStorage;
  globalThis.localStorage = { getItem: k => written[k] ?? null, setItem: (k, v) => { written[k] = v; }, removeItem: k => { delete written[k]; } };
  try {
    const { project } = SP.spiderToProject(SYN());
    const proj = E.datasets.construction(); proj.spiderSource = project.spiderSource; proj.spiderFp = project.spiderFp;
    const fake = { scenarioKey: () => 'k', scenarios: [{ name: 's', project: proj, day0: 0 }] };
    scenarioActions.saveScenarios.call(fake);
    const saved = JSON.parse(written.k);
    ok(saved.length === 1 && saved[0].project.spiderSource === undefined, 'the stored scenario has no spiderSource');
    ok(proj.spiderSource !== undefined, 'the live project keeps it');
  } finally { globalThis.localStorage = prev; }
});

// ---------------------------------------------------------------- part 3: optional fixture gate
console.log('\nfixture gate (AIRL_SPIDER_DIR, AIRL_SPIDER_MAP)');
{
  const found = SPIDER_FLOAT_KEYS.map(k => [k, spiderFloatFixture(k)]).filter(([, f]) => existsSync(f));
  if (!found.length) console.log('  - SKIP: no Spider exports (set AIRL_SPIDER_DIR and map the spider-client-*-cpd / -rsc / -findir keys in AIRL_SPIDER_MAP or scripts/fixtures.local.json)');
  const gate = await import('./spider-float-gate.mjs').catch(() => null);
  for (const [key, file] of found) {
    await t(`${key}: the Spider float set reproduced`, () => {
      if (!gate) throw new Error('scripts/spider-float-gate.mjs is missing');
      const spj = JSON.parse(readFileSync(file, 'utf8').replace(/^﻿/, ''));
      const levelled = SPIDER_LEVELLED_KEYS.includes(key);
      const r = gate.scoreFloatSet(spj, { mode: levelled ? 'levelled' : 'cpm', genDeps: SPIDER_LEVELLED_GENDEP_KEYS.includes(key) });
      console.log('      ' + gate.formatScore(r));
      if (r.miss.length) console.log('      misses: ' + r.miss.slice(0, 8).join(' | ') + (r.miss.length > 8 ? ' ...' : ''));
      ok(r.ok, `${key}: solved`);
      for (const [name, [good, total]] of Object.entries(r.cnt)) ok(good === total, `${key}: ${name} ${good}/${total}`);
      if (!levelled) {
        const v = gate.viaProject(spj);
        console.log(`      import -> project.spiderSource (${v.kb} KB of ${v.kbFull} KB) -> spiderAnalysis: ${v.n} activities, ${v.same ? 'identical to the full-file CPM' : 'DIFFERENT: ' + v.miss.slice(0, 4).join(' | ')}`);
        ok(v.same, `${key}: spiderAnalysis(project) from the reduced source equals the CPM of the full file`);
        ok(v.kb <= 400, `${key}: the kept source is small (${v.kb} KB)`);
      }
    });
  }
}

console.log(fails ? `\n✗ ${fails} failed, ${passes} passed` : `\n✓ spider-floats suite passed (${passes} checks)`);
process.exit(fails ? 1 : 0);
