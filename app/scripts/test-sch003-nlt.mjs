// SCH-003: NLT (Spider FinDir, "Finish [NLT]") is soft on the Spider minute CPM. Early dates and the project finish never move for it; the negative float is measured
// against the estimated ALAP dates (those that honour the NLT) and the dates Spider calls AlapStart / AlapFin ignore an NLT that cannot be met.
// Hand-computed on synthetic Spider JSON (scripts/spider-synth.mjs; calendar Mon-Fri 08-12 + 13-17; 2026-01-19 is a Monday). No client data.
//
// The two probe cases are Spider's own numbers (Spider-Probes-Catalogue, runs on Spider Project Academy 23.08, option "Calculate negative float and criticality type" ON;
// data date Mon 19/01/2026 08:00):
//   CPM20_FNL            A 5 d, FinDir Wed 21/01 17:00 -> Start 19/01 08:00, Fin 23/01 17:00, AlapStart = 19/01 08:00, AlapFin = 23/01 17:00 (the early dates), Reserv blank (0),
//                        f_ReservNegStartH / FinH -16 (-2 d), f_CritType M, f_Critical 1.
//   CPM48_FNL_pred_chain A -> B -> C, 2 d each, FinDir of C Fri 23/01 17:00 -> A 19-20/01, B 21-22/01, C 23/01-26/01; all three AlapStart / AlapFin = the early dates,
//                        f_ReservNeg*H -8 (-1 d) on A, B and C, f_CritType M, Reserv blank.
// ASSUMED (the probes hold only binding NLTs): an NLT that is met (late finish at or after the early finish) shapes the late dates and the float as before; a critical activity
// is type M when its total float is negative and P otherwise (a float of exactly 0 under a binding NLT is not probed).
//
// Usage: node scripts/test-sch003-nlt.mjs
import * as SP from '../src/io/spider.js';
import { spiderAnalysis } from '../src/analysis/parity/api.js';
import { build, act, link, sd, iso } from './spider-synth.mjs';

let fails = 0, passes = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); c ? passes++ : fails++; };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), m + (JSON.stringify(a) === JSON.stringify(b) ? '' : `  [got ${JSON.stringify(a)}, want ${JSON.stringify(b)}]`));
const t = (name, fn) => { console.log(name); try { fn(); } catch (e) { ok(false, name + ' threw: ' + String((e && e.stack) || e).split('\n').slice(0, 4).join(' | ')); } };

const run = (acts, links = []) => spiderAnalysis(SP.spiderToProject(build({ start: sd(2026, 1, 19, 8), acts, links })).project);
const dates = (r) => [r.ES, r.EF, r.LS, r.LF].map(iso).join(' | ');
const alap = (a, c) => iso(a.byCode.get(c).alapStart) + ' > ' + iso(a.byCode.get(c).alapFin); // the row's AlapStart / AlapFin (LS / LF stay the estimated late dates that show the negative float)

t('probe CPM20_FNL: an NLT before the early finish does not move the project; Reserv 0, signed negative float -16 h, type M, ALAP dates = early dates', () => {
  const a = run([act('A', 40, { FinDir: sd(2026, 1, 21, 17) })]);
  const r = a.byCode.get('A');
  eq(iso(a.finish), '2026-01-23 17:00', 'project finish Fri 23/01 17:00 (the NLT does not shorten or extend it)');
  eq([iso(r.ES), iso(r.EF)], ['2026-01-19 08:00', '2026-01-23 17:00'], 'early dates untouched');
  eq([iso(r.LS), iso(r.LF)], ['2026-01-15 08:00', '2026-01-21 17:00'], 'estimated ALAP dates honour the NLT: finish Wed 21/01 17:00, start 40 h earlier Thu 15/01 08:00');
  eq(alap(a, 'A'), '2026-01-19 08:00 > 2026-01-23 17:00', "Spider's AlapStart / AlapFin = the early dates");
  eq([r.tfH, r.tfD, r.finFloatH], [-16, -2, -16], 'total and finish float -16 h = -2 days (against the estimated ALAP dates)');
  const f = r.fields;
  eq([f.Reserv, f.ReservD, f.f_ReservNegStartH, f.f_ReservNegStartD, f.f_ReservNegFinH, f.f_ReservNegFinD], [0, 0, -16, -2, -16, -2], 'export: Reserv clipped at 0, f_ReservNeg* signed');
  eq([r.critical, r.critType, f.f_Critical, f.f_CritType], [true, 'M', '1', 'M'], 'critical, type M (deadline-critical)');
});

