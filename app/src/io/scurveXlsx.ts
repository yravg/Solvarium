import { writeXlsx } from '../analysis/forensics/xlsx.ts';
import { requireIoWasm, wasmScurveBuildSeries } from '../engine/ioWasmBridge.ts';

export function buildSCurveSeries(project: any, cpm: any, opts: any = {}) {
  return requireIoWasm('buildSCurveSeries', wasmScurveBuildSeries<any>(project, cpm, opts));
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
