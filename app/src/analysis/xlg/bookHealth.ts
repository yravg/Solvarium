// XLG-58..59 the DSV book template reader and workbook health check (board 35). Pure; works on a book model the xlsx reader builds.
import { dayCheck } from './dsvLog.ts';
import { parseSheetName } from './dsvRevisions.ts';
import { mergeVariants } from './dsvRegisters.ts';

type AnyRecord = Record<string, any>;

export interface BookTemplateSheet {
  name: string;
  hidden?: boolean;
  rows: Array<Array<unknown>>;
  shapes?: string[];
  cf?: Array<{ range: string; formula: string }>;
  validations?: Array<{ range: string; list: string }>;
}

export interface BookTemplateModel {
  sheets: BookTemplateSheet[];
  names: Array<{ name: string; ref: string }>;
  links: Array<{ target: string; found?: boolean | null }>;
  pivots: Array<{ sheet: string; name: string; cacheRows: number }>;
  charts: Array<{ sheet: string; title: string }>;
}

export interface BookTemplateRead {
  missing: string[];
  activities?: {
    sheet: string;
    headerRow: number;
    rows: Array<{ row: number; no: unknown; text: string; progress: number; aStart: unknown }>;
    cols: Record<string, number>;
  };
  log?: {
    sheet: string;
    headerRow: number;
    rows: Array<{ row: number; start: number; type: string; desc: string; sealine: string; platform: string; spool: string; note: string; endRef: number }>;
    end: number;
    typeCol: number;
  };
  types?: {
    sheet: string;
    range: string;
    list: string;
    rows: Array<{ type: string; category: string; row: number }>;
  };
  spools?: { sheet: string; rows: unknown[][] };
  punch?: { sheet: string; rows: unknown[][] };
  shutdowns: Array<{ sheet: string; text: string }>;
  dashBlocks: Array<{ sealine: string; row: number }>;
}

export type HealthSeverity = 'error' | 'warning' | 'info';
export type HealthAction = 'fix' | 'open' | 'refresh' | 'archive' | 'none';

export interface BookHealthFinding {
  id: string;
  severity: HealthSeverity;
  title: string;
  where: string;
  count: number | string;
  cells: string[];
  action: HealthAction;
  writes: string;
  detail: AnyRecord | null;
}

export interface BookHealthDecision {
  ignore?: string | null;
  fixed?: boolean;
}

export interface BookFixOp {
  op: 'deleteName' | 'breakLink' | 'validation' | 'set' | 'formula' | 'deleteCf';
  [key: string]: unknown;
}

