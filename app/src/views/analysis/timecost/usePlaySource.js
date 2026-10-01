import { useMemo } from 'react';
import { solveCPM } from '../../../engine/engine.js';
import { crashModel } from '../../../analysis/timecost/crash.js';
import { priceProject } from '../../../analysis/timecost/costs.js';
import { listScenarios, replay, dateIdx } from '../../../analysis/timecost/model.js';
import { pickBaseline, resolvePlaySource, gridSource } from '../../../analysis/timecost/playback.js';
import { useRevisions } from '../forensics/useRevisions.js';
import { tr } from '../../../i18n/index.js';

// Playback / S-curve source for the Time–Cost network and the Gantt strip (US-CC05 / US-CC06): baseline, current, or any saved
// crash scenario. The choice lives in ctx.an.timecost.playSrc, so the time-lapse bars, the S-curve strip and the Gantt agree.
// cur = { project, res, label } of the crash state on show; open = the schedule as loaded (Gantt) or null.
// → { sel, src, options: [{ key, label }], set(key), baseline: pickBaseline() | null, ref: the comparison source (grey curve) }
export function usePlaySource(ctx, mo, { cur, open = null, crash = null, hist0 = null, scenariosOn = true }) {
  const { revs } = useRevisions(ctx);
  const tc = ctx.an.timecost || {};
  const stored = mo.demo ? null : pickBaseline(revs, mo.cid);
  const scs = scenariosOn ? listScenarios(mo.projectId, mo.cid) : [];
  const ids = scs.map(x => x.id).join();
  const scenarios = useMemo(() => scs.map(sc => {
    try {
      const price = priceProject(mo.project, mo.cpm, sc.inputs, null), m2 = crashModel(mo.project, sc.inputs, { normalDirect: price.direct, coverage: price.coverage.state });
      const st = replay(m2, sc.ops, sc.softened);
      return { id: sc.id, name: sc.name, project: st.m.p, res: st.m.res };
    } catch { return null; }
  }).filter(Boolean), [ids, mo]); // eslint-disable-line react-hooks/exhaustive-deps
  const baseline = useMemo(() => {
    if (mo.demo) return hist0 ? { project: hist0.m.p, res: hist0.m.res, label: tr('timecost.baseline_normal'), name: tr('timecost.src_baseline_normal') } : null;
    if (!stored) return null;
    try { return { ...gridSource(stored.project, stored.startDate, mo.day0, solveCPM, dateIdx, tr('timecost.baseline_version', { label: stored.label })), name: tr('timecost.src_baseline', { label: stored.label }) }; } catch { return null; }
  }, [stored && stored.cid, mo.demo, hist0, mo.day0]); // eslint-disable-line react-hooks/exhaustive-deps
  const env = { crash: crash || cur, current: open, baseline, scenarios };
  const sel = tc.playSrc || (crash || cur ? 'crash' : 'current');
  const src = resolvePlaySource(sel, env, crash || cur ? 'crash' : 'current');
  const options = [
    ...((crash || cur) ? [{ key: 'crash', label: (crash || cur).label || tr('timecost.src_crash') }] : []),
    ...(open ? [{ key: 'current', label: open.label || tr('timecost.src_current') }] : []),
    ...(baseline ? [{ key: 'baseline', label: baseline.name }] : []),
    ...scenarios.map(sc => ({ key: 'sc:' + sc.id, label: tr('timecost.src_scenario', { name: sc.name }) })),
  ];
  // the grey comparison curve: the baseline, or the current plan when the baseline itself is being played
  const ref = src && src.key === 'baseline' ? resolvePlaySource('crash', env, 'current') : baseline;
  return { sel: src ? src.key : sel, src, options, set: (key) => ctx.setAn('timecost', { playSrc: key }), baseline: stored, ref, refIsBaseline: !(src && src.key === 'baseline') };
}
