import { useEffect, useMemo, useState } from 'react';
import { facts, simFacts, narrative, traced, stamp } from '../../../analysis/reports/pack.ts';
import { collectFindings } from '../../../analysis/reports/collect.ts';
import { ldContext } from '../../../analysis/reports/ldShare.ts';
import { detCost } from '../../../analysis/risk/jcl.ts';
import { registerStore } from '../../../analysis/risk/register.ts';
import { ratesStore } from '../../../analysis/risk/exposure.ts';
import { scheduleOf } from '../../../analysis/quality/schedule.ts';
import { activeScheme } from '../../../analysis/quality/schemeStore.ts';
import { loadLibrary } from '../../../analysis/quality/benchmark.ts';
import { loadAssurance } from '../../../analysis/quality/dcma14.ts';
import { baseOf, inputsFor } from '../../../analysis/timecost/model.ts';
import { readRegister } from '../../../analysis/forensics/eot.ts';
import { readAccount, pickOrg, savedOrg } from '../../../projects/account.ts';
import { loadRevisions } from '../forensics/useRevisions.ts';
import { isReportRiskStale, scheduleSig } from '../risk/common.tsx';
import { windowList } from '../../../analysis/forensics/windows.ts';

export interface AccountView {
  state: string;
  me: Record<string, any> | null | undefined;
  org: { id: string; [key: string]: any } | null;
  author: string;
}

export interface ReportModel {
  real: boolean;
  st: Record<string, any>;
  cuts: Array<{ id: string; label: string; cutoff_date: string; [key: string]: any }>;
  cid: string | null;
  who: AccountView;
  meta?: Record<string, any>;
  error?: string;
  F?: Record<string, any>;
  sim?: Record<string, any> | null;
  mitigation?: { pre: Record<string, any> | null; post: Record<string, any> | null };
  windows?: Array<{ label: string; pair: string; dF: number }> | null;
  row?: Record<string, any> | null;
  collected?: Record<string, any> | null;
  ld?: Record<string, any> | null;
  eot?: Record<string, any> | null;
  register?: unknown[];
  thresholds?: Record<string, any> | null;
  nar?: Record<string, any> | null;
  rows?: Array<Record<string, any>>;
}

// Signed-in account of this browser (one read per page load): { state: 'none' | 'signed-out' | 'signed-in', me, org, author }.
// author = the user's name or email, printed in every report footer and cover; '' when nobody is signed in.
let acct: Record<string, any> | null = null;
export const accountView = (a: Record<string, any> | null | undefined): AccountView => {
  const user = a && a.me && a.me.user, org = a && a.state === 'signed-in' ? pickOrg(a.me, (() => { try { return savedOrg(localStorage); } catch { return null; } })()) : null;
  return { state: (a && a.state) || 'none', me: a && a.me, org, author: user ? String(user.name || user.email || '') : '' };
};
export function useAccount(): AccountView {
  const [a, setA] = useState<Record<string, any> | null>(acct);
  useEffect(() => {
    if (acct) return undefined;
    let live = true;
    const win = typeof window !== 'undefined' ? (window as unknown as { __AIRL_EMBED__?: boolean }) : undefined;
    readAccount({ embed: !!win?.__AIRL_EMBED__ }).then((x: Record<string, any>) => { acct = x; if (live) setA(x); }, () => {});
    return () => { live = false; };
  }, []);
  return accountView(a);
}

