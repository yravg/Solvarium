// Skedy C1 · the periodic update cycle on the five statused versions of the public Spider demo "1 km road" (version 1 = baseline,
// 2..5 = successive weekly updates), plus one synthetic case whose numbers are worked out by hand.
// Usage: node scripts/test-skedy-updates.mjs
import fs from 'fs';
import { spiderToProject } from '../src/io/spider.js';
import * as E from '../src/engine/engine.js';
import { cloneProject } from '../src/analysis/forensics/rev.js';
import { cadenceDates, updateCycle, runUpdate } from '../src/agent/update/periodUpdate.js';

let fails = 0;
const ok = (c, m) => { console.log((c ? '  PASS ' : '  FAIL ') + m); if (!c) fails++; };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), `${m}${JSON.stringify(a) === JSON.stringify(b) ? '' : `  [got ${JSON.stringify(a)}, want ${JSON.stringify(b)}]`}`);
const isDone = (a) => a.status === 'Complete';

// independent reading of a version: finish = latest early finish, zero-float set from the raw engine CPM (working-day index of the activity's calendar)
function raw(project) {
  const c = E.solveCPM(project, { outOfSequence: 'retained' }), cal = (a) => project.calendars[a.cal || project.defaultCal];
  const wi = (a, t) => cal(a).idxBefore[t];
  const fin = project.activities.reduce((b, a) => (c.F[a.id] >= c.F[b.id] ? a : b));
  const zero = new Set(project.activities.filter(a => !isDone(a)).filter(a => { const [x, y] = a.status === 'Active' ? [c.EF[a.id], c.LF[a.id]] : [c.ES[a.id], c.LS[a.id]]; return wi(a, y) - wi(a, x) === 0; }).map(a => a.name || a.id));
  return { F: c.F[fin.id], wi: (t) => wi(fin, t), zero };
}

console.log('cadenceDates');
eq(cadenceDates('2020-01-01', 'weekly', '2020-01-27'), ['2020-01-08', '2020-01-15', '2020-01-22'], 'weekly: every 7 days after the start, up to the end');
eq(cadenceDates('2020-01-15', 'monthly', '2020-04-10'), ['2020-01-31', '2020-02-29', '2020-03-31'], 'monthly: each month end after the start, up to the end (leap February)');
let threw = false; try { cadenceDates('2020-01-01', 'daily', '2020-02-01'); } catch { threw = true; }
ok(threw, 'an unknown cadence is refused');

console.log('1 km road, five Spider versions');
const vs = [1, 2, 3, 4, 5].map(v => {
  const { project } = spiderToProject(fs.readFileSync(new URL(`../public/uploads/solvarium-demo/corridor_${v}.json`, import.meta.url), 'utf8'));
  return { label: 'v' + v, project, startDate: project.startDate };
});
const dds = vs.map(v => v.project.dataDate | 0);
ok(dds.every((d, i) => i === 0 || d > dds[i - 1]), `the data date advances every version (${dds.map(d => d ?? 0).join(', ')})`);
ok(vs.every(v => v.project.activities.length === vs[0].project.activities.length), 'the five versions hold the same 17 activities (only progress and durations change)');
const cyc = updateCycle(vs);
eq(cyc.length, 4, 'four periods (2..5) against the baseline');
const R = vs.map(v => raw(v.project));
cyc.forEach((u, i) => {
  const k = i + 1, wd = (a, b) => R[b].wi(R[b].F) - R[a].wi(R[a].F); // working days on the calendar
  const mp = wd(k - 1, k), mb = wd(0, k);
  console.log(' ' + u.label);
  eq(u.finish.movePrev, mp, `${u.label}: finish move vs previous = independent CPM (${mp} wd)`);
  eq(u.finish.moveBase, mb, `${u.label}: finish move vs baseline = independent CPM (${mb} wd)`);
  eq([...u.critical.added].sort(), [...R[k].zero].filter(n => !R[k - 1].zero.has(n)).sort(), `${u.label}: newly critical = set difference of zero-float activities`);
  eq([...u.critical.dropped].sort(), [...R[k - 1].zero].filter(n => !R[k].zero.has(n)).sort(), `${u.label}: no longer critical = set difference of zero-float activities`);
  ok(u.narrative.length > 0, `${u.label}: a narrative exists`);
  if (mp) ok(new RegExp(`moved ${Math.abs(mp)} working days? ${mp > 0 ? 'later' : 'earlier'}`).test(u.narrative[0]), `${u.label}: first line states the finish move`);
  if (mb) ok(u.narrative.some(s => new RegExp(`${Math.abs(mb)} working days? ${mb > 0 ? 'later' : 'earlier'} than the baseline`).test(s)), `${u.label}: a line states the move against the baseline`);
  if (u.critical.added.length) ok(u.narrative.some(s => /^Newly critical/.test(s)), `${u.label}: newly critical activities are named`);
  if (u.critical.dropped.length) ok(u.narrative.some(s => /^No longer critical/.test(s)), `${u.label}: dropped critical activities are named`);
  if (u.floatErosion.length) ok(u.narrative.some(s => /^Float eroded/.test(s)), `${u.label}: float erosion is named`);
  if (u.startedLate.length) ok(u.narrative.some(s => /^Started later/.test(s)), `${u.label}: late starts are named`);
  ok(u.progress.actualPct != null && u.progress.actualPct <= 100 && u.progress.planPct >= u.progress.actualPct - 100, `${u.label}: progress planned ${u.progress.planPct}% / actual ${u.progress.actualPct}%`);
});
ok(cyc.some(u => u.finish.movePrev !== 0), 'the real data moves the finish in at least one period');
ok(cyc[3].progress.actualPct > cyc[0].progress.actualPct, 'actual progress grows from v2 to v5');

