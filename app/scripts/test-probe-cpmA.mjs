// Probe CPM01..CPM25 regression (branch parity/probe-cpmA): the Spider minute CPM against the causes found by scripts/probe-parity.mjs.
//   Part 1: tiny hand-built Spider JSON (2024-01-01 is a Monday, calendar 8-12 + 13-17), always runs.
//   Part 2: the probes themselves, read from the owner's Spider-Probes-Pack (PROBE_PACK); SKIPs without it.
//
// Usage: npm run test:probe-cpmA
import { existsSync, readFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import * as NW from '../src/analysis/parity/network.js';
import { solveTimeCpm } from '../src/analysis/parity/timeCpm.js';
import { spiderExportFields } from '../src/analysis/parity/spiderFloats.js';

let fails = 0, passes = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); c ? passes++ : fails++; };
const t = (name, fn) => { console.log(name); try { fn(); } catch (e) { ok(false, name + ' threw: ' + String((e && e.message) || e).split('\n')[0]); } };
const eq = (a, b, m) => ok(a === b, `${m}${a === b ? '' : `  [got ${a}, want ${b}]`}`);

// ---------------------------------------------------------------- synthetic Spider JSON
const WK5 = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'];
const START = '01/01/24  08:00:00';
const BASE = () => ({
  weeks: [{ Code: '0', Name: 'Blank week' }, { Code: 'W5', Name: 'Mon-Fri with lunch', MeanWorkDay: '8', WorkDays: '5', WorkHours: '40', ...Object.fromEntries(WK5.map(d => [d, '8'])) }],
  days: [2, 3, 4, 5, 6].flatMap(n => [['8:00', '12:00'], ['13:00', '17:00']].map(([s, f]) => ({ WeekCode: 'W5', DayNumber: String(n), Start: s, Fin: f }))),
  calendars: [{ Code: 'CAL', Name: 'Mon-Fri with lunch', MeanWorkDay: '8', WorkDays: '5', WorkHours: '40', Main: 'Main', WeekCode: 'W5', ...Object.fromEntries(WK5.map(d => [d, '8'])) }],
  excepts: [], calendarsExcepts: [],
  resources: [{ Code: 'R', Name: 'Crew', Calen: 'CAL', Number: '1' }],
  assigns: [],
});
const act = (code, h, x = {}) => ({ Code: code, Name: code, Calen: 'CAL', DPH: h ? 'Duration' : 'Milestone', ...(h ? { DurPlan: String(h) } : {}), ...x });
const link = (pred, succ, type = 'FS', x = {}) => ({ PredCode: pred, SuccCode: succ, TypeSF: { FS: 'Finish-Start', SS: 'Start-Start', FF: 'Finish-Finish' }[type], LagType: 'Time', LagUnit: 'Hour', Calen: 'CAL', f_UseInSched: 'Yes', f_ResourLink: 'No', ...x });
function run(acts, links = [], over = {}) {
  const spj = { ...BASE(), project: { Code: 'SYN', Name: 'Synthetic', CurTime: String(Date.UTC(2024, 0, 1, 8) / 1000) }, obsCont: [{ Calen: 'CAL', AsapStart: START }], activities: acts, links, ...over };
  const net = NW.networkFromSpider(spj), res = solveTimeCpm(net), ix = {};
  net.tasks.forEach((tk, i) => { ix[tk.code] = i; });
  const iso = (ms) => new Date(ms).toISOString().slice(0, 16).replace('T', ' ');
  const get = (c) => { const i = ix[c], f = res.floats[i]; return { ES: iso(res.ES[i]), EF: iso(res.EF[i]), f, x: spiderExportFields(f) }; };
  return { get };
}

