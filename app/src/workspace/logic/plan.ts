// What the plan on screen says about resources, read off the App instance by duck typing (the windows pass api.app; node tests pass a stub):
// the Spider RSC run (delay reasons, the members a skill pool picked) or the AIRL events (activities held back by the levelling).
//
//   planContext(app) -> { kind: 'cpm' | 'airl' | 'spider-rsc', run, delays: Map(act -> { resource, blocker, text, days }), assigned: Map(act -> [{ res, units, pool? }]), leveled }
//   usageOf(app, 'unleveled' | 'leveled') -> units booked per resource and day of that plan (F14)
import { spiderAnalysis } from '../../analysis/parity/api.ts';
import { spiderUsage, cpmForApp } from '../../analysis/parity/spiderLevel.ts';
import { readSpiderResourceModel } from '../../analysis/parity/spiderRsc.ts';

export function planContext(app: any) {
  const out: any = { kind: 'cpm', run: null, delays: new Map(), assigned: new Map(), leveled: null };
  if (!app) return out;
  const lv = app.leveled || null;
  const run = lv && app.spiderRunOf ? app.spiderRunOf(lv) : null;
  if (run) {
    out.kind = 'spider-rsc'; out.run = run; out.leveled = lv;
    run.net.tasks.forEach((t: any, i: number) => { const a = run.res.assigned && run.res.assigned[i]; if (a && a.length) out.assigned.set(t.code, a); });
    for (const [code, row] of run.rows) {
      const d = row.delay;
      if (d && d.kind === 'resource') out.delays.set(code, { resource: d.resource, blocker: d.blocker, days: Math.round((d.delayMs / 86400000) * 10) / 10, text: app.spiderDelayText ? app.spiderDelayText(row) : '' });
    }
    return out;
  }
  if (lv && app.levelEvents) {
    out.kind = 'airl'; out.leveled = lv;
    for (const e of app.levelEvents) if (e.delayed > 0) out.delays.set(e.id, { resource: null, blocker: null, days: e.delayed, text: '' });
  }
  return out;
}

/** Whether the Spider calculation is what the screens show (Spider profile on, source solvable). */
export const spiderOn = (app: any) => !!(app && app.spiderOn && app.spiderOn());

// ------------------------------------------------------------------------------------------------------------ usage of a plan (F14)
/**
 * The units booked per resource and day of the plan the c05 screens report on, in the day-grid shape every screen shares.
 *   which 'unleveled' | 'leveled'
 * -> { kind, engine: 'day' | 'spider' | 'airl' | 'spider-rsc', usage { rid: arrayLike }, S, F, makespan, day0 } or null (no levelled plan yet)
 * unleveled: the Spider minute CPM with Number x Load booked (Spider profile on and in step), else the day-grid CPM (app.baseline).
 * leveled: the plan the Level menu made (app.leveled): AIRL, or the Spider RSC plan with the members a crew / skill pool picked.
 */
export function usageOf(app: any, which: any) {
  if (!app || !app.project) return null;
  const day0 = app.startUTC ? app.startUTC() : 0;
  if (which === 'leveled') {
    const lv = app.leveled; if (!lv || !lv.usage) return null;
    const run = app.spiderRunOf ? app.spiderRunOf(lv) : null;
    return { kind: 'leveled', engine: run ? 'spider-rsc' : 'airl', usage: lv.usage, S: lv.S, F: lv.F, makespan: lv.makespan, day0, ...(!run && lv.pieces ? { pieces: lv.pieces } : {}) };
  }
  if (spiderOn(app) && app.project.spiderSource) {
    const a: any = spiderAnalysis(app.project);
    if (a && a.ok && !a.stale) {
      const d = cpmForApp(app.project, a, { day0 });
      if (d) {
        const run = { net: a.net, model: readSpiderResourceModel(app.project.spiderSource), res: { assigned: null }, rows: new Map([...a.byCode].map(([code, r]: any) => [code, { S: r.ES, F: r.EF }])) };
        return { kind: 'unleveled', engine: 'spider', usage: spiderUsage(app.project, run, day0), S: d.S, F: d.F, makespan: d.makespan, day0 };
      }
    }
  }
  const b = app.baseline; if (!b || !b.usage) return null;
  return { kind: 'unleveled', engine: 'day', usage: b.usage, S: b.S, F: b.F, makespan: b.makespan, day0 };
}

/** Who books what, for the activities-in-window column: Map(resource id -> [{ act, units }]) from the assignment rows (a crew's members, the member a pool picked). */
export function bookingsOf(rows: any[]) {
  const m = new Map<any, any[]>();
  const add = (rid: any, act: any, units: number) => { if (!rid) return; if (!m.has(rid)) m.set(rid, []); m.get(rid)!.push({ act, units }); };
  for (const r of rows) {
    if (r.members) for (const x of r.members) add(x.res, r.act, x.units * x.load / 100);
    else add(r.code, r.act, r.number * r.load / 100);
  }
  return m;
}
