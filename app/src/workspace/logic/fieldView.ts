// F126-F129 field windows glue (XLG-100..139): helpers between the browser inputs and the field cores. No DOM.
// parsePaste(text) -> { header, rows: [[cell]] }: a block pasted from Excel (tab separated, else comma). Trust boundary: at most 2 MB and
//   20,000 rows. pickRows(table) -> { rows: [{ key: cell }], dropped }: keys are the lowercased header words; identity columns (fieldPob
//   isIdentity) are dropped and listed, never kept.
// vesselFolders(paths) -> [{ vessel, files }]: paths as a folder picker gives them (root/vessel/...); the first folder under the root is the vessel.
// readField(name, bytes, { vessel }) -> Promise<extract> { kind, name, vessel, day, summary: [[label, value]], findings, mom? }: a PDF, workbook or
//   Word file through its reader; values only, never a source byte. addFindings(list, extract) -> the review findings numbered R-0001 on,
//   the findings of a file already in the list replaced (a file read twice is not queued twice).
// movesFrom / plansFrom / handoversFrom(rows): pasted F129 registers (pickRows rows) to the inputs of pobForecast, passagePlans and handover.
import { isIdentity } from '../../analysis/xlg/fieldPob.ts';
import { classify } from '../../analysis/xlg/fieldInbox.ts';
import { dueFromText } from '../../analysis/xlg/fieldActions.ts';
import { textDate } from '../../analysis/xlg/fieldUtil.ts';
import { probeLayer, readSignatures, readPdf, ocrPlan, ocrScan } from '../../io/fieldPdf.ts';
import { openWorkbook, profileFor, PROFILES, mapTemplate, readCoded, runningTotals } from '../../io/fieldXlsx.ts';
import { readDocx, momFromDocx } from '../../io/fieldDocx.ts';

export interface FieldDataState {
  findings: any[];
  decided: Record<string, any>;
  extracts: any[];
  [key: string]: any;
}

export interface ParsedPasteTable {
  header: string[];
  rows: string[][];
}

export interface VesselFolderGroup {
  vessel: string;
  files: string[];
}

/** the field data kept on the project (ext F126): findings, decisions by id, extracts (summaries and MOM actions; never source bytes) */
export const fieldData = (api: any): FieldDataState => ({ findings: [], decided: {}, extracts: [], ...(api.ext('F126') || {}) });

export const MAX_PASTE = 2 * 1024 * 1024, MAX_PASTE_ROWS = 20000;
export function parsePaste(text: unknown): ParsedPasteTable {
  const s = String(text == null ? '' : text);
  if (s.length > MAX_PASTE) throw new Error('the pasted block is larger than 2 MB');
  const lines = s.split(/\r?\n/).filter(l => l.trim());
  if (lines.length > MAX_PASTE_ROWS + 1) throw new Error('more than ' + MAX_PASTE_ROWS + ' rows pasted');
  const sep = lines.some(l => l.includes('\t')) ? '\t' : ',';
  const cells = lines.map(l => l.split(sep).map(c => c.trim()));
  return { header: cells[0] || [], rows: cells.slice(1) };
}
const keyOf = (h: unknown): string => String(h).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
export function pickRows(table: ParsedPasteTable): { rows: Array<Record<string, string>>; dropped: string[] } {
  const dropped = table.header.filter(isIdentity), keep: Array<[string, number]> = table.header.map((h, i): [string, number] => [keyOf(h), i]).filter(([k], i) => Boolean(k) && !isIdentity(table.header[i]));
  return { rows: table.rows.map(r => Object.fromEntries(keep.map(([k, i]) => [k, r[i] ?? '']))), dropped };
}

export function vesselFolders(paths: string[]): VesselFolderGroup[] {
  const by = new Map<string, string[]>();
  for (const p of paths) {
    const parts = String(p).split(/[\\/]/), vessel = parts.length > 2 ? parts[1] : parts[0] || '';
    if (!by.has(vessel)) by.set(vessel, []);
    by.get(vessel)!.push(parts.length > 2 ? parts.slice(1).join('/') : p);
  }
  return [...by].map(([vessel, files]) => ({ vessel, files }));
}

const F = (queue: string, field: string, a: any, b: any = null, extra: Record<string, any> = {}): Record<string, any> => ({ queue, field, a, b, impact: b && isFinite(+a.value) && isFinite(+b.value) ? Math.round(Math.abs(b.value - a.value) * 100) / 100 : 0, ...extra });

