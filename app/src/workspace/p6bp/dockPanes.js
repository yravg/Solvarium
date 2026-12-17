export const P6_DOCK_MODES = ['details', 'table', 'gantt', 'trace', 'profile', 'sheet'];

export function normalizeDockMode(raw) {
  return P6_DOCK_MODES.includes(raw) ? raw : 'details';
}

export function buildTraceLogic(project, actId, cpm = {}) {
  const acts = (project && project.activities) || [];
  const byId = new Map(acts.map((a) => [a.id, a]));
  const selected = byId.get(actId) || acts[0] || null;
  if (!selected) return { selected: null, preds: [], succs: [], pred2: [], succ2: [] };

  const TF = (cpm && cpm.TF) || {};
  const ES = (cpm && cpm.ES) || {};
  const EF = (cpm && cpm.EF) || {};
  const isCrit = (id) => (Number.isFinite(TF[id]) ? TF[id] <= 0 : false);

  const succMap = new Map();
  for (const a of acts) {
    for (const p of a.preds || []) {
      const pid = typeof p === 'string' ? p : p && p.id;
      if (!pid) continue;
      if (!succMap.has(pid)) succMap.set(pid, []);
      succMap.get(pid).push({ id: a.id, type: (p && p.type) || 'FS', lag: Number(p && p.lag) || 0, driving: !!(p && p.driving) });
    }
  }

  const toNode = (id, rel) => {
    const a = byId.get(id);
    if (!a) return null;
    const crit = isCrit(id);
    const driving = !!(rel && rel.driving) || (crit && isCrit(selected.id));
    return {
      id: a.id,
      name: a.name || a.id,
      dur: Number(a.dur) || 0,
      tf: Number.isFinite(TF[id]) ? TF[id] : 0,
      es: Number.isFinite(ES[id]) ? ES[id] : 0,
      ef: Number.isFinite(EF[id]) ? EF[id] : (Number(a.dur) || 0),
      critical: crit,
      driving,
      relType: (rel && rel.type) || 'FS',
      lag: Number(rel && rel.lag) || 0,
    };
  };

  const preds = [];
  for (const p of selected.preds || []) {
    const pid = typeof p === 'string' ? p : p && p.id;
    const node = toNode(pid, typeof p === 'object' ? p : { type: 'FS', lag: 0 });
    if (node) preds.push(node);
  }

  const succs = [];
  for (const s of succMap.get(selected.id) || []) {
    const node = toNode(s.id, s);
    if (node) succs.push(node);
  }

  const pred2Ids = new Set();
  const pred2 = [];
  for (const p of preds) {
    const pa = byId.get(p.id);
    for (const gp of (pa && pa.preds) || []) {
      const gpid = typeof gp === 'string' ? gp : gp && gp.id;
      if (gpid && gpid !== selected.id && !pred2Ids.has(gpid) && !preds.some((x) => x.id === gpid)) {
        pred2Ids.add(gpid);
        const node = toNode(gpid, typeof gp === 'object' ? gp : { type: 'FS', lag: 0 });
        if (node) pred2.push(node);
      }
    }
  }

  const succ2Ids = new Set();
  const succ2 = [];
  for (const s of succs) {
    for (const gs of succMap.get(s.id) || []) {
      if (gs.id !== selected.id && !succ2Ids.has(gs.id) && !succs.some((x) => x.id === gs.id)) {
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

export function buildUsageProfile(project, dd, resourceId, opts = {}) {
  const bucketDays = Math.max(1, Number(opts.bucketDays) || 5);
  const resources = (project && project.resources) || [];
  const res = resources.find((r) => r.id === resourceId) || resources[0] || null;
  const rid = res ? res.id : null;
  const capPerDay = res ? Math.max(1, Number(res.cap || res.limit || res.maxUnits || 8)) : 8;
  const capPerBucket = capPerDay * bucketDays;
  const acts = (project && project.activities) || [];
  const S = (dd && dd.S) || {};
  const F = (dd && dd.F) || {};

  let maxDay = Math.max(bucketDays * 6, Number(dd && dd.makespan) || 0);
  for (const a of acts) {
    const end = Number.isFinite(F[a.id]) ? F[a.id] : ((Number(S[a.id]) || 0) + (Number(a.dur) || 0));
    if (end > maxDay) maxDay = end;
  }
  const numBuckets = Math.max(4, Math.min(24, Math.ceil(maxDay / bucketDays)));
  const buckets = [];
  for (let b = 0; b < numBuckets; b++) {
    buckets.push({ index: b, label: 'W' + (b + 1), startDay: b * bucketDays, endDay: (b + 1) * bucketDays, units: 0, cap: capPerBucket, overload: 0, cumUnits: 0 });
  }

  for (const a of acts) {
    const req = a.req || {};
    const perDay = rid ? (Number(req[rid]) || 0) : Object.values(req).reduce((acc, v) => acc + (Number(v) || 0), 0);
    if (perDay <= 0) continue;
    const s = Math.max(0, Number(S[a.id]) || 0);
    const dur = Math.max(1, Number(a.dur) || 0);
    const e = Number.isFinite(F[a.id]) ? Math.max(s + 1, F[a.id]) : s + dur;
    for (const b of buckets) {
      const ov = Math.max(0, Math.min(e, b.endDay) - Math.max(s, b.startDay));
      if (ov > 0) b.units += ov * perDay;
    }
  }

  let cum = 0;
  let peak = 0;
  let overloadCount = 0;
  for (const b of buckets) {
    b.units = Math.round(b.units * 10) / 10;
    b.overload = Math.max(0, Math.round((b.units - b.cap) * 10) / 10);
    if (b.overload > 0) overloadCount += 1;
    if (b.units > peak) peak = b.units;
    cum = Math.round((cum + b.units) * 10) / 10;
    b.cumUnits = cum;
  }

  return {
    resourceId: rid,
    resourceName: res ? (res.name || res.id) : 'All Resources',
    cap: capPerBucket,
    peak,
    overloadCount,
    totalUnits: cum,
    buckets,
  };
}

export function buildUsageSpreadsheet(project, dd, opts = {}) {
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
  const columns = Array.from({ length: numBuckets }, (_, b) => ({
    index: b,
    label: 'W' + (b + 1),
    startDay: b * bucketDays,
    endDay: (b + 1) * bucketDays,
    isFuture: (b + 1) * bucketDays > dataDate,
  }));

  const rows = [];
  if (mode === 'activities') {
    for (const a of acts.slice(0, 40)) {
      const s = Math.max(0, Number(S[a.id]) || 0);
      const dur = Math.max(0, Number(a.dur) || 0);
      const e = Number.isFinite(F[a.id]) ? F[a.id] : s + dur;
      const perDay = Object.values(a.req || {}).reduce((acc, v) => acc + (Number(v) || 0), 0) || 8;
      const pct = Math.max(0, Math.min(100, Number(a.pct) || 0)) / 100;
      const key = 'act:' + a.id;
      const mRow = manual[key] || {};
      const cells = [];
      let total = 0;
      let cum = 0;
      for (const col of columns) {
        const ov = Math.max(0, Math.min(e, col.endDay) - Math.max(s, col.startDay));
        const baseBudget = Math.round(ov * perDay * 10) / 10;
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
      const cells = columns.map((col) => {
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

  const totals = columns.map((col) => {
    const sum = rows.reduce((acc, r) => acc + (Number(r.cells[col.index] && r.cells[col.index].value) || 0), 0);
    return Math.round(sum * 10) / 10;
  });

  return { mode, metric, columns, rows, totals };
}

export function applyManualPeriodUnit(project, rowKey, bucketIdx, value) {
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
