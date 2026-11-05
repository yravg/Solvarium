// Spider parity F164 (best-of-variants tie-break) and F167 (inverted hammock clamp): analysis/parity/spiderRsc.js + timeCpm.js.
//
// Part 1 builds SYNTHETIC Spider-shaped JSON (2024-01-01 is a Monday; the calendar CAL works 08:00-12:00 and 13:00-17:00 Monday to
// Friday, 8 h a day) and checks the two fixes that keep SchedMate's "best of dispatch variants" and hammock dates on Spider's numbers:
//   * F167: a hammock whose finish-side predecessor is earlier than its start-side predecessor (a cost-of-delay "Penalties" bar) would
//     draw an inverted bar; it collapses to zero length at the end node, in both the minute CPM (ES = EF) and the RSC (S = F).
//   * F164: the "best" score is the finish of the REAL WORK, not the whole-project finish a Target Finish milestone pins; a tie keeps the
//     least-float rule (alapFinish), then the fewest resource-days.
// Part 2 (optional gate) runs the owner's real cost-of-delay samples (1km_CS*.sprj): set AIRL_SPIDER_PACK to the pack root (samples in
// runs/20261104-1816-useinsched-sweep/data, Spider's exports in ref/<key>/txt/<key>_oper.txt, as test:spider-parity24). Missing files are skipped.
//
// Usage: node scripts/test-spider-best.mjs
import { existsSync, readFileSync } from 'node:fs';
import * as NW from '../src/analysis/parity/network.js';
import * as RSC from '../src/analysis/parity/spiderRsc.js';
import * as TC from '../src/analysis/parity/timeCpm.js';
import * as SP from '../src/io/spider.js';
import { sprjToSpiderJSON } from '../src/io/sprj.js';

let fails = 0, passes = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); c ? passes++ : fails++; };
const t = (name, fn) => {
  console.log(name);
  try { fn(); } catch (e) { ok(false, name + ' threw: ' + String((e && e.stack) || e).split('\n').slice(0, 3).join(' | ')); }
};
const eq = (a, b, m) => ok(a === b, `${m}${a === b ? '' : `  [got ${a}, want ${b}]`}`);

// ---------------------------------------------------------------- synthetic Spider JSON (a small local copy, no client data)
const p2 = (n) => String(n).padStart(2, '0');
const sd = (y, m, d, h = 0, mi = 0) => `${p2(m)}/${p2(d)}/${p2(y % 100)}  ${p2(h)}:${p2(mi)}:00`;
const iso = (ms) => (ms == null ? 'null' : new Date(ms).toISOString().slice(0, 16).replace('T', ' '));
const WK5 = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'];
const hoursCols = (days, h) => Object.fromEntries(days.map(d => [d, String(h)]));
const dayRows = (week, nums, s, f) => nums.flatMap(n => [].concat(s).map((st, i) => ({ WeekCode: week, DayNumber: String(n), Start: st, Fin: [].concat(f)[i] })));
const BASE = () => ({
  weeks: [{ Code: 'W5', Name: 'Mon-Fri with lunch', MeanWorkDay: '8', WorkDays: '5', WorkHours: '40', ...hoursCols(WK5, 8) }],
  days: [...dayRows('W5', [2, 3, 4, 5, 6], ['8:00', '13:00'], ['12:00', '17:00'])],
  calendars: [{ Code: 'CAL', Name: 'Mon-Fri with lunch', MeanWorkDay: '8', WorkDays: '5', WorkHours: '40', Main: 'Main', WeekCode: 'W5', ...hoursCols(WK5, 8) }],
  excepts: [], calendarsExcepts: [], resources: [], assigns: [],
});
const act = (code, h, x = {}) => ({ Code: code, Name: code, Calen: 'CAL', DPH: h ? 'Duration' : 'Milestone', ...(h ? { DurPlan: String(h) } : {}), ...x });
const link = (pred, succ, type = 'FS') => ({ PredCode: pred, SuccCode: succ, TypeSF: { FS: 'Finish-Start', SS: 'Start-Start', FF: 'Finish-Finish', SF: 'Start-Finish' }[type], LagType: 'Time', LagUnit: 'Hour', Calen: 'CAL', f_UseInSched: 'Yes', f_ResourLink: 'No' });
const res = (code, number) => ({ Code: code, Name: 'Res ' + code, Number: String(number), Calen: 'CAL' });
const asg = (op, rc, number = 1, load = 100) => ({ OperCode: op, ResCode: rc, Number: String(number), Load: String(load) });
function build({ start = sd(2024, 1, 1, 8), acts, links = [], over = {} }) {
  const d = SP.parseSpiderDate(start);
  return { ...BASE(), project: { Code: 'SYN', Name: 'Synthetic', CurTime: d ? String(Math.floor(d.getTime() / 1000)) : '1704096000' }, obsCont: [{ Calen: 'CAL', AsapStart: start }], activities: acts, links, ...over };
}
const RX = () => ({ resources: [res('RX', 1)] });

