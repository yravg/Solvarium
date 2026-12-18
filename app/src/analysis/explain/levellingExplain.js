function fmtNum(v) {
  if (v == null || !Number.isFinite(v)) return '—';
  const r = Math.round(v * 100) / 100;
  return String(r);
}

function dayWord(n) {
  const r = Math.round(n * 10) / 10;
  return `${r} day${r === 1 ? '' : 's'}`;
}

function fmtDay(fmtDate, d) {
  if (d == null) return '';
  if (typeof fmtDate === 'function') return String(fmtDate(d));
  return `Day ${d}`;
}

function fmtDateSpan(fmtDate, startDay, endDay) {
  if (startDay == null) return '';
  if (endDay == null || endDay <= startDay) return fmtDay(fmtDate, startDay);
  return `${fmtDay(fmtDate, startDay)} to ${fmtDay(fmtDate, endDay)}`;
}

function buildResourceMap(project) {
  const map = new Map();
  for (const r of (project && project.resources) || []) {
    if (!r || !r.id) continue;
    map.set(r.id, {
      id: r.id,
      name: r.name || r.id,
      cap: typeof r.cap === 'number' && Number.isFinite(r.cap) ? r.cap : Infinity,
    });
  }
  return map;
}

function findOverallocatedResource(act, bS, bF, lS, activities, baseline, leveled, resMap) {
  const req = act.req || {};
  const resIds = Object.keys(req).filter(k => Number(req[k]) > 0);
  if (!resIds.length) return null;

  const spanEnd = Math.max(lS, bS + 1);
  let best = null;

  for (const rId of resIds) {
    const info = resMap.get(rId);
    const limit = info ? info.cap : Infinity;
    if (!Number.isFinite(limit)) continue;
    const own = Number(req[rId]) || 0;

    let firstDay = null;
    let lastDay = null;
    let peakDemand = 0;
    let conflictDays = 0;

    for (let d = bS; d < spanEnd; d++) {
      let otherDemand = 0;
      for (const o of activities) {
        if (o.id === act.id) continue;
        const oReq = o.req && Number(o.req[rId]);
        if (!oReq) continue;
        const oS = leveled.S[o.id];
        const oF = leveled.F[o.id];
        if (oS != null && oF != null && oS <= d && d < oF) otherDemand += oReq;
      }
      const total = otherDemand + own;
      if (total > limit + 1e-9) {
        if (firstDay == null) firstDay = d;
        lastDay = d;
        conflictDays++;
        if (total > peakDemand) peakDemand = total;
      }
    }

    if (conflictDays === 0) {
      const baseEnd = Math.max(bF != null ? bF : bS + Math.max(1, act.dur || 1), spanEnd);
      for (let d = bS; d < baseEnd; d++) {
        let baseDemand = 0;
        for (const o of activities) {
          const oReq = o.req && Number(o.req[rId]);
          if (!oReq) continue;
          const oS = baseline.S[o.id];
          const oF = baseline.F[o.id];
          if (oS != null && oF != null && oS <= d && d < oF) baseDemand += oReq;
        }
        if (baseDemand > limit + 1e-9) {
          if (firstDay == null) firstDay = d;
          lastDay = d;
          conflictDays++;
          if (baseDemand > peakDemand) peakDemand = baseDemand;
        }
      }
    }

    if (conflictDays > 0) {
      const overload = peakDemand - limit;
      if (
        !best ||
        overload > best.overload + 1e-9 ||
        (Math.abs(overload - best.overload) <= 1e-9 && conflictDays > best.conflictDays) ||
        (Math.abs(overload - best.overload) <= 1e-9 && conflictDays === best.conflictDays && rId < best.resourceId)
      ) {
        best = {
          resourceId: rId,
          resourceName: info ? info.name : rId,
          limit,
          peakDemand,
          overload,
          conflictDays,
          conflictDayStart: firstDay,
          conflictDayEnd: lastDay,
        };
      }
    }
  }
  return best;
}

