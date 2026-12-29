import { computeWorkdayMask, filterResourcesByRole, resourceCalendarOf } from '../logic/parityResCal.ts';

export const P6_DOCK_MODES = ['details', 'table', 'gantt', 'trace', 'profile', 'sheet'];

export function normalizeDockMode(raw?: any) {
  return P6_DOCK_MODES.includes(raw) ? raw : 'details';
}

export function buildTraceLogic(project?: any, actId?: any, cpm: any = {}) {
  const acts = (project && project.activities) || [];
  const byId = new Map(acts.map((a?: any) => [a.id, a]));
  const selected = byId.get(actId) || acts[0] || null;
  if (!selected) return { selected: null, preds: [], succs: [], pred2: [], succ2: [] };

  const TF = (cpm && cpm.TF) || {};
  const ES = (cpm && cpm.ES) || {};
  const EF = (cpm && cpm.EF) || {};
  const isCrit = (id?: any) => (Number.isFinite(TF[id]) ? TF[id] <= 0 : false);

  const succMap = new Map<any, any>();
  for (const a of acts) {
    for (const p of a.preds || []) {
      const pid = typeof p === 'string' ? p : p && p.id;
      if (!pid) continue;
      if (!succMap.has(pid)) succMap.set(pid, []);
      succMap.get(pid).push({ id: a.id, type: (p && p.type) || 'FS', lag: Number(p && p.lag) || 0, driving: !!(p && p.driving) });
    }
  }

  const toNode = (id?: any, rel?: any) => {
    const a = byId.get(id);
    if (!a) return null;
    const crit = isCrit(id);
    const driving = !!(rel && rel.driving) || (crit && isCrit(selected.id));
    return {
      id: (a as any).id,
      name: (a as any).name || (a as any).id,
      dur: Number((a as any).dur) || 0,
      tf: Number.isFinite(TF[id]) ? TF[id] : 0,
      es: Number.isFinite(ES[id]) ? ES[id] : 0,
      ef: Number.isFinite(EF[id]) ? EF[id] : (Number((a as any).dur) || 0),
      critical: crit,
      driving,
      relType: (rel && rel.type) || 'FS',
      lag: Number(rel && rel.lag) || 0,
    };
  };

  const preds: any[] = [];
  for (const p of selected.preds || []) {
    const pid = typeof p === 'string' ? p : p && p.id;
    const node = toNode(pid, typeof p === 'object' ? p : { type: 'FS', lag: 0 });
    if (node) preds.push(node);
  }

  const succs: any[] = [];
  for (const s of succMap.get(selected.id) || []) {
    const node = toNode(s.id, s);
    if (node) succs.push(node);
  }

  const pred2Ids = new Set<any>();
  const pred2: any[] = [];
  for (const p of preds) {
    const pa = byId.get(p.id);
    for (const gp of (pa && (pa as any).preds) || []) {
      const gpid = typeof gp === 'string' ? gp : gp && gp.id;
      if (gpid && gpid !== selected.id && !pred2Ids.has(gpid) && !preds.some((x?: any) => x.id === gpid)) {
        pred2Ids.add(gpid);
        const node = toNode(gpid, typeof gp === 'object' ? gp : { type: 'FS', lag: 0 });
        if (node) pred2.push(node);
      }
    }
  }

  const succ2Ids = new Set<any>();
  const succ2: any[] = [];
  for (const s of succs) {
    for (const gs of succMap.get(s.id) || []) {
      if (gs.id !== selected.id && !succ2Ids.has(gs.id) && !succs.some((x?: any) => x.id === gs.id)) {
        succ2Ids.add(gs.id);
        const node = toNode(gs.id, gs);
        if (node) succ2.push(node);
      }
    }
  }

  return {
    selected: toNode(selected.id, null),
    pred2,
    preds,
    succs,
    succ2,
  };
}

