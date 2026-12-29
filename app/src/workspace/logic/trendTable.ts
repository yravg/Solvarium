// F62 Trend and variance tables over the saved versions: one trend point per version and object, the variance table (trenddif), the finish trend,
// the series per version (SPI, CPI, SPI(t) in both labelled definitions, BEI, CPLI), the probability trend from stored Monte Carlo runs, the
// stored-trend signature that tells when a baseline or contract-date change makes it stale, and the report templates with their scripted call.
// Pure over revisions ({ label, cutoff, project, startDate }, oldest first). Dates and working-day differences are the forensic ones (analysis/forensics/rev.ts);
// the series reuse the existing trend and monthly metrics (forensics/trend.js trendSeries, forensics/monthly.js periodMetrics) and the F46 earned value.
import { prepChain, finishActivity, finishIso, startIso, milestoneIds, wdDiff, isLOE, SPIT_TREND, SPIT_PMR } from '../../analysis/forensics/rev.ts';
import { trendSeries } from '../../analysis/forensics/trend.ts';
import { periodMetrics } from '../../analysis/forensics/monthly.ts';
import { evaCompute } from './eva.js';
import { reportFromRows } from './reportFormats.ts';

export { SPIT_TREND, SPIT_PMR };
export interface TrendObject {
  code: string;
  actId: string;
  directive: 'Finish' | 'Start' | string;
  title: string;
}

export interface TrendPoint {
  i: number;
  version: string;
  objCode: string;
  spentObjType: string;
  spentObjCode: string;
  structCode: string;
  directive: string;
  date: string;
  probTerm: string | null;
  method: string;
}

export interface TrendGroup {
  object: TrendObject;
  points: TrendPoint[];
}

export const MAX_OBJECTS = 8;
const ISO = /^\d{4}-\d{2}-\d{2}$/;
export const validIso = (s?: string | null): boolean => ISO.test(s || '') && !isNaN(Date.parse(s + 'T00:00:00Z'));

// ---------------------------------------------------------------- revisions and objects
export function revisions(versions: any[]): any { return prepChain(versions.map(v => ({ label: v.label, cutoff: v.cutoff, project: v.project, startDate: v.startDate, cid: v.id }))); }
// the objects a trend follows: the project finish, then the finish milestones of the newest revision (activity id = ObjCode)
export function trendObjects(revs: any[], { ids = null }: { ids?: string[] | null } = {}): TrendObject[] {
  const last = revs[revs.length - 1]; if (!last) return [];
  const fin = finishActivity(last);
  const base: TrendObject[] = [{ code: fin, actId: fin, directive: 'Finish', title: 'Project finish' }];
  const ms: TrendObject[] = milestoneIds(last).filter((id: string) => id !== fin && last.byId.get(id).preds && last.byId.get(id).preds.length).slice(0, MAX_OBJECTS - 1).map((id: string) => ({ code: id, actId: id, directive: 'Finish', title: last.byId.get(id).name || id }));
  const all = [...base, ...ms];
  return ids ? all.filter(o => ids.includes(o.code)) : all;
}

// ---------------------------------------------------------------- the trend table
// risk: { [revision label]: { p80: iso, iterations } } stored Monte Carlo ProbTerm per version (optional)
export function trendTable(revs: any[], objects: TrendObject[], { risk = {} }: { risk?: Record<string, any> } = {}): TrendGroup[] {
  const out: TrendGroup[] = [];
  for (const o of objects) {
    const points: TrendPoint[] = [];
    revs.forEach((r, i) => {
      const a = r.byId.get(o.actId); if (!a) return;
      const date = o.directive === 'Start' ? startIso(r, o.actId) : finishIso(r, o.actId), pr = risk[r.label] || null;
      points.push({ i, version: r.label, objCode: o.code, spentObjType: 'Activity', spentObjCode: o.actId, structCode: String(a.wbs || '').replace(/\s+\/\s+/g, '.') || '-', directive: o.directive, date,
        probTerm: pr && pr.p80 ? pr.p80 : null, method: pr && pr.p80 ? 'MC P80 · ' + (pr.iterations || 0).toLocaleString('en-GB') + ' it' : 'CPM' });
    });
    out.push({ object: o, points });
  }
  return out;
}
// trenddif: the variance of every point against the previous version, the baseline version and a contract date, in working days of the activity's calendar
export function varianceTable(revs: any[], group: TrendGroup, { baseIdx = 0, contractIso = null }: { baseIdx?: number; contractIso?: string | null } = {}): any[] {
  const { points, object } = group, byI = new Map(points.map(p => [p.i, p]));
  const base = byI.get(baseIdx) || points[0];
  return points.map((p, k) => {
    const r = revs[p.i], cal = (r.byId.get(object.actId) || {}).cal, prev = k > 0 ? points[k - 1] : null;
    return { ...p, dPrev: prev ? wdDiff(r, prev.date, p.date, cal) : 0, dBase: base ? wdDiff(r, base.date, p.date, cal) : null, dContract: contractIso ? wdDiff(r, contractIso, p.date, cal) : null };
  });
}

