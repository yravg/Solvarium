// What the plan on screen says about resources, read off the App instance by duck typing (the windows pass api.app; node tests pass a stub):
// the Spider RSC run (delay reasons, the members a skill pool picked) or the AIRL events (activities held back by the levelling).
//
//   planContext(app) -> { kind: 'cpm' | 'airl' | 'spider-rsc', run, delays: Map(act -> { resource, blocker, text, days }), assigned: Map(act -> [{ res, units, pool? }]), leveled }
export function planContext(app) {
  const out = { kind: 'cpm', run: null, delays: new Map(), assigned: new Map(), leveled: null };
  if (!app) return out;
  const lv = app.leveled || null;
  const run = lv && app.spiderRunOf ? app.spiderRunOf(lv) : null;
  if (run) {
    out.kind = 'spider-rsc'; out.run = run; out.leveled = lv;
    run.net.tasks.forEach((t, i) => { const a = run.res.assigned && run.res.assigned[i]; if (a && a.length) out.assigned.set(t.code, a); });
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
export const spiderOn = (app) => !!(app && app.spiderOn && app.spiderOn());
