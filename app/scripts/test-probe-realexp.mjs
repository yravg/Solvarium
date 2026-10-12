// Real Spider exports, scored exactly (to the second), plus the tiny hand-built cases behind the fixes the exact scoring found.
//
//   Part 1 (always): synthetic Spider JSON, hand-computed moments.
//   Part 2 (env gate, SKIP without it): the owner's exports (AIRL_SPIDER_DIR + AIRL_SPIDER_MAP, scripts/fixtures.mjs) through the same two cards the
//   in-app parity check uses, with a tolerance of half a second instead of the card's 0.5 h: Spider writes dates to the second, so nothing
//   coarser is a match. CPM exports are scored by spiderParity, resource-levelled ones by spiderParityRsc; the first key lists are the files known exact.
//
// Usage: node scripts/test-probe-realexp.mjs   (npm run test:probe-realexp)
import { existsSync, readFileSync } from 'node:fs';
import * as NW from '../src/analysis/parity/network.js';
import { solveTimeCpm } from '../src/analysis/parity/timeCpm.js';
import * as SP from '../src/io/spider.js';
import { spiderParity, spiderParityRsc } from '../src/analysis/parity/spiderParity.js';
import { spiderFixture } from './fixtures.mjs';

let fails = 0, passes = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); c ? passes++ : fails++; };
const eq = (a, b, m) => ok(a === b, `${m}${a === b ? '' : `  [got ${a}, want ${b}]`}`);
const t = (name, fn) => { console.log(name); try { fn(); } catch (e) { ok(false, name + ' threw: ' + String((e && e.message) || e).split('\n')[0]); } };

// ---------------------------------------------------------------- 1. synthetic
// Calendar like the 1 km road: Mon-Sat 08:00-18:00. 2020-01-20 is a Monday.
const MON_SAT = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const spj = (acts, links = []) => ({
  project: { Code: 'SYN', Name: 'Synthetic', CurTime: String(Date.UTC(2020, 0, 20, 8) / 1000) },
  weeks: [{ Code: '1', Name: 'Work Week', MeanWorkDay: '10', WorkDays: '6', WorkHours: '60', ...Object.fromEntries(MON_SAT.map(d => [d, '10'])) }],
  days: [2, 3, 4, 5, 6, 7].map(n => ({ WeekCode: '1', DayNumber: String(n), Start: '8:00', Fin: '18:00' })),
  calendars: [{ Code: '1', Name: 'Work Calendar', MeanWorkDay: '10', WorkDays: '6', WorkHours: '60', Main: 'Main', WeekCode: '1', ...Object.fromEntries(MON_SAT.map(d => [d, '10'])) }],
  excepts: [], calendarsExcepts: [], resources: [], assigns: [],
  obsCont: [{ Calen: '1', AsapStart: '01/20/20  08:00:00' }],
  activities: acts, links,
});
const prod = (code, durPlan, durPlanD) => ({ Code: code, Name: code, Calen: '1', DPH: 'Productivity', DurPlan: durPlan, ...(durPlanD === undefined ? {} : { DurPlanD: durPlanD }), VolPlan: '12000' });
const when = (ms) => new Date(ms).toISOString().slice(0, 19).replace('T', ' ');
const run = (s) => { const net = NW.networkFromSpider(s, { unit: 1000 }); const res = solveTimeCpm(net); const ix = Object.fromEntries(net.tasks.map((k, i) => [k.code, i])); return (c) => ({ ES: when(res.ES[ix[c]]), EF: when(res.EF[ix[c]]) }); };

t('a Productivity row whose DurPlan is one second short of DurPlanD x MeanWorkDay schedules with the days value', () => {
  // 1 km road ct1 / ct2 as Spider wrote them: DurPlan 32.4322222222222 h (116756 s), DurPlanD 3.24325 d = 32.4325 h = 116757 s; the dates show 116757 s
  const g = run(spj([prod('A', '32.4322222222222', '3.24325')]));
  eq(g('A').ES, '2020-01-20 08:00:00', 'A starts Mon 08:00:00');
  eq(g('A').EF, '2020-01-23 10:25:57', 'A: 30 h Mon-Wed, then 2 h 25 min 57 s on Thu (116757 s, not 116756)');
});
t('DurPlan alone, or a DurPlanD that disagrees by more than a second, keeps DurPlan', () => {
  eq(run(spj([prod('A', '32.4322222222222')]))('A').EF, '2020-01-23 10:25:56', 'no DurPlanD: 116756 s');
  eq(run(spj([prod('A', '8', '0.5')]))('A').EF, '2020-01-20 16:00:00', 'DurPlan 8 h against DurPlanD 0.5 d (5 h): 8 h wins');
  eq(run(spj([prod('A', '10', '1')]))('A').EF, '2020-01-20 18:00:00', 'agreeing values change nothing');
});