export function buildUsageProfile(project?: any, dd?: any, resourceId?: any, opts: any = {}) {
  const bucketDays = Math.max(1, Number(opts.bucketDays) || 5);
  const roleFilter = opts.roleFilter || 'all';
  const allResources = (project && project.resources) || [];
  const filteredRes = filterResourcesByRole(project, allResources, roleFilter);
  const allMode = resourceId === '__all__' || (!resourceId && filteredRes.length > 1 && opts.stacked);
  const res = allMode ? null : (filteredRes.find((r?: any) => r.id === resourceId) || filteredRes[0] || allResources[0] || null);
  const activeRes = allMode ? filteredRes : (res ? [res] : []);
  const rid = allMode ? '__all__' : (res ? res.id : null);
  const acts = (project && project.activities) || [];
  const S = (dd && dd.S) || {};
  const F = (dd && dd.F) || {};
  const usage = (dd && dd.usage) || null;

  let maxDay = Math.max(bucketDays * 6, Number(dd && dd.makespan) || 0);
  for (const a of acts) {
    const end = Number.isFinite(F[a.id]) ? F[a.id] : ((Number(S[a.id]) || 0) + (Number(a.dur) || 0));
    if (end > maxDay) maxDay = end;
  }
  const numBuckets = Math.max(4, Math.min(24, Math.ceil(maxDay / bucketDays)));
  const buckets: any[] = [];
  for (let b = 0; b < numBuckets; b++) {
    const startDay = b * bucketDays;
    const endDay = (b + 1) * bucketDays;
    let bucketCap = 0;
    for (const r of activeRes) {
      const capPerDay = Math.max(1, Number((r as any).cap || (r as any).limit || (r as any).maxUnits || 8));
      const wdFn = computeWorkdayMask(project, resourceCalendarOf(project, r) || (project && project.defaultCal));
      let workDays = 0;
      for (let d = startDay; d < endDay; d++) if (wdFn(d)) workDays += 1;
      bucketCap += capPerDay * Math.max(workDays, 0);
    }
    buckets.push({ index: b, label: 'W' + (b + 1), startDay, endDay, units: 0, cap: bucketCap, overload: 0, cumUnits: 0, segments: [], drivers: [] });
  }

  const activeIds = new Set(activeRes.map((r?: any) => r.id));
  const resById = new Map(activeRes.map((r?: any) => [r.id, r]));
  for (const b of buckets) {
    const segMap = new Map<any, any>();
    for (const a of acts) {
      const req = a.req || {};
      const s = Math.max(0, Number(S[a.id]) || 0);
      const dur = Math.max(0, Number(a.dur) || 0);
      const e = Number.isFinite(F[a.id]) ? F[a.id] : s + dur;
      if (e <= b.startDay || s >= b.endDay) continue;
      const actWd = computeWorkdayMask(project, a.cal || (project && project.defaultCal));
      let workDays = 0;
      for (let d = Math.max(s, b.startDay); d < Math.min(e, b.endDay); d++) if (actWd(d)) workDays += 1;
      if (workDays <= 0) continue;
      for (const [k, rawU] of Object.entries(req)) {
        const u = Number(rawU) || 0;
        if (u <= 0 || (activeIds.size > 0 && !activeIds.has(k))) continue;
        const add = workDays * u;
        b.units += add;
        const rObj = resById.get(k);
        const segKey = allMode ? k : a.id;
        const prev = segMap.get(segKey) || { key: segKey, label: allMode ? (rObj ? rObj.name || k : k) : `${a.id} ${a.name || ''}`.trim(), color: (rObj && rObj.color) || 'var(--accent)', units: 0 };
        prev.units += add;
        segMap.set(segKey, prev);
        b.drivers.push({ actId: a.id, actName: a.name || a.id, resId: k, resName: (rObj && rObj.name) || k, unitsPerDay: u, totalUnits: Math.round(add * 10) / 10 });
      }
    }
    if (b.units === 0 && usage && activeRes.length > 0) {
      for (const r of activeRes) {
        const series = usage[r.id];
        if (!series) continue;
        let sum = 0;
        for (let d = b.startDay; d < b.endDay && d < series.length; d++) sum += Number(series[d]) || 0;
        if (sum > 0) {
          b.units += sum;
          segMap.set(r.id, { key: r.id, label: (r as any).name || r.id, color: (r as any).color || 'var(--accent)', units: sum });
        }
      }
    }
    b.segments = [...segMap.values()];
  }

  let cum = 0;
  let peak = 0;
  let capPeak = 0;
  let overloadCount = 0;
  for (const b of buckets) {
    b.units = Math.round(b.units * 10) / 10;
    b.cap = Math.round(b.cap * 10) / 10;
    b.overload = Math.max(0, Math.round((b.units - b.cap) * 10) / 10);
    if (b.overload > 0) overloadCount += 1;
    if (b.units > peak) peak = b.units;
    if (b.cap > capPeak) capPeak = b.cap;
    cum = Math.round((cum + b.units) * 10) / 10;
    b.cumUnits = cum;
  }

  return {
    resourceId: rid,
    resourceName: allMode ? 'All Resources (Stacked)' : (res ? ((res as any).name || res.id) : 'All Resources'),
    cap: capPeak,
    peak,
    overloadCount,
    totalUnits: cum,
    buckets,
  };
}

