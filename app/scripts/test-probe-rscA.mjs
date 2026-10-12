// Regression suite of the probe-pack RSC group A (RSC01..RSC22): each fix the probes found, as a tiny hand-built Spider JSON (2024-01-01 is a Monday; the calendar
// CAL works 08:00-12:00 and 13:00-17:00 Monday to Friday). Part 2 re-runs the probe harness on the pack probes this suite fixed and needs them exact; it SKIPs
// without the owner's Spider-Probes-Pack (PROBE_PACK sets the folder).
//   RSC09 / RSC40 / RSC41  an assignment without Load books nothing (the .sprj stores no Load -> LoadPlan 0)
//   RSC22 / RSC39          EarlyStart / EarlyFin of an ALAP-flagged activity in a levelled run are its CPM late dates
//   RSC02                  PRIOROPER Y: the Prior of an activity outranks the priority field (opt-in priorityModel.relative)
//   RSC05                  a tie between logic links: the last link in the table is the delay reason
//   RSC14 / RSC20 (CPM10, CPM34)  DPH Productivity with no stored DurPlan: duration = VolPlan / sum(Number x Prod x Load / 100); skill-pool members are alternatives (ASSUMED)
// Usage: node scripts/test-probe-rscA.mjs
import { existsSync, readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import * as NW from '../src/analysis/parity/network.js';
import * as RSC from '../src/analysis/parity/spiderRsc.js';
import { runSpiderLevel } from '../src/analysis/parity/spiderLevel.js';
import * as SP from '../src/io/spider.js';

let fails = 0, passes = 0;
const ok = (c, m) => { console.log((c ? '  ok  ' : '  FAIL ') + m); c ? passes++ : fails++; };
const t = (name, fn) => { console.log(name); try { fn(); } catch (e) { ok(false, name + ' threw: ' + String((e && e.stack) || e).split('\n').slice(0, 3).join(' | ')); } };
const eq = (a, b, m) => ok(a === b, `${m}${a === b ? '' : `  [got ${a}, want ${b}]`}`);

// ---------------------------------------------------------------- tiny Spider JSON
const p2 = (n) => String(n).padStart(2, '0');
const sd = (y, m, d, h = 0, mi = 0) => `${p2(m)}/${p2(d)}/${p2(y % 100)}  ${p2(h)}:${p2(mi)}:00`;
const iso = (ms) => (ms == null ? 'null' : new Date(ms).toISOString().slice(0, 16).replace('T', ' '));
const WK5 = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'];
const hoursCols = (days, h) => Object.fromEntries(days.map(d => [d, String(h)]));
const dayRows = (week, nums, s, f) => nums.flatMap(n => [].concat(s).map((st, i) => ({ WeekCode: week, DayNumber: String(n), Start: st, Fin: [].concat(f)[i] })));
const BASE = () => ({
  weeks: [{ Code: '0', Name: 'Blank week' }, { Code: 'W5', Name: 'Mon-Fri with lunch', MeanWorkDay: '8', WorkDays: '5', WorkHours: '40', ...hoursCols(WK5, 8) }],
  days: dayRows('W5', [2, 3, 4, 5, 6], ['8:00', '13:00'], ['12:00', '17:00']),
  calendars: [{ Code: 'CAL', Name: 'Mon-Fri with lunch', MeanWorkDay: '8', WorkDays: '5', WorkHours: '40', Main: 'Main', WeekCode: 'W5', ...hoursCols(WK5, 8) }],
  excepts: [], calendarsExcepts: [], resources: [], assigns: [],
});
const act = (code, h, x = {}) => ({ Code: code, Name: code, Calen: 'CAL', DPH: 'Duration', DurPlan: String(h), ...x });
const link = (pred, succ) => ({ PredCode: pred, SuccCode: succ, TypeSF: 'Finish-Start', LagType: 'Time', LagUnit: 'Hour', Calen: 'CAL', f_UseInSched: 'Yes', f_ResourLink: 'No' });
const res = (code, number = 1) => ({ Code: code, Name: 'Res ' + code, Number: String(number), Calen: 'CAL' });
const asg = (op, rc, x = {}) => ({ OperCode: op, ResCode: rc, Number: '1', Load: '100', ...x });
function build({ acts, links = [], resources = [], assigns = [], over = {} }) {
  const start = sd(2024, 1, 1, 8), d = SP.parseSpiderDate(start);
  return { ...BASE(), project: { Code: 'SYN', Name: 'Synthetic', CurTime: String(Math.floor(d.getTime() / 1000)) }, obsCont: [{ Calen: 'CAL', AsapStart: start }], activities: acts, links, resources, assigns, ...over };
}
const level = (spj, o = {}) => { const r = runSpiderLevel({ spiderSource: spj }, { unit: 1000, ...o }); if (!r.ok) throw new Error(r.error); return r; };
const at = (r, c) => `${iso(r.rows.get(c).S)} > ${iso(r.rows.get(c).F)}`;

// ---------------------------------------------------------------- 1. an assignment with Load 0 books nothing (RSC09, RSC40, RSC41)
t('Load 0: the assignment books nothing, so it never blocks', () => {
  // A and B both take RX (capacity 1) for 8 h. B's assignment has Load 0 (what a .sprj without a Load tag decodes to): B runs beside A.
  const mk = (loadB) => build({ acts: [act('A', 8), act('B', 8)], resources: [res('RX')], assigns: [asg('A', 'RX'), asg('B', 'RX', { Load: loadB })] });
  const zero = level(mk('0')), full = level(mk('100'));
  eq(at(zero, 'B'), '2024-01-01 08:00 > 2024-01-01 17:00', 'Load 0: B starts Mon 08:00 beside A');
  eq(at(full, 'B'), '2024-01-02 08:00 > 2024-01-02 17:00', 'Load 100: B waits for A (control)');
  eq(String(RSC.readSpiderResourceModel(mk('0')).demands.get('B').fixed.length), '0', 'the demand list of B is empty');
  // Spider's own JSON export of such an assignment has NO Load key and LoadPlan '0' (probes RSC09 / RSC40 / RSC41); a row with neither key keeps 100
  const noLoad = (extra) => { const s = mk('100'); delete s.assigns[1].Load; Object.assign(s.assigns[1], extra); return s; };
  eq(at(level(noLoad({ LoadPlan: '0' })), 'B'), '2024-01-01 08:00 > 2024-01-01 17:00', 'Spider JSON (no Load key, LoadPlan 0): B runs beside A');
  eq(at(level(noLoad({})), 'B'), '2024-01-02 08:00 > 2024-01-02 17:00', 'no Load key, no LoadPlan: still 100, B waits (control)');
  eq(SP.spiderLoad({ LoadPlan: '0' }), 0, 'spiderLoad: absent Load + LoadPlan 0 = 0');
  eq(SP.spiderLoad({ Load: '37.5', LoadPlan: '0' }), 37.5, 'spiderLoad: a stored Load wins');
  eq(SP.spiderLoad({}), 100, 'spiderLoad: nothing stored = 100');
  // the Productivity duration reads the same load: the Spider-JSON 0-load assignment adds no rate (R1 alone: 80 / 10 = 8 h; R2 at Load 0 adds nothing)
  const second = asg('A', 'R2', { Prod: '10', LoadPlan: '0' }); delete second.Load;
  const n = NW.networkFromSpider(build({ acts: [{ Code: 'A', Name: 'A', Calen: 'CAL', DPH: 'Productivity', VolPlan: '80' }, act('B', 8)], resources: [res('R1'), res('R2')], assigns: [asg('A', 'R1', { Prod: '10' }), second] }), { unit: 1000 });
  eq(n.tasks[0].dur / n.tasks[1].dur * 8, 8, 'Productivity, Spider JSON 0-load assignment adds no rate');
});

// ---------------------------------------------------------------- 2. EarlyStart of an ALAP activity is its CPM late start (RSC22, RSC39)
t('ALAP activity: EarlyStart / EarlyFin of the levelled run are the CPM late dates', () => {
  // B (8 h, ALAP) and X (24 h) both feed D (8 h). X ends Wed 17:00, so B has 16 h of float: late Wed 08:00-17:00. Y (8 h, ASAP, same float) keeps its early dates.
  const spj = build({ acts: [act('X', 24), act('B', 8, { Alap: 'ALAP' }), act('Y', 8), act('D', 8)], links: [link('X', 'D'), link('B', 'D'), link('Y', 'D')] });
  const r = level(spj);
  eq(iso(r.rows.get('B').cpmES) + ' > ' + iso(r.rows.get('B').cpmEF), '2024-01-03 08:00 > 2024-01-03 17:00', 'B (ALAP): EarlyStart / EarlyFin = late Wed');
  eq(iso(r.rows.get('Y').cpmES) + ' > ' + iso(r.rows.get('Y').cpmEF), '2024-01-01 08:00 > 2024-01-01 17:00', 'Y (ASAP): EarlyStart / EarlyFin stay the early dates');
});

// ---------------------------------------------------------------- 3. Prior ahead of the field (RSC02)
t('PRIOROPER Y: priorityModel.relative puts the higher Prior ahead of the field', () => {
  // A (8 h) feeds E (40 h), so A is critical (alapStart Mon 08:00); B (8 h, no successor) has float. A and B share RX. Field AlapStart, ascending:
  // the field alone puts A first; with Prior A 1, B 10 passed as relative, B goes first.
  const spj = build({ acts: [act('A', 8, { Prior: '1' }), act('B', 8, { Prior: '10' }), act('E', 40)], links: [link('A', 'E')], resources: [res('RX')], assigns: [asg('A', 'RX'), asg('B', 'RX')] });
  const field = level(spj, { field: 'alapStart' }), rel = level(spj, { field: 'alapStart', priorityModel: { relative: { A: 1, B: 10 } } });
  eq(at(field, 'A'), '2024-01-01 08:00 > 2024-01-01 17:00', 'default: the field decides, A first');
  eq(at(rel, 'B'), '2024-01-01 08:00 > 2024-01-01 17:00', 'relative: B (Prior 10) first');
  eq(at(rel, 'A'), '2024-01-02 08:00 > 2024-01-02 17:00', 'relative: A waits for B');
  const bad = level(spj, { field: 'alapStart', priorityModel: { relative: { A: 'x', B: Infinity } } });
  eq(at(bad, 'A'), at(field, 'A'), 'a non-finite relative value is dropped (untrusted record)');
});

// ---------------------------------------------------------------- 4. the delay reason of a tie (RSC05)
t('delay reason: of two logic links that end together, the last one in the table is the driver', () => {
  const mk = (links) => level(build({ acts: [act('B', 16), act('C', 16), act('D', 8)], links }));
  const drv = (r) => { const d = r.rows.get('D').delay; return d && d.driver ? d.driver.pred : d && d.kind; };
  eq(drv(mk([link('B', 'D'), link('C', 'D')])), 'C', 'links B>D, C>D: C');
  eq(drv(mk([link('C', 'D'), link('B', 'D')])), 'B', 'links C>D, B>D: B');
});

// ---------------------------------------------------------------- 5. duration of a Productivity activity (RSC14, RSC20, CPM10, CPM34)
t('DPH Productivity without DurPlan: VolPlan / sum(Number x Prod x Load / 100)', () => {
  const dur = (spj) => { const n = NW.networkFromSpider(spj, { unit: 1000 }); return n.tasks[0].dur / n.tasks[1].dur * 8; }; // hours, against the 8 h Duration activity B
  const prod = (x = {}) => ({ Code: 'A', Name: 'A', Calen: 'CAL', DPH: 'Productivity', VolPlan: '80', ...x });
  const mk = (assigns, resources, over = {}) => build({ acts: [prod(over), act('B', 8)], resources, assigns });
  eq(dur(mk([asg('A', 'R1', { Prod: '10' })], [res('R1')])), 8, 'one resource, Prod 10: 80 / 10 = 8 h');
  eq(dur(mk([asg('A', 'R1', { Prod: '10' }), asg('A', 'R2', { Prod: '10' })], [res('R1'), res('R2')])), 4, 'two resources add: 80 / 20 = 4 h');
  eq(dur(mk([asg('A', 'R1', { Prod: '10', Load: '50' })], [res('R1')])), 16, 'Load 50: half the output, 16 h');
  const pool = mk([asg('A', 'R1', { Prod: '10' }), asg('A', 'R2', { Prod: '10' })], [res('R1'), res('R2')], {});
  pool.resourcesSkills = [{ Code: 'S', Name: 'S' }]; pool.resourcesSkillsCont = [{ ResPoolCode: 'S', ResCode: 'R1' }, { ResPoolCode: 'S', ResCode: 'R2' }];
  eq(dur(pool), 8, 'two members of one skill pool are alternatives (ASSUMED): 80 / 10 = 8 h');
  eq(dur(mk([asg('A', 'R1', { Prod: '10' })], [res('R1')], { DurPlan: '3' })), 3, 'a stored DurPlan wins');
  eq(dur(mk([asg('A', 'R1')], [res('R1')])), 0, 'no productivity on any assignment: no invented duration');
});

// ---------------------------------------------------------------- 6. the probe pack (optional)
const PACK = (process.env.PROBE_PACK || 'E:/devReference/Spider Import/Grok files/Spider-Probes-Pack/Spider-Probes-Pack').replace(/\\/g, '/').replace(/\/?$/, '/');
console.log('probe pack');
if (!existsSync(PACK + 'MANIFEST.csv')) console.log('  SKIP no probe pack at ' + PACK);
else {
  const out = tmpdir().replace(/\\/g, '/') + '/probe-rscA-suite.json';
  const r = spawnSync(process.execPath, ['scripts/probe-parity.mjs', '--group', 'RSC02,RSC05,RSC09,RSC14,RSC20,RSC22,RSC39,RSC40,CPM10_,CPM34_', '--verbose', '--json', out], { encoding: 'utf8', env: process.env });
  const rows = existsSync(out) ? JSON.parse(readFileSync(out, 'utf8')).probes.filter(p => p.status !== 'skipped') : [];
  ok(r.status === 0 && rows.length >= 8, `harness ran (${rows.length} rows)`);
  // CPM10 / CPM34 stay mismatched for another reason (% of volume link lag); their A duration is what this suite fixed
  for (const p of rows) {
    if (/^CPM(10|34)/.test(p.probe)) ok(!p.diffs.some(d => d.code === 'A' && /^(AsapFin|AlapFin|Fin|NumDays)$/.test(d.field)), `${p.id}: A finish no longer collapses to its start`);
    else ok(p.status === 'exact', `${p.id} exact`);
  }
}

console.log(`\n${fails ? 'FAILED' : 'passed'}: ${passes} ok, ${fails} failed`);
process.exit(fails ? 1 : 0);
