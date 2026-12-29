// XLG-136..139 Gates on the look-ahead (board 55): MWS chain, passage plans, platform handover, gate warnings. Pure.
// A gate is a document, not a date: every date here comes from a register or a signed document, and nothing here marks a gate passed.
// mwsChain({ certs, rfis, installs }) -> [{ platform, coa, rfi, install, planned, complete, held }]
//   certs: [{ id, type: 'MWS CoA', platform, date: ISO, scan }], rfis: [{ platform, date }], installs: [{ platform, date (done) | planned, coa: the CoA id it waits for }]
//   An install is held while its platform has no CoA in the register, whatever the plan says.
// passagePlans(plans, { leadMin = 720 }) -> { routes, approved, pending, cancelled, plans: [{ id, done, steps, approved, transit, neededBy }] }
//   plans: [{ id, route, status ('Cancelled' or none), steps: [{ who, date | null }], transit: '2026-02-04 06:00' }]. The transit needs
//   every step; the last approval is due `leadMin` minutes before the transit (12 h by default). A cancelled route counts in routes only.
// handover(h, { firstNo }) -> { platform, effective, rows, siteLag, qcLag, qcPending }
//   h: { platform, effective: ISO, punch: [text], vessel: 'CSV Meridian', prefix: 'A-M-', siteMemo: ISO, qcMemo: ISO | null }
// gateWarnings({ chain, handovers, certs }) -> { missing: [{ kind, id, for }], scans: [{ id, file }] }
// lookahead(activities, reg) -> [{ id, gate, status, held, open }] for the activities that name a gate.
import { dayNo, atMoment, momentIso } from './fieldUtil.ts';
import {
  wasmFieldHandoverLags,
  wasmFieldMwsChain,
  wasmFieldPassagePlans,
} from '../../engine/analysisWasmBridge.ts';

export interface GateCert {
  id: string;
  type?: string;
  platform?: string;
  date: string;
  scan?: boolean;
  file?: string;
}

export interface GateRfi {
  platform: string;
  date: string;
}

export interface GateInstall {
  platform: string;
  date?: string | null;
  planned?: string | null;
  coa?: string | null;
}

export interface MwsChainRow {
  platform: string;
  coaId: string | null;
  coa: { id: string; date: string; scan: boolean } | null;
  rfi: string | null;
  install: string | null;
  planned: string | null;
  complete: boolean;
  held: boolean;
}

export interface PassagePlanInput {
  id: string;
  route: string;
  status?: string;
  steps?: Array<{ who: string; date?: string | null }>;
  transit?: string | null;
}

export interface PassagePlanRow {
  id: string;
  route: string;
  cancelled: boolean;
  steps: number;
  done: number;
  approved: boolean;
  pendingWith: string | null;
  transit: string | null;
  neededBy: string | null;
}

export interface HandoverInput {
  platform: string;
  effective: string;
  punch?: string[];
  vessel?: string;
  prefix?: string;
  siteMemo?: string | null;
  qcMemo?: string | null;
}

export interface HandoverResult {
  platform: string;
  effective: string;
  rows: Array<{ id: string; name: string; vessel: string; from: string; gate: string }>;
  siteLag: number | null;
  qcLag: number | null;
  qcPending: boolean;
}

const by = <K extends string>(k: K) => (a: Record<K, string>, b: Record<K, string>): number => (a[k] < b[k] ? -1 : a[k] > b[k] ? 1 : 0);
const isCoa = (c: GateCert): boolean => /coa|certificate of approval/i.test(c.type || '') || /^COA-/i.test(c.id || '');

