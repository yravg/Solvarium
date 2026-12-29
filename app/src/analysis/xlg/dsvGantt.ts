// XLG-20..23 the DSV hourly Gantt sheet (board 26): timescale, durations, status codes, summaries, links read from cell formulas, and an
// hourly forward / backward pass. Pure; every moment is an integer minute (analysis/xlg/dsvTime.ts), durations are minutes.
import { MIN_DAY } from './dsvTime.ts';

export type DsvRowKind = 'task' | 'summary' | 'buffer' | 'window' | 'fabrication' | 'shutdown' | 'operator' | 'hold';
export type DsvBarState = 'complete' | 'active' | 'planned';
export type DsvLinkType = 'FS' | 'SS' | 'FF' | 'SF';

export interface DsvRawRow {
  no?: number | string;
  text: string;
  loc?: string;
  level?: number;
  progress: number | null;
  start: number;
  end: number;
  [k: string]: unknown;
}

export interface DsvDecodedRow extends DsvRawRow {
  kind: DsvRowKind;
  pct: number;
  bar: DsvBarState;
  weighted: boolean;
}

export interface DsvFormulaRow {
  no: number | string;
  row: number;
  text: string;
  loc?: string;
  startF?: string;
  endF?: string;
}

export interface DsvFormulaLink {
  from: number | string;
  to: number | string;
  type: DsvLinkType;
  lagMin: number;
  formula: string;
  cell: string;
  source: 'formula' | 'older';
}

export interface DsvHourlyTask {
  id: string | number;
  dur: number;
  start?: number | null;
  snet?: number | null;
  aStart?: number | null;
  aFinish?: number | null;
}

export interface DsvHourlyLink {
  from: string | number;
  to: string | number;
  type?: DsvLinkType | string;
  lagMin?: number;
}

export function parseDuration(text: unknown): number {
  const s = String(text ?? '').trim().toLowerCase().replace(/\s+/g, '');
  let m: RegExpExecArray | null;
  if ((m = /^(\d+(?:\.\d+)?)d$/.exec(s))) return Math.round((+m[1] * MIN_DAY) / 15) * 15;
  if ((m = /^(\d+):([0-5]\d)$/.exec(s))) return +m[1] * 60 + +m[2];
  if ((m = /^(?:(\d+(?:\.\d+)?)h)?(?:(\d+)m(?:in)?)?$/.exec(s)) && (m[1] || m[2])) return Math.round((m[1] ? +m[1] * 60 : 0) + (m[2] ? +m[2] : 0));
  throw new Error(`not a duration: ${text}`);
}
export function fmtDuration(min: number): string {
  const h = Math.floor(min / 60), r = min - h * 60;
  return r ? (h ? `${h}h${r}m` : `${r}m`) : `${h}h`;
}