async function readPdfFile(name: string, u8: Uint8Array, { twin, ocr }: { twin?: string; ocr?: any } = {}): Promise<any> {
  const layer = probeLayer(u8), sig: any = await readSignatures(u8), findings: any[] = [], warnings: string[] = [];
  sig.signatures.filter((s: any) => !s.intact).forEach((s: any) => findings.push(F('Low confidence', s.field + ' broken', { value: 'not intact', source: 'PDF' })));
  const summary: Array<[string, any]> = [['Layer', layer], ['Signatures', `${sig.signatures.filter((s: any) => s.intact).length} of ${sig.signatures.length} intact`]];
  if (layer === 'image' || layer === 'none') {
    let plan: any = ocrPlan({ name, twin, pages: [], zones: [] });
    if (plan.mode !== 'twin') {
      try { plan = await ocrScan(u8, { name, ...ocr }); } catch (e: any) { warnings.push(name + ': OCR could not run: ' + ((e && e.message) || e) + '; values go to Review for a person to enter'); }
    }
    plan.review.forEach((r: any) => findings.push(F(r.source === 'ocr' ? 'OCR values' : 'Low confidence', r.field, { value: r.value, source: r.source, ocr: r.source === 'ocr', confidence: r.confidence })));
    if (plan.mode === 'name') findings.push(F('OCR values', 'page values', { value: null, source: 'scan', ocr: true }));
    summary.push(['Read', plan.mode === 'twin' ? 'scan: values come from ' + twin : plan.mode === 'ocr' ? 'OCR: values go to Review to confirm' : 'scan: values go to Review (OCR did not run)']);
    if (plan.mode === 'ocr') summary.push(['Pages', plan.pages + (plan.dropped ? ' (' + plan.dropped + ' blank dropped)' : '')], ['Signatures seen', plan.signatures]);
  } else {
    const doc: any = await readPdf(u8);
    summary.push(['Pages', doc.numPages], ['Words', doc.pages.reduce((s: number, p: any) => s + p.words.length, 0)], ['Comments', doc.comments.length]);
  }
  return { kind: 'pdf', summary, findings, warnings };
}

function readBook(name: string, u8: Uint8Array): any {
  const wb: any = openWorkbook(u8), prof = profileFor(name), findings: any[] = [], summary: Array<[string, any]> = [['Sheets', wb.sheets.length], ['Not read (hidden or personal)', wb.excluded.length]];
  if (prof === 'coded') { const t = readCoded(wb); summary.push(['Profile', 'coded tables'], ['Tables', Object.keys(t).join(', ') || 'none']); return { kind: 'xlsx', summary, findings }; }
  if (!prof) { summary.push(['Profile', 'none: not a known DPR template']); return { kind: 'xlsx', summary, findings }; }
  const m: any = mapTemplate(wb, (PROFILES as Record<string, any>)[prof]);
  summary.push(['Profile', m.profile], ['Fields', Object.values(m.fields).filter(v => v != null).length + ' of ' + Object.keys(m.fields).length], ['Unmatched', m.unmatched.length], ['Formulas without a value', m.missingCache.length]);
  m.unmatched.forEach((u: any) => findings.push(F('Low confidence', u, { value: null, source: 'xlsx' })));
  m.missingCache.forEach((r: any) => findings.push(F('Low confidence', 'formula ' + r, { value: null, source: 'xlsx' })));
  if (m.totals) for (const x of runningTotals([{ day: 0, totals: m.totals }]).mismatches.filter((x: any) => x.what === 'today'))
    findings.push(F('Low confidence', 'Downtime today ' + x.ref, { value: x.typed, source: 'typed' }, { value: x.computed, source: 'recomputed' }));
  return { kind: 'xlsx', summary, findings };
}

function readWord(u8: Uint8Array, day: string | null): any {
  const mom: any = momFromDocx(readDocx(u8)), findings: any[] = [];
  const items = Object.entries(mom.items);
  items.filter(([, v]) => v === 'missing').forEach(([k]) => findings.push(F('Low confidence', 'item ' + k + ' missing', { value: null, source: 'docx' })));
  for (const a of mom.actions) { const d: any = dueFromText(a.due, mom.date || day); if (d.confirm || d.ask) findings.push(F('Low confidence', 'Action ' + a.no + ' due', { value: a.due, source: 'docx' }, d.iso ? { value: d.iso, source: d.rule } : null, { text: true })); }
  for (const c of mom.changes) findings.push(F('Draft vs final', c.item + ' ' + c.label, { value: c.from, source: 'before' }, { value: c.to, source: 'after' }));
  const summary: Array<[string, any]> = [['MOM', (mom.no || '-') + ' ' + (mom.rev || '')], ['Date', mom.date || '-'], ['Parties', Object.entries(mom.parties).map(([k, n]) => k + ' ' + n).join(', ') || '-'],
    ['Items', items.filter(([, v]) => v !== 'missing').length + ' of ' + items.length], ['Actions', mom.actions.length], ['Tracked changes', mom.changes.length]];
  return { kind: 'docx', summary, findings, mom: { no: mom.no, date: mom.date || day, actions: mom.actions } };
}

