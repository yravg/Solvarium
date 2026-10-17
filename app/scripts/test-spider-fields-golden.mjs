// test:spider-fields-golden — the Spider Select-fields golden gate (RS-FLD.2): every Select-fields column SchedMate computes (fieldSource 'calc'),
// opened the way the app opens a Spider file (spider-fields-golden-lib.mjs openExport: the Gantt's fieldColumns ctx), against the cell of the export's
// `activities` table. Synthetic part (CI): a hand-computed Spider file and the normalising rules. Optional part: the owner's CPM exports
// (AIRL_SPIDER_DIR + AIRL_SPIDER_MAP, keys SPIDER_KEYS and their '-cpd' twins) print a per-field match table; a field in EXACT must match every cell.
// SKIP without the exports.
import { existsSync } from 'node:fs';
import { openExport, compareField, scoreExport, spiderMoment } from './spider-fields-golden-lib.mjs';
import { build, act, link, sd } from './spider-synth.mjs';
import { spiderFixture, SPIDER_KEYS } from './fixtures.mjs';

let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };

// 1. normalising
console.log('1. normalising');
ok(spiderMoment('01/06/20  15:37:09') === Date.UTC(2020, 0, 6, 15, 37, 9) && spiderMoment('06.01.2020 08:00') === Date.UTC(2020, 0, 6, 8) && spiderMoment('') === null, 'export moments: MM/DD/YY hh:mm:ss and DD.MM.YYYY');
const day0 = Date.UTC(2024, 0, 1), R = (code, type, num) => ({ code, field: { type, num: !!num } });
ok(compareField(R('Fin', 'date'), 1, '01/02/24  17:00:00', { day0 }).ok && compareField(R('Fin', 'date'), 1, '01/03/24  00:00:00', { day0 }).ok, 'a finish day: the moment\'s calendar day, a finish at midnight the day before');
ok(compareField(R('Start', 'date'), 2, '01/03/24  00:00:00', { day0 }).ok && !compareField(R('Start', 'date'), 1, '01/03/24  00:00:00', { day0 }).ok, 'a start at midnight is that day');
ok(compareField(R('Reserv', 'number', 1), 16, '16.0000001').ok && !compareField(R('Reserv', 'number', 1), 16, '16.5').ok, 'numbers: equal within 0.01');
ok(compareField(R('f_Critical', 'bool'), true, '1').ok && compareField(R('Split', 'enum'), 'No', 'No').ok && !compareField(R('f_Critical', 'bool'), false, '1').ok, 'flags: Yes / 1 / true fold together');
ok(compareField(R('Notes', 'text'), '', undefined).ok && compareField(R('ReservD', 'number', 1), 0, '').ok && !compareField(R('Name', 'text'), 'x', '').ok, 'a blank export cell matches a blank or zero value only');

// 2. a hand-computed Spider file. CAL = Mon-Fri 8-12 + 13-17; 2024-01-01 is a Monday. A 16 h -> B 8 h; C 8 h alone.
// A Mon 08:00 - Tue 17:00, B Wed 08:00 - 17:00, C Mon 08:00 - 17:00: C has 16 h = 2 days of total float, A and B none.
console.log('2. synthetic export');
const row = (code, h, s, f, x) => act(code, h, { Start: s, Fin: f, ...x });
const syn = build({
  acts: [
    row('A', 16, sd(2024, 1, 1, 8), sd(2024, 1, 2, 17), { Reserv: '0', ReservD: '0', f_Critical: '1', DurPlan: '16', DurPlanD: '2' }),
    row('B', 8, sd(2024, 1, 3, 8), sd(2024, 1, 3, 17), { Reserv: '0', ReservD: '0', f_Critical: '1', DurPlan: '8', DurPlanD: '1' }),
    row('C', 8, sd(2024, 1, 1, 8), sd(2024, 1, 1, 17), { Reserv: '16', ReservD: '2', DurPlan: '8', DurPlanD: '1' }),
  ],
  links: [link('A', 'B')],
});
const ex = openExport(syn);
ok(!ex.error && ex.project.activities.length === 3 && ex.project.spiderSource, 'opens like the app: a project with its Spider source and the Spider CPM' + (ex.error ? ' (' + ex.error + ')' : ''));
const sc = scoreExport(ex, { codes: ['Code', 'Start', 'Fin', 'Reserv', 'ReservD', 'f_Critical', 'DurPlan', 'DurPlanD', 'Name'] });
ex.src.get('C').Reserv = '15'; // the export cell, wrong on purpose
const sc2 = scoreExport(ex, { codes: ['Reserv'] });
const pct = (c) => { const s = sc.get(c); return s ? s.matched + '/' + s.compared : 'none'; };
for (const c of ['Code', 'Name', 'Start', 'Fin', 'Reserv', 'ReservD', 'f_Critical', 'DurPlan', 'DurPlanD']) ok(pct(c) === '3/3', c + ': ' + pct(c));
{ const s = sc2.get('Reserv'); ok(s.matched === 2 && s.compared === 3 && s.misses[0].id === 'C' && s.misses[0].a === 16, 'a wrong export cell is a miss (Reserv of C: 16 against 15)'); }

// 3. the owner's CPM exports
console.log('3. golden: the owner\'s Spider CPM exports');
// fields every compared cell of every export must match (raise the list as the fields are fixed)
const EXACT = [];
const files = [...new Set([...SPIDER_KEYS, ...SPIDER_KEYS.map(k => k + '-cpd')].map(spiderFixture))].filter(existsSync);
if (!files.length) console.log('  SKIP: no Spider exports (set AIRL_SPIDER_DIR and AIRL_SPIDER_MAP)');
else {
  const tot = new Map();
  files.forEach((file, n) => {
    const e = openExport(file);
    if (e.error) { ok(false, 'export ' + (n + 1) + ' opens: ' + e.error); return; }
    // a column the export writes on no activity is not in the export: nothing to compare
    const has = new Set(e.json.activities.flatMap(r => Object.keys(r)));
    for (const [code, s] of scoreExport(e)) { if (!has.has(code)) continue;
      const t = tot.get(code) || tot.set(code, { name: s.name, matched: 0, compared: 0, misses: [] }).get(code);
      t.matched += s.matched; t.compared += s.compared; if (t.misses.length < 3) t.misses.push(...s.misses.slice(0, 3 - t.misses.length).map(m => ({ x: n + 1, ...m })));
    }
  });
  console.log('  ' + files.length + ' exports; field, matched / compared, %, first misses (export #, activity, ours, Spider)');
  for (const [code, t] of [...tot].sort((a, b) => a[0].localeCompare(b[0]))) {
    const p = t.compared ? (100 * t.matched / t.compared).toFixed(1) : '-';
    console.log('  ' + code.padEnd(24) + String(t.matched + ' / ' + t.compared).padEnd(13) + p.padStart(6) + ' %  ' + (t.matched < t.compared ? JSON.stringify(t.misses).slice(0, 220) : ''));
  }
  for (const c of EXACT) { const t = tot.get(c); ok(t && t.matched === t.compared, c + ' matches every cell'); }
}

console.log(fails ? `\n${fails} FAILED` : '\nALL PASS');
process.exit(fails ? 1 : 0);