const col = (c: number): string => { let s = ''; for (let n = c + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s; return s; };
const ref = (r: number, c: number): string => col(c) + (r + 1);
const val = (x: unknown): unknown => (x && typeof x === 'object' ? (x as AnyRecord).v : x);
const fx = (x: unknown): string | null => (x && typeof x === 'object' ? (x as AnyRecord).f || null : null);
const txt = (x: unknown): string => String(val(x) ?? '').trim();
const sheetOf = (book: BookTemplateModel, name: string): BookTemplateSheet | undefined => book.sheets.find((s) => s.name === name);
const findCell = (sh: BookTemplateSheet, test: (t: string) => boolean): { r: number; c: number } | null => {
  for (let r = 0; r < sh.rows.length; r++) for (let c = 0; c < (sh.rows[r] || []).length; c++) if (test(txt(sh.rows[r][c]))) return { r, c };
  return null;
};

export function readTemplate(book: BookTemplateModel, { sheet }: { sheet?: string } = {}): BookTemplateRead {
  const missing: string[] = [];
  const out: BookTemplateRead = { missing, shutdowns: [], dashBlocks: [] };
  const cuts = book.sheets.map((s) => ({ s, p: parseSheetName(s.name) })).filter((x): x is { s: BookTemplateSheet; p: { day: number; mon: number } } => Boolean(x.p && !('bare' in x.p) && !x.s.hidden));
  const cur = sheet != null ? book.sheets.filter((s) => s.name === sheet).map((s) => ({ s }))[0] : cuts.sort((a, b) => b.p.mon - a.p.mon || b.p.day - a.p.day)[0];
  const head = cur ? cur.s.rows.findIndex((row) => (row || []).some((x) => txt(x) === 'Task') && (row || []).some((x) => txt(x) === 'Progress')) : -1;
  if (!cur || head < 0) missing.push('activities: no sheet with a Task + Progress header');
  else {
    const h = cur.s.rows[head].map(txt), ci = (n: string): number => h.indexOf(n);
    const rows: Array<{ row: number; no: unknown; text: string; progress: number; aStart: unknown }> = [];
    for (let r = head + 1; r < cur.s.rows.length && txt(cur.s.rows[r][ci('Task')]); r++) {
      const row = cur.s.rows[r];
      rows.push({ row: r, no: row[ci('No')], text: txt(row[ci('Task')]), progress: +(val(row[ci('Progress')]) as number) || 0, aStart: val(row[ci('Actual start')]) ?? null });
    }
    out.activities = { sheet: cur.s.name, headerRow: head, rows, cols: Object.fromEntries(h.map((n, i): [string, number] => [n, i]).filter(([n]) => n)) };
  }
  const lg = sheetOf(book, 'Logbook');
  const lh = lg ? lg.rows.findIndex((row) => txt((row || [])[0]) === 'Date') : -1;
  const last = lg ? lg.rows.findIndex((row) => (row || []).some((x) => txt(x) === 'Last Row')) : -1;
  if (!lg || lh < 0 || last < 0) missing.push('log: Logbook header or Last Row not found');
  else {
    const h = lg.rows[lh].map(txt), ci = (n: string): number => h.indexOf(n);
    const rows: Array<{ row: number; start: number; type: string; desc: string; sealine: string; platform: string; spool: string; note: string; endRef: number }> = [];
    for (let r = lh + 1; r < last; r++) {
      const row = lg.rows[r], m = /^=B(\d+)$/.exec(fx(row[ci('End')]) || ''), t = m ? +m[1] - 1 : null;
      rows.push({
        row: r, start: val(row[ci('Start')]) as number, type: txt(row[ci('Activity type')]), desc: txt(row[ci('Work description')]), sealine: txt(row[ci('Sealine')]),
        platform: txt(row[ci('Platform')]), spool: txt(row[ci('Spool No.')]), note: txt(row[ci('Note')]), endRef: t == null ? 1 : t > r ? t - r : 0,
      });
    }
    out.log = { sheet: 'Logbook', headerRow: lh, rows, end: val(lg.rows[last][ci('Start')]) as number, typeCol: ci('Activity type') };
  }
  const tAt = book.sheets.map((s) => ({ s, at: findCell(s, (t) => t === 'Category Drop Down List.') })).find((x) => x.at);
  if (!tAt || !tAt.at) missing.push("types: 'Category Drop Down List.' not found");
  else {
    const { s, at } = tAt, types: Array<{ type: string; category: string; row: number }> = [];
    for (let r = at.r + 1; r < s.rows.length && txt((s.rows[r] || [])[at.c]); r++) types.push({ type: txt(s.rows[r][at.c]), category: txt(s.rows[r][at.c + 1]), row: r });
    const abs = (r: number, c: number): string => `$${col(c)}$${r + 1}`;
    out.types = { sheet: s.name, range: `${ref(at.r + 1, at.c)}:${ref(at.r + types.length, at.c + 1)}`, list: `='${s.name}'!${abs(at.r + 1, at.c)}:${abs(at.r + types.length, at.c)}`, rows: types };
  }
  const sp = sheetOf(book, 'Spools'), tot = sp && findCell(sp, (t) => t.startsWith('Total Tie-in Points ='));
  if (!sp || !tot) missing.push("spools: Spools sheet or 'Total Tie-in Points =' not found");
  else out.spools = { sheet: 'Spools', rows: sp.rows.slice(3, tot.r).filter((row) => txt((row || [])[0])).map((row) => row.map(val)) };
  const pl = sheetOf(book, 'Punch List');
  if (!pl) missing.push('punch: Punch List sheet not found');
  else { const rows: unknown[][] = []; for (let r = 1; r < pl.rows.length && txt((pl.rows[r] || [])[0]); r++) rows.push(pl.rows[r].map(val)); out.punch = { sheet: 'Punch List', rows }; }
  out.shutdowns = book.sheets.flatMap((s) => (s.shapes || []).filter((t) => /^Shutdown \(\d{1,2} - \d{1,2} [A-Z][a-z]{2} \d{4}\)/.test(t)).map((text) => ({ sheet: s.name, text })));
  const db = sheetOf(book, 'Dashboard');
  out.dashBlocks = db ? db.rows.map((row, r) => ({ r, t: txt((row || [])[7]) })).filter((x) => /^SL-\d+$/.test(x.t)).map((x) => ({ sealine: x.t, row: x.r })) : [];
  if (!db) missing.push('dashBlocks: Dashboard sheet not found');
  return out;
}

const SEV: Record<HealthSeverity, number> = { error: 0, warning: 1, info: 2 };
const nearestType = (rows: Array<{ platform: string; type: string }>, i: number, types: Set<string>): string | null => {
  for (let k = i - 1; k >= 0; k--) if (rows[k].platform === rows[i].platform && types.has(rows[k].type)) return rows[k].type;
  return null;
};
const brokenCf = (sh: BookTemplateSheet, rule: { range: string; formula: string }): boolean => /#REF/i.test(rule.formula + rule.range)
  || [...String(rule.formula).matchAll(/\$?([A-Z]{1,3})\$?(\d+)/g)].some(([, , r]) => !(sh.rows[+r - 1] || []).some((x) => txt(x)));

export function bookHealth(
  book: BookTemplateModel,
  read: BookTemplateRead,
  { dashStale = null, mentions = [], spools = [] }: { dashStale?: { findings: Array<{ topic: string; cells: Array<{ ref: string }> }> } | null; mentions?: AnyRecord[]; spools?: AnyRecord[] } = {},
): BookHealthFinding[] {
  const F: BookHealthFinding[] = [];
  const add = (f: Omit<BookHealthFinding, 'cells' | 'detail'> & { cells?: string[]; detail?: AnyRecord | null }): void => { F.push({ cells: [], detail: null, ...f }); };
  const bad = book.names.filter((n) => /#REF/i.test(n.ref));
  if (bad.length) add({ id: 'names', severity: 'error', title: 'Broken defined names (#REF)', where: 'Name Manager', count: bad.length, cells: bad.map((n) => n.name), action: 'fix', writes: 'Deletes them; the list stays on Solvarium Report' });
  const dead = book.links.filter((l) => l.found === false), unchecked = book.links.filter((l) => l.found == null);
  if (dead.length) add({ id: 'links', severity: 'error', title: 'Dead external links', where: 'External links', count: dead.length, cells: dead.map((l) => l.target), action: 'fix', writes: 'Breaks the links; cached values stay' });
  else if (unchecked.length) add({ id: 'links', severity: 'warning', title: 'External links (not checked)', where: 'External links', count: unchecked.length, cells: unchecked.map((l) => l.target), action: 'fix', writes: 'Breaks the links; cached values stay' });
  const lg = sheetOf(book, 'Logbook');
  if (lg && read.log) {
    const v = (lg.validations || []).filter((x) => /#REF/i.test(x.list)), na = read.log.rows.filter((r) => /^#N\/A$/i.test(r.type));
    if (v.length || na.length) {
      const types = new Set((read.types?.rows || []).map((t) => t.type)), all = read.log.rows;
      add({
        id: 'dropdown', severity: 'error', title: 'Broken drop-down', where: `Logbook ${v.map((x) => x.range).join(', ')}`, count: `${v.length} + ${na.length}`,
        cells: na.map((r) => ref(r.row, read.log!.typeCol)), action: 'fix', writes: `Re-points the list to Types (${types.size}); ${na.length} cells get the nearest type to confirm`,
        detail: { lists: v, suggest: na.map((r) => ({ ref: ref(r.row, read.log!.typeCol), type: nearestType(all, all.indexOf(r), types) })) },
      });
    }
    const dc = dayCheck(read.log.rows, { end: read.log.end });
    if (dc.flagged.length) add({
      id: 'days', severity: 'warning', title: 'Log days not 24 h', where: 'Logbook, by Date', count: dc.flagged.length, action: 'open', writes: 'A flag column only; each day is fixed in Logbook',
      detail: { days: dc.flagged, gapMin: dc.flagged.reduce((a, d) => a + d.typedMin - 1440, 0) },
    });
    const two = read.log.rows.filter((r) => r.endRef !== 1);
    if (two.length) add({
      id: 'end', severity: 'warning', title: 'End formula not on the next Start', where: 'Logbook C', count: two.length, cells: two.map((r) => ref(r.row, 2)), action: 'fix', writes: 'End computed from the next Start, never stored',
      detail: { rows: two.map((r) => r.row) },
    });
  }
  const mv = mergeVariants(mentions as any, spools as any), variants = [...mv.bySpool.values()].filter((e) => e.spellings.length > 1).reduce((a, e) => a + e.spellings.length, 0);
  if (variants) add({ id: 'variants', severity: 'warning', title: 'Spool name variants', where: 'Logbook, Gantt, Dashboard, Punch List', count: variants, action: 'open', writes: 'Opens Registers > Spools to merge' });
  const logN = read.log ? read.log.rows.length : 0, stale = book.pivots.filter((p) => p.cacheRows !== logN);
  if (stale.length) add({ id: 'pivots', severity: 'warning', title: 'Stale pivot caches', where: `Pivot: ${stale.length} caches hold ${stale.reduce((a, p) => a + p.cacheRows, 0)} of ${logN} rows`, count: stale.length, action: 'refresh', writes: 'Live tables replace them; caches refreshed or left' });
  const cf = book.sheets.flatMap((s) => (s.cf || []).filter((r) => brokenCf(s, r)).map((r) => ({ sheet: s.name, ...r })));
  if (cf.length) add({ id: 'cf', severity: 'warning', title: 'Broken conditional formats', where: [...new Set(cf.map((r) => `${r.sheet} ${r.range}`))].join(', '), count: cf.length, cells: cf.map((r) => `${r.sheet}!${r.range}`), action: 'fix', writes: `Deletes the ${cf.length} rules`, detail: { rules: cf } });
  const dates = dashStale && dashStale.findings.find((f) => f.topic === 'dates');
  if (dates) add({ id: 'dates', severity: 'warning', title: 'Typed Dashboard dates', where: 'Dashboard M / N vs the Gantt, over 1 h', count: dates.cells.length, cells: dates.cells.map((c) => c.ref), action: 'open', writes: 'Opens Progress > Dashboard' });
  if (read.activities) {
    const a = read.activities, col0 = (n: string): number => a.cols[n], noAct = a.rows.filter((r) => r.progress > 0 && r.aStart == null), zero = a.rows.filter((r) => r.progress === 0 && r.aStart != null);
    if (noAct.length || zero.length) add({
      id: 'progress', severity: 'warning', title: 'Progress and actual dates disagree', where: `${a.sheet}: % without actual start, or actual at 0 %`, count: `${noAct.length} + ${zero.length}`,
      cells: [...noAct, ...zero].map((r) => ref(r.row, col0('Progress'))), action: 'open', writes: 'Flags the rows; the planner decides',
    });
    const offs = a.rows.map((r) => /^=ROW\(\)-(\d+)$/.exec(fx(r.no) || '')).filter((m): m is RegExpExecArray => m !== null);
    if (new Set(offs.map((m) => m[1])).size > 1) add({ id: 'rownums', severity: 'info', title: 'Row number formulas differ', where: `${a.sheet} B: ${[...new Set(offs.map((m) => `ROW()-${m[1]}`))].join(', ')}`, count: offs.length, action: 'none', writes: 'Nothing; Solvarium keeps its own IDs' });
  }
  const left = [
    ...book.sheets.filter((s) => s.name === 'Final Deliverables').map((s) => `${s.name}${s.hidden ? ' (hidden)' : ''}`),
    ...book.sheets.flatMap((s) => { const at = findCell(s, (t) => /^20\d\d-\d\d charter/i.test(t)); return at ? [`${s.name}!${ref(at.r, at.c)} ${txt(s.rows[at.r][at.c])}`] : []; }),
  ];
  const insp = book.charts.filter((c) => /^Inspection chart/i.test(c.title));
  if (insp.length) left.push(insp.map((c) => `${c.sheet}: ${c.title}`).join(', '));
  if (left.length) add({ id: 'leftovers', severity: 'info', title: 'Template leftovers', where: left.join('; '), count: left.length, cells: left, action: 'archive', writes: 'Archive: hidden and listed, nothing deleted' });
  return F.map((f, i) => ({ ...f, i })).sort((a, b) => SEV[a.severity] - SEV[b.severity] || a.i - b.i).map(({ i: _i, ...f }) => f);
}

export function fixOps(findings: BookHealthFinding[], selected: Iterable<string>, read: BookTemplateRead): BookFixOp[] {
  const ops: BookFixOp[] = [], sel = new Set(selected);
  for (const f of findings) {
    if (!sel.has(f.id) || f.action !== 'fix') continue;
    if (f.id === 'names') for (const name of f.cells) ops.push({ op: 'deleteName', name });
    if (f.id === 'links') for (const target of f.cells) ops.push({ op: 'breakLink', target });
    if (f.id === 'dropdown' && f.detail && read.types) {
      for (const l of f.detail.lists) ops.push({ op: 'validation', sheet: 'Logbook', range: l.range, list: read.types.list });
      for (const s of f.detail.suggest) ops.push({ op: 'set', sheet: 'Logbook', ref: s.ref, v: s.type, note: 'Solvarium: nearest type, confirm' });
    }
    if (f.id === 'end' && f.detail) for (const r of f.detail.rows) ops.push({ op: 'formula', sheet: 'Logbook', ref: ref(r, 2), f: `=B${r + 2}` });
    if (f.id === 'cf' && f.detail) for (const r of f.detail.rules) ops.push({ op: 'deleteCf', sheet: r.sheet, range: r.range, formula: r.formula });
  }
  return ops;
}

export function decide(findings: BookHealthFinding[], decisions: Record<string, BookHealthDecision | undefined>): Record<string, BookHealthDecision | undefined> {
  for (const f of findings) {
    const d = decisions[f.id];
    if (d && d.ignore != null && !String(d.ignore).trim()) throw new Error(`${f.title}: Ignore needs a reason`);
  }
  return decisions;
}

export function reportSheet(
  findings: BookHealthFinding[],
  decisions: Record<string, BookHealthDecision | undefined> = {},
  { maxCells = 20 }: { maxCells?: number } = {},
): string[][] {
  const rows: string[][] = [['Severity', 'Finding', 'Where', 'Count', 'Cells', 'What the add-in writes', 'Decision']];
  for (const f of findings) {
    const d = decisions[f.id], cells = f.cells.length > maxCells ? `${f.cells.slice(0, maxCells).join(', ')} ... ${f.cells.length - maxCells} more` : f.cells.join(', ');
    rows.push([f.severity, f.title, f.where, String(f.count), cells, f.writes, d ? (d.ignore != null ? `Ignored: ${d.ignore}` : d.fixed ? 'Fixed' : 'Open') : f.action === 'none' ? 'Ignored' : 'Open']);
  }
  return rows;
}