// ---------------------------------------------------------------- series per version
// SPI and CPI from the earned value against the baseline revision, SPI(t) in its two definitions, BEI and CPLI from the forensic trend
export function seriesTable(revs: any[], { baseIdx = 0, contractIso = null, param = { kind: 'cost' } }: { baseIdx?: number; contractIso?: string | null; param?: any } = {}): any[] {
  const T: any = revs.length ? trendSeries(revs, contractIso || undefined) : null;
  return revs.map((r, i) => {
    const e: any = evaCompute({ project: r.project, baseline: revs[baseIdx].project, startDate: r.startDate, param });
    let pmr: any = null; try { pmr = i > 0 ? ((periodMetrics(r, revs[i - 1]).metrics.find((m: any) => m.key === 'spit') || {}) as any).v : null; } catch { pmr = null; }
    const tp = T && T.points[i];
    return { i, label: r.label, cutoff: r.cutoff, spi: e.ok ? e.project.spi : null, cpi: e.ok ? e.project.cpi : null, spitTrend: tp ? tp.spit : null, spitPmr: pmr == null ? null : pmr, bei: tp ? tp.bei : null, cpli: tp ? tp.cpli : null };
  });
}
export const SERIES_DEFS = [
  { key: 'spi', label: 'SPI', def: 'BCWP / BCWS' }, { key: 'cpi', label: 'CPI', def: 'BCWP / ACWP' },
  { key: 'spitTrend', label: 'SPI(t) · Trend', def: SPIT_TREND }, { key: 'spitPmr', label: 'SPI(t) · Monthly PMR', def: SPIT_PMR },
  { key: 'bei', label: 'BEI', def: 'done / baseline finish <= data date' }, { key: 'cpli', label: 'CPLI', def: '(critical path + finish float) / critical path' },
];

// ---------------------------------------------------------------- probability trend from stored Monte Carlo results
// rows: [{ label, record }] where record = a 'risk-result' row ({ confidence: { rows: [{ id, p: {80}, probTarget }], iterations } }); dayToIso turns an engine day into a date
export function probTrend(rows: any[], actId: string, dayToIso: (d: number, startDate?: any) => any): Record<string, { p80: string; iterations: number; probTarget: number | null }> {
  const out: Record<string, { p80: string; iterations: number; probTarget: number | null }> = {};
  for (const { label, record, startDate } of rows) {
    const c = record && record.confidence; if (!c) continue;
    const r = c.rows.find((x: any) => x.id === actId) || c.rows[0]; if (!r || r.p[80] == null) continue;
    out[label] = { p80: dayToIso(r.p[80], startDate), iterations: c.iterations, probTarget: r.probTarget == null ? null : r.probTarget };
  }
  return out;
}

// ---------------------------------------------------------------- the stored trend and when it is stale
export const trendSig = ({ baseline = null, contractIso = null, labels = [] }: { baseline?: any; contractIso?: string | null; labels?: string[] }): string => JSON.stringify([baseline ? [baseline.code || '', String(baseline.version || '')] : null, contractIso || null, labels]);
export const isStale = (stored: any, now: { baseline?: any; contractIso?: string | null; labels?: string[] }): boolean => !stored || stored.sig !== trendSig(now);
export function buildStored(revs: any[], { baselineRef, baseIdx, contractIso, risk }: { baselineRef?: any; baseIdx?: number; contractIso?: string | null; risk?: Record<string, any> }): any {
  const objects = trendObjects(revs), table = trendTable(revs, objects, { risk });
  const variance = table.map(g => ({ object: g.object, rows: varianceTable(revs, g, { baseIdx, contractIso }) }));
  return { v: 1, at: Date.now(), sig: trendSig({ baseline: baselineRef, contractIso, labels: revs.map(r => r.label) }), baseIdx, contractIso, objects, trendRows: table.reduce((n, g) => n + g.points.length, 0), varianceRows: variance.reduce((n, g) => n + g.rows.length, 0),
    table: table.map(g => ({ object: g.object, points: g.points })), variance };
}

