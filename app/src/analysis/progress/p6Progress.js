const num = (v) => (Number.isFinite(+v) ? +v : 0);

export function previewUpdateProgress(project, { newDataDate, scopeIds = null, honourExpectedFinish = true } = {}) {
  const targetDd = num(newDataDate ?? ((project.dataDate | 0) + 5));
  const scope = Array.isArray(scopeIds) && scopeIds.length ? new Set(scopeIds) : null;
  const changes = [];
  for (const a of project.activities || []) {
    if (scope && !scope.has(a.id)) continue;
    const dur = Math.max(0, num(a.dur));
    const es = num(a.es ?? a.start);
    const ef = num(a.ef ?? a.finish ?? (es + dur));
    if (a.status === 'Complete' || a.done) continue;
    if (es >= targetDd && a.status !== 'In Progress') continue;
    let nextStatus = 'In Progress';
    let nextRem = Math.max(0, ef - targetDd);
    let nextPct = dur > 0 ? Math.max(0, Math.min(100, Math.round(((dur - nextRem) / dur) * 100))) : 100;
    if (honourExpectedFinish && Number.isFinite(+a.expectedFinishDay)) {
      nextRem = Math.max(0, num(a.expectedFinishDay) - targetDd);
      nextPct = dur > 0 ? Math.max(0, Math.min(100, Math.round(((dur - nextRem) / dur) * 100))) : 100;
    }
    if (targetDd >= ef || nextRem === 0) {
      nextStatus = 'Complete';
      nextRem = 0;
      nextPct = 100;
    }
    changes.push({
      id: a.id,
      name: a.name || a.id,
      oldStatus: a.status || 'Not Started',
      newStatus: nextStatus,
      actualStart: a.actualStart ?? es,
      actualFinish: nextStatus === 'Complete' ? Math.min(targetDd, ef) : null,
      oldRem: Number.isFinite(+a.remDur) ? +a.remDur : dur,
      newRem: nextRem,
      newPct: nextPct,
    });
  }
  return { targetDd, changes };
}

export function applyUpdateProgress(project, opts = {}) {
  const preview = previewUpdateProgress(project, opts);
  const byId = new Map(preview.changes.map((c) => [c.id, c]));
  const activities = (project.activities || []).map((a) => {
    const c = byId.get(a.id);
    if (!c) return a;
    return {
      ...a,
      status: c.newStatus,
      done: c.newStatus === 'Complete',
      actualStart: c.actualStart,
      actualFinish: c.actualFinish,
      remDur: c.newRem,
      pctComplete: c.newPct,
    };
  });
  return { project: { ...project, dataDate: preview.targetDd, activities }, preview };
}

export function previewApplyActuals(project, { newDataDate } = {}) {
  const dd = num(newDataDate ?? project.dataDate);
  const updated = [];
  const skipped = [];
  const rsrcRates = new Map((project.resources || []).map((r) => [r.id, num(r.rate || r.costPerUnit || 100)]));
  for (const a of project.activities || []) {
    const pct = a.status === 'Complete' || a.done ? 100 : num(a.pctComplete);
    const asgs = Array.isArray(a.asg) ? a.asg : [];
    asgs.forEach((g, idx) => {
      const auto = g.autoComputeActuals !== undefined ? !!g.autoComputeActuals : a.autoComputeActuals !== false;
      const budgeted = num(g.budgeted || (num(g.unitsPerDay || 1) * num(a.dur || 1)));
      const rate = g.rateSource === 'override' && num(g.overrideRate) > 0 ? num(g.overrideRate) : (rsrcRates.get(g.rsrc) || 100);
      const ot = num(g.overtimeFactor) > 0 ? num(g.overtimeFactor) : 1;
      if (!auto) {
        skipped.push({ actId: a.id, index: idx, rsrc: g.rsrc || g.role || 'Unassigned', reason: 'Auto Compute Actuals = Off' });
        return;
      }
      const actualUnits = +(budgeted * (pct / 100)).toFixed(2);
      const actualCost = Math.round(actualUnits * rate * ot);
      updated.push({ actId: a.id, index: idx, rsrc: g.rsrc || g.role || 'Unassigned', actualUnits, actualCost, remainingUnits: +(budgeted - actualUnits).toFixed(2) });
    });
  }
  return { dataDate: dd, updated, skipped };
}

