// Properties of solveCPM on generated schedules. A negative control proves the check can fail.
import * as E from '../src/engine/engine.js';
import { xerToProject } from '../src/io/xer.js';

let failed = 0;
const ok = (c, m) => { if (!c) { failed++; console.log('FAIL  ' + m); } };

const WEEK = [1, 1, 1, 1, 1, 1, 1];

function project(acts, horizon) {
  return {
    key: 'prop', name: 'prop', unit: 'd', horizon, defaultCal: 'all7',
    calendars: { all7: E.makeCalendar('all7', 'Continuous', WEEK, 0, horizon) },
    resources: [], activities: acts, dayCost: 0, deadlineWd: null, penaltyPerDay: 0, currency: 'USD',
  };
}

function holds(cpm, acts) {
  if (!cpm || !cpm.ok) return false;
  const byId = new Map(acts.map(a => [a.id, a]));
  for (const a of acts) {
    if (!a.cstr && !a.cstr2 && cpm.TF[a.id] < 0) return false;
    for (const link of a.preds || []) {
      const pred = byId.get(link.id);
      if (!pred) continue;
      const lag = link.lag || 0;
      const type = link.type || 'FS';
      if (type === 'FS' && lag >= 0 && cpm.ES[a.id] < cpm.EF[pred.id] + lag) return false;
      if (type === 'SS' && lag >= 0 && cpm.ES[a.id] < cpm.ES[pred.id] + lag) return false;
    }
  }
  return true;
}

function chain(n, dur, lag) {
  const acts = [];
  for (let i = 0; i < n; i++) {
    acts.push({
      id: 'A' + i, name: 'A' + i, dur, cal: 'all7', req: {},
      preds: i === 0 ? [] : [{ id: 'A' + (i - 1), type: 'FS', lag }],
    });
  }
  return acts;
}

console.log('negative control');
{
  const acts = chain(2, 3, 0);
  const p = project(acts, 20);
  const cpm = E.solveCPM(p);
  const broken = { ...cpm, ES: { ...cpm.ES, A1: cpm.ES.A1 - 1 } };
  ok(holds(cpm, acts), 'a two-activity chain holds');
  ok(!holds(broken, acts), 'an early start one day too soon is rejected');
}

console.log('exhaustive chains');
for (let n = 2; n <= 4; n++) {
  for (let dur = 0; dur <= 2; dur++) {
    for (let lag = 0; lag <= 1; lag++) {
      const acts = chain(n, dur, lag);
      const cpm = E.solveCPM(project(acts, 40));
      ok(holds(cpm, acts), 'chain n=' + n + ' dur=' + dur + ' lag=' + lag);
    }
  }
}

console.log('random networks');
for (let trial = 0; trial < 30; trial++) {
  const rnd = E.mulberry32(1000 + trial);
  const n = 6 + Math.floor(rnd() * 20);
  const acts = [];
  for (let i = 0; i < n; i++) {
    const preds = [];
    if (i > 0 && rnd() < 0.8) preds.push({ id: 'A' + Math.floor(rnd() * i), type: rnd() < 0.8 ? 'FS' : 'SS', lag: Math.floor(rnd() * 3) });
    acts.push({ id: 'A' + i, name: 'A' + i, dur: Math.floor(rnd() * 5), cal: 'all7', req: {}, preds });
  }
  const p = project(acts, n * 6 + 10);
  const cpm = E.solveCPM(p);
  ok(holds(cpm, acts), 'trial ' + trial + ' early start and float');
  const again = E.solveCPM(p);
  ok(JSON.stringify(cpm.ES) === JSON.stringify(again.ES) && cpm.makespan === again.makespan, 'trial ' + trial + ' recalculating twice matches');
}

console.log('xer round trip');
{
  const acts = chain(5, 2, 1);
  const p = project(acts, 40);
  const cpm = E.solveCPM(p);
  const text = E.toXER(p, cpm, { start: '2024-01-01', cpm });
  const back = xerToProject(text);
  const durs = back.project.activities.map(a => a.dur).join(',');
  ok(durs === acts.map(a => a.dur).join(','), 'export then import keeps durations (' + durs + ')');
  const again = E.solveCPM(back.project);
  ok(again.ok && again.makespan === cpm.makespan, 'the imported schedule recalculates to the same makespan (' + (again && again.makespan) + ' vs ' + cpm.makespan + ')');
}

console.log(failed ? '\n' + failed + ' property check(s) failed' : '\ncpm properties passed');
process.exit(failed ? 1 : 0);
