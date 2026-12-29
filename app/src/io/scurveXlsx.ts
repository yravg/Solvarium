import { writeXlsx } from '../analysis/forensics/xlsx.ts';
import { wasmScurveBuildSeries } from '../engine/ioWasmBridge.ts';

const DAY_MS = 86400000;
const isoDay = (day0Ms: any, d: any) => new Date(day0Ms + Math.round(d) * DAY_MS).toISOString().slice(0, 10);
const r2 = (n: any) => Math.round((Number(n) || 0) * 100) / 100;

function taskUnitsAndCost(project: any, a: any) {
  const resMap = new Map((project.resources || []).map((r: any) => [r.id, r]));
  let units = 0, cost = 0;
  for (const [rid, u] of Object.entries(a.req || {})) {
    const qty = (Number(u) || 0) * Math.max(0, Number(a.dur) || 0) * 8;
    const rate = Number((resMap.get(rid) || {} as any).rate) || 0;
    units += qty;
    cost += qty * rate;
  }
  if (!units && a.dur > 0) units = a.dur * 8;
  return { units, cost: cost || units };
}

function taskPctComplete(a: any) {
  if (a.status === 'Complete') return 1;
  if (a.status === 'Active') {
    if (a.phys != null && Number.isFinite(+a.phys)) return Math.max(0, Math.min(1, +a.phys / 100));
    const dur = Math.max(1, Number(a.dur) || 1);
    const rem = Math.max(0, Number(a.remain ?? dur));
    return Math.max(0, Math.min(1, (dur - rem) / dur));
  }
  return 0;
}

export function buildSCurveSeries(project: any, cpm: any, opts: any = {}) {
  const w = wasmScurveBuildSeries<any>(project, cpm, opts);
  if (w && Array.isArray(w.rows) && w.totals) return w;
  const acts = (project && project.activities) || [];
  const stepDays = opts.unit === 'month' ? 30 : 7;
  const day0Ms = opts.day0Ms || Date.UTC(2024, 6, 15);
  const dd = (project && project.dataDate) | 0;
  const S = (cpm && (cpm.ES || cpm.S)) || {};
  const F = (cpm && (cpm.EF || cpm.F)) || {};
  let maxDay = Math.max(stepDays, Math.ceil((cpm && cpm.makespan) || 0));
  for (const a of acts) {
    const f = F[a.id] ?? ((S[a.id] || 0) + (a.dur || 0));
    if (f > maxDay) maxDay = Math.ceil(f);
  }
  const periods = [];
  for (let t = 0; t < maxDay; t += stepDays) {
    const end = Math.min(maxDay, t + stepDays);
    periods.push({
      index: periods.length + 1,
      fromDay: t,
      toDay: end,
      label: isoDay(day0Ms, t) + ' .. ' + isoDay(day0Ms, Math.max(t, end - 1)),
      pvUnits: 0, evUnits: 0, acUnits: 0,
      pvCost: 0, evCost: 0, acCost: 0,
    });
  }
  let totalPvUnits = 0, totalEvUnits = 0, totalAcUnits = 0;
  let totalPvCost = 0, totalEvCost = 0, totalAcCost = 0;
  const wbsTotals = new Map<any, any>();

  for (const a of acts) {
    if (a.kind === 'LOE') continue;
    const { units, cost } = taskUnitsAndCost(project, a);
    const pct = taskPctComplete(a);
    const s = a.tgtStart ?? S[a.id] ?? 0;
    const f = Math.max(s + 1, a.tgtFinish ?? F[a.id] ?? (s + Math.max(1, a.dur || 1)));
    const span = Math.max(1, f - s);
    const evU = units * pct, evC = cost * pct;
    const acU: number = a.actQty ? Object.values(a.actQty as any).reduce((x: number, y: any) => x + (Number(y) || 0), 0) : evU;
    const acC = units > 0 ? cost * (acU / units) : evC;

    totalPvUnits += units; totalEvUnits += evU; totalAcUnits += acU;
    totalPvCost += cost; totalEvCost += evC; totalAcCost += acC;

    const wbs = a.wbs || 'Root';
    const w = wbsTotals.get(wbs) || { wbs, pvUnits: 0, evUnits: 0, acUnits: 0, pvCost: 0, evCost: 0, acCost: 0 };
    w.pvUnits += units; w.evUnits += evU; w.acUnits += acU;
    w.pvCost += cost; w.evCost += evC; w.acCost += acC;
    wbsTotals.set(wbs, w);

    const as = a.actStart ?? S[a.id] ?? s;
    const af = a.status === 'Complete' ? Math.max(as + 1, a.actFinish ?? (as + 1)) : Math.max(as + 1, Math.min(f, Math.max(dd, as + 1)));
    const aSpan = Math.max(1, af - as);

    for (const p of periods) {
      const pvOv = Math.max(0, Math.min(f, p.toDay) - Math.max(s, p.fromDay));
      if (pvOv > 0) {
        p.pvUnits += units * (pvOv / span);
        p.pvCost += cost * (pvOv / span);
      }
      if (pct > 0) {
        const evOv = Math.max(0, Math.min(af, p.toDay) - Math.max(as, p.fromDay));
        if (evOv > 0) {
          p.evUnits += evU * (evOv / aSpan);
          p.evCost += evC * (evOv / aSpan);
          p.acUnits += acU * (evOv / aSpan);
          p.acCost += acC * (evOv / aSpan);
        }
      }
    }
  }

  let cumPvU = 0, cumEvU = 0, cumAcU = 0, cumPvC = 0, cumEvC = 0, cumAcC = 0;
  const rows = periods.map(p => {
    cumPvU += p.pvUnits; cumEvU += p.evUnits; cumAcU += p.acUnits;
    cumPvC += p.pvCost; cumEvC += p.evCost; cumAcC += p.acCost;
    const pctPv = totalPvUnits > 0 ? (cumPvU / totalPvUnits) * 100 : 0;
    const pctEv = totalPvUnits > 0 ? (cumEvU / totalPvUnits) * 100 : 0;
    const spi = cumPvU > 0 ? cumEvU / cumPvU : 1;
    const cpi = cumAcU > 0 ? cumEvU / cumAcU : 1;
    return {
      period: p.label,
      pvUnits: r2(p.pvUnits), cumPvUnits: r2(cumPvU),
      evUnits: r2(p.evUnits), cumEvUnits: r2(cumEvU),
      acUnits: r2(p.acUnits), cumAcUnits: r2(cumAcU),
      pvCost: r2(p.pvCost), cumPvCost: r2(cumPvC),
      evCost: r2(p.evCost), cumEvCost: r2(cumEvC),
      acCost: r2(p.acCost), cumAcCost: r2(cumAcC),
      pctPlanned: r2(pctPv), pctEarned: r2(pctEv),
      spi: r2(spi), cpi: r2(cpi),
    };
  });

  return {
    rows,
    totals: {
      pvUnits: r2(totalPvUnits), evUnits: r2(totalEvUnits), acUnits: r2(totalAcUnits),
      pvCost: r2(totalPvCost), evCost: r2(totalEvCost), acCost: r2(totalAcCost),
    },
    wbs: [...wbsTotals.values()].map(w => ({
      wbs: w.wbs,
      pvUnits: r2(w.pvUnits), evUnits: r2(w.evUnits), acUnits: r2(w.acUnits),
      pvCost: r2(w.pvCost), evCost: r2(w.evCost), acCost: r2(w.acCost),
      pctEarned: r2(w.pvUnits > 0 ? (w.evUnits / w.pvUnits) * 100 : 0),
    })),
  };
}