// Report facts for the open revision: engine + DCMA now, previous saved revision for slip, simulation from an.risk.
export function useReport(ctx: Record<string, any>): ReportModel {
  const real = !ctx.isDemo && !!ctx.project;
  const who = useAccount();
  const row = real && ctx.store ? (ctx.store.rows || []).find((r: { id: string }) => r.id === ctx.store.openId) : null;
  const cuts: Array<{ id: string; label: string; cutoff_date: string }> = row ? [...row.cutoffs].sort((a, b) => a.cutoff_date.localeCompare(b.cutoff_date)) : [];
  // the open version (revision picker), else the latest; slip is measured against the version before it
  const at = Math.max(0, cuts.findIndex(c => c.id === (ctx.store && ctx.store.openCutoffId)));
  const openIdx = ctx.store && ctx.store.openCutoffId && cuts.some(c => c.id === ctx.store.openCutoffId) ? at : cuts.length - 1;
  const prevCut = openIdx > 0 ? cuts[openIdx - 1] : null;
  const cid = cuts.length ? cuts[openIdx].id : null;
  const [prev, setPrev] = useState<{ id: string; project: unknown; label: string; startDate?: string } | null>(null);
  useEffect(() => {
    if (!prevCut) { setPrev(null); return; }
    let live = true;
    ctx.store.api.loadVersion(prevCut.id).then((v: { project: unknown; startDate?: string }) => live && setPrev({ id: prevCut.id, project: v.project, label: prevCut.label, startDate: v.startDate })).catch(() => live && setPrev(null));
    return () => { live = false; };
  }, [prevCut && prevCut.id]); // eslint-disable-line react-hooks/exhaustive-deps
  // saved revisions up to the open one: the milestone history the narrative reads (US-AI01)
  const [revs, setRevs] = useState<Array<Record<string, any>> | null>(null);
  useEffect(() => {
    if (!real || cuts.length < 2) { setRevs(null); return undefined; }
    let live = true;
    loadRevisions(ctx as any).then((all: Array<{ cid?: string; tia?: boolean }>) => {
      if (!live) return;
      const upto = all.findIndex(r => r.cid === cid);
      setRevs((upto >= 0 ? all.slice(0, upto + 1) : all).filter(r => !r.tia));
    }, () => live && setRevs(null));
    return () => { live = false; };
  }, [real, cid, ctx.project]); // eslint-disable-line react-hooks/exhaustive-deps
  const risk = ctx.an.risk || {};
  const preRun = risk.result, postRun = risk.resultPost;
  return useMemo<ReportModel>(() => {
    const st = stamp(ctx.meta, ctx.parity, Date.now(), ctx.isDemo, who.author, 'AIRL day-grid CPM');
    if (!real) return { real, st, cuts, cid: null, who };
    const meta = { ...ctx.meta, startDate: ctx.startDate };
    const api = ctx.store && ctx.store.api && ctx.store.api.loadRecords ? ctx.store.api : null;
    // LD rate of the governing milestone: Project setup rate + EoT register date (read-only), US-ST01
    let ld: Record<string, any> | null = null, eot: Record<string, any> | null = null;
    try {
      eot = cid && api ? readRegister(api, cid) : null;
      const sc = ctx.cpm && ctx.cpm.ok ? scheduleOf(ctx.project, ctx.cpm) : null;
      const finishId = sc ? sc.sinkId : null;
      ld = ldContext({ inputs: inputsFor(baseOf(ctx)), reg: eot, finishId, rates: cid && api ? ratesStore(api, cid).rates() : null });
    } catch { ld = null; }
    const F = facts(ctx.E, ctx.project, ctx.startDate, prev?.id === prevCut?.id ? prev : null, { ld, scheme: activeScheme(ctx), opts: ctx.healthOpts || {} });
    if (!F.ok) return { real, st, meta, cuts, cid, error: F.error, who };
    const runFacts = (res: Record<string, any> | null) => {
      if (!res?.stamp?.sched || res.cancelled || isReportRiskStale(ctx, res)) return null;
      const contract = res.stamp.contract || (ld?.milestone ? { contractDate: ld.milestone.contract, ldDate: ld.milestone.ld } : null);
      return simFacts(res, ctx.startDate, res.hasCost ? detCost(risk.cost) : null, { inputs: risk.inputs, contract });
    };
    const mitigation = { pre: runFacts(preRun), post: runFacts(postRun) };
    const sim = risk.mode === 'post' ? mitigation.post : mitigation.pre;
    let windows: ReportModel['windows'] = null;
    try {
      if (F.attr && revs?.length) windows = windowList(revs).map((w: any) => ({ label: w.label, pair: w.A.label + ' → ' + w.B.label + ' · ' + w.dd, dF: w.dF }));
    } catch { windows = null; }
    let benchmark: Record<string, any> | null = null;
    try { benchmark = { s: scheduleOf(ctx.project, F.cpm), library: loadLibrary(typeof localStorage !== 'undefined' ? localStorage : null) }; } catch { benchmark = null; }
    let sched: string | null = null; try { sched = scheduleSig(ctx.project); } catch { sched = null; }
    const collected = cid && api ? collectFindings(api, cid, { rev: ctx.meta.rev, startDate: ctx.startDate, sched, revs, benchmark, eot, ld }) : null;
    let register: unknown[] = [], assurance: Record<string, any> | null = null;
    try { register = cid && api ? registerStore(api, cid).list() : []; assurance = cid && api ? loadAssurance(api, cid) : null; } catch { register = []; }
    return { real, st, meta, F, sim, mitigation, windows, cid, cuts, row, collected, who, ld, eot, register, thresholds: assurance && assurance.thresholds, nar: narrative(ctx.project, meta, F, sim, collected), rows: traced(ctx.project, F, sim) };
  }, [real, ctx.project, ctx.startDate, ctx.order, ctx.spiderLevel, ctx.an?.quality?.scheme, ctx.healthOpts?.profile, ctx.healthOpts?.rcpt, prev, prevCut?.id, revs, preRun, postRun, risk.mode, risk.inputs, risk.cost, risk.register, risk.groups, risk.branches, risk.weather, risk.contract, risk.seed, risk.iterations, risk.rc, cid, ctx.meta.rev, ctx.parity.state, who.author]); // eslint-disable-line react-hooks/exhaustive-deps
}