export function mwsChain({ certs = [], rfis = [], installs = [] }: { certs?: GateCert[]; rfis?: GateRfi[]; installs?: GateInstall[] }): MwsChainRow[] {
  const plats = [...new Set([...certs.filter(isCoa), ...rfis, ...installs].map((x) => x.platform).filter((p): p is string => Boolean(p)))].sort();
  if (plats.length) {
    const coas = plats.map((p) => certs.filter((c) => isCoa(c) && c.platform === p).sort(by('date'))[0] || null);
    const rf = plats.map((p) => rfis.filter((r) => r.platform === p).sort(by('date'))[0] || null);
    const insList = plats.map((p) => installs.find((i) => i.platform === p) || null);
    const hasCoa = new Uint8Array(plats.length);
    const hasRfi = new Uint8Array(plats.length);
    const hasInst = new Uint8Array(plats.length);
    const hasPlan = new Uint8Array(plats.length);
    for (let i = 0; i < plats.length; i++) {
      hasCoa[i] = coas[i] ? 1 : 0;
      hasRfi[i] = rf[i] ? 1 : 0;
      hasInst[i] = insList[i] && insList[i]!.date ? 1 : 0;
      hasPlan[i] = insList[i] && !insList[i]!.date && insList[i]!.planned ? 1 : 0;
    }
    const wr = wasmFieldMwsChain(hasCoa, hasRfi, hasInst, hasPlan);
    if (wr) {
      return plats.map((p, i) => {
        const coa = coas[i], rfi = rf[i], ins = insList[i];
        const install = ins && ins.date ? ins.date : null, planned = ins && !ins.date ? ins.planned || null : null;
        return {
          platform: p, coaId: (coa && coa.id) || (ins && ins.coa) || null,
          coa: coa && { id: coa.id, date: coa.date, scan: !!coa.scan }, rfi: rfi ? rfi.date : null, install, planned,
          complete: wr[i * 2] !== 0, held: wr[i * 2 + 1] !== 0,
        };
      });
    }
  }
  return plats.map((p) => {
    const coa = certs.filter((c) => isCoa(c) && c.platform === p).sort(by('date'))[0] || null;
    const rfi = rfis.filter((r) => r.platform === p).sort(by('date'))[0] || null;
    const ins = installs.find((i) => i.platform === p) || null;
    const install = ins && ins.date ? ins.date : null, planned = ins && !ins.date ? ins.planned || null : null;
    return {
      platform: p, coaId: (coa && coa.id) || (ins && ins.coa) || null, coa: coa && { id: coa.id, date: coa.date, scan: !!coa.scan }, rfi: rfi ? rfi.date : null, install, planned,
      complete: !!(coa && rfi && install), held: !!planned && !coa,
    };
  });
}

export function passagePlans(plans: PassagePlanInput[] = [], { leadMin = 720 }: { leadMin?: number } = {}) {
  if (plans.length) {
    const stepCounts = new Uint32Array(plans.length);
    const doneCounts = new Uint32Array(plans.length);
    const cancFlags = new Uint8Array(plans.length);
    const transits = new Float64Array(plans.length);
    for (let i = 0; i < plans.length; i++) {
      const pl = plans[i];
      const st = pl.steps || [];
      stepCounts[i] = st.length;
      doneCounts[i] = st.filter((s) => s.date).length;
      cancFlags[i] = /cancel/i.test(pl.status || '') ? 1 : 0;
      const t = atMoment(pl.transit) as number | null;
      transits[i] = t == null ? NaN : t;
    }
    const wr = wasmFieldPassagePlans(stepCounts, doneCounts, cancFlags, transits, leadMin);
    if (wr) {
      const out: PassagePlanRow[] = plans.map((pl, i) => {
        const cancelled = cancFlags[i] !== 0;
        const t = transits[i];
        const needed = wr[5 + i * 2];
        return {
          id: pl.id, route: pl.route, cancelled, steps: stepCounts[i], done: doneCounts[i], approved: wr[4 + i * 2] !== 0,
          pendingWith: cancelled ? null : ((pl.steps || []).find((s) => !s.date) || { who: null }).who || null,
          transit: Number.isNaN(t) ? null : (momentIso(t) as string),
          neededBy: Number.isNaN(needed) ? null : (momentIso(needed) as string),
        };
      });
      return { routes: wr[0], approved: wr[1], cancelled: wr[2], pending: wr[3], plans: out };
    }
  }
  const out: PassagePlanRow[] = plans.map((pl) => {
    const steps = (pl.steps || []).length, done = (pl.steps || []).filter((s) => s.date).length, cancelled = /cancel/i.test(pl.status || '');
    const t = atMoment(pl.transit) as number | null;
    return {
      id: pl.id, route: pl.route, cancelled, steps, done, approved: !cancelled && steps > 0 && done === steps,
      pendingWith: cancelled ? null : ((pl.steps || []).find((s) => !s.date) || { who: null }).who || null,
      transit: t == null ? null : (momentIso(t) as string), neededBy: t == null ? null : (momentIso(t - leadMin) as string),
    };
  });
  return {
    routes: out.length, approved: out.filter((p) => p.approved).length, cancelled: out.filter((p) => p.cancelled).length,
    pending: out.filter((p) => !p.cancelled && !p.approved).length, plans: out,
  };
}

