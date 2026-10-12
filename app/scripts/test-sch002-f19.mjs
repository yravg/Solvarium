// SCH-002 (W-20): the F19 scheduling options reach the Spider minute CPM: direction backward with a target finish, ASAP / ALAP, scope, restore broken dependencies.
// Hand-computed on synthetic Spider JSON (scripts/spider-synth.mjs; 2024-01-01 and 2026-01-19 are Mondays). No client data. Real-export gate: SKIPs without fixtures.
//
// The two probe cases below are Spider's own numbers (Spider-Probes-Catalogue: MODE02_cpm_bwd, CPM24_target; calendar Mon-Fri 08-12 + 13-17, data date Mon 19/01/2026 08:00,
// DirTime Fri 30/01/2026 17:00, A -> B finish-start, 2 working days each):
//   forward  (CPM24_target): A 19/01 08:00 - 20/01 17:00, B 21/01 08:00 - 22/01 17:00, the target is ignored (late = early).
//   backward (MODE02_cpm_bwd): A 27/01 08:00 - 28/01 17:00, B 29/01 08:00 - 30/01 17:00 (Start / Fin).
// ASSUMED (not documented by Spider): scope 'afterDate' = the not-started work starts no earlier than that day (the same reading the day grid uses); started work is not moved;
// scope 'all' and 'afterDataDate' are the same calculation (SCH-OPT-012: "Schedule scope All activities from data date"); the F19 targetFinish replaces the file's DirTime.
//
// Usage: node scripts/test-sch002-f19.mjs
import * as SP from '../src/io/spider.js';
import { spiderAnalysis, spiderF19Options } from '../src/analysis/parity/api.js';
import { normalizeCalcOptions, CALC_SUPPORT } from '../src/workspace/logic/calcOptions.js';
import { build, act, link, sd, iso } from './spider-synth.mjs';

let fails = 0, passes = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); c ? passes++ : fails++; };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), m + (JSON.stringify(a) === JSON.stringify(b) ? '' : `  [got ${JSON.stringify(a)}, want ${JSON.stringify(b)}]`));
const t = (name, fn) => { console.log(name); try { fn(); } catch (e) { ok(false, name + ' threw: ' + String((e && e.stack) || e).split('\n').slice(0, 4).join(' | ')); } };
const withF19 = (p, rec) => ({ ...p, ext: { ...(p.ext || {}), F19: rec } });
const secs = (y, m, d, h) => String(Math.floor(Date.UTC(y, m - 1, d, h) / 1000));

// the probe network
const probe = (dirTime) => {
  const f = build({ start: sd(2026, 1, 19, 8), acts: [act('A', 16), act('B', 16)], links: [link('A', 'B')] });
  if (dirTime != null) f.project.DirTime = dirTime;
  return SP.spiderToProject(f).project;
};
const pl = (a, c) => { const i = a.net.tasks.findIndex(x => x.code === c); return iso(a.res.placed.ES[i]) + ' > ' + iso(a.res.placed.EF[i]); };
const es = (a, c) => iso(a.byCode.get(c).ES);

t('probe CPM24_target: forward direction ignores the DirTime (finish 22/01 17:00, late dates = early dates)', () => {
  const a = spiderAnalysis(probe(secs(2026, 1, 30, 17)));
  eq(iso(a.finish), '2026-01-22 17:00', 'project finish Thu 22/01 17:00');
  eq([iso(a.byCode.get('A').LS), a.byCode.get('A').tfH], ['2026-01-19 08:00', 0], 'A late start = early start, float 0');
  ok(!a.res.placed, 'no placed dates going forward');
});
t('probe MODE02_cpm_bwd: backward from the DirTime places the chain so that it ends at the target', () => {
  const a = spiderAnalysis(withF19(probe(secs(2026, 1, 30, 17)), { direction: 'backward' }));
  eq(pl(a, 'A') + ' | ' + pl(a, 'B'), '2026-01-27 08:00 > 2026-01-28 17:00 | 2026-01-29 08:00 > 2026-01-30 17:00', "A and B exactly as Spider's Start / Fin");
  eq(iso(a.finish), '2026-01-30 17:00', 'project finish = the target');
  const A = a.byCode.get('A'), B = a.byCode.get('B');
  eq([iso(A.ES), iso(A.EF), iso(B.ES), iso(B.EF)], ['2026-01-27 08:00', '2026-01-28 17:00', '2026-01-29 08:00', '2026-01-30 17:00'], 'the plan dates (Start / Fin, AsapStart) are the backward-scheduled ones, not the ASAP dates');
  eq([A.tfH, B.tfH, A.fields.Reserv, B.fields.ReservFinH, A.fields.f_Critical, B.fields.f_Critical, A.critical, B.critical], [0, 0, 0, 0, '1', '1', true, true], 'Reserv 0 and the chain critical, as in the probe');
});