export function buildUsageSpreadsheet(project?: any, dd?: any, opts: any = {}) {
  const bucketDays = Math.max(1, Number(opts.bucketDays) || 5);
  const mode = opts.mode === 'resources' ? 'resources' : 'activities';
  const metric = ['budgeted', 'actual', 'remaining', 'cumulative'].includes(opts.metric) ? opts.metric : 'remaining';
  const acts = (project && project.activities) || [];
  const S = (dd && dd.S) || {};
  const F = (dd && dd.F) || {};
  const dataDate = Number(project && project.dataDate) || 0;
  const manual = (project && project.ext && project.ext.p6ManualUnits) || {};

  let maxDay = Math.max(bucketDays * 6, Number(dd && dd.makespan) || 0);
  for (const a of acts) {
    const end = Number.isFinite(F[a.id]) ? F[a.id] : ((Number(S[a.id]) || 0) + (Number(a.dur) || 0));
    if (end > maxDay) maxDay = end;
  }
  const numBuckets = Math.max(4, Math.min(12, Math.ceil(maxDay / bucketDays)));
  const columns = Array.from({ length: numBuckets }, (_?: any, b?: any) => ({
    index: b,
    label: 'W' + (b + 1),
    startDay: b * bucketDays,
    endDay: (b + 1) * bucketDays,
    isFuture: (b + 1) * bucketDays > dataDate,
  }));

  const rows: any[] = [];
  if (mode === 'activities') {
    for (const a of acts.slice(0, 40)) {
      const s = Math.max(0, Number(S[a.id]) || 0);
      const dur = Math.max(0, Number(a.dur) || 0);
      const e = Number.isFinite(F[a.id]) ? F[a.id] : s + dur;
      const perDay = Object.values(a.req || {}).reduce((acc?: any, v?: any) => acc + (Number(v) || 0), 0) || 8;
      const pct = Math.max(0, Math.min(100, Number(a.pct) || 0)) / 100;
      const key = 'act:' + a.id;
      const mRow = manual[key] || {};
      const cells: any[] = [];
      let total = 0;
      let cum = 0;
      for (const col of columns) {
        const ov = Math.max(0, Math.min(e, col.endDay) - Math.max(s, col.startDay));
        const baseBudget = Math.round(ov * (perDay as number) * 10) / 10;
        const baseActual = Math.round(baseBudget * pct * 10) / 10;
        const baseRem = Math.max(0, Math.round((baseBudget - baseActual) * 10) / 10);
        const manualVal = mRow[col.index] != null ? Number(mRow[col.index]) : null;
        const val = metric === 'budgeted'
          ? baseBudget
          : metric === 'actual'
            ? baseActual
            : (manualVal != null ? manualVal : baseRem);
        cum = Math.round((cum + val) * 10) / 10;
        const displayVal = metric === 'cumulative' ? cum : val;
        total = Math.round((total + val) * 10) / 10;
        cells.push({ index: col.index, value: displayVal, rawRemaining: manualVal != null ? manualVal : baseRem, editable: col.isFuture && metric === 'remaining', isManual: manualVal != null });
      }
      rows.push({ key, id: a.id, name: a.name || a.id, total, cells });
    }
  } else {
    for (const r of (project && project.resources) || []) {
      const prof = buildUsageProfile(project, dd, r.id, { bucketDays });
      const key = 'res:' + r.id;
      const mRow = manual[key] || {};
      let total = 0;
      let cum = 0;
      const cells = columns.map((col?: any) => {
        const b = prof.buckets[col.index] || { units: 0 };
        const manualVal = mRow[col.index] != null ? Number(mRow[col.index]) : null;
        const val = metric === 'remaining' && manualVal != null ? manualVal : b.units;
        cum = Math.round((cum + val) * 10) / 10;
        total = Math.round((total + val) * 10) / 10;
        return { index: col.index, value: metric === 'cumulative' ? cum : val, rawRemaining: val, editable: col.isFuture && metric === 'remaining', isManual: manualVal != null };
      });
      rows.push({ key, id: r.id, name: r.name || r.id, total, cells });
    }
  }

  const totals = columns.map((col?: any) => {
    const sum = rows.reduce((acc?: any, r?: any) => acc + (Number(r.cells[col.index] && r.cells[col.index].value) || 0), 0);
    return Math.round(sum * 10) / 10;
  });

  return { mode, metric, columns, rows, totals };
}

export function applyManualPeriodUnit(project?: any, rowKey?: any, bucketIdx?: any, value?: any) {
  const num = Math.max(0, Math.round((Number(value) || 0) * 10) / 10);
  const prevManual = (project && project.ext && project.ext.p6ManualUnits) || {};
  const nextRow = { ...(prevManual[rowKey] || {}), [bucketIdx]: num };
  const nextManual = { ...prevManual, [rowKey]: nextRow };
  return {
    ok: true,
    value: num,
    project: {
      ...project,
      ext: { ...(project.ext || {}), p6ManualUnits: nextManual },
    },
  };
}
