import { makeCalendar } from '../../engine/engine.js';
import { asPlannedAsBuilt, MIP_ASBUILT } from '../forensics/asBuilt.ts';
import { tiaRun, validateFragnet, TIA_METHOD } from '../forensics/tia.js';
import { concurrency, MIP_WINDOW } from '../forensics/windows.ts';
import { registerTotals, MIP_EOT } from '../forensics/eot.ts';
import { wasmHandoverDelaySplit } from '../../engine/analysisWasmBridge.ts';

export interface ForensicRevision {
  key: string;
  label: string;
  startDate: string;
  cutoffDate: string;
  project: Record<string, unknown>;
}

export interface ForensicAsBuiltSummary {
  method: string;
  baseLabel: string;
  curLabel: string;
  completionWd: number;
  completionCd: number;
  beforeIso: string;
  afterIso: string;
  slippedCount: number;
  comparedCount: number;
  topSlipped: Array<{ id: string; name: string; state: string; finishVarWd: number }>;
}

export interface ForensicTiaRow {
  id: string;
  title: string;
  date: string;
  party: 'employer' | 'contractor' | 'neutral';
  windowLabel: string;
  impactWd: number;
  runningSumWd: number;
  concurrent: boolean;
  classification: string;
}

export interface ForensicDelaySplitResult {
  methods: { f112: string; f113: string; window: string; eot: string };
  hasForensicData: boolean;
  grossDelayWd: number;
  excusableWd: number;
  excusableCompensableWd: number;
  excusableNonCompensableWd: number;
  concurrentWd: number;
  nonExcusableWd: number;
  reconciled: boolean;
  contractorTaggedWd: number;
  eotClaimedWd: number;
  eotAwardedWd: number;
  eotPendingCount: number;
  eotExcludedCount: number;
  effectiveTargetWd: number;
  adjustedLateWd: number;
  grossLdExposure: number;
  adjustedLdExposure: number;
  ldReliefUsd: number;
  prolongationRecoveryUsd: number;
  totalEntitlementUsd: number;
  asBuilt: ForensicAsBuiltSummary | null;
  tiaRows: ForensicTiaRow[];
}

export interface HandoverDossierInput {
  project: { name?: string; [key: string]: unknown } | null | undefined;
  evalNow: {
    finishWd: number;
    targetWd?: number;
    projections: {
      client: { npv: number };
      contractor: { margin: number; earlyBonus: number; ldExposure: number };
      joint: { value: number };
    };
  };
  dist: {
    baselineWd: number;
    targetWd: number;
    expectedV: number;
    pTarget: number;
    bufferConsumedPct: number;
    bufferZone: string;
    recommendedReserveWd: number;
  };
  impact: {
    rows: Array<{ id: string; name: string; pDragWd: number; deltaV: number }>;
  };
  opt: {
    best: { id: string; diff: { deltaV: number } };
  };
  feverPoints?: Array<{ finishWd: number; expectedV: number }>;
  delaySplit: ForensicDelaySplitResult;
  evaluateAt: (wd: number) => {
    projections: {
      client: { npv: number };
      contractor: { margin: number };
      joint: { value: number };
    };
  };
}

export interface HandoverLifecycleBridgeRow {
  stage: string;
  labelKey: string;
  finishWd: number;
  clientNpv: number;
  contractorMargin: number;
  jointValue: number;
  entitlementOrLd: number;
  cite: string;
}

export interface HandoverCitation {
  id: number;
  source: string;
  text: string;
}

export interface HandoverDossierResult {
  title: string;
  lifecycle: {
    tenderFinishWd: number;
    tenderEV0: number;
    lockedBaselineV: number;
    finalV: number;
    netLifecycleDeltaV: number;
  };
  lifecycleBridge: HandoverLifecycleBridgeRow[];
  delaySplit: ForensicDelaySplitResult;
  citations: HandoverCitation[];
  handoverDraft: string;
}

type AnyRecord = Record<string, any>;