export function handover(h: HandoverInput, { firstNo = 1 }: { firstNo?: number } = {}): HandoverResult {
  const rows = (h.punch || []).map((text, i) => ({ id: (h.prefix || 'A-F-') + String(firstNo + i).padStart(3, '0'), name: `Punch ${i + 1}: ${text}`, vessel: h.vessel || '', from: h.effective, gate: 'HO-' + h.platform }));
  const effDay = h.effective ? (dayNo(h.effective) as number) : -2147483648;
  const siteDay = h.siteMemo ? (dayNo(h.siteMemo) as number) : -2147483648;
  const qcDay = h.qcMemo ? (dayNo(h.qcMemo) as number) : -2147483648;
  const wr = wasmFieldHandoverLags(effDay, siteDay, qcDay);
  if (wr) {
    return {
      platform: h.platform, effective: h.effective, rows,
      siteLag: wr[0] === -2147483648 ? null : wr[0],
      qcLag: wr[1] === -2147483648 ? null : wr[1],
      qcPending: wr[2] !== 0,
    };
  }
  const lag = (d: string | null | undefined): number | null => (d && h.effective ? (dayNo(d) as number) - (dayNo(h.effective) as number) : null);
  return { platform: h.platform, effective: h.effective, rows, siteLag: lag(h.siteMemo), qcLag: lag(h.qcMemo), qcPending: !h.qcMemo };
}

export function gateWarnings({ chain = [], handovers = [], certs = [] }: { chain?: MwsChainRow[]; handovers?: HandoverResult[]; certs?: GateCert[] }) {
  const missing: Array<{ kind: string; id: string | null; for: string }> = [];
  for (const c of chain) if (c.planned) {
    if (!c.coa) missing.push({ kind: 'CoA', id: c.coaId || null, for: c.platform });
    if (!c.rfi) missing.push({ kind: 'RFI', id: null, for: c.platform });
  }
  for (const h of handovers) if (h.qcPending) missing.push({ kind: 'QC memo', id: null, for: h.platform });
  const scans = certs.filter((c) => c.scan).map((c) => ({ id: c.id, file: c.file || '' }));
  return { missing, scans };
}

/** activities: [{ id, gate }]; reg: { certs, chain, pp (passagePlans result), handovers (handover results) } */
export function lookahead(
  activities: Array<{ id: string; gate?: string; punch?: boolean }> = [],
  { certs = [], chain = [], pp = { plans: [] }, handovers = [] }: { certs?: GateCert[]; chain?: MwsChainRow[]; pp?: { plans: PassagePlanRow[] }; handovers?: HandoverResult[] },
) {
  return activities.filter((a): a is { id: string; gate: string; punch?: boolean } => !!(a.gate && a.gate !== '-')).map((a) => {
    const plan = pp.plans.find((p) => p.id === a.gate);
    if (plan) return { id: a.id, gate: a.gate, status: `${plan.done} / ${plan.steps}`, held: !plan.approved, open: !plan.approved };
    const ho = handovers.find((h) => 'HO-' + h.platform === a.gate);
    if (ho) return a.punch ? { id: a.id, gate: a.gate, status: `${ho.rows.length} open`, held: false, open: ho.rows.length > 0 } : { id: a.id, gate: a.gate, status: 'Effective', held: false, open: false };
    const cert = certs.find((c) => c.id === a.gate);
    const link = chain.find((c) => c.coaId === a.gate || (c.coa && c.coa.id === a.gate));
    if (!cert && link && link.held) return { id: a.id, gate: a.gate, status: 'Blocked', held: true, open: true };
    if (cert) return { id: a.id, gate: a.gate, status: link && link.complete ? 'Complete' : 'In register', held: false, open: !(link && link.complete) };
    return { id: a.id, gate: a.gate, status: 'Not in register', held: true, open: true };
  });
}
