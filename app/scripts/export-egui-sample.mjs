// Sample schedules for the egui Gantt prototype (engine-rs/crates/solvarium-ui-egui, RS-UI.1). The Rust CPM is not
// ported yet, so the prototype reads a schedule the JS engine solved: solveCPM plus an AIRL levelled plan (LST order).
//   node scripts/export-egui-sample.mjs   write engine-rs/crates/solvarium-ui-egui/assets/{construction,j30}.json
// Day indices are the engine's day grid (day 0 = project start); finishes are exclusive (work of [S, F) ends on F-1).
import { writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import * as E from '../src/engine/engine.js';

const OUT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'engine-rs', 'crates', 'solvarium-ui-egui', 'assets');
const START = '2024-07-15'; // a Monday: day0 = 0 in every calendar of these datasets

function exportProject(p) {
  const cpm = E.solveCPM(p);
  if (!cpm.ok) throw new Error(p.key + ': ' + cpm.error);
  const lev = E.airl(p, E.makeOrder(p, 'LST', 1, cpm));
  if (!lev.ok) throw new Error(p.key + ' airl: ' + lev.error);
  const span = Math.max(cpm.makespan, lev.makespan) + 1;
  const crit = cpm.critical instanceof Set ? cpm.critical : new Set();
  return {
    key: p.key, name: p.name, start: START, horizon: p.horizon, default_cal: p.defaultCal,
    makespan_cpm: cpm.makespan, makespan_lev: lev.makespan,
    calendars: Object.values(p.calendars).map(c => ({ id: c.id, name: c.name, work: Array.from(c.isWork.slice(0, p.horizon + 1)) })),
    resources: p.resources.map(r => ({
      id: r.id, name: r.name, cap: r.cap, color: r.color,
      usage_cpm: Array.from(cpm.usage[r.id] || []).slice(0, span),
      usage_lev: Array.from(lev.usage[r.id] || []).slice(0, span),
    })),
    activities: p.activities.map(a => ({
      id: a.id, name: a.name, wbs: a.wbs || '', dur: a.dur, cal: a.cal,
      preds: a.preds.map(l => ({ id: l.id, kind: l.type || 'FS', lag: l.lag || 0 })),
      es: cpm.ES[a.id], ef: cpm.EF[a.id], ls: cpm.LS[a.id], lf: cpm.LF[a.id], tf: cpm.TF[a.id], critical: crit.has(a.id),
      lev_start: lev.S[a.id], lev_finish: lev.F[a.id],
      req: Object.entries(a.req || {}).map(([res, qty]) => ({ res, qty })),
    })),
  };
}

mkdirSync(OUT, { recursive: true });
for (const build of [E.buildConstruction, E.buildJ30]) {
  const out = exportProject(build());
  writeFileSync(join(OUT, out.key + '.json'), JSON.stringify(out) + '\n');
  console.log(`${out.key}: ${out.activities.length} activities, CPM ${out.makespan_cpm} d, levelled ${out.makespan_lev} d`);
}
