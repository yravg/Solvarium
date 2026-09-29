import { useEffect, useMemo, useState } from 'react';
import { facts, simFacts, narrative, traced, stamp } from '../../../analysis/reports/pack.js';
import { collectFindings } from '../../../analysis/reports/collect.js';
import { detCost } from '../../../analysis/risk/jcl.js';

// Report facts for the open revision: engine + DCMA now, previous saved revision for slip, simulation from an.risk.
export function useReport(ctx) {
  const real = !ctx.isDemo && !!ctx.project;
  const row = real && ctx.store ? (ctx.store.rows || []).find(r => r.id === ctx.store.openId) : null;
  const cuts = row ? [...row.cutoffs].sort((a, b) => a.cutoff_date.localeCompare(b.cutoff_date)) : [];
  // the open version (revision picker), else the latest; slip is measured against the version before it
  const at = Math.max(0, cuts.findIndex(c => c.id === (ctx.store && ctx.store.openCutoffId)));
  const openIdx = ctx.store && ctx.store.openCutoffId && cuts.some(c => c.id === ctx.store.openCutoffId) ? at : cuts.length - 1;
  const prevCut = openIdx > 0 ? cuts[openIdx - 1] : null;
  const cid = cuts.length ? cuts[openIdx].id : null;
  const [prev, setPrev] = useState(null);
  useEffect(() => {
    if (!prevCut) { setPrev(null); return; }
    let live = true;
    ctx.store.api.loadVersion(prevCut.id).then(v => live && setPrev({ project: v.project, label: prevCut.label })).catch(() => live && setPrev(null));
    return () => { live = false; };
  }, [prevCut && prevCut.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const risk = ctx.an.risk || {};
  const res = risk.mode === 'post' ? risk.resultPost : risk.result;
  return useMemo(() => {
    const st = stamp(ctx.meta, ctx.parity, Date.now(), ctx.isDemo);
    if (!real) return { real, st, cuts, cid: null };
    const meta = { ...ctx.meta, startDate: ctx.startDate };
    const F = facts(ctx.E, ctx.project, ctx.startDate, prev);
    if (!F.ok) return { real, st, meta, cuts, cid, error: F.error };
    const sim = simFacts(res, ctx.startDate, res && res.hasCost ? detCost(risk.cost) ?? 100 : null); // same budget as Risk · Cost risk
    const collected = cid && ctx.store.api && ctx.store.api.loadRecords ? collectFindings(ctx.store.api, cid, { rev: ctx.meta.rev, startDate: ctx.startDate }) : null;
    return { real, st, meta, F, sim, cid, cuts, row, collected, nar: narrative(ctx.project, meta, F, sim, collected), rows: traced(ctx.project, F, sim) };
  }, [real, ctx.project, prev, res, cid, ctx.meta.rev, ctx.parity.state]); // eslint-disable-line react-hooks/exhaustive-deps
}