/** readField(name, bytes, { vessel, twin, ocr }): twin = the native file of the same scan (its values win, no OCR); ocr = test stand-ins for ocrScan */
export async function readField(name: string, bytes: Uint8Array | ArrayBuffer, { vessel = '', twin, ocr }: { vessel?: string; twin?: string; ocr?: any } = {}): Promise<any> {
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes), c: any = classify(name), ext = (c.ext || '').toLowerCase();
  if (c.excluded) throw new Error(name + ': a personal-data file is never opened');
  const r = ext === 'pdf' ? await readPdfFile(name, u8, { twin, ocr }) : /^xls[xm]$/.test(ext) ? readBook(name, u8) : ext === 'docx' ? readWord(u8, c.day) : null;
  if (!r) throw new Error(name + ': only .pdf, .xlsx, .xlsm and .docx are read');
  const report = (vessel ? vessel + ' ' : '') + (c.type && c.type !== 'Unknown' ? c.type + (c.no ? '-' + c.no : '') : name);
  return { ...r, name, vessel, day: c.day, warnings: r.warnings || [], findings: r.findings.map((f: any) => ({ ...f, report, day: c.day, file: name })) };
}

// shortcut: a twin is matched by file stem only (scan.pdf next to scan.xlsx), upgrade to type + number + day when names drift
/** twinsOf(names) -> Map pdf name -> its .xlsx / .xlsm / .docx sibling with the same stem */
export function twinsOf(names: string[]): Map<string, string> {
  const stem = (n: string): string => String(n).replace(/\.[^.]+$/, '').toLowerCase(), native = new Map<string, string>();
  for (const n of names) if (/\.(xlsx|xlsm|docx)$/i.test(n)) native.set(stem(n), n);
  return new Map(names.filter(n => /\.pdf$/i.test(n) && native.has(stem(n))).map(n => [n, native.get(stem(n))!]));
}

export function addFindings(list: any[], extract: { name: string; findings: any[] }): any[] {
  const kept = list.filter(f => f.file !== extract.name);
  let n = list.reduce((m, f) => Math.max(m, +String(f.id).slice(2) || 0), 0);
  return [...kept, ...extract.findings.map(f => ({ ...f, id: 'R-' + String(++n).padStart(4, '0') }))];
}

// pasted F129 registers (pickRows rows) to the shapes of the field cores; a row without its key column is skipped
const num = (x: unknown): number => { const n = Number(String(x == null ? '' : x).replace(/,/g, '')); return Number.isFinite(n) ? n : 0; };
const day = (x: unknown): string | null => textDate(x) || null;
/** Vessel / Date / In / Out / By -> pobForecast moves */
export const movesFrom = (rows: Array<Record<string, any>>): Array<{ vessel: string; date: string | null; in: number; out: number; by: string }> => rows.filter(r => r.vessel && day(r.date)).map(r => ({ vessel: r.vessel, date: day(r.date), in: num(r.in), out: num(r.out), by: r.by || '' }));
/** one row per approval step: Plan / Route / Status / Transit / Who / Date -> passagePlans plans (steps in row order) */
export function plansFrom(rows: Array<Record<string, any>>): any[] {
  const by = new Map<string, any>();
  for (const r of rows.filter(x => x.plan)) {
    if (!by.has(r.plan)) by.set(r.plan, { id: r.plan, route: r.route || '', status: r.status || '', transit: r.transit || null, steps: [] });
    const p = by.get(r.plan);
    if (r.who) p.steps.push({ who: r.who, date: day(r.date) });
    if (!p.transit && r.transit) p.transit = r.transit;
  }
  return [...by.values()];
}
/** one row per punch item: Platform / Effective / Vessel / Prefix / First no / Site memo / QC memo / Punch -> handover inputs */
export function handoversFrom(rows: Array<Record<string, any>>): any[] {
  const by = new Map<string, any>();
  for (const r of rows.filter(x => x.platform && day(x.effective))) {
    if (!by.has(r.platform)) by.set(r.platform, { h: { platform: r.platform, effective: day(r.effective), vessel: r.vessel || '', prefix: r.prefix || undefined, siteMemo: day(r['site memo']), qcMemo: day(r['qc memo']), punch: [] }, firstNo: num(r['first no']) || 1 });
    if (r.punch) by.get(r.platform).h.punch.push(r.punch);
  }
  return [...by.values()];
}