const round2 = (n: unknown): number => Math.round((Number(n) || 0) * 100) / 100;
function num(v: unknown, fb = 0): number {
  if (v === null || v === undefined || v === '') return fb;
  const x = Number(v);
  return Number.isFinite(x) ? x : fb;
}

function ensureEngineProject(p: AnyRecord): AnyRecord {
  const acts: AnyRecord[] = Array.isArray(p && p.activities) ? p.activities : [];
  const sumDur = acts.reduce((s, a) => s + Math.max(0, num(a.dur, num(a.d, 0))), 0);
  const horizon = Math.max(120, num(p && p.horizon, 0), sumDur * 2 + 60);
  const wk7 = [true, true, true, true, true, true, true];
  const hasCal = p && p.calendars && p.defaultCal && p.calendars[p.defaultCal];
  const defaultCal: string = hasCal ? p.defaultCal : '7d';
  let calendars: Record<string, unknown> = {};
  if (hasCal) {
    for (const [cid, cal] of Object.entries<AnyRecord>(p.calendars)) {
      if (cal && cal.idxBefore && num(cal.horizon, 0) >= horizon) calendars[cid] = cal;
      else if (cal && Array.isArray(cal.week)) calendars[cid] = makeCalendar(cal.id || cid, cal.name || cid, cal.week, cal.day0 | 0, horizon, { nonWorkDays: cal.exceptions, workDays: cal.workExceptions });
      else calendars[cid] = makeCalendar(cid, cid, wk7, 0, horizon);
    }
  } else {
    calendars = { '7d': makeCalendar('7d', '7-day', wk7, 0, horizon) };
  }
  const resources = Array.isArray(p && p.resources) ? p.resources.map((r: AnyRecord) => ({ ...r, cap: Math.max(1, num(r.cap, num(r.max, 4))) })) : [];
  const activities = acts.map((a) => ({
    ...a,
    dur: Math.max(0, num(a.dur, num(a.d, 0))),
    preds: Array.isArray(a.preds) ? a.preds.map((pr: unknown) => (typeof pr === 'string' ? { id: pr, type: 'FS', lag: 0 } : { ...(pr as AnyRecord) })) : [],
    req: a.req && typeof a.req === 'object' ? { ...a.req } : {},
    cal: a.cal && calendars[a.cal] ? a.cal : defaultCal,
  }));
  return { ...p, horizon, defaultCal, calendars, resources, activities };
}

function isoFromStartAndDay(startIso: unknown, dayIdx: unknown): string {
  const base = /^\d{4}-\d{2}-\d{2}$/.test(String(startIso || '')) ? String(startIso) : '2026-01-05';
  const ms = Date.parse(base + 'T00:00:00Z') + Math.max(0, Math.round(num(dayIdx, 0))) * 86400000;
  return new Date(ms).toISOString().slice(0, 10);
}