// ---------------------------------------------------------------- report templates and the scripted call
export const TEMPLATES = [
  { id: 'variance-trend', name: 'Variance trend · monthly', outputs: ['DOCX', 'PDF', 'MD', 'CSV', 'XLSX'] },
  { id: 'finish-trend', name: 'Finish trend by milestone', outputs: ['DOCX', 'PDF', 'MD', 'CSV', 'XLSX'] },
  { id: 'eva-series', name: 'EVA series SPI / CPI / SPI(t)', outputs: ['DOCX', 'PDF', 'MD', 'CSV', 'XLSX'] },
  { id: 'sp-trend', name: 'Success probability trend (ProbTerm by version)', outputs: ['DOCX', 'PDF', 'MD', 'CSV', 'XLSX'] },
];
const wd = (n: number | null | undefined): string => (n == null ? '—' : (n > 0 ? '+' : n < 0 ? '−' : '') + Math.abs(n) + ' wd');
const f3 = (v: number | null | undefined): string => (v == null ? '—' : v.toFixed(3));
export const OUTPUT_IDS = ['docx', 'pdf', 'xlsx', 'md', 'csv'];
// rows of a template (arrays of cells, first row = header)
export function reportRows(id: string, stored: any, series: any[]): any[][] {
  if (id === 'eva-series') return [['Version', 'Data date', ...SERIES_DEFS.map(s => s.label)], ...series.map(s => [s.label, s.cutoff, ...SERIES_DEFS.map(d => f3(s[d.key]))])];
  if (id === 'sp-trend') return [['Version', 'Object', 'Date', 'ProbTerm', 'Method'], ...stored.table.flatMap((g: any) => g.points.map((p: any) => [p.version, g.object.code, p.date, p.probTerm || '—', p.method]))];
  if (id === 'finish-trend') return [['Version', ...stored.table.map((g: any) => g.object.code + ' ' + g.object.title)], ...stored.table[0].points.map((p: any, k: number) => [p.version, ...stored.table.map((g: any) => (g.points[k] ? g.points[k].date : ''))])];
  const rows: any[][] = [['Object', 'Version', 'Date', 'Δ previous', 'Δ baseline', 'Δ contract', 'Method']];
  for (const g of stored.variance) for (const r of g.rows) rows.push([g.object.code, r.version, r.date, wd(r.dPrev), wd(r.dBase), wd(r.dContract), r.method]);
  return rows;
}
export const rowsToCsv = (rows: any[][]): string => rows.map(r => r.map(c => { const s = c == null ? '' : String(c); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }).join(',')).join('\n') + '\n';
export const rowsToMd = (rows: any[][], title: string): string => ['# ' + title, '', '| ' + rows[0].join(' | ') + ' |', '|' + rows[0].map(() => '---').join('|') + '|', ...rows.slice(1).map(r => '| ' + r.join(' | ') + ' |')].join('\n') + '\n';
// the scripted call: report.run("variance-trend", { versions: "1..7", format: "docx" }) -> { name, md, csv, rep, format, versions }; `rep` is the report model the writers in reportFormats.js turn into DOCX / PDF / XLSX / MD / CSV
export function runReport(id: string, { revs, stored, series, versions = null, format = 'md' }: { revs: any[]; stored: any; series: any[]; versions?: string | null; format?: string }): any {
  const t = TEMPLATES.find(x => x.id === id); if (!t) throw new Error('Unknown report template ' + id);
  let from = 0, to = revs.length - 1;
  if (versions) { const m = /^(\d+)\s*\.\.\s*(\d+)$/.exec(String(versions)); if (!m || +m[1] < 1 || +m[2] > revs.length || +m[1] > +m[2]) throw new Error('versions must look like "1..' + revs.length + '"'); from = +m[1] - 1; to = +m[2] - 1; }
  const slice = <T>(arr: T[]): T[] => arr.slice(from, to + 1);
  const st = { ...stored, table: stored.table.map((g: any) => ({ ...g, points: g.points.filter((p: any) => p.i >= from && p.i <= to) })), variance: stored.variance.map((g: any) => ({ ...g, rows: g.rows.filter((p: any) => p.i >= from && p.i <= to) })) };
  const rows = reportRows(id, st, slice(series));
  if (!OUTPUT_IDS.includes(format)) throw new Error('format must be one of ' + OUTPUT_IDS.join(', '));
  const count = to - from + 1;
  return { id, name: t.name, rows, md: rowsToMd(rows, t.name), csv: rowsToCsv(rows), format, rep: reportFromRows(t.name, rows, { subtitle: 'Versions ' + (from + 1) + '..' + (to + 1) + ' of ' + revs.length }), versions: count };
}