// ---------------------------------------------------------------- F167: an inverted hammock collapses to zero length at its end node
t('F167: a hammock whose end node precedes its start node is zero length at the end node (CPM and RSC)', () => {
  // fin: a finish milestone after A (8 h) -> Mon 08:00-17:00, so fin = Mon 17:00. tgt: a milestone pinned by StartDir + FinDir to
  // Fri 17:00. H: a hammock with FS from tgt (start side = Fri 17:00, the later instant) and FF from fin (finish side = Mon 17:00,
  // the earlier one): its end precedes its start, so it would draw an inverted bar. Spider stores it zero length at Fri 17:00.
  const spj = build({
    acts: [act('A', 8), act('fin', 0), act('tgt', 0, { StartDir: sd(2024, 1, 5, 17), FinDir: sd(2024, 1, 5, 17) }), act('H', 100, { DPH: 'Hammock' })],
    links: [link('A', 'fin'), link('tgt', 'H', 'FS'), link('fin', 'H', 'FF')],
  });
  const net = NW.networkFromSpider(spj), model = RSC.readSpiderResourceModel(spj);
  const hi = net.tasks.findIndex(x => x.code === 'H');
  const cpm = TC.solveTimeCpm(net);
  eq(iso(cpm.ES[hi]) + ' / ' + iso(cpm.EF[hi]), '2024-01-05 17:00 / 2024-01-05 17:00', 'CPM: the hammock is zero length at Fri 17:00');
  eq(cpm.ES[hi] === cpm.EF[hi], true, 'CPM: ES = EF');
  const rsc = RSC.solveSpiderRsc(net, model, { field: 'start', direction: 'asc' });
  eq(iso(rsc.S[hi]) + ' / ' + iso(rsc.F[hi]), '2024-01-05 17:00 / 2024-01-05 17:00', 'RSC: the hammock is zero length at Fri 17:00');
  eq(rsc.S[hi] === rsc.F[hi], true, 'RSC: S = F');
});

// ---------------------------------------------------------------- F164: best scores the real-work finish, not the pinned project finish
t('F164: best ranks by the real-work finish (a Target Finish milestone does not pin every variant)', () => {
  // P (4 h) -> B (8 h) -> D (40 h); A (8 h) independent; A and B share RX. 'start' (A first) delays the critical B: D ends Tue 9 Jan
  // 17:00; 'alapStart' / 'alapFinish' (B first) end Tue 9 Jan 12:00. A Target Finish milestone pinned to Wed 17 Jan 17:00 makes the
  // WHOLE-project finish identical for every variant, so the old score (whole-project finish) would keep 'start' by its strict tie.
  const spj = build({
    acts: [act('P', 4), act('B', 8), act('D', 40), act('A', 8), act('T', 0, { StartDir: sd(2024, 1, 17, 17) })],
    links: [link('P', 'B'), link('B', 'D')],
    over: { ...RX(), assigns: [asg('A', 'RX'), asg('B', 'RX')] },
  });
  const net = NW.networkFromSpider(spj), model = RSC.readSpiderResourceModel(spj);
  const b = RSC.bestOfDispatchVariants(net, model);
  ok(b.ok && b.variants.length === RSC.DISPATCH_VARIANTS.length, `${b.variants.length} variants levelled`);
  eq(b.best.name, 'alapFinish', 'best is the least-float rule alapFinish');
  eq(iso(b.best.realFinish), '2024-01-09 12:00', 'its real-work finish is Tue 9 Jan 12:00');
  eq(iso(b.best.finish), '2024-01-17 17:00', 'the whole-project finish is still the Target Finish milestone');
  // the target milestone pins every whole-project finish, so without the real-work score every variant would tie
  const start = b.variants.find(v => v.name === 'start'), alap = b.variants.find(v => v.name === 'alapFinish');
  eq(iso(start.finish) + ' / ' + iso(alap.finish), '2024-01-17 17:00 / 2024-01-17 17:00', 'both whole-project finishes are the pinned date');
  eq(iso(start.realFinish) + ' / ' + iso(alap.realFinish), '2024-01-09 17:00 / 2024-01-09 12:00', 'but their real-work finishes differ (start later)');
});

