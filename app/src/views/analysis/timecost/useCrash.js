import { useMemo } from 'react';
import { crashModel } from '../../../analysis/timecost/crash.js';
import { modelOf, mainMilestone } from '../../../analysis/timecost/model.js';
import { loadRegister } from '../../../analysis/forensics/eot.js';
import { projectKey } from '../forensics/useRevisions.js';
import { loopBlock, breakLoops } from '../../../analysis/quality/integrity.js';

// Shared by the Crash and Network sub-tabs: the crash model of what is on screen and the applied-state history,
// kept in ctx.an.timecost so it survives tab switches. hist[i] = immutable crash state after i applied steps.
export function useCrash(ctx) {
  // a looped version is modelled without its loop-closing links (the Network names the loop in a banner)
  const mo = useMemo(() => modelOf(ctx.project && loopBlock(ctx.project) ? { ...ctx, project: breakLoops(ctx.project) } : ctx), [ctx.isDemo, ctx.project, ctx.meta.name, ctx.meta.rev]); // eslint-disable-line react-hooks/exhaustive-deps
  const model = useMemo(() => crashModel(mo.project, mo.inputs, { normalDirect: mo.price ? mo.price.direct : null, coverage: mo.price ? mo.price.coverage.state : 'none' }), [mo]);
  const key = mo.projectId + '|' + mo.rev + '|' + JSON.stringify({ ...mo.inputs, audit: null, entered: null, reviewed: null }); // setup change = fresh curve
  const bag = (ctx.an.timecost && ctx.an.timecost.crash) || {};
  const hist = bag.key === key ? bag.hist : [model.start()];
  // project + at let App show the active crash on the main Gantt / KPI strip only for the project it was run on
  const setHist = (h) => ctx.setAn('timecost', { crash: { key, hist: h, project: mo.project, day0: mo.day0, at: Date.now() } });
  const cur = hist[hist.length - 1];
  const full = useMemo(() => {
    const seq = [cur];
    for (let i = 0; i < 60 && !seq[seq.length - 1].stop; i++) seq.push(model.step(seq[seq.length - 1]));
    return seq;
  }, [model, cur]);
  // contract milestone: setup first, else the EoT register (read-only selector); null → "Contract date not set"
  const main = useMemo(() => mainMilestone(mo.inputs, mo.demo ? null : loadRegister(projectKey(ctx), ctx.project, ctx.startDate), model.endId), [mo, model]); // eslint-disable-line react-hooks/exhaustive-deps
  return { mo, model, hist, cur, full, setHist, key, main };
}