// ---------------------------------------------------------------- 1. Productivity duration (CPM10, CPM34, RSC20)
t('Productivity: no DurPlan in the file, the duration is VolPlan / (Number x Load / 100 x Prod)', () => {
  const { get } = run([act('P', 0, { DPH: 'Productivity', VolPlan: '80' }), act('L', 24)], [], { assigns: [{ OperCode: 'P', ResCode: 'R', Number: '2', Load: '100', Prod: '5' }] });
  eq(get('P').EF, '2024-01-01 17:00', '80 / (2 x 5) = 8 h: Mon 08:00 to 17:00');
  const h = run([act('P', 0, { DPH: 'Productivity', VolPlan: '80' }), act('L', 24)], [], { assigns: [{ OperCode: 'P', ResCode: 'R', Number: '1', Load: '50', Prod: '5' }] });
  eq(h.get('P').EF, '2024-01-04 17:00', 'ASSUMED: Load 50 halves the rate, 80 / 2.5 = 32 h');
});
t('Productivity: two members of one skill pool are alternatives, only one counts (RSC14: 100 / 10 = 10 h)', () => {
  const { get } = run([act('A', 0, { DPH: 'Productivity', VolPlan: '100' }), act('L', 24)], [], {
    resources: [{ Code: 'R1', Name: 'R1', Calen: 'CAL', Number: '1' }, { Code: 'R2', Name: 'R2', Calen: 'CAL', Number: '1' }],
    resourcesSkills: [{ Code: 'S', Name: 'Skill S' }], resourcesSkillsCont: [{ ResPoolCode: 'S', ResCode: 'R1', ObjType: 'R', Load: '100' }, { ResPoolCode: 'S', ResCode: 'R2', ObjType: 'R', Load: '100' }],
    assigns: [{ OperCode: 'A', ResCode: 'R1', Number: '1', Load: '100', Prod: '10' }, { OperCode: 'A', ResCode: 'R2', Number: '1', Load: '100', Prod: '10' }] });
  eq(get('A').EF, '2024-01-02 10:00', 'A: 10 h, not 100 / 20 = 5 h');
  const two = run([act('A', 0, { DPH: 'Productivity', VolPlan: '100' }), act('L', 24)], [], { resources: [{ Code: 'R1', Name: 'R1', Calen: 'CAL', Number: '1' }, { Code: 'R2', Name: 'R2', Calen: 'CAL', Number: '1' }], assigns: [{ OperCode: 'A', ResCode: 'R1', Number: '1', Prod: '10' }, { OperCode: 'A', ResCode: 'R2', Number: '1', Prod: '10' }] });
  eq(two.get('A').EF, '2024-01-01 14:00', 'ASSUMED: two resources outside any pool work together, 100 / 20 = 5 h (08:00 plus lunch)');
});
t('percent volume lag of a Productivity reference scales with the derived duration', () => {
  const { get } = run([act('A', 0, { DPH: 'Productivity', VolPlan: '100' }), act('B', 16)], [link('A', 'B', 'SS', { LagType: 'Volume', LagUnit: '% of volume', Lag: '50' })], { assigns: [{ OperCode: 'A', ResCode: 'R', Number: '1', Prod: '10' }] });
  eq(get('A').EF, '2024-01-02 10:00', 'A: 100 / 10 = 10 h');
  eq(get('B').ES, '2024-01-01 14:00', 'B starts after 50 % of the 10 h = 5 working hours: Mon 14:00');
});

// ---------------------------------------------------------------- 2. a volume SS lag as the only successor link (CPM10, CPM34)
t('super reserve and flex finish stop at a driving volume SS lag; a time SS lag keeps the project-finish rule (CPM47)', () => {
  const vol = run([act('A', 8, { VolPlan: '100' }), act('B', 16)], [link('A', 'B', 'SS', { LagType: 'Volume', LagUnit: '% of volume', Lag: '50' })]).get('A'); // B ends the project, so its room is 0
  eq(vol.x.ReservSuperH, 0, 'volume SS lag: super reserve 0'); eq(vol.x.f_FlexFinH, 0, 'volume SS lag: flex finish 0');
  const time = run([act('A', 8), act('B', 16), act('L', 80)], [link('A', 'B', 'SS', { Lag: '4' })]).get('A');
  ok(time.x.ReservSuperH > 0 && time.x.f_FlexFinH > 0, 'time SS lag: super reserve and flex finish stay positive');
  const both = run([act('A', 8, { VolPlan: '100' }), act('B', 16), act('L', 80)], [link('A', 'B', 'SS', { LagType: 'Volume', LagUnit: '% of volume', Lag: '50' }), link('A', 'B', 'FF', { LagType: 'Volume', LagUnit: '% of volume', Lag: '100' })]).get('A');
  ok(both.x.ReservSuperH > 0, 'an SS plus FF volume pair (client exports) is not capped');
});

