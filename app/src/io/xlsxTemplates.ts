// Declarative import templates for Excel task tables (one row per activity), e.g. a P6 "Activity ID / Activity Name /
// Remaining Duration / Start / Finish / Total Float" export. The standard readers in xlsxGantt.js stay first in line and
// are never edited by a template; this registry only handles files they refuse. Built-in templates are frozen; learned
// ones (phase 2) are added beside them and can never replace a built-in id.
import { strFromU8 } from 'fflate';
import { safeUnzip } from './safeZip.ts';
import { toU8, listSheets, parseSharedStrings, isDate1904, parseSheet, sheetCandidates, buildTaskProject, parseTextDate } from './xlsxGantt.js';

export interface ImportTemplate {
  readonly id: string;
  readonly name: string;
  readonly version: number;
  readonly builtin?: boolean;
  readonly columns: Readonly<Record<string, readonly string[]>>;
  readonly required: readonly string[];
  readonly indentWbs?: boolean;
  readonly summaryByIndent?: boolean;
}

export interface SheetCell {
  v: unknown;
}

export type SheetRowMap = Map<number, Map<number, SheetCell>>;

export interface HeaderMatch {
  row: number;
  col: Record<string, number>;
}

export interface HeaderFingerprint {
  row: number;
  headers: string;
}

export interface ApplyTemplateOpts {
  sheet?: string;
  name?: string;
  [key: string]: unknown;
}