const startOfReportDay = (t: number, dayStartHour: number): number => {
  const off = dayStartHour * 60;
  return Math.floor((t - off) / MIN_DAY) * MIN_DAY + off;
};
export function openView({ dataDate, dayStartHour = 6, daysBefore = 1 }: { dataDate: number; dayStartHour?: number; daysBefore?: number }): number {
  return startOfReportDay(dataDate, dayStartHour) - daysBefore * MIN_DAY;
}
export function timescale({ start, days = 4, intervalMin = 240, dayStartHour = 6 }: { start: number; days?: number; intervalMin?: number; dayStartHour?: number }) {
  if (!Number.isInteger(intervalMin) || intervalMin <= 0 || MIN_DAY % intervalMin) throw new Error(`interval ${intervalMin} min does not divide a day`);
  const s = startOfReportDay(start, dayStartHour), perDay = MIN_DAY / intervalMin, cols: Array<{ t: number; hour: number; newDay: boolean; weekday: number }> = [];
  for (let i = 0; i < days * perDay; i++) {
    const t = s + i * intervalMin, dayIdx = Math.floor((t - dayStartHour * 60) / MIN_DAY);
    cols.push({ t, hour: Math.floor((((t % MIN_DAY) + MIN_DAY) % MIN_DAY) / 60), newDay: i % perDay === 0, weekday: (((dayIdx + 4) % 7) + 7) % 7 });
  }
  return { start: s, intervalMin, perDay, cols };
}
export function scrollView(start: number, days: number, intervalMin = 240): { start: number; cols: number } {
  return { start: start + days * MIN_DAY, cols: (days * MIN_DAY) / intervalMin };
}
export function dataDateCheck({ start, scrollDays, dataDate }: { start: number; scrollDays: number; dataDate: number }) {
  const expected = start + scrollDays * MIN_DAY, diffMin = dataDate - expected;
  return { expected, diffMin, ok: Math.abs(diffMin) <= MIN_DAY };
}
export function printSetup({ sheet, headerRows, taskCols }: { sheet: string; headerRows: [number, number]; taskCols: [string, string] }) {
  const q = "'" + String(sheet).replace(/'/g, "''") + "'";
  return { paperSize: 8, paper: 'A3', orientation: 'landscape', titles: `${q}!$${taskCols[0]}:$${taskCols[1]},${q}!$${headerRows[0]}:$${headerRows[1]}` };
}

export const STATUS_CODES: Array<[number, 'fabrication' | 'shutdown' | 'operator']> = [[1e-5, 'fabrication'], [2e-5, 'shutdown'], [3e-5, 'operator']];
const codeOf = (p: number | null): 'fabrication' | 'shutdown' | 'operator' | null => {
  if (p == null) return null;
  const hit = STATUS_CODES.find(([v]) => Math.abs(p - v) < 1e-9);
  return hit ? hit[1] : null;
};
const isBuffer = (text: unknown): boolean => /\bfloat\b|\bbuffer\b/i.test(String(text));

export function decodeRows(rows: DsvRawRow[], dataDate: number) {
  const out: DsvDecodedRow[] = rows.map((r, i) => {
    const next = rows[i + 1], code = codeOf(r.progress);
    let kind: DsvRowKind = 'task', pct = r.progress == null ? 0 : Math.max(0, Math.min(1, r.progress));
    if (r.level != null && r.level < 3 && next && next.level != null && next.level > r.level) kind = 'summary';
    else if (isBuffer(r.text)) { kind = 'buffer'; pct = 0; }
    else if (code === 'shutdown' && /window/i.test(r.text)) { kind = 'window'; pct = 0; }
    else if (code) { kind = code; pct = 0; }
    else if (r.progress == null) { kind = 'hold'; pct = r.end > r.start ? Math.max(0, Math.min(1, (dataDate - r.start) / (r.end - r.start))) : 0; }
    return { ...r, kind, pct, bar: 'planned', weighted: true };
  });
  // a summary's % = duration-weighted over the rows below it up to the next row of its level or higher
  out.forEach((r, i) => {
    if (r.kind !== 'summary') return;
    let w = 0, s = 0;
    for (let j = i + 1; j < out.length && (out[j].level ?? 0) > (r.level ?? 0); j++) {
      const c = out[j];
      if (c.kind === 'summary' || c.kind === 'buffer' || c.kind === 'window') continue;
      const dur = Math.max(0, c.end - c.start);
      w += dur; s += dur * c.pct;
    }
    r.pct = w ? s / w : 0;
  });
  const counts: Record<DsvBarState, number> = { complete: 0, active: 0, planned: 0 };
  for (const r of out) {
    r.bar = r.pct >= 1 ? 'complete' : r.pct > 0 ? 'active' : 'planned';
    r.weighted = r.kind !== 'summary' && r.kind !== 'buffer' && r.kind !== 'window';
    counts[r.bar]++;
  }
  return {
    rows: out, counts, coded: out.filter((r) => Boolean(codeOf(r.progress))).length,
    windows: out.filter((r) => r.kind === 'window').map((r) => ({ no: r.no, text: r.text, start: r.start, end: r.end, snet: r.start, fnlt: r.end })),
  };
}

export function summaryPct(rows: DsvRawRow[], dataDate: number) {
  const typed = rows.filter((r): r is DsvRawRow & { progress: number } => r.progress != null && Number.isFinite(r.progress));
  const average = typed.length ? (typed.reduce((s, r) => s + r.progress, 0) / typed.length) * 100 : 0;
  const dec = decodeRows(rows.map((r) => ({ ...r, level: 3 })), dataDate).rows.filter((r) => r.weighted);
  const w = dec.reduce((s, r) => s + Math.max(0, r.end - r.start), 0);
  return { average, weighted: w ? (dec.reduce((s, r) => s + Math.max(0, r.end - r.start) * r.pct, 0) / w) * 100 : 0, minutes: w };
}

const PLATFORM_COLORS: Record<string, string> = { 'PB-01': '#5B8DB8', 'PB-02': '#7A9E5A', 'PB-03': '#B07AA1', 'PB-04': '#D98B3A', 'PB-05': '#4E9A94', 'PB-06': '#A3763D' };
export const locationColor = (loc: unknown): string => PLATFORM_COLORS[(/PB-0\d/.exec(String(loc)) || [''])[0]] || '#8A8F98';
export const WBS_COLORS = ['#14332C', '#2C5247', '#4A6E62'];
export const wbsColor = (level?: number): string => WBS_COLORS[Math.max(1, Math.min(3, level || 3)) - 1];

// ---- formulas -> links
function lagOf(s: string): number | null {
  let m: RegExpExecArray | null;
  if ((m = /^(\d+(?:\.\d+)?)\/24$/.exec(s))) return Math.round(+m[1] * 60);
  if ((m = /^(\d+(?:\.\d+)?)\/1440$/.exec(s))) return Math.round(+m[1]);
  if ((m = /^time\((\d+),(\d+),(\d+)\)$/i.exec(s))) return +m[1] * 60 + +m[2];
  if ((m = /^(\d+(?:\.\d+)?)$/.exec(s))) return Math.round(+m[1] * MIN_DAY);
  return null;
}
// split on top-level commas / signs
function splitTop(s: string, seps: string): Array<[string, string]> {
  const parts: Array<[string, string]> = [];
  let depth = 0, cur = '', sign = '+';
  for (const ch of s) {
    if (ch === '(') depth++;
    if (ch === ')') depth--;
    if (depth === 0 && seps.includes(ch) && cur) { parts.push([sign, cur]); cur = ''; sign = ch; continue; }
    cur += ch;
  }
  if (cur) parts.push([sign, cur]);
  return parts;
}
// -> { summary: true } | { refs: [{ col, row, lagMin }] }
export function parseFormula(f: string): { summary: boolean; refs: Array<{ col: string; row: number; lagMin: number }> } {
  const s = String(f).replace(/^=/, '').replace(/\s+/g, '');
  if (/:/.test(s) || /^(min|average|sum)\(/i.test(s)) return { summary: true, refs: [] };
  const refs: Array<{ col: string; row: number; lagMin: number }> = [];
  const walk = (expr: string, outerLag: number): void => {
    const terms = splitTop(expr, '+-');
    let lag = 0;
    const heads: string[] = [];
    for (const [sign, t] of terms) {
      const l = lagOf(t);
      if (l != null && heads.length) { lag += sign === '-' ? -l : l; continue; }
      heads.push(t);
    }
    for (const h of heads) {
      const mx = /^max\((.*)\)$/i.exec(h);
      if (mx) { for (const [, a] of splitTop(mx[1], ',')) walk(a, outerLag + lag); continue; }
      const r = /^\$?([A-Z]{1,3})\$?(\d+)$/.exec(h);
      if (r) refs.push({ col: r[1], row: +r[2], lagMin: outerLag + lag });
    }
  };
  walk(s, 0);
  return { summary: false, refs };
}

const norm = (t: unknown): string => String(t ?? '').toLowerCase().replace(/\s+/g, ' ').trim();

interface SheetLinkEntry {
  from: DsvFormulaRow;
  type: DsvLinkType;
  lagMin: number;
  formula: string;
  cell: string;
  source: 'formula' | 'older';
}

function linksOfSheet(rows: DsvFormulaRow[], startCol: string, endCol: string, source: 'formula' | 'older') {
  const byRow = new Map(rows.map((r) => [r.row, r]));
  const per = new Map<number, { has: boolean; links: SheetLinkEntry[] }>();
  for (const r of rows) {
    const out: SheetLinkEntry[] = [];
    let has = false;
    for (const [f, cellCol, isStart] of [[r.startF, startCol, true], [r.endF, endCol, false]] as Array<[string | undefined, string, boolean]>) {
      if (!f) continue;
      if (isStart) has = true;
      const p = parseFormula(f);
      for (const ref of p.refs) {
        const from = byRow.get(ref.row);
        if (!from || from.row === r.row || (ref.col !== startCol && ref.col !== endCol)) continue;
        const toEnd = ref.col === endCol;
        const type: DsvLinkType = isStart ? (toEnd ? 'FS' : 'SS') : (toEnd ? 'FF' : 'SF');
        out.push({ from, type, lagMin: ref.lagMin, formula: f, cell: cellCol + r.row, source });
      }
    }
    per.set(r.row, { has, links: out });
  }
  return per;
}

export function formulaLinks({ rows, startCol = 'N', endCol = 'O', older = null }: { rows: DsvFormulaRow[]; startCol?: string; endCol?: string; older?: { rows: DsvFormulaRow[]; startCol?: string; endCol?: string } | null }) {
  const cur = linksOfSheet(rows, startCol, endCol, 'formula');
  const old = older ? linksOfSheet(older.rows, older.startCol || startCol, older.endCol || endCol, 'older') : null;
  const curByText = new Map<string, DsvFormulaRow>();
  for (const r of rows) { const k = norm(r.text) + '|' + norm(r.loc); if (!curByText.has(k)) curByText.set(k, r); }
  const oldByText = new Map<string, DsvFormulaRow>();
  if (older) for (const r of older.rows) { const k = norm(r.text) + '|' + norm(r.loc); if (!oldByText.has(k)) oldByText.set(k, r); }
  const links: DsvFormulaLink[] = [], tasks: Array<{ no: number | string; source: 'formula' | 'older' | 'open' }> = [];
  for (const r of rows) {
    const c = cur.get(r.row)!;
    if (c.has) {
      tasks.push({ no: r.no, source: 'formula' });
      for (const l of c.links) links.push({ from: l.from.no, to: r.no, type: l.type, lagMin: l.lagMin, formula: l.formula, cell: l.cell, source: 'formula' });
      continue;
    }
    const k = norm(r.text) + '|' + norm(r.loc), o = old && oldByText.get(k), ol = o && old ? old.get(o.row)!.links : [];
    const mapped = ol.map((l) => ({ l, to: curByText.get(norm(l.from.text) + '|' + norm(l.from.loc)) })).filter((x): x is { l: SheetLinkEntry; to: DsvFormulaRow } => Boolean(x.to && x.to.no !== r.no));
    if (mapped.length) {
      tasks.push({ no: r.no, source: 'older' });
      for (const { l, to } of mapped) links.push({ from: to.no, to: r.no, type: l.type, lagMin: l.lagMin, formula: l.formula, cell: l.cell, source: 'older' });
    } else tasks.push({ no: r.no, source: 'open' });
  }
  const counts = { formula: 0, older: 0, open: 0, links: links.length, FS: 0, SS: 0, FF: 0, SF: 0 };
  for (const t of tasks) counts[t.source]++;
  for (const l of links) counts[l.type]++;
  return { links, tasks, counts };
}

export function placeHours({ tasks, links }: { tasks: DsvHourlyTask[]; links: DsvHourlyLink[] }): Array<{ id: string | number; start: number; finish: number; float: number }> {
  const idx = new Map(tasks.map((t, i) => [t.id, i]));
  const preds: Array<Array<{ i: number; l: DsvHourlyLink }>> = tasks.map(() => []), succs: Array<Array<{ i: number; l: DsvHourlyLink }>> = tasks.map(() => []), indeg = tasks.map(() => 0);
  for (const l of links) {
    const a = idx.get(l.from), b = idx.get(l.to);
    if (a == null || b == null) throw new Error(`link ${l.from} -> ${l.to}: unknown task`);
    preds[b].push({ i: a, l }); succs[a].push({ i: b, l }); indeg[b]++;
  }
  const order: number[] = [], q: number[] = [];
  indeg.forEach((d, i) => { if (!d) q.push(i); });
  while (q.length) { const i = q.shift()!; order.push(i); for (const s of succs[i]) if (!--indeg[s.i]) q.push(s.i); }
  if (order.length !== tasks.length) throw new Error('the links form a cycle');
  const es: number[] = [], ef: number[] = [];
  for (const i of order) {
    const t = tasks[i], dur = t.dur;
    if (t.aStart != null) { es[i] = t.aStart; ef[i] = t.aFinish != null ? t.aFinish : t.aStart + dur; continue; }
    let s = t.snet != null ? t.snet : -Infinity;
    for (const { i: p, l } of preds[i]) {
      const lag = l.lagMin || 0;
      s = Math.max(s, l.type === 'SS' ? es[p] + lag : l.type === 'FF' ? ef[p] + lag - dur : l.type === 'SF' ? es[p] + lag - dur : ef[p] + lag);
    }
    if (s === -Infinity) {
      if (t.start == null) throw new Error(`task ${t.id} has no link and no start`);
      s = t.start;
    }
    es[i] = s; ef[i] = s + dur;
  }
  const end = Math.max(...ef), lf = tasks.map(() => end), ls: number[] = [];
  for (const i of [...order].reverse()) {
    const t = tasks[i], dur = t.aStart != null ? ef[i] - es[i] : t.dur;
    let f = end;
    for (const { i: s, l } of succs[i]) {
      const lag = l.lagMin || 0;
      f = Math.min(f, l.type === 'SS' ? ls[s] - lag + dur : l.type === 'FF' ? lf[s] - lag : l.type === 'SF' ? lf[s] - lag + dur : ls[s] - lag);
    }
    lf[i] = f; ls[i] = f - dur;
  }
  return tasks.map((t, i) => ({ id: t.id, start: es[i], finish: ef[i], float: ls[i] - es[i] }));
}