export function explainLevelling({ project, baseline, leveled, links, fmtDate, wdBetween, topN = 10 } = {}) {
  if (!project || !Array.isArray(project.activities) || !baseline || !baseline.S || !leveled || !leveled.S) {
    return {
      hasLevelling: false,
      movedCount: 0,
      totalActivities: project && Array.isArray(project.activities) ? project.activities.length : 0,
      finishDelay: 0,
      baselineFinish: '',
      leveledFinish: '',
      headline: 'Run Resource Levelling (Ctrl+F9 or Level now) to see which activities moved and why.',
      topMoved: [],
      bottlenecks: [],
      suggestedFix: 'Open Resource Levelling (F18) or press Ctrl+F9 to resolve resource over-allocations.',
    };
  }

  const activities = project.activities;
  const byId = new Map(activities.map(a => [a.id, a]));
  const resMap = buildResourceMap(project);
  const linkByTo = new Map();
  for (const l of links || []) {
    if (l && l.to && !linkByTo.has(l.to)) linkByTo.set(l.to, l);
  }

  const dayDiff = (s0, s1) => {
    if (s0 == null || s1 == null) return 0;
    if (typeof wdBetween === 'function') return Math.max(0, Math.round(wdBetween(s0, s1) * 10) / 10);
    return Math.max(0, Math.round((s1 - s0) * 10) / 10);
  };

  const movedById = new Map();
  for (const a of activities) {
    const bS = baseline.S[a.id];
    const lS = leveled.S[a.id];
    if (bS != null && lS != null && lS > bS) {
      movedById.set(a.id, dayDiff(bS, lS));
    }
  }

  const bottleneckMap = new Map();
  const movedItems = [];

  for (const a of activities) {
    const movedDays = movedById.get(a.id) || 0;
    if (!(movedDays > 0)) continue;
    const bS = baseline.S[a.id];
    const bF = baseline.F ? baseline.F[a.id] : bS + (a.dur || 0);
    const lS = leveled.S[a.id];

    const over = findOverallocatedResource(a, bS, bF, lS, activities, baseline, leveled, resMap);
    if (over) {
      const dates = fmtDateSpan(fmtDate, over.conflictDayStart, over.conflictDayEnd);
      const summary = `moved ${dayWord(movedDays)} because resource ${over.resourceName} was over-allocated on ${dates} (limit ${fmtNum(over.limit)}, demand ${fmtNum(over.peakDemand)})`;
      movedItems.push({
        id: a.id,
        name: a.name || a.id,
        movedDays,
        baselineStart: fmtDay(fmtDate, bS),
        leveledStart: fmtDay(fmtDate, lS),
        resourceId: over.resourceId,
        resourceName: over.resourceName,
        limit: over.limit,
        peakDemand: over.peakDemand,
        conflictDates: dates,
        conflictDayStart: over.conflictDayStart,
        conflictDayEnd: over.conflictDayEnd,
        reasonType: 'overallocated',
        summary,
      });
      const prev = bottleneckMap.get(over.resourceId) || {
        id: over.resourceId,
        name: over.resourceName,
        limit: over.limit,
        peakDemand: over.peakDemand,
        delayedCount: 0,
      };
      prev.delayedCount++;
      if (over.peakDemand > prev.peakDemand) prev.peakDemand = over.peakDemand;
      bottleneckMap.set(over.resourceId, prev);
      continue;
    }

    const resLink = linkByTo.get(a.id);
    let drivingPred = null;
    for (const p of a.preds || []) {
      const pMoved = movedById.get(p.id) || 0;
      if (pMoved > 0 && (!drivingPred || pMoved > drivingPred.moved)) {
        drivingPred = { id: p.id, name: (byId.get(p.id) || {}).name || p.id, moved: pMoved };
      }
    }

    if (resLink && resLink.resource) {
      const rInfo = resMap.get(resLink.resource);
      const rName = rInfo ? rInfo.name : resLink.resource;
      const dates = fmtDateSpan(fmtDate, bS, Math.max(bS, lS - 1));
      const summary = `moved ${dayWord(movedDays)} waiting for resource ${rName} on ${dates} (blocked by ${resLink.from})`;
      movedItems.push({
        id: a.id,
        name: a.name || a.id,
        movedDays,
        baselineStart: fmtDay(fmtDate, bS),
        leveledStart: fmtDay(fmtDate, lS),
        resourceId: resLink.resource,
        resourceName: rName,
        limit: rInfo ? rInfo.cap : null,
        peakDemand: null,
        conflictDates: dates,
        conflictDayStart: bS,
        conflictDayEnd: Math.max(bS, lS - 1),
        reasonType: 'resource',
        summary,
      });
    } else if (drivingPred) {
      const summary = `moved ${dayWord(movedDays)} because predecessor ${drivingPred.id} (${drivingPred.name}) shifted ${dayWord(drivingPred.moved)} during levelling`;
      movedItems.push({
        id: a.id,
        name: a.name || a.id,
        movedDays,
        baselineStart: fmtDay(fmtDate, bS),
        leveledStart: fmtDay(fmtDate, lS),
        resourceId: null,
        resourceName: null,
        limit: null,
        peakDemand: null,
        conflictDates: fmtDateSpan(fmtDate, bS, Math.max(bS, lS - 1)),
        conflictDayStart: bS,
        conflictDayEnd: Math.max(bS, lS - 1),
        reasonType: 'predecessor',
        summary,
      });
    } else {
      const dates = fmtDateSpan(fmtDate, bS, Math.max(bS, lS - 1));
      const summary = `moved ${dayWord(movedDays)} due to resource levelling constraints on ${dates}`;
      movedItems.push({
        id: a.id,
        name: a.name || a.id,
        movedDays,
        baselineStart: fmtDay(fmtDate, bS),
        leveledStart: fmtDay(fmtDate, lS),
        resourceId: null,
        resourceName: null,
        limit: null,
        peakDemand: null,
        conflictDates: dates,
        conflictDayStart: bS,
        conflictDayEnd: Math.max(bS, lS - 1),
        reasonType: 'resource',
        summary,
      });
    }
  }

  movedItems.sort((a, b) =>
    b.movedDays - a.movedDays ||
    (b.reasonType === 'overallocated' ? 1 : 0) - (a.reasonType === 'overallocated' ? 1 : 0) ||
    a.id.localeCompare(b.id, undefined, { numeric: true })
  );

  const bottlenecks = [...bottleneckMap.values()].sort(
    (a, b) => b.delayedCount - a.delayedCount || (b.peakDemand - b.limit) - (a.peakDemand - a.limit) || a.id.localeCompare(b.id)
  );

  const baseWd = baseline.makespanWd != null ? baseline.makespanWd : baseline.makespan;
  const levWd = leveled.makespanWd != null ? leveled.makespanWd : leveled.makespan;
  const finishDelay = baseWd != null && levWd != null ? Math.max(0, Math.round((levWd - baseWd) * 10) / 10) : 0;
  const baselineFinish = fmtDay(fmtDate, baseline.makespan);
  const leveledFinish = fmtDay(fmtDate, leveled.makespan);
  const movedCount = movedItems.length;

  let headline = '';
  if (movedCount === 0) {
    headline = `Levelling moved 0 activities — all resources fit within daily limits (project finish stays ${leveledFinish || baselineFinish}).`;
  } else if (finishDelay === 0) {
    headline = `Levelling moved ${movedCount} activit${movedCount === 1 ? 'y' : 'ies'} within available float — project finish stayed at ${leveledFinish} (0 days delay).`;
  } else {
    headline = `Levelling moved ${movedCount} activit${movedCount === 1 ? 'y' : 'ies'} and pushed project finish by ${dayWord(finishDelay)} (from ${baselineFinish} to ${leveledFinish}).`;
  }

  let suggestedFix = '';
  if (movedCount === 0) {
    suggestedFix = 'No resource bottlenecks detected. You are ready to lock a baseline (F209) or review float (F06).';
  } else if (finishDelay === 0) {
    suggestedFix = 'Project finish did not slip because moved activities had enough float. Review the shifted dates if site sequence matters.';
  } else if (bottlenecks.length > 0) {
    const top = bottlenecks[0];
    const extra = Math.max(1, Math.ceil(top.peakDemand - top.limit));
    suggestedFix = `Increase ${top.name} capacity by +${extra} (from limit ${fmtNum(top.limit)} to ${fmtNum(Math.ceil(top.peakDemand))}) in Resources (F17), split long activities, or re-sequence non-critical work to recover the ${dayWord(finishDelay)} delay.`;
  } else {
    suggestedFix = `Review resource limits in Resources (F17) or relax tight constraints on the top moved activities to recover the ${dayWord(finishDelay)} delay.`;
  }

  return {
    hasLevelling: true,
    movedCount,
    totalActivities: activities.length,
    finishDelay,
    baselineFinish,
    leveledFinish,
    headline,
    topMoved: movedItems.slice(0, topN),
    bottlenecks,
    suggestedFix,
  };
}