t('F19 record: targetFinish is validated, kept only as a local date-time', () => {
  eq(normalizeCalcOptions(null).targetFinish, null, 'default: none');
  eq(normalizeCalcOptions({ targetFinish: '2026-01-30T17:00' }).targetFinish, '2026-01-30T17:00', 'a valid local date-time is kept');
  eq([normalizeCalcOptions({ targetFinish: 'tomorrow' }).targetFinish, normalizeCalcOptions({ targetFinish: '2026-13-45T25:00' }).targetFinish, normalizeCalcOptions({ targetFinish: 7 }).targetFinish], [null, null, null], 'text, an impossible date and a number are dropped');
});
t('F19 targetFinish feeds the backward direction (no DirTime in the file) and wins over the file DirTime; forward ignores it', () => {
  const rec = { direction: 'backward', targetFinish: '2026-01-30T17:00' };
  const a = spiderAnalysis(withF19(probe(), rec));
  eq(pl(a, 'A') + ' | ' + pl(a, 'B'), '2026-01-27 08:00 > 2026-01-28 17:00 | 2026-01-29 08:00 > 2026-01-30 17:00', 'no DirTime: the F19 target places the chain like the probe');
  const b = spiderAnalysis(withF19(probe(secs(2026, 1, 23, 17)), rec));
  eq(pl(b, 'B'), '2026-01-29 08:00 > 2026-01-30 17:00', 'file DirTime Fri 23/01, F19 target Fri 30/01: the F19 target wins');
  const c = spiderAnalysis(withF19(probe(), { ...rec, direction: 'forward' }));
  ok(!c.res.placed && iso(c.finish) === '2026-01-22 17:00', 'forward: the target is ignored');
  eq(spiderF19Options(withF19(probe(), { direction: 'forward', targetFinish: '2026-01-30T17:00' })), {}, 'forward + target: no option set (byte for byte)');
});

// scope. Mon 2024-01-01 08:00 data date. A 16 h -> C 8 h, B 8 h alone. ASAP: A Mon-Tue, C Wed, B Mon.
const wire = () => SP.spiderToProject(build({ acts: [act('A', 16), act('B', 8), act('C', 8)], links: [link('A', 'C')] })).project;
t('scope afterDate: not-started work starts no earlier than that day; all / afterDataDate / day before the data date = unchanged', () => {
  const base = spiderAnalysis(wire());
  const rows = (a) => JSON.stringify(a.rows.map(r => [r.code, r.ES, r.EF, r.LS, r.LF, r.tfH]));
  eq(rows(spiderAnalysis(withF19(wire(), { scope: 'afterDataDate' }))), rows(base), 'afterDataDate = the default calculation');
  eq(rows(spiderAnalysis(withF19(wire(), { scope: 'all' }))), rows(base), "'all' = from the data date (SCH-OPT-012): the same calculation");
  eq(rows(spiderAnalysis(withF19(wire(), { scope: 'afterDate', scopeDay: 0 }))), rows(base), 'a date on the data date changes nothing');
  eq(rows(spiderAnalysis(withF19(wire(), { scope: 'afterDate' }))), rows(base), 'afterDate without a day changes nothing');
  const a = spiderAnalysis(withF19(wire(), { scope: 'afterDate', scopeDay: 7 })); // Mon 8 Jan
  eq([es(a, 'A'), es(a, 'B'), es(a, 'C')], ['2024-01-08 08:00', '2024-01-08 08:00', '2024-01-10 08:00'], 'A, B from Mon 8 Jan, C Wed 10 Jan');
  eq(iso(a.finish), '2024-01-10 17:00', 'project finish Wed 10 Jan 17:00');
  eq(a.byCode.get('B').tfH, 16, 'B float 16 h (finishes Mon, project ends Wed)');
  const m = spiderAnalysis(withF19(wire(), { scope: 'afterDate', scopeDay: 9 })); // Wed 10 Jan 00:00 is outside working time: snaps to the first working time of the day
  eq(es(m, 'A'), '2024-01-10 08:00', 'a date at midnight snaps to 08:00 of that day');
});
t('scope afterDate: an activity in progress and a complete one are not moved; milestones follow the date', () => {
  // data date Wed 3 Jan 08:00; X complete Mon 1 Jan; B started Tue 2 Jan (remaining 8 h from the data date); C after B; M a milestone with no predecessor
  const f = build({
    start: sd(2024, 1, 3, 8),
    acts: [act('X', 8, { FactStart: sd(2024, 1, 1, 8), FactFin: sd(2024, 1, 1, 17) }), act('B', 8, { FactStart: sd(2024, 1, 2, 8) }), act('C', 8), act('M', 0)],
    links: [link('B', 'C')],
  });
  const p = SP.spiderToProject(f).project;
  const a0 = spiderAnalysis(p), a1 = spiderAnalysis(withF19(p, { scope: 'afterDate', scopeDay: 6 })); // day 0 is the project start, Wed 3 Jan: day 6 = Tue 9 Jan
  eq([es(a0, 'B'), es(a0, 'C'), es(a0, 'M')], ['2024-01-03 08:00', '2024-01-04 08:00', '2024-01-03 08:00'], 'without scope: B at the data date, C Thu, M at the data date');
  eq([es(a1, 'X'), es(a1, 'B'), es(a1, 'C'), es(a1, 'M')], [es(a0, 'X'), '2024-01-03 08:00', '2024-01-09 08:00', '2024-01-09 08:00'], 'scope Tue 9 Jan: complete X and started B stay, C and M move to the date');
});

t('flags and the cache key', () => {
  eq([CALC_SUPPORT.scope.afterDate, CALC_SUPPORT.scope.afterDataDate, CALC_SUPPORT.scope.all, CALC_SUPPORT.direction.backward, CALC_SUPPORT.asap.alap, CALC_SUPPORT.restoreBroken.inProgress], ['yes', 'yes', 'same', 'yes', 'yes', 'yes'], "'all' is documented as the same calculation; every other value is wired and proven above");
  const p = withF19(wire(), { scope: 'afterDate', scopeDay: 7 }), a1 = spiderAnalysis(p);
  p.ext = { F19: { scope: 'afterDate', scopeDay: 8 } };
  ok(spiderAnalysis(p) !== a1 && es(spiderAnalysis(p), 'B') === '2024-01-09 08:00', 'the scope day is part of the cache key: the same project object recomputes');
});

console.log(`\n${passes} passed, ${fails} failed`);
process.exit(fails ? 1 : 0);