t('probe CPM48_FNL_pred_chain: the NLT of the last activity gives the whole chain -8 h, type M, ALAP dates = early dates', () => {
  const a = run([act('A', 16), act('B', 16), act('C', 16, { FinDir: sd(2026, 1, 23, 17) })], [link('A', 'B'), link('B', 'C')]);
  eq(iso(a.finish), '2026-01-26 17:00', 'project finish Mon 26/01 17:00 (C runs Fri 23/01 and Mon 26/01)');
  eq(dates(a.byCode.get('C')), '2026-01-23 08:00 | 2026-01-26 17:00 | 2026-01-22 08:00 | 2026-01-23 17:00', 'C: late finish = NLT Fri 23/01 17:00, late start Thu 22/01 08:00');
  eq(dates(a.byCode.get('B')), '2026-01-21 08:00 | 2026-01-22 17:00 | 2026-01-20 08:00 | 2026-01-21 17:00', 'B: late dates one working day before its early dates');
  eq(dates(a.byCode.get('A')), '2026-01-19 08:00 | 2026-01-20 17:00 | 2026-01-16 08:00 | 2026-01-19 17:00', 'A: late dates one working day before its early dates');
  eq(['A', 'B', 'C'].map(c => alap(a, c)), ['2026-01-19 08:00 > 2026-01-20 17:00', '2026-01-21 08:00 > 2026-01-22 17:00', '2026-01-23 08:00 > 2026-01-26 17:00'], 'AlapStart / AlapFin = the early dates on all three');
  for (const c of ['A', 'B', 'C']) { const r = a.byCode.get(c); eq([r.tfH, r.tfD, r.fields.Reserv, r.fields.f_ReservNegStartH, r.fields.f_ReservNegFinD, r.fields.f_CritType], [-8, -1, 0, -8, -1, 'M'], c + ': float -8 h = -1 d, Reserv 0, type M'); }
});

t('an NLT after the project finish is ignored; one inside the float shapes the late dates and is honoured (no negative float, no clamp)', () => {
  const a = run([act('A', 16, { FinDir: sd(2026, 1, 30, 17) }), act('B', 16, { FinDir: sd(2026, 1, 22, 17) }), act('L', 40)]);
  eq(iso(a.finish), '2026-01-23 17:00', 'finish is L: Fri 23/01 17:00');
  eq(dates(a.byCode.get('A')), '2026-01-19 08:00 | 2026-01-20 17:00 | 2026-01-22 08:00 | 2026-01-23 17:00', 'A: the NLT of Fri 30/01 is past the finish, the late finish stays the project finish');
  eq(a.byCode.get('A').tfH, 24, 'A float 24 h');
  eq(dates(a.byCode.get('B')), '2026-01-19 08:00 | 2026-01-20 17:00 | 2026-01-21 08:00 | 2026-01-22 17:00', 'B: NLT Thu 22/01 17:00 is met and tightens the late finish');
  eq([a.byCode.get('B').tfH, a.byCode.get('B').critical, a.byCode.get('B').critType], [16, false, null], 'B float 16 h, not critical');
  eq(alap(a, 'B'), '2026-01-21 08:00 > 2026-01-22 17:00', 'B AlapStart / AlapFin follow the met NLT (not clamped)');
});

t('an NLT that cannot be met only moves the late side: the successor of a missed NLT keeps its dates, the project finish is the longest path', () => {
  const a = run([act('A', 16, { FinDir: sd(2026, 1, 19, 17) }), act('B', 8), act('L', 40)], [link('A', 'B')]);
  eq(iso(a.finish), '2026-01-23 17:00', 'finish unchanged by the missed NLT');
  eq([iso(a.byCode.get('B').ES), a.byCode.get('B').tfH], ['2026-01-21 08:00', 16], 'B (after A) starts Wed 21/01 08:00, float 16 h: it does not inherit the NLT of its predecessor');
  eq([a.byCode.get('A').tfH, a.byCode.get('A').critType, alap(a, 'A')], [-8, 'M', '2026-01-19 08:00 > 2026-01-20 17:00'], 'A: -8 h, type M, ALAP dates = early dates');
});

t('no NLT: nothing changes (critical type P, ALAP dates = late dates)', () => {
  const a = run([act('A', 16), act('L', 40)]);
  eq([a.byCode.get('L').critType, a.byCode.get('L').fields.f_CritType, a.byCode.get('A').critType], ['P', 'P', null], 'L critical P, A not critical');
  eq(alap(a, 'A'), '2026-01-22 08:00 > 2026-01-23 17:00', 'A AlapStart / AlapFin = late dates');
});

t('ASSUMED (no probe, no document): a float of exactly 0 under a binding NLT is critical type P (M needs a negative float)', () => {
  const a = run([act('A', 16, { FinDir: sd(2026, 1, 20, 17) }), act('L', 40)]); // NLT = the early finish of A: late finish = early finish, float 0
  const r = a.byCode.get('A');
  eq([r.tfH, r.critical, r.critType, r.fields.f_CritType, r.fields.f_Critical], [0, true, 'P', 'P', '1'], 'A: float 0, critical, type P');
});

console.log(fails ? `\n✗ sch003 suite FAILED (${fails} failed, ${passes} passed)` : `\n✓ sch003 suite passed (${passes} checks)`);
process.exit(fails ? 1 : 0);
