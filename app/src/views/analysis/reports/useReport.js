import { useEffect, useMemo, useState } from 'react';
import { facts, simFacts, narrative, traced, stamp } from '../../../analysis/reports/pack.js';
import { collectFindings } from '../../../analysis/reports/collect.js';
import { ldContext } from '../../../analysis/reports/ldShare.js';
import { detCost } from '../../../analysis/risk/jcl.js';
import { registerStore } from '../../../analysis/risk/register.js';
import { ratesStore } from '../../../analysis/risk/exposure.js';
import { scheduleOf } from '../../../analysis/quality/schedule.js';
import { loadLibrary } from '../../../analysis/quality/benchmark.js';
import { loadAssurance } from '../../../analysis/quality/dcma14.js';
import { baseOf, inputsFor } from '../../../analysis/timecost/model.js';
import { readRegister } from '../../../analysis/forensics/eot.js';
import { readAccount, pickOrg, savedOrg } from '../../../projects/account.js';
import { loadRevisions } from '../forensics/useRevisions.js';
import { scheduleSig } from '../risk/common.jsx';

// Signed-in account of this browser (one read per page load): { state: 'none' | 'signed-out' | 'signed-in', me, org, author }.
// author = the user's name or email, printed in every report footer and cover; '' when nobody is signed in.
let acct = null;
export const accountView = (a) => {
  const user = a && a.me && a.me.user, org = a && a.state === 'signed-in' ? pickOrg(a.me, (() => { try { return savedOrg(localStorage); } catch { return null; } })()) : null;
  return { state: (a && a.state) || 'none', me: a && a.me, org, author: user ? String(user.name || user.email || '') : '' };
};
export function useAccount() {
  const [a, setA] = useState(acct);
  useEffect(() => {
    if (acct) return undefined;
    let live = true;
    readAccount({ embed: typeof window !== 'undefined' && !!window.__AIRL_EMBED__ }).then(x => { acct = x; if (live) setA(x); }, () => {});
    return () => { live = false; };
  }, []);
  return accountView(a);
}

// Report facts for the open revision: engine + DCMA now, previous saved revision for slip, simulation from an.risk.
export function useReport(ctx) {
  const real = !ctx.isDemo && !!ctx.project;
  const who = useAccount();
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
  // saved revisions up to the open one: the milestone history the narrative reads (US-AI01)
  const [revs, setRevs] = useState(null);
  useEffect(() => {
    if (!real || cuts.length < 2) { setRevs(null); return undefined; }
    let live = true;
    loadRevisions(ctx).then(all => {
      if (!live) return;
      const upto = all.findIndex(r => r.cid === cid);
      setRevs((upto >= 0 ? all.slice(0, upto + 1) : all).filter(r => !r.tia));
    }, () => live && setRevs(null));
    return () => { live = false; };
  }, [real, cid, ctx.project]); // eslint-disable-line react-hooks/exhaustive-deps
  const risk = ctx.an.risk || {};
  const res = risk.mode === 'post' ? risk.resultPost : risk.result;
  return useMemo(() => {
    const st = stamp(ctx.meta, ctx.parity, Date.now(), ctx.isDemo, who.author, ctx.calc);
    if (!real) return { real, st, cuts, cid: null, who };
    const meta = { ...ctx.meta, startDate: ctx.startDate };
    const api = ctx.store && ctx.store.api && ctx.store.api.loadRecords ? ctx.store.api : null;
    // LD rate of the governing milestone: Project setup rate + EoT register date (read-only), US-ST01
    let ld = null, eot = null;
    try {
      eot = cid && api ? readRegister(api, cid) : null;
      const finishId = ctx.cpm && ctx.cpm.ok ? scheduleOf(ctx.project, ctx.cpm).sinkId : null;
      ld = ldContext({ inputs: inputsFor(baseOf(ctx)), reg: eot, finishId, rates: cid && api ? ratesStore(api, cid).rates() : null });
    } catch { ld = null; }
    const F = facts(ctx.E, ctx.project, ctx.startDate, prev, { ld });
    if (!F.ok) return { real, st, meta, cuts, cid, error: F.error, who };
    const contract = (res && res.stamp && res.stamp.contract) || (ld && ld.milestone ? { contractDate: ld.milestone.contract, ldDate: ld.milestone.ld } : null);
    const sim = simFacts(res, ctx.startDate, res && res.hasCost ? detCost(risk.cost) ?? 100 : null, { inputs: risk.inputs, contract }); // same budget as Risk · Cost risk
    let benchmark = null;
    try { benchmark = { s: scheduleOf(ctx.project, F.cpm), library: loadLibrary(typeof localStorage !== 'undefined' ? localStorage : null) }; } catch { benchmark = null; }
    let sched = null; try { sched = scheduleSig(ctx.project); } catch { sched = null; }
    const collected = cid && api ? collectFindings(api, cid, { rev: ctx.meta.rev, startDate: ctx.startDate, sched, revs, benchmark, eot, ld }) : null;
    let register = [], assurance = null;
    try { register = cid && api ? registerStore(api, cid).list() : []; assurance = cid && api ? loadAssurance(api, cid) : null; } catch { register = []; }
    return { real, st, meta, F, sim, cid, cuts, row, collected, who, ld, eot, register, thresholds: assurance && assurance.thresholds, nar: narrative(ctx.project, meta, F, sim, collected), rows: traced(ctx.project, F, sim) };
  }, [real, ctx.project, prev, revs, res, cid, ctx.meta.rev, ctx.parity.state, who.author]); // eslint-disable-line react-hooks/exhaustive-deps
}