function extractRevisions(project: AnyRecord | null | undefined, opts: AnyRecord = {}): ForensicRevision[] {
  const raw = opts.versions || opts.revisions || opts.history || (project && (project.versions || project.updateHistory)) || null;
  const startFallback: string = opts.startDate || (project && project.startDate) || '2026-01-05';
  if (Array.isArray(raw) && raw.length >= 2) {
    return raw
      .map((entry: AnyRecord, idx: number): ForensicRevision | null => {
        const proj = entry && entry.project ? entry.project : entry;
        if (!proj || !Array.isArray(proj.activities) || !proj.activities.length) return null;
        const startDate: string = (entry && entry.startDate) || proj.startDate || startFallback;
        const dd = proj.dataDate | 0;
        return {
          key: String((entry && (entry.key || entry.id)) || `rev_${idx + 1}`),
          label: String((entry && (entry.label || entry.period)) || (idx === 0 && dd === 0 ? 'BL' : `U${idx + 1}`)),
          startDate,
          cutoffDate: (entry && (entry.cutoffDate || entry.cutoff_date)) || isoFromStartAndDay(startDate, dd),
          project: ensureEngineProject(proj),
        };
      })
      .filter((r): r is ForensicRevision => r !== null);
  }

  const f209List: AnyRecord[] = project && project.ext && project.ext.F209 && Array.isArray(project.ext.F209.list) ? project.ext.F209.list : [];
  const f209Slots: AnyRecord = (project && project.ext && project.ext.F209 && project.ext.F209.slots) || {};
  const pickedBl = f209List.find((b) => b && b.id === f209Slots.project) || f209List[0] || null;
  if (pickedBl && pickedBl.project && Array.isArray(pickedBl.project.activities) && pickedBl.project.activities.length) {
    return [
      {
        key: pickedBl.id || 'bl_0',
        label: pickedBl.name || 'Contract Baseline',
        startDate: pickedBl.project.startDate || startFallback,
        cutoffDate: /^\d{4}-\d{2}-\d{2}$/.test(String(pickedBl.dataDateIso || '')) ? pickedBl.dataDateIso : startFallback,
        project: ensureEngineProject(pickedBl.project),
      },
      {
        key: 'cur',
        label: (project && project.name) || 'Current Update',
        startDate: (project && project.startDate) || startFallback,
        cutoffDate: isoFromStartAndDay(startFallback, project && project.dataDate),
        project: ensureEngineProject(project || {}),
      },
    ];
  }

  const acts: AnyRecord[] = (project && project.activities) || [];
  const hasBlFields = acts.length > 0 && acts.some((a) => a.blDur != null || a.blFinish != null || a.status === 'Complete' || a.status === 'Active');
  if (hasBlFields) {
    const blProj = {
      ...project,
      dataDate: 0,
      activities: acts.map((a) => ({
        ...a,
        dur: Math.max(0, num(a.blDur, num(a.origDur, num(a.dur, num(a.d, 0))))),
        status: 'NotStart',
        pct: 0,
        pctComplete: 0,
        actStart: undefined,
        actFinish: undefined,
        remain: undefined,
        remDur: undefined,
      })),
    };
    return [
      { key: 'bl_synth', label: 'As-Planned Baseline', startDate: startFallback, cutoffDate: startFallback, project: ensureEngineProject(blProj) },
      { key: 'cur_synth', label: 'Current As-Built', startDate: startFallback, cutoffDate: isoFromStartAndDay(startFallback, project && project.dataDate), project: ensureEngineProject(project || {}) },
    ];
  }
  return [];
}

function extractTiaEvents(project: AnyRecord | null | undefined, opts: AnyRecord = {}): AnyRecord[] {
  const candidates = [
    opts.tiaEvents,
    project && project.tiaEvents,
    project && project.ext && project.ext.F113 && project.ext.F113.events,
    project && project.ext && project.ext.tiaEvents,
  ];
  for (const list of candidates) {
    if (Array.isArray(list) && list.length > 0) return list;
  }
  return [];
}

function extractEotRegister(project: AnyRecord | null | undefined, opts: AnyRecord = {}): AnyRecord | null {
  const candidates = [
    opts.eotRegister,
    project && project.eotRegister,
    project && project.ext && project.ext.F18,
    project && project.ext && project.ext.eot,
  ];
  for (const reg of candidates) {
    if (reg && Array.isArray(reg.milestones) && reg.milestones.length > 0) return reg;
  }
  if (Array.isArray(opts.eotMilestones) && opts.eotMilestones.length > 0) {
    return { milestones: opts.eotMilestones };
  }
  return null;
}