t('F164: bestDispatchScore exposes the real finish and the tie-break key', () => {
  // The tie-break key: [workingUnits, alapFinish ? 0 : 1, resource-days]. alapFinish ranks ahead of an equal-finish other field.
  const net = NW.networkFromSpider(build({ acts: [act('A', 8)], over: RX() })), model = RSC.readSpiderResourceModel(build({ acts: [act('A', 8)], over: RX() }));
  const r = RSC.solveSpiderRsc(net, model, { field: 'alapFinish', direction: 'asc' });
  const s = RSC.bestDispatchScore(net, r, 'alapFinish');
  ok(Number.isFinite(s.realFinish) && s.workingUnits >= 0, 'score returns a finite real finish and a non-negative window');
  eq(JSON.stringify(s.key.slice(0, 2)), JSON.stringify([s.workingUnits, 0]), 'alapFinish is the least-float key (tie-break 0)');
  const s2 = RSC.bestDispatchScore(net, r, 'start');
  eq(s2.key[1], 1, 'any other field ranks after it (tie-break 1)');
});

// ---------------------------------------------------------------- optional gate: the owner's cost-of-delay samples (1km_CS*.sprj)
t('real samples: the CS .001 Penalties row and the best rule vs Spider (AIRL_SPIDER_PACK)', () => {
  const pack = (process.env.AIRL_SPIDER_PACK || '').replace(/\\/g, '/').replace(/\/?$/, '');
  const ref = pack && pack + '/ref'; // same layout as test:spider-parity24
  if (!pack) { ok(true, 'SKIP: no sample pack (set AIRL_SPIDER_PACK)'); return; }
  const f = '1km_CS.001.sprj';
  const path = pack + '/runs/20261104-1816-useinsched-sweep/data/' + f;
  if (!existsSync(path)) { ok(true, 'SKIP: ' + f + ' not in AIRL_SPIDER_PACK'); return; }
  const sp = sprjToSpiderJSON(new Uint8Array(readFileSync(path)), { name: f });
  const net = NW.networkFromSpider(sp, { unit: 1e3 }), model = RSC.readSpiderResourceModel(sp);
  // F167: the Penalties hammock (code 3) is zero length, as Spider stores it at the Target Finish
  const hi = net.tasks.findIndex(x => x.code === '3');
  if (hi < 0 || net.tasks[hi].type !== 'hammock') { ok(false, 'CS .001 has no Penalties hammock (code 3)'); return; }
  const rsc = RSC.solveSpiderRsc(net, model, { field: 'alapFinish', direction: 'asc' });
  eq(rsc.S[hi] === rsc.F[hi], true, 'Penalties is zero length (S = F)');
  eq(iso(rsc.F[hi]), '2020-02-08 18:00', 'at the Target Finish 8 Feb 18:00');
  // F164: best picks a rule whose real finish equals Spider's (alapFinish, 4 Feb 17:51:03)
  const b = RSC.bestOfDispatchVariants(net, model);
  eq(b.best.name, 'alapFinish', 'best is alapFinish');
  eq(iso(b.best.realFinish), '2020-02-04 17:51', 'its real finish is 4 Feb 17:51, Spider\'s finish');
  if (ref) {
    const oper = ref + '/1km_CS_001/txt/1km_CS_001_oper.txt';
    if (existsSync(oper)) {
      const row = readFileSync(oper, 'utf8').split(/\r?\n/).find(l => l.startsWith('3\tPenalties'));
      if (row) {
        const cols = row.split('\t'); // Start = col 11, Fin = col 12 of the oper.txt header
        const stored = iso(SP.parseSpiderDate(cols[11])?.getTime()) + ' / ' + iso(SP.parseSpiderDate(cols[12])?.getTime());
        eq(iso(rsc.S[hi]) + ' / ' + iso(rsc.F[hi]), stored, 'Penalties row matches the exported Start / Fin');
      } else ok(false, 'no Penalties row in the exported oper.txt');
    } else ok(true, 'SKIP: no exported oper.txt under AIRL_SPIDER_PACK/ref');
  }
});

if (fails) { console.log(`\n✗ test-spider-best: ${passes} passed, ${fails} failed`); process.exit(1); }
console.log(`\n✓ test-spider-best: ${passes} passed, 0 failed`);