// ---------------------------------------------------------------- 3. zero-duration Duration activity (CPM17)
t('a Duration activity of length 0 keeps its reserves; a linked Milestone has none, an isolated one reserves to the finish (MAT02 S, COST02 F1)', () => {
  const r = run([act('Z', 0, { DPH: 'Duration', DurPlan: '0' }), act('M', 0), act('L', 40), act('I', 0)], [link('M', 'L')]);
  ok(r.get('I').x.ReservSuperH > 0, 'isolated Milestone: super = room to the project finish');
  ok(r.get('Z').x.ReservSuperH > 0 && r.get('Z').x.f_FlexFinH > 0, 'Duration of 0 h: super and flex finish are the room to the project finish');
  eq(r.get('M').x.ReservSuperH, 0, 'linked Milestone: super 0');
});

// ---------------------------------------------------------------- 4. hammock (CPM22, Academy 23.08)
t('a critical hammock is flagged critical and carries no critical type', () => {
  const x = run([act('S', 0), act('W', 24), act('F', 0), act('H', 0, { DPH: 'Hammock' })], [link('S', 'W'), link('W', 'F'), link('S', 'H', 'SS'), link('F', 'H', 'FF')]).get('H').x;
  eq(x.f_Critical, '1', 'f_Critical 1'); eq(x.f_CritType, '', 'f_CritType blank');
});

// ---------------------------------------------------------------- 5. per-activity ALAP flag (CPM21, RSC22, RSC39)
t('an activity flagged ALAP is planned at its late dates; total float 0, flex start = distance to the ASAP start', () => {
  const links = [link('A', 'C'), link('B', 'C')];
  const alap = run([act('A', 16), act('B', 8, { Alap: 'ALAP' }), act('C', 8)], links).get('B');
  eq(alap.ES, '2024-01-02 08:00', 'B (ALAP) starts Tue 08:00, the day before C needs it'); eq(alap.f.tfH, 0, 'B total float 0'); eq(alap.f.flexStartH, 8, 'B flex start 8 h');
  const asap = run([act('A', 16), act('B', 8), act('C', 8)], links).get('B');
  eq(asap.ES, '2024-01-01 08:00', 'the same B without the flag starts Mon 08:00'); eq(asap.f.tfH, 8, 'and keeps 8 h of float');
});

// ---------------------------------------------------------------- 6. the probes (optional pack)
const PACK = (process.env.PROBE_PACK || 'E:/devReference/Spider Import/Grok files/Spider-Probes-Pack/Spider-Probes-Pack').replace(/\\/g, '/').replace(/\/?$/, '/');
const WANT = ['CPM10_pct_lag/cpm', 'CPM17_hour_round/cpm', 'CPM21_ALAP/cpm', 'CPM22_hammock/cpm'];
t('probe pack: the probes fixed on this branch reproduce Spider exactly', () => {
  if (!existsSync(PACK + 'MANIFEST.csv')) { console.log('  SKIP no probe pack (set PROBE_PACK)'); return; }
  const out = join(mkdtempSync(join(tmpdir(), 'cpmA-')), 'r.json');
  const r = spawnSync(process.execPath, [new URL('./probe-parity.mjs', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'), '--group', 'CPM10,CPM17,CPM21,CPM22', '--json', out], { encoding: 'utf8', env: process.env });
  ok(r.status === 0 && existsSync(out), 'the harness ran');
  const got = new Map(JSON.parse(readFileSync(out, 'utf8')).probes.map(p => [p.id, p.status]));
  for (const id of WANT) eq(got.get(id), 'exact', id);
});

console.log(`\n${fails ? '✗' : '✓'} probe-cpmA suite: ${passes} passed, ${fails} failed`);
process.exit(fails ? 1 : 0);