export function computeForensicDelaySplit(
  project: AnyRecord | null | undefined,
  evalNow: AnyRecord | null | undefined,
  dist: AnyRecord | null | undefined,
  spec: AnyRecord | null | undefined,
  opts: AnyRecord = {},
): ForensicDelaySplitResult {
  const revs = extractRevisions(project, opts);
  const tiaEvents = extractTiaEvents(project, opts);
  const eotReg = extractEotRegister(project, opts);

  let asBuilt: ForensicAsBuiltSummary | null = null;
  if (revs.length >= 2) {
    try {
      const ab = asPlannedAsBuilt(revs[0], revs[revs.length - 1]) as AnyRecord;
      if (ab && !ab.error) {
        asBuilt = {
          method: MIP_ASBUILT,
          baseLabel: ab.base,
          curLabel: ab.cur,
          completionWd: round2(num(ab.completion && ab.completion.wd, 0)),
          completionCd: round2(num(ab.completion && ab.completion.cd, 0)),
          beforeIso: (ab.completion && ab.completion.before) || '',
          afterIso: (ab.completion && ab.completion.after) || '',
          slippedCount: Array.isArray(ab.slipped) ? ab.slipped.length : 0,
          comparedCount: Array.isArray(ab.rows) ? ab.rows.length : 0,
          topSlipped: (ab.slipped || []).slice(0, 5).map((r: AnyRecord) => ({
            id: r.id,
            name: r.name || r.id,
            state: r.state,
            finishVarWd: round2(num(r.finishVar, 0)),
          })),
        };
      }
    } catch {
      asBuilt = null;
    }
  }

  let rawEmployerWd = 0;
  let rawNeutralWd = 0;
  let rawContractorWd = 0;
  let rawConcurrentWd = 0;
  const tiaRows: ForensicTiaRow[] = [];
  let tiaMethod: string = TIA_METHOD;

  let skippedWindows = 0;
  const concurrentWindows = new Set<number>();
  if (revs.length >= 2 && tiaEvents.length > 0) {
    for (let i = 1; i < revs.length; i++) {
      try {
        const c = concurrency(revs[i - 1], revs[i], tiaEvents) as AnyRecord;
        if (c && c.flag) concurrentWindows.add(i);
      } catch {
        skippedWindows += 1;
      }
    }
  }
  void skippedWindows;

  if (revs.length >= 1 && tiaEvents.length > 0) {
    const mode = revs.length >= 2 ? 'sequential' : 'single';
    const validEvents = tiaEvents.filter((ev) => {
      if (!ev || !ev.fragnet) return false;
      if (mode === 'single') {
        try { return (validateFragnet(revs[0], ev) as AnyRecord).ok; } catch { return false; }
      }
      return revs.some((r) => {
        try { return (validateFragnet(r, ev) as AnyRecord).ok; } catch { return false; }
      });
    });

    if (validEvents.length > 0) {
      try {
        const run = tiaRun(revs, validEvents, [], mode, mode === 'single' ? 0 : undefined) as AnyRecord;
        if (run && Array.isArray(run.rows)) {
          tiaMethod = `${run.mip} (${TIA_METHOD})`;
          for (const row of run.rows as AnyRecord[]) {
            const impactWd = round2(Math.max(0, num(row.finish && row.finish.days, 0)));
            const party: 'employer' | 'contractor' | 'neutral' = row.ev && (row.ev.tag === 'employer' || row.ev.tag === 'contractor' || row.ev.tag === 'neutral') ? row.ev.tag : 'neutral';
            const winNum = row.window && row.window.n ? row.window.n : null;
            const isConcurrent = Boolean((winNum && concurrentWindows.has(winNum) && party === 'employer') || (row.ev && row.ev.concurrent));
            let classification = 'non_excusable';
            if (party === 'employer' && !isConcurrent) {
              classification = 'excusable_compensable';
              rawEmployerWd += impactWd;
            } else if (party === 'employer' && isConcurrent) {
              classification = 'excusable_concurrent';
              rawConcurrentWd += impactWd;
            } else if (party === 'neutral') {
              classification = 'excusable_non_compensable';
              rawNeutralWd += impactWd;
            } else {
              classification = 'non_excusable';
              rawContractorWd += impactWd;
            }
            tiaRows.push({
              id: (row.ev && row.ev.id) || 'EV',
              title: (row.ev && row.ev.title) || (row.ev && row.ev.id) || 'Event',
              date: (row.ev && row.ev.date) || '',
              party,
              windowLabel: row.window ? `W${row.window.n} (${row.window.a} -> ${row.window.b})` : (row.into ? row.into.label : 'Base'),
              impactWd,
              runningSumWd: round2(num(row.sum, 0)),
              concurrent: isConcurrent,
              classification,
            });
          }
        }
      } catch {
        tiaMethod = TIA_METHOD;
      }
    }

    for (const ev of tiaEvents) {
      if (!ev || tiaRows.some((r) => r.id === ev.id)) continue;
      if (ev.impactWd == null && ev.claimedWd == null && ev.days == null) continue;
      const impactWd = round2(Math.max(0, num(ev.impactWd ?? ev.claimedWd ?? ev.days, 0)));
      const party: 'employer' | 'contractor' | 'neutral' = ev.tag === 'employer' || ev.tag === 'contractor' || ev.tag === 'neutral' ? ev.tag : 'neutral';
      const isConcurrent = Boolean(ev.concurrent);
      let classification = 'non_excusable';
      if (party === 'employer' && !isConcurrent) {
        classification = 'excusable_compensable';
        rawEmployerWd += impactWd;
      } else if (party === 'employer' && isConcurrent) {
        classification = 'excusable_concurrent';
        rawConcurrentWd += impactWd;
      } else if (party === 'neutral') {
        classification = 'excusable_non_compensable';
        rawNeutralWd += impactWd;
      } else {
        classification = 'non_excusable';
        rawContractorWd += impactWd;
      }
      tiaRows.push({
        id: ev.id || 'EV',
        title: ev.title || ev.id || 'Event',
        date: ev.date || '',
        party,
        windowLabel: ev.window || 'Declared',
        impactWd,
        runningSumWd: round2(rawEmployerWd + rawConcurrentWd + rawNeutralWd + rawContractorWd),
        concurrent: isConcurrent,
        classification,
      });
    }
  }

  const eotTotals = (eotReg ? registerTotals(eotReg) : { milestones: 0, claims: 0, claimed: 0, awarded: 0, pending: 0, excluded: 0 }) as AnyRecord;
  const evParty = new Uint8Array(tiaRows.length);
  const evConc = new Uint8Array(tiaRows.length);
  const evImp = new Float64Array(tiaRows.length);
  for (let i = 0; i < tiaRows.length; i++) {
    evParty[i] = tiaRows[i].party === 'employer' ? 0 : tiaRows[i].party === 'contractor' ? 1 : 2;
    evConc[i] = tiaRows[i].concurrent ? 1 : 0;
    evImp[i] = tiaRows[i].impactWd;
  }
  const baseTargetWd = num(dist && dist.targetWd, num(evalNow && evalNow.targetWd, 0));
  const ldCapNum = spec && spec.ldCap != null && Number.isFinite(spec.ldCap) ? Number(spec.ldCap) : NaN;
  const grossLdIn = num(evalNow && evalNow.projections && evalNow.projections.contractor && evalNow.projections.contractor.ldExposure, 0);
  const wSplit = wasmHandoverDelaySplit(
    evParty, evConc, evImp,
    num(evalNow && evalNow.finishWd, 0), num(dist && dist.baselineWd, 0),
    asBuilt && asBuilt.completionWd > 0 ? asBuilt.completionWd : 0,
    num(eotTotals.awarded, 0), baseTargetWd, num(spec && spec.ldPerDay, 0),
    ldCapNum, grossLdIn, num(spec && spec.dailyIndirectCost, 0),
  );
  if (wSplit) {
    return {
      methods: { f112: MIP_ASBUILT, f113: tiaMethod, window: MIP_WINDOW, eot: MIP_EOT },
      hasForensicData: Boolean(asBuilt || tiaRows.length > 0 || eotTotals.claims > 0),
      grossDelayWd: wSplit[0],
      excusableWd: wSplit[1],
      excusableCompensableWd: wSplit[2],
      excusableNonCompensableWd: wSplit[3],
      concurrentWd: wSplit[4],
      nonExcusableWd: wSplit[5],
      reconciled: wSplit[6] !== 0,
      contractorTaggedWd: wSplit[7],
      eotClaimedWd: round2(num(eotTotals.claimed, 0)),
      eotAwardedWd: round2(num(eotTotals.awarded, 0)),
      eotPendingCount: eotTotals.pending | 0,
      eotExcludedCount: eotTotals.excluded | 0,
      effectiveTargetWd: wSplit[8],
      adjustedLateWd: wSplit[9],
      grossLdExposure: wSplit[10],
      adjustedLdExposure: wSplit[11],
      ldReliefUsd: wSplit[12],
      prolongationRecoveryUsd: wSplit[13],
      totalEntitlementUsd: wSplit[14],
      asBuilt,
      tiaRows,
    };
  }
  const cpmSlipWd = Math.max(0, round2(num(evalNow && evalNow.finishWd, 0) - num(dist && dist.baselineWd, 0)));
  const abSlipWd = asBuilt && asBuilt.completionWd > 0 ? asBuilt.completionWd : 0;
  const tiaTotalExcusable = round2(rawEmployerWd + rawNeutralWd + rawConcurrentWd);
  const grossDelayWd = round2(Math.max(cpmSlipWd, abSlipWd, tiaTotalExcusable + rawContractorWd, num(eotTotals.awarded, 0)));

  const excusableCompensableWd = round2(Math.min(grossDelayWd, rawEmployerWd));
  const remAfterComp = round2(Math.max(0, grossDelayWd - excusableCompensableWd));
  const concurrentWd = round2(Math.min(remAfterComp, rawConcurrentWd));
  const remAfterConc = round2(Math.max(0, remAfterComp - concurrentWd));
  let excusableWeatherNeutralWd = round2(Math.min(remAfterConc, rawNeutralWd));

  const tiaExcusableSum = round2(excusableCompensableWd + concurrentWd + excusableWeatherNeutralWd);
  if (eotTotals.awarded > tiaExcusableSum) {
    const extraAward = round2(Math.min(grossDelayWd - tiaExcusableSum, eotTotals.awarded - tiaExcusableSum));
    excusableWeatherNeutralWd = round2(excusableWeatherNeutralWd + extraAward);
  }

  const excusableNonCompensableWd = round2(concurrentWd + excusableWeatherNeutralWd);
  const excusableWd = round2(excusableCompensableWd + excusableNonCompensableWd);
  const nonExcusableWd = round2(Math.max(0, grossDelayWd - excusableWd));
  const reconciled = Math.abs((excusableWd + nonExcusableWd) - grossDelayWd) <= 1e-6;

  const effectiveTargetWd = round2(baseTargetWd + excusableWd);
  const adjustedLateWd = round2(Math.max(0, num(evalNow && evalNow.finishWd, 0) - effectiveTargetWd));
  const rawAdjustedLd = adjustedLateWd * num(spec && spec.ldPerDay, 0);
  const adjustedLdExposure = round2(spec && spec.ldCap != null && Number.isFinite(spec.ldCap) ? Math.min(spec.ldCap, rawAdjustedLd) : rawAdjustedLd);
  const grossLdExposure = round2(num(evalNow && evalNow.projections && evalNow.projections.contractor && evalNow.projections.contractor.ldExposure, 0));
  const ldReliefUsd = round2(Math.max(0, grossLdExposure - adjustedLdExposure));
  const prolongationRecoveryUsd = round2(excusableCompensableWd * num(spec && spec.dailyIndirectCost, 0));
  const totalEntitlementUsd = round2(ldReliefUsd + prolongationRecoveryUsd);

  return {
    methods: {
      f112: MIP_ASBUILT,
      f113: tiaMethod,
      window: MIP_WINDOW,
      eot: MIP_EOT,
    },
    hasForensicData: Boolean(asBuilt || tiaRows.length > 0 || eotTotals.claims > 0),
    grossDelayWd,
    excusableWd,
    excusableCompensableWd,
    excusableNonCompensableWd,
    concurrentWd,
    nonExcusableWd,
    reconciled,
    contractorTaggedWd: round2(rawContractorWd),
    eotClaimedWd: round2(num(eotTotals.claimed, 0)),
    eotAwardedWd: round2(num(eotTotals.awarded, 0)),
    eotPendingCount: eotTotals.pending | 0,
    eotExcludedCount: eotTotals.excluded | 0,
    effectiveTargetWd,
    adjustedLateWd,
    grossLdExposure,
    adjustedLdExposure,
    ldReliefUsd,
    prolongationRecoveryUsd,
    totalEntitlementUsd,
    asBuilt,
    tiaRows,
  };
}