export function exportSCurveXlsx(project: any, cpm: any, opts: any = {}) {
  const s = buildSCurveSeries(project, cpm, opts);
  const slug = String((project && project.name) || 'schedule').replace(/[^\w.-]+/g, '_');
  const curveRows = [
    ['Period', 'Planned Units', 'Cum Planned Units', 'Earned Units', 'Cum Earned Units', 'Actual Units', 'Cum Actual Units', 'Planned %', 'Earned %'],
    ...s.rows.map((r: any) => [r.period, r.pvUnits, r.cumPvUnits, r.evUnits, r.cumEvUnits, r.acUnits, r.cumAcUnits, r.pctPlanned, r.pctEarned]),
  ];
  const summaryRows = [
    ['Metric', 'Value'],
    ['Project', (project && project.name) || 'Schedule'],
    ['Total Planned Units', s.totals.pvUnits],
    ['Total Earned Units', s.totals.evUnits],
    ['Total Actual Units', s.totals.acUnits],
    ['Total Planned Cost', s.totals.pvCost],
    ['Total Earned Cost', s.totals.evCost],
    ['Total Actual Cost', s.totals.acCost],
    ['Periods', s.rows.length],
  ];
  const sheets = [{ name: 'S-Curve', rows: curveRows }, { name: 'Summary', rows: summaryRows }];
  return { name: slug + '-scurve.xlsx', bytes: writeXlsx(sheets), sheets, rows: s.rows, totals: s.totals };
}

export function exportEarnedHoursXlsx(project: any, cpm: any, opts: any = {}) {
  const s = buildSCurveSeries(project, cpm, opts);
  const slug = String((project && project.name) || 'schedule').replace(/[^\w.-]+/g, '_');
  const ehRows = [
    ['Period', 'Planned Hours', 'Cum Planned Hours', 'Earned Hours', 'Cum Earned Hours', 'Actual Hours', 'Cum Actual Hours', 'SPI', 'CPI'],
    ...s.rows.map((r: any) => [r.period, r.pvUnits, r.cumPvUnits, r.evUnits, r.cumEvUnits, r.acUnits, r.cumAcUnits, r.spi, r.cpi]),
  ];
  const wbsRows = [
    ['WBS', 'Planned Hours', 'Earned Hours', 'Actual Hours', 'Earned %'],
    ...s.wbs.map((w: any) => [w.wbs, w.pvUnits, w.evUnits, w.acUnits, w.pctEarned]),
  ];
  const sheets = [{ name: 'Earned Hours', rows: ehRows }, { name: 'By WBS', rows: wbsRows }];
  return { name: slug + '-earned-hours.xlsx', bytes: writeXlsx(sheets), sheets, rows: s.rows, wbs: s.wbs };
}