console.log('Synthetic: A 10 d -> B 15 d -> F 1 d (critical), A -> C 5 d -> F (10 d float), Mon-Fri calendar');
const base = {
  key: 'syn', name: 'Synthetic', unit: 'd', horizon: 200, defaultCal: 'Std', resources: [], dataDate: 0,
  calendars: { Std: E.makeCalendar('Std', 'Std', [1, 1, 1, 1, 1, 0, 0], 0, 200) },
  activities: [['A', 10, []], ['B', 15, ['A']], ['C', 5, ['A']], ['F', 1, ['B', 'C']]].map(([id, dur, p]) => ({ id, name: id, dur, cal: 'Std', req: {}, preds: p.map(x => ({ id: x, type: 'FS', lag: 0 })) })),
};
const edit = (p, id, dur) => { const q = cloneProject(p); q.activities.find(a => a.id === id).dur = dur; return q; };
const rev = (label, project) => ({ label, project, startDate: '2024-07-15' });
const v0 = rev('base', base), v1 = rev('wk1', edit(base, "C", 8)), v2 = rev('wk2', edit(v1.project, "B", 20));
const [p1, p2] = updateCycle([v0, v1, v2]);
// hand-computed: wk1 C 5 -> 8 d uses 3 of its 10 d float (float 7), the finish stays; wk2 B 15 -> 20 d moves the finish +5 wd and C gains them back (float 12)
eq([p1.finish.movePrev, p1.finish.moveBase], [0, 0], 'wk1: C slips 3 d inside its float, the finish does not move');
eq(p1.floatErosion, [{ name: 'C', from: 10, to: 7 }], 'wk1: C float 10 -> 7 d');
eq([p1.critical.added, p1.critical.dropped], [[], []], 'wk1: critical path unchanged (A, B, F)');
eq(p1.nearCritical, [], 'wk1: C at 7 d float is not near-critical (limit 5)');
ok(/unchanged/.test(p1.narrative[0]) && p1.narrative.some(s => /Float eroded on 1 activity; most on C \(10 to 7/.test(s)), 'wk1: narrative says finish unchanged and names the C erosion');
eq([p2.finish.movePrev, p2.finish.moveBase], [5, 5], 'wk2: B slips 5 d on the critical path, the finish moves +5 wd vs last period and vs baseline');
eq(p2.floatErosion, [], 'wk2: no float lost (C gains 5 d back: 7 -> 12 is not erosion)');
ok(/moved 5 working days later/.test(p2.narrative[0]) && p2.narrative.some(s => /5 working days later than the baseline/.test(s)), 'wk2: narrative states +5 wd');
eq(runUpdate({ baseline: v0, previous: v1, current: v2 }).finish, p2.finish, 'runUpdate and updateCycle agree');

console.log('\nPeriod table');
console.log('period | data date  | finish     | vs prev | vs base | critical changes                         | narrative');
cyc.forEach(u => console.log([u.label.padEnd(6), u.dataDate, u.finish.current, String(u.finish.movePrev).padStart(7), String(u.finish.moveBase).padStart(7),
  (`+${u.critical.added.length}/-${u.critical.dropped.length} ` + [...u.critical.added.map(n => '+' + n), ...u.critical.dropped.map(n => '-' + n)].join(' ')).slice(0, 40).padEnd(40), u.narrative[0]].join(' | ')));

console.log(fails ? `\nskedy-updates: ${fails} FAILED` : '\nskedy-updates: all passed');
process.exit(fails ? 1 : 0);
