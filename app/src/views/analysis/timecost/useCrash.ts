import { useMemo } from 'react';
import { crashModel, endIdFor } from '../../../analysis/timecost/crash.ts';
import { modelOf, mainMilestone, p6DrivingOf, parityGate, contractDeadlineEnd } from '../../../analysis/timecost/model.ts';
import { loadRegister } from '../../../analysis/forensics/eot.ts';
import { projectKey } from '../forensics/useRevisions.ts';
import { loopBlock, breakLoops } from '../../../analysis/quality/integrity.ts';

export interface CrashHookResult {
  mo: Record<string, any>;
  model: Record<string, any>;
  hist: Record<string, any>[];
  cur: Record<string, any>;
  full: Record<string, any>[];
  setHist: (h: Record<string, any>[]) => void;
  key: string;
  main: Record<string, any> | null;
  gate: { blocked: boolean; state?: string | null; mismatches?: number | null; reason?: string | null };
  p6: unknown;
  addBack: string[];
  toggleAddBack: (id: string) => void;
}

// Shared by the Crash and Network sub-tabs: the crash model of what is on screen and the applied-state history,
// kept in ctx.an.timecost so it survives tab switches. hist[i] = immutable crash state after i applied steps.
export function useCrash(ctx: Record<string, any>): CrashHookResult {
  // a looped version is modelled without its loop-closing links (the Network names the loop in a banner)
  const mo = useMemo(() => modelOf(ctx.project && loopBlock(ctx.project) ? { ...ctx, project: breakLoops(ctx.project) } : ctx), [ctx.isDemo, ctx.project, ctx.meta.name, ctx.meta.rev, ctx.store && ctx.store.openId, ctx.store && ctx.store.openCutoffId]); // eslint-disable-line react-hooks/exhaustive-deps
  // contract milestone: setup first, else the EoT register (read-only selector); null → "Contract date not set"
  const main = useMemo(() => mainMilestone(mo.inputs, mo.demo ? null : loadRegister(projectKey(ctx), ctx.project, ctx.startDate), endIdFor(mo.project, mo.cpm, mo.inputs)), [mo]); // eslint-disable-line react-hooks/exhaustive-deps
  // US-CC01 gates: the open XER must have passed parity (demo and non-P6 sources are exempt), and at step 0 the driving path must equal P6's flags
  const gate = parityGate(ctx), p6 = p6DrivingOf(ctx);
  // candidates the user added back (what-if, kept with the curve): an explicit include beats the ALAP / mandatory exclusion
  const tcBag = ctx.an.timecost || {};
  const addBack: string[] = tcBag.addBack && tcBag.addBack.key === mo.projectId + '|' + mo.rev ? tcBag.addBack.ids : [];
  const inputs = useMemo(() => (addBack.length ? { ...mo.inputs, include: [...new Set([...(mo.inputs.include || []), ...addBack])] } : mo.inputs), [mo, addBack.join()]); // eslint-disable-line react-hooks/exhaustive-deps
  const model = useMemo(() => crashModel(mo.project, inputs, { normalDirect: mo.price ? mo.price.direct : null, coverage: mo.price ? mo.price.coverage.state : 'none', per: mo.price ? mo.price.per : null, p6Driving: p6, deadlineEnd: contractDeadlineEnd(main, mo.day0) }), [mo, inputs, p6, main]);
  const key = mo.projectId + '|' + mo.rev + '|' + JSON.stringify({ ...inputs, audit: null, entered: null, reviewed: null }); // setup change = fresh curve
  const bag = (ctx.an.timecost && ctx.an.timecost.crash) || {};
  const hist: Record<string, any>[] = bag.key === key ? bag.hist : [model.start()];
  // project + at let App show the active crash on the main Gantt / KPI strip only for the project it was run on
  const setHist = (h: Record<string, any>[]): void => ctx.setAn('timecost', { crash: { key, hist: h, project: mo.project, day0: mo.day0, at: Date.now() } });
  const toggleAddBack = (id: string): void => ctx.setAn('timecost', { addBack: { key: mo.projectId + '|' + mo.rev, ids: addBack.includes(id) ? addBack.filter(x => x !== id) : [...addBack, id] } });
  const cur = hist[hist.length - 1];
  const full = useMemo(() => {
    const seq = [cur];
    for (let i = 0; i < 60 && !seq[seq.length - 1].stop; i++) seq.push(model.step(seq[seq.length - 1]));
    return seq;
  }, [model, cur]);
  return { mo, model, hist, cur, full, setHist, key, main, gate, p6, addBack, toggleAddBack };
}