export function buildHandoverDossier({ project, evalNow, dist, impact, opt, feverPoints, delaySplit, evaluateAt }: HandoverDossierInput): HandoverDossierResult {
  const firstPt = Array.isArray(feverPoints) && feverPoints.length > 0 ? feverPoints[0] : null;
  const tenderFinishWd = round2(firstPt ? firstPt.finishWd : dist.baselineWd);
  const tenderEV0 = round2(firstPt ? firstPt.expectedV : dist.expectedV);
  const blEval = evaluateAt(dist.baselineWd);
  const lockedBaselineV = round2(blEval.projections.joint.value);
  const finalV = round2(evalNow.projections.joint.value);
  const netLifecycleDeltaV = round2(finalV - lockedBaselineV);

  const lifecycleBridge: HandoverLifecycleBridgeRow[] = [
    {
      stage: 's1_tender',
      labelKey: 'ws.vbp.bridge_s1',
      finishWd: tenderFinishWd,
      clientNpv: blEval.projections.client.npv,
      contractorMargin: blEval.projections.contractor.margin,
      jointValue: tenderEV0,
      entitlementOrLd: 0,
      cite: '[2][3]',
    },
    {
      stage: 's2_baseline',
      labelKey: 'ws.vbp.bridge_s2',
      finishWd: delaySplit.effectiveTargetWd,
      clientNpv: blEval.projections.client.npv,
      contractorMargin: round2(blEval.projections.contractor.margin + delaySplit.prolongationRecoveryUsd),
      jointValue: lockedBaselineV,
      entitlementOrLd: delaySplit.excusableWd,
      cite: '[4][6]',
    },
    {
      stage: 's6_handover',
      labelKey: 'ws.vbp.bridge_s6',
      finishWd: evalNow.finishWd,
      clientNpv: evalNow.projections.client.npv,
      contractorMargin: round2(evalNow.projections.contractor.margin + delaySplit.totalEntitlementUsd),
      jointValue: finalV,
      entitlementOrLd: round2(evalNow.projections.contractor.earlyBonus - delaySplit.adjustedLdExposure),
      cite: '[1][2][5]',
    },
  ];

  const topDriverText = impact.rows[0]
    ? `${impact.rows[0].id} (${impact.rows[0].name}) pDRAG=${impact.rows[0].pDragWd} wd, dV=$${impact.rows[0].deltaV}`
    : 'None';

  const citations: HandoverCitation[] = [
    {
      id: 1,
      source: 'cpm',
      text: `Forecast finish ${evalNow.finishWd} wd vs baseline ${dist.baselineWd} wd, fixed target ${dist.targetWd} wd, and EoT-adjusted target ${delaySplit.effectiveTargetWd} wd.`,
    },
    {
      id: 2,
      source: 'valueFunction',
      text: `Lifecycle Value Attribution: Tender E[V0] $${tenderEV0} -> Locked Baseline V_BL $${lockedBaselineV} -> Realized Joint Value V_final $${finalV} (Net dV $${netLifecycleDeltaV}; Client NPV $${evalNow.projections.client.npv}; Contractor Margin $${evalNow.projections.contractor.margin}).`,
    },
    {
      id: 3,
      source: 'riskTargets',
      text: `SDPM Success Probability P(T <= Target) = ${dist.pTarget}%, Buffer Consumed = ${dist.bufferConsumedPct}% (${dist.bufferZone}), Contingency Reserve = ${dist.recommendedReserveWd} wd.`,
    },
    {
      id: 4,
      source: 'bl',
      text: `Baseline variance ${round2(evalNow.finishWd - dist.baselineWd)} wd; top Value-Critical driver: ${topDriverText}.`,
    },
    {
      id: 5,
      source: 'contract',
      text: `Gross Capped LD Exposure $${delaySplit.grossLdExposure}, Net LD after Excusable EoT $${delaySplit.adjustedLdExposure}, Early Bonus $${evalNow.projections.contractor.earlyBonus}, Optimal Recovery ${opt.best.id} (dV=$${opt.best.diff.deltaV}).`,
    },
    {
      id: 6,
      source: 'forensics',
      text: `F112/F113 Forensic Delay Split (${delaySplit.methods.f112}; ${delaySplit.methods.f113}): Gross Delay ${delaySplit.grossDelayWd} wd = Excusable ${delaySplit.excusableWd} wd (Compensable ${delaySplit.excusableCompensableWd} wd + Non-Compensable/Concurrent ${delaySplit.excusableNonCompensableWd} wd) + Non-Excusable ${delaySplit.nonExcusableWd} wd; EoT Claimed ${delaySplit.eotClaimedWd} wd / Awarded ${delaySplit.eotAwardedWd} wd; Entitlement Relief $${delaySplit.totalEntitlementUsd} (LD Relief $${delaySplit.ldReliefUsd} + Prolongation $${delaySplit.prolongationRecoveryUsd}).`,
    },
  ];

  const title = `Value & SDPM Handover Dossier — ${(project && project.name) || 'Project'}`;
  const bridgeLines = [
    '## Lifecycle Value Attribution',
    `- Tender Bid E[V0]: $${tenderEV0} at ${tenderFinishWd} wd [2][3]`,
    `- Locked Baseline V_BL: $${lockedBaselineV} (EoT-Adjusted Target ${delaySplit.effectiveTargetWd} wd, +${delaySplit.excusableWd} wd Excusable EoT) [1][2][6]`,
    `- Final Realized V_final: $${finalV} at ${evalNow.finishWd} wd (Lifecycle Net dV $${netLifecycleDeltaV}) [1][2][5]`,
    '',
    '## F112 / F113 Excusable vs Non-Excusable Delay Split',
    `- Gross Schedule Delay: ${delaySplit.grossDelayWd} wd [1][6]`,
    `- Excusable Compensable Delay (Employer): ${delaySplit.excusableCompensableWd} wd (Prolongation Recovery $${delaySplit.prolongationRecoveryUsd}) [6]`,
    `- Excusable Non-Compensable / Concurrent Delay: ${delaySplit.excusableNonCompensableWd} wd (Concurrent ${delaySplit.concurrentWd} wd) [6]`,
    `- Non-Excusable Delay (Contractor / Unattributed): ${delaySplit.nonExcusableWd} wd (Net LD Exposure $${delaySplit.adjustedLdExposure}, LD Relief $${delaySplit.ldReliefUsd}) [5][6]`,
    '',
    '## Cited Engine Records',
    ...citations.map((c) => `- [${c.id}] (${c.source}) ${c.text}`),
  ];

  return {
    title,
    lifecycle: {
      tenderFinishWd,
      tenderEV0,
      lockedBaselineV,
      finalV,
      netLifecycleDeltaV,
    },
    lifecycleBridge,
    delaySplit,
    citations,
    handoverDraft: [`# ${title}`, '', ...bridgeLines].join('\n'),
  };
}