// ---------------------------------------------------------------- 2. the owner's exports, to the second
const TOL_H = 0.5 / 3600;
const load = (key) => { const f = spiderFixture(key); return existsSync(f) ? SP.spiderToProject(readFileSync(f, 'utf8').replace(/^﻿/, '')).project : null; };
const score = (card, key) => {
  const p = load(key); if (!p) return null;
  const r = card(p, { tolH: TOL_H });
  const bad = r && r.rows ? r.rows.flatMap(x => x.checks.filter(c => !c.ok).map(c => `${x.code || x.name}.${c.f}`)) : [];
  // the project rows (structure level) are written to the minute (cause c, floor of the live value) (11:29:00 against 11:29:05 on the last activity), their durations are exact
  const projBad = (r.project || []).filter(c => (c.kind === 'date' ? Math.floor(c.live / 60000) * 60000 !== c.exp : !c.ok)).map(c => 'project.' + c.f);
  return { state: r && r.state, bad: bad.concat(projBad) };
};
const CPM_KEYS = ['spider-client-a', 'spider-client-a-cpd', 'spider-client-b', 'spider-client-b-cpd', 'spider-client-c', 'spider-client-c-cpd', 'spider-client-d', 'spider-client-d-cpd',
  'spider-client-e', 'spider-client-e-cpd', 'spider-client-f', 'spider-client-e-findir', 'spider-progress-cpm-1', 'spider-progress-cpm-2', 'spider-progress-cpm-3', 'spider-progress-cpm-5'];
const RSC_KEYS = ['spider-rsc-a', 'spider-rsc-b', 'spider-rsc-c', 'spider-rsc-d', 'spider-rsc-e', 'spider-rsc-f', 'spider-rsc-g', 'spider-rsc-h', 'spider-rsc-i', 'spider-rsc-j', 'spider-rsc-k',
  'spider-rsc-l', 'spider-rsc-m', 'spider-rsc-n', 'spider-rsc-o', 'spider-rsc-p', 'spider-rsc-q', 'spider-client-a-dep', 'spider-client-a-opt-dep', 'spider-client-b-rsc', 'spider-client-b-rsc-plain',
  'spider-client-b-opt', 'spider-client-e-rsc', 'spider-client-e-findir', 'spider-progress-cpm-4', 'spider-progress-rsc-1', 'spider-progress-opt-1', 'spider-progress-rsc-2', 'spider-progress-opt-2',
  'spider-progress-rsc-3', 'spider-progress-opt-3', 'spider-progress-rsc-4', 'spider-progress-opt-4', 'spider-progress-rsc-5', 'spider-progress-opt-5'];
console.log('real exports to the second (AIRL_SPIDER_DIR)');
if (!process.env.AIRL_SPIDER_DIR) console.log('  - SKIP: set AIRL_SPIDER_DIR and AIRL_SPIDER_MAP');
else {
  for (const [name, card, keys] of [['CPM card', spiderParity, CPM_KEYS], ['RSC card', spiderParityRsc, RSC_KEYS]]) {
    for (const key of keys) {
      const s = score(card, key);
      if (!s) { console.log(`  - SKIP ${key}: file not mapped`); continue; }
      ok(!s.bad.length, `${key}: ${name} exact to the second${s.bad.length ? ' [off: ' + s.bad.slice(0, 6).join(' ') + (s.bad.length > 6 ? ' ...' : '') + ']' : ''}`);
    }
  }
}

console.log(fails ? `\n✗ ${fails} failed, ${passes} passed` : `\n✓ probe-realexp suite passed (${passes} checks)`);
process.exit(fails ? 1 : 0);