export function applyActuals(project, opts = {}) {
  const preview = previewApplyActuals(project, opts);
  const byKey = new Map(preview.updated.map((u) => [`${u.actId}:${u.index}`, u]));
  const activities = (project.activities || []).map((a) => {
    if (!Array.isArray(a.asg) || !a.asg.length) return a;
    let actCostSum = 0;
    const asg = a.asg.map((g, idx) => {
      const hit = byKey.get(`${a.id}:${idx}`);
      if (!hit) { actCostSum += num(g.actualCost); return g; }
      actCostSum += hit.actualCost;
      return { ...g, actual: hit.actualUnits, remaining: hit.remainingUnits, actualCost: hit.actualCost };
    });
    return { ...a, asg, actualCost: actCostSum };
  });
  return { project: { ...project, activities }, preview };
}

export function recalculateAssignmentCosts(project, { activeOnly = false, syncOvertime = true } = {}) {
  const rsrcRates = new Map((project.resources || []).map((r) => [r.id, num(r.rate || r.costPerUnit || 100)]));
  const roleRates = new Map((project.roles || []).map((r) => [String(r.id), num(r.rate || 95)]));
  let count = 0;
  const activities = (project.activities || []).map((a) => {
    if (activeOnly && a.status === 'Complete') return a;
    if (!Array.isArray(a.asg) || !a.asg.length) return a;
    const asg = a.asg.map((g) => {
      count++;
      const rate = g.rateSource === 'override' && num(g.overrideRate) > 0
        ? num(g.overrideRate)
        : g.rateSource === 'role'
          ? (roleRates.get(String(g.role || '')) || 95)
          : (rsrcRates.get(g.rsrc) || 100);
      const ot = syncOvertime && num(g.overtimeFactor) > 0 ? num(g.overtimeFactor) : 1;
      const effRate = rate * ot;
      const bud = num(g.budgeted || (num(g.unitsPerDay || 1) * num(a.dur || 1)));
      const act = num(g.actual);
      const rem = Number.isFinite(+g.remaining) ? +g.remaining : Math.max(0, bud - act);
      return {
        ...g,
        budgetedCost: Math.round(bud * effRate),
        actualCost: Math.round(act * effRate),
        remainingCost: Math.round(rem * effRate),
      };
    });
    return { ...a, asg };
  });
  return { project: { ...project, activities }, count };
}

export function spotlightActivities(project, cpm, { startDay, endDay } = {}) {
  const s0 = num(startDay ?? project.dataDate);
  const s1 = num(endDay ?? (s0 + 5));
  const ids = [];
  for (const a of project.activities || []) {
    const es = num((cpm && cpm.ES && cpm.ES[a.id]) ?? a.es ?? a.start);
    const ef = num((cpm && cpm.EF && cpm.EF[a.id]) ?? a.ef ?? a.finish ?? (es + num(a.dur)));
    if (ef >= s0 && es <= s1) ids.push(a.id);
  }
  return { startDay: s0, endDay: s1, ids };
}

export function progressLinePoints(activities, cpm, dataDateDay) {
  const dd = num(dataDateDay);
  return (activities || []).map((a, rowIndex) => {
    const es = num((cpm && cpm.ES && cpm.ES[a.id]) ?? a.es ?? a.start);
    const ef = num((cpm && cpm.EF && cpm.EF[a.id]) ?? a.ef ?? a.finish ?? (es + num(a.dur)));
    const span = Math.max(1, ef - es);
    const pct = a.status === 'Complete' || a.done ? 100 : num(a.pctComplete);
    const progressDay = es + span * (pct / 100);
    const aheadBehindDays = +(progressDay - dd).toFixed(1);
    const xDay = a.status === 'Complete' ? dd : (es > dd && pct === 0 ? dd : progressDay);
    return { id: a.id, rowIndex, xDay, aheadBehindDays };
  });
}
