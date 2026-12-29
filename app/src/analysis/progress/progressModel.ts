export type CanonicalStatus = 'NotStart' | 'Active' | 'Complete';
export type PercentCompleteType = 'CP_Drtn' | 'CP_Phys' | 'CP_Units';

export interface ProgressActivityRecord {
  id: string;
  name?: string;
  wbs?: string;
  dur?: number;
  origDur?: number;
  remain?: number | null;
  remDur?: number | null;
  status?: string;
  done?: boolean;
  pct?: number | null;
  pctComplete?: number | null;
  percentComplete?: number | null;
  phys?: number | null;
  pctType?: string;
  actStart?: number | null;
  actFinish?: number | null;
  actualStart?: string | number | null;
  actualFinish?: string | number | null;
  cost?: number;
  fixedCost?: number;
  budgetCost?: number;
  actCost?: number | null;
  actualCost?: number | null;
  actualUnits?: number | null;
  budgetedUnits?: number | null;
  remainingUnits?: number | null;
  req?: Record<string, number>;
  asg?: Array<Record<string, unknown>>;
  p6?: {
    status?: string;
    phys?: number | null;
    remain?: number | null;
    target?: number | null;
    pctType?: string;
    [k: string]: unknown;
  };
  [k: string]: unknown;
}

export interface ActivityProgressPatch {
  pct?: number | null;
  remDur?: number | null;
  status?: string | null;
  actStart?: number | null;
  actFinish?: number | null;
  actualCost?: number | null;
  actualUnits?: number | null;
  pctType?: PercentCompleteType | null;
}

const clampPct = (v: number): number => Math.max(0, Math.min(100, v));