const DATE1904_OFFSET = 1462;
export const normHeader = (h: unknown): string => String(h ?? '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

// A template: { id, name, version, builtin, columns: { field: [header regex source, …] }, required: [fields], indentWbs, summaryByIndent }
export const BUILTIN_TEMPLATES: readonly ImportTemplate[] = Object.freeze([Object.freeze({
  id: 'p6-activity-table', name: 'P6 activity table export', version: 1, builtin: true,
  columns: {
    id: ['^activity id$', '^activity code$'],
    name: ['^activity name$', '^activity description$'],
    duration: ['^(remaining|original|at completion) duration$', '^duration$'],
    start: ['^start$', '^(early|planned|baseline) start$'],
    finish: ['^finish$', '^(early|planned|baseline) finish$', '^end$'],
    float: ['^total float$'],
    progress: ['^(activity )?% complete$', '^physical % complete$'],
  },
  required: ['id', 'start', 'finish'], // id + both date columns; name optional (WBS rows have none)
  indentWbs: true,
})]);

// Cell → Excel serial (with time fraction). Numbers pass through; P6 text dates '28-Oct-25 01:00*' / '28-Oct-25 A' parse too.
export function cellSerial(v: unknown, date1904 = false): number | null {
  if (typeof v === 'number') { const s = v + (date1904 ? DATE1904_OFFSET : 0); return s > 20000 ? s : null; }
  if (typeof v !== 'string') return null;
  const t = v.trim().replace(/\s*[*A]+$/, '');
  const m = t.match(/^(\d{1,2})[-/ .]([A-Za-z]{3,9})[-/ .,]*(\d{2}|\d{4})(?:[ T](\d{1,2}):(\d{2}))?$/);
  if (m) {
    const date = parseTextDate(`${m[1]}-${m[2]}-${m[3]}`); if (date == null) return null;
    return date + (m[4] != null ? (+m[4] * 60 + +m[5]) / 1440 : 0);
  }
  const d = parseTextDate(t); return d;
}

const indentOf = (s: unknown): number => (String(s).match(/^\s*/) || [''])[0].length;

function findHeader(rows: SheetRowMap, template: ImportTemplate, maxRow = 60): HeaderMatch | null {
  const res = template.columns;
  const rx: Record<string, RegExp[]> = {};
  for (const [f, list] of Object.entries(res)) rx[f] = list.map(x => new RegExp(x, 'i'));
  for (let r = 1; r <= maxRow; r++) {
    const cells = rows.get(r); if (!cells) continue;
    const col: Record<string, number> = {};
    for (const [c, cell] of cells) {
      if (typeof cell.v !== 'string') continue;
      const h = normHeader(cell.v);
      for (const f of Object.keys(rx)) if (!col[f] && rx[f].some(x => x.test(h))) col[f] = c;
    }
    if (template.required.every(f => col[f])) return { row: r, col };
  }
  return null;
}

/** Fingerprint of the first header-looking row: sorted normalized header texts. Used to match learned templates. */
export function headerFingerprint(rows: SheetRowMap, maxRow = 60): HeaderFingerprint | null {
  for (let r = 1; r <= maxRow; r++) {
    const cells = rows.get(r); if (!cells) continue;
    const strs = [...cells.values()].filter(c => typeof c.v === 'string').map(c => normHeader(c.v)).filter(Boolean);
    if (strs.length >= 3 && strs.length >= cells.size - 1) return { row: r, headers: strs.slice().sort().join('|') };
  }
  return null;
}

/** Try one template on a workbook. Returns { project, meta } or null when the template does not fit. */
export function applyTemplate(template: ImportTemplate, input: Uint8Array | ArrayBuffer, opts: ApplyTemplateOpts = {}): any | null {
  const pkg = safeUnzip(toU8(input));
  const sheets: Array<{ name: string; path: string }> = listSheets(pkg);
  const sst = parseSharedStrings(pkg['xl/sharedStrings.xml'] && strFromU8(pkg['xl/sharedStrings.xml']));
  const date1904 = isDate1904(pkg);
  const cands = (opts.sheet ? sheets.filter(s => s.name === opts.sheet) : sheetCandidates(sheets)).filter((s: { path: string }) => pkg[s.path]);
  for (const sheet of cands) {
    const { rows } = parseSheet(strFromU8(pkg[sheet.path]), sst) as { rows: SheetRowMap };
    const h = findHeader(rows, template); if (!h) continue;
    const { col } = h;
    const data = [...rows.keys()].filter(r => r > h.row).sort((a, b) => a - b).map(r => {
      const cells = rows.get(r)!; const raw = cells.get(col.id)?.v;
      return { row: r, cells, rawId: typeof raw === 'string' ? raw : raw != null ? String(raw) : '' };
    }).filter(x => x.rawId.trim());
    const tasks: Array<{ row: number; id: string; name: string; wbs: string; s: number; e: number; progress: number | null; float: number | null }> = [];
    const stack: Array<{ ind: number; label: string }> = [];
    let dropped = 0;
    data.forEach((x, i) => {
      const ind = indentOf(x.rawId), id = x.rawId.trim(), nameV = col.name ? x.cells.get(col.name)?.v : null;
      const name = typeof nameV === 'string' && nameV.trim() ? nameV.trim() : id;
      while (stack.length && stack[stack.length - 1].ind >= ind) stack.pop();
      const next = data[i + 1];
      const isSummary = template.indentWbs && next && indentOf(next.rawId) > ind;
      if (isSummary) { stack.push({ ind, label: name === id ? id : `${id} ${name}` }); return; }
      let s = cellSerial(x.cells.get(col.start)?.v, date1904), e = cellSerial(x.cells.get(col.finish)?.v, date1904);
      if (s == null && e == null) { dropped++; return; }
      if (s == null) s = e; if (e == null) e = s; // milestone: one date
      const fl = col.float ? x.cells.get(col.float)?.v : null, pg = col.progress ? x.cells.get(col.progress)?.v : null;
      tasks.push({ row: x.row, id, name, wbs: stack.length ? stack[stack.length - 1].label : sheet.name, s: s!, e: Math.max(s!, e!),
        progress: typeof pg === 'number' ? pg : null, float: typeof fl === 'number' ? fl : null });
    });
    if (!tasks.length) continue;
    const out = buildTaskProject(tasks, { sheetName: sheet.name, title: opts.name || sheet.name, hdrRow: h.row, opts,
      extraMeta: { template: { id: template.id, version: template.version }, importSummary: { rows: data.length, tasks: tasks.length, milestones: tasks.filter(t => t.e === t.s).length, skippedNoDates: dropped } } });
    if (dropped) out.meta.warnings.push(`${dropped} rows without dates skipped`);
    return out;
  }
  return null;
}

/** Registry walk: learned templates first (fingerprint match), then built-ins. Returns { project, meta } or null. */
export function importWithTemplates(input: Uint8Array | ArrayBuffer, opts: ApplyTemplateOpts = {}, learned: readonly ImportTemplate[] = []): any | null {
  for (const t of [...learned, ...BUILTIN_TEMPLATES]) {
    const r = applyTemplate(t, input, opts);
    if (r) return r;
  }
  return null;
}
