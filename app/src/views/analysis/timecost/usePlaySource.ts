import { useMemo } from 'react';
import { solveCPM } from '../../../engine/engine.js';
import { crashModel } from '../../../analysis/timecost/crash.js';
import { priceProject } from '../../../analysis/timecost/costs.js';
import { listScenarios, replay, dateIdx } from '../../../analysis/timecost/model.ts';
import { pickBaseline, resolvePlaySource, gridSource } from '../../../analysis/timecost/playback.ts';
import { useRevisions } from '../forensics/useRevisions.ts';
import { tr } from '../../../i18n/index.js';

export interface PlaySourceSpec {
  project: Record<string, any>;
  res: Record<string, any>;
  label?: string;
  key?: string;
  name?: string;
}

export interface UsePlaySourceOptions {
  cur?: PlaySourceSpec | null;
  open?: PlaySourceSpec | null;
  crash?: PlaySourceSpec | null;
  hist0?: { m: { p: Record<string, any>; res: Record<string, any> } } | null;
  scenariosOn?: boolean;
}

export interface UsePlaySourceResult {
  sel: string;
  src: Record<string, any> | null;
  options: Array<{ key: string; label: string }>;
  set: (key: string) => void;
  baseline: Record<string, any> | null;
  ref: Record<string, any> | null;
  refIsBaseline: boolean;
}

// Playback / S-curve source for the Time–Cost network and the Gantt strip (US-CC05 / US-CC06): baseline, current, or any saved
// crash scenario. The choice lives in ctx.an.timecost.playSrc, so the time-lapse bars, the S-curve strip and the Gantt agree.
// cur = { project, res, label } of the crash state on show; open = the schedule as loaded (Gantt) or null.
// → { sel, src, options: [{ key, label }], set(key), baseline: pickBaseline() | null, ref: the comparison source (grey curve) }
export function usePlaySource(ctx: Record<string, any>, mo: Record<string, any>, { cur, open = null, crash = null, hist0 = null, scenariosOn = true }: UsePlaySourceOptions): UsePlaySourceResult {
  const { revs } = useRevisions(ctx);
  const tc = ctx.an.timecost || {};
  const stored = mo.demo ? null : pickBaseline(revs, mo.cid);
  const scs: Array<Record<string, any>> = scenariosOn ? listScenarios(mo.projectId, mo.cid) : [];
  const ids = scs.map(x => x.id).join();
  const scenarios = useMemo(() => scs.map(sc => {
    try {
      const price = priceProject(mo.project, mo.cpm, sc.inputs, null), m2 = crashModel(mo.project, sc.inputs, { normalDirect: price.direct, coverage: price.coverage.state });
      const st = replay(m2, sc.ops, sc.softened);
      return { id: sc.id as string, name: sc.name as string, project: st.m.p, res: st.m.res };
    } catch { return null; }
  }).filter((x): x is { id: string; name: string; project: Record<string, any>; res: Record<string, any> } => x !== null), [ids, mo]); // eslint-disable-line react-hooks/exhaustive-deps
  const baseline = useMemo(() => {
    if (mo.demo) return hist0 ? { project: hist0.m.p, res: hist0.m.res, label: tr('timecost.baseline_normal'), name: tr('timecost.src_baseline_normal') } : null;
    if (!stored) return null;
    try { return { ...gridSource(stored.project, stored.startDate, mo.day0, solveCPM, (a, b) => dateIdx(a, b) ?? 0, tr('timecost.baseline_version', { label: stored.label })), name: tr('timecost.src_baseline', { label: stored.label }) }; } catch { return null; }
  }, [stored && stored.cid, mo.demo, hist0, mo.day0]); // eslint-disable-line react-hooks/exhaustive-deps
  const env = { crash: (crash || cur) as any, current: open as any, baseline: baseline as any, scenarios };
  const sel: string = tc.playSrc || (crash || cur ? 'crash' : 'current');
  const src = resolvePlaySource(sel, env, crash || cur ? 'crash' : 'current');
  const options = [
    ...((crash || cur) ? [{ key: 'crash', label: (crash || cur)!.label || tr('timecost.src_crash') }] : []),
    ...(open ? [{ key: 'current', label: open.label || tr('timecost.src_current') }] : []),
    ...(baseline ? [{ key: 'baseline', label: baseline.name }] : []),
    ...scenarios.map(sc => ({ key: 'sc:' + sc.id, label: tr('timecost.src_scenario', { name: sc.name }) })),
  ];
  // the grey comparison curve: the baseline, or the current plan when the baseline itself is being played
  const ref = src && src.key === 'baseline' ? resolvePlaySource('crash', env, 'current') : baseline;
  return { sel: src ? src.key : sel, src, options, set: (key) => ctx.setAn('timecost', { playSrc: key }), baseline: stored, ref, refIsBaseline: !(src && src.key === 'baseline') };
}