const finiteNum = (v: unknown): number | null => {
  if (v == null || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

export function normalizeStatus(a: Partial<ProgressActivityRecord> | null | undefined): CanonicalStatus {
  if (!a) return 'NotStart';
  const raw = String(a.status || (a.p6 && a.p6.status) || '').trim();
  if (a.done === true || raw === 'Complete' || raw === 'Completed' || raw === 'TK_Complete') return 'Complete';
  if (raw === 'Active' || raw === 'In Progress' || raw === 'TK_Active') return 'Active';
  return 'NotStart';
}

export function normalizePctType(raw: unknown): PercentCompleteType {
  const s = String(raw || '').trim();
  if (s === 'CP_Phys' || s === 'Physical' || s === 'phys') return 'CP_Phys';
  if (s === 'CP_Units' || s === 'Units' || s === 'units') return 'CP_Units';
  return 'CP_Drtn';
}

export function activityPctType(a: Partial<ProgressActivityRecord> | null | undefined): PercentCompleteType {
  return normalizePctType((a && (a.pctType || (a.p6 && a.p6.pctType))) || 'CP_Drtn');
}

export function activityBudgetedUnits(a: Partial<ProgressActivityRecord>): number {
  const explicit = finiteNum(a.budgetedUnits);
  if (explicit != null && explicit > 0) return explicit;
  if (Array.isArray(a.asg) && a.asg.length) {
    const sum = a.asg.reduce((s, g) => {
      const b = finiteNum(g.budgeted);
      if (b != null && b > 0) return s + b;
      const upd = finiteNum(g.unitsPerDay) ?? 1;
      return s + upd * Math.max(0, finiteNum(a.dur) ?? 0);
    }, 0);
    if (sum > 0) return sum;
  }
  const dur = Math.max(0, finiteNum(a.dur) ?? 0);
  const reqUnits = Object.values(a.req || {}).reduce((s, v) => s + Math.max(0, finiteNum(v) ?? 0), 0);
  return Math.max(0, dur * Math.max(1, reqUnits));
}

export function effectivePct(a: Partial<ProgressActivityRecord> | null | undefined): number {
  if (!a) return 0;
  const st = normalizeStatus(a);
  if (st === 'Complete') return 100;
  const pType = activityPctType(a);
  if (pType === 'CP_Units') {
    const bud = activityBudgetedUnits(a);
    const actU = finiteNum(a.actualUnits);
    if (bud > 0 && actU != null) return Math.round(clampPct((actU / bud) * 100) * 100) / 100;
  }
  const phys = finiteNum(a.phys) ?? finiteNum(a.p6 && a.p6.phys);
  if (pType === 'CP_Phys' && phys != null) return clampPct(phys);
  const explicit = finiteNum(a.pctComplete) ?? finiteNum(a.percentComplete) ?? finiteNum(a.pct);
  if (pType === 'CP_Drtn') {
    const orig = Math.max(0, finiteNum(a.origDur) ?? finiteNum(a.dur) ?? 0);
    const rem = finiteNum(a.remain) ?? finiteNum(a.remDur);
    if (orig > 0 && rem != null && st === 'Active') {
      return Math.round(clampPct(((orig - rem) / orig) * 100) * 100) / 100;
    }
    if (explicit != null) return clampPct(explicit);
  }
  if (phys != null) return clampPct(phys);
  if (explicit != null) return clampPct(explicit);
  const orig = Math.max(0, finiteNum(a.origDur) ?? finiteNum(a.dur) ?? 0);
  const rem = finiteNum(a.remain) ?? finiteNum(a.remDur);
  if (orig > 0 && rem != null && st === 'Active') {
    return Math.round(clampPct(((orig - rem) / orig) * 100) * 100) / 100;
  }
  return 0;
}

export function effectiveRemainingDur(a: Partial<ProgressActivityRecord>): number {
  const st = normalizeStatus(a);
  if (st === 'Complete') return 0;
  const orig = Math.max(0, finiteNum(a.dur) ?? finiteNum(a.origDur) ?? 0);
  const rem = finiteNum(a.remain) ?? finiteNum(a.remDur);
  if (rem != null) return Math.max(0, rem);
  const pct = effectivePct(a);
  return Math.max(0, Math.round(orig * (1 - pct / 100)));
}

export function effectiveActualCost(
  a: Partial<ProgressActivityRecord>,
  archiveTotals?: Map<string, { actualCost?: number }> | null,
): number {
  const fromArch = archiveTotals && a.id ? finiteNum(archiveTotals.get(a.id)?.actualCost) : null;
  if (fromArch != null && fromArch > 0) return fromArch;
  const direct = finiteNum(a.actCost) ?? finiteNum(a.actualCost);
  if (direct != null && direct >= 0) return direct;
  if (Array.isArray(a.asg) && a.asg.length) {
    const sum = a.asg.reduce((s, g) => s + Math.max(0, finiteNum(g.actualCost) ?? 0), 0);
    if (sum > 0) return sum;
  }
  return 0;
}

export function applyActivityProgress(
  act: ProgressActivityRecord,
  patch: ActivityProgressPatch,
  dataDate: number,
  fallbackStart?: number,
): ProgressActivityRecord {
  const dd = Math.max(0, Math.round(Number.isFinite(dataDate) ? dataDate : 0));
  const origDur = Math.max(0, Math.round(finiteNum(act.dur) ?? 0));
  const pType = patch.pctType ? normalizePctType(patch.pctType) : activityPctType(act);
  const next: ProgressActivityRecord = { ...act, pctType: pType };

  const curPct = effectivePct(act);
  const curRem = effectiveRemainingDur(act);
  const patchedPct = patch.pct != null && Number.isFinite(patch.pct) ? Math.round(clampPct(patch.pct)) : null;
  const patchedRem = patch.remDur != null && Number.isFinite(patch.remDur) ? Math.max(0, Math.round(patch.remDur)) : null;
  const patchedUnits = patch.actualUnits != null && Number.isFinite(patch.actualUnits) ? Math.max(0, patch.actualUnits) : null;
  const budgetedU = activityBudgetedUnits(act);

  let pct = patchedPct != null ? patchedPct : Math.round(curPct);
  let remDur = patchedRem != null ? patchedRem : curRem;

  if (pType === 'CP_Drtn') {
    if (patchedRem != null && patchedPct == null && origDur > 0) {
      pct = patchedRem === 0 ? 100 : Math.max(1, Math.min(99, Math.round((1 - patchedRem / Math.max(origDur, patchedRem)) * 100)));
    } else if (patchedPct != null && patchedRem == null && origDur > 0) {
      remDur = patchedPct >= 100 ? 0 : Math.max(1, Math.round(origDur * (1 - patchedPct / 100)));
    }
  } else if (pType === 'CP_Units') {
    if (patchedUnits != null && budgetedU > 0) {
      pct = Math.round(clampPct((patchedUnits / budgetedU) * 100));
      next.actualUnits = patchedUnits;
      next.remainingUnits = Math.max(0, +(budgetedU - patchedUnits).toFixed(2));
    } else if (patchedPct != null && budgetedU > 0) {
      const u = +(budgetedU * (patchedPct / 100)).toFixed(2);
      next.actualUnits = u;
      next.remainingUnits = Math.max(0, +(budgetedU - u).toFixed(2));
    }
    if (patchedRem == null && patchedPct != null && origDur > 0) {
      remDur = patchedPct >= 100 ? 0 : Math.max(1, Math.round(origDur * (1 - pct / 100)));
    }
  } else {
    if (patchedPct != null && patchedPct >= 100) remDur = 0;
    else if (patchedRem == null && normalizeStatus(act) === 'NotStart' && patchedPct != null && patchedPct > 0 && origDur > 0) {
      remDur = Math.max(1, Math.round(origDur * (1 - patchedPct / 100)));
    }
  }

  const explicitStatus = patch.status ? normalizeStatus({ status: patch.status }) : null;
  const completes =
    explicitStatus === 'Complete' ||
    patch.actFinish != null ||
    pct >= 100 ||
    (patchedRem === 0 && origDur > 0);
  const starts =
    !completes &&
    (explicitStatus === 'Active' ||
      patch.actStart != null ||
      pct > 0 ||
      (patchedRem != null && patchedRem !== origDur));

  if (completes) {
    const aStart =
      patch.actStart != null
        ? patch.actStart
        : act.actStart != null
          ? act.actStart
          : fallbackStart != null
            ? fallbackStart
            : Math.max(0, dd - origDur);
    const aFinish = Math.max(aStart, patch.actFinish != null ? patch.actFinish : act.actFinish != null ? act.actFinish : dd);
    next.status = 'Complete';
    next.done = true;
    next.pct = 100;
    next.pctComplete = 100;
    next.percentComplete = 100;
    next.phys = 100;
    next.remain = 0;
    next.remDur = 0;
    next.actStart = aStart;
    next.actFinish = aFinish;
    next.actualStart = aStart;
    next.actualFinish = aFinish;
    if (budgetedU > 0 && pType === 'CP_Units') {
      next.actualUnits = budgetedU;
      next.remainingUnits = 0;
    }
    next.p6 = { ...(act.p6 || {}), status: 'TK_Complete', phys: 100, remain: 0, pctType: pType };
  } else if (starts) {
    const rVal = origDur > 0 ? Math.max(1, remDur) : 0;
    if (rVal > origDur && pType === 'CP_Drtn') next.dur = rVal;
    const aStart =
      patch.actStart != null
        ? patch.actStart
        : act.actStart != null
          ? act.actStart
          : fallbackStart != null
            ? fallbackStart
            : Math.max(0, dd - Math.max(1, origDur - rVal));
    next.status = 'Active';
    next.done = false;
    next.pct = pct;
    next.pctComplete = pct;
    next.percentComplete = pct;
    next.phys = pct;
    next.remain = rVal;
    next.remDur = rVal;
    next.actStart = aStart;
    next.actualStart = aStart;
    delete next.actFinish;
    delete next.actualFinish;
    next.p6 = { ...(act.p6 || {}), status: 'TK_Active', phys: pct, remain: rVal, pctType: pType };
  } else {
    next.status = 'NotStart';
    next.done = false;
    next.pct = 0;
    next.pctComplete = 0;
    next.percentComplete = 0;
    next.phys = 0;
    delete next.remain;
    next.remDur = origDur;
    delete next.actStart;
    delete next.actFinish;
    delete next.actualStart;
    delete next.actualFinish;
    if (pType === 'CP_Units') {
      next.actualUnits = 0;
      next.remainingUnits = budgetedU;
    }
    next.p6 = { ...(act.p6 || {}), status: 'TK_NotStart', phys: 0, remain: origDur, pctType: pType };
  }

  if (patch.actualCost != null && Number.isFinite(patch.actualCost)) {
    const c = Math.max(0, Math.round(patch.actualCost * 100) / 100);
    next.actCost = c;
    next.actualCost = c;
  }

  return next;
}
