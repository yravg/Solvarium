// XLG-33 / 39 / 44 / 49 / 57 / 58 / 123: write Solvarium's planned changes INTO the planner's own workbook (.xlsx / .xlsm), part by part, so
// every other part (styles, conditional formats not named, column widths, macros, pivots, other sheets) stays byte for byte. Trust boundary:
// the bytes are an imported file (size and signature checked, unzip through safeUnzip). A sheet holding personal data is carried through
// as packed bytes it was read from and never parsed here.
//
// patchXlsx(bytes, ops, { sheet }) -> { bytes: Uint8Array, report }
//   ops (the lists the cores already make: dsvDash writePlan / scurveWrite, bookHealth fixOps, dsvRegisters archiveSheet, dsvLog fixDays via
//   logRowsOp, fieldActuals writeBackPlan via the F128 window):
//     { op: 'set', sheet?, ref, v, note? }      a value; a working formula is never overwritten (report.kept)
//     { op: 'formula', sheet?, ref, f }         a formula ('=B5'); Excel recalculates on open (fullCalcOnLoad)
//     { op: 'note', sheet?, ref, note }         listed on a 'Solvarium notes' sheet (ref, note)
//     { op: 'rename', from, to }                the tab, defined names and formulas that point at it
//     { op: 'hide', sheet }                     state="hidden"; nothing is deleted
//     { op: 'sheet', name, values }             values only: the sheet's cells replaced in place (formats, columns kept) or a new sheet
//     { op: 'rows', sheet, from, to?, rows }    rows `from`..`to` (1-based, to = the last row) replaced by `rows`; each column keeps its style
//     { op: 'append', sheet, before?, rows }     rows added after the last row, or inserted before the row whose column A reads `before`
//     { op: 'chart', sheet, range, kind, anchor, title? } a native chart over range: its first row = the categories, every later row a
//                                               series named by its first cell; 'bar+line' draws the 'cum' series as lines over bars
//     { op: 'deleteName', name } / { op: 'breakLink', target } / { op: 'validation', sheet, range, list } / { op: 'deleteCf', sheet, range, formula }
//   A row value is a number, text, null (empty), { f: '=..' } (formula), { d: minutes } (a date / time, written as an Excel serial).
//   report: { cells, formulas, kept: [refs], rows, sheets: [names], hidden, renamed, charts, names, links, validations, cf, notes }
import { zipSync, strFromU8, strToU8 } from 'fflate';
import { safeUnzip } from './safeZip.ts';
import { MAX_UPLOAD_BYTES } from './uploadGuard.ts';
import { listSheets, colToIdx, idxToCol, xml } from './xlsxGantt.js';

export type XlsxCellInput = number | string | boolean | null | undefined | { f: string } | { d: number };

export interface XlsxPatchReport {
  [key: string]: unknown;
  cells: number;
  formulas: number;
  kept: string[];
  rows: number;
  sheets: string[];
  hidden: string[];
  renamed: [string, string][];
  charts: number;
  names: number;
  links: number;
  validations: number;
  cf: number;
  notes: [string, string][];
}

export interface XlsxPatchResult {
  bytes: Uint8Array;
  report: XlsxPatchReport;
}

interface ParsedRow {
  attrs: string;
  cells: Map<number, string>;
}

interface ParsedSheet {
  pre: string;
  post: string;
  rows: Map<number, ParsedRow>;
}

const NS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const SHEET_CT = 'application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml';
const esc = (s: unknown): string => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const split = (ref: string): [number, number] => { const m = /^\$?([A-Z]+)\$?(\d+)$/.exec(ref); if (!m) throw new Error('not a cell reference: ' + ref); return [colToIdx(m[1]), +m[2]]; };
const relsOf = (path: string): string => path.replace(/([^/]+)$/, '_rels/$1.rels');
const quoteName = (n: string): string => (/^[A-Za-z_][A-Za-z0-9_.]*$/.test(n) ? n : "'" + n.replace(/'/g, "''") + "'");
/** a minute count since 1970-01-01 as an Excel 1900 serial. shortcut: 1904-dated books get the 1900 serial; switch on isDate1904 when one turns up */
export const serialOf = (min: number): number => min / 1440 + 25569;

// ---- sheet XML as rows of cells (only <sheetData> is rewritten; everything around it is kept as text)
function parseSheet(x: string): ParsedSheet {
  const a = x.indexOf('<sheetData'), selfClose = /<sheetData\s*\/>/.exec(x);
  if (a < 0) throw new Error('a worksheet without sheetData');
  const b = selfClose ? selfClose.index + selfClose[0].length : x.indexOf('</sheetData>') + 12;
  const rows = new Map<number, ParsedRow>(), body = selfClose ? '' : x.slice(x.indexOf('>', a) + 1, b - 12);
  for (const m of body.matchAll(/<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g)) {
    const r = +(/\br="(\d+)"/.exec(m[1]) || [])[1], cells = new Map<number, string>();
    for (const c of (m[2] || '').matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) cells.set(split(/\br="([^"]+)"/.exec(c[1])![1])[0], c[0]);
    rows.set(r, { attrs: m[1].replace(/\s*\bspans="[^"]*"/, ''), cells });
  }
  return { pre: x.slice(0, a), post: x.slice(b), rows };
}
function writeSheet(s: ParsedSheet): string {
  const rows = [...s.rows.entries()].sort((p, q) => p[0] - q[0]).map(([, row]) => {
    const cs = [...row.cells.entries()].sort((p, q) => p[0] - q[0]).map(([, c]) => c).join('');
    return cs ? `<row${row.attrs}>${cs}</row>` : `<row${row.attrs}/>`;
  });
  return s.pre + '<sheetData>' + rows.join('') + '</sheetData>' + s.post;
}
const styleOf = (c: string | undefined): string | undefined => (c ? (/\bs="(\d+)"/.exec(c) || [])[1] : undefined);
const hasFormula = (c: string | undefined): boolean => !!c && /<f[\s>/]/.test(c);
// a formula whose cached value is an error (#N/A after a broken list) is broken, not work to keep: a fix may replace it
const isError = (c: string | undefined): boolean => !!c && /^<c\b[^>]*\bt="e"/.test(c);
const ERR = /^#(N\/A|REF!|VALUE!|DIV\/0!|NAME\?|NUM!|NULL!)$/;
function cellXml(ref: string, v: XlsxCellInput, s?: string): string {
  const st = s ? ` s="${s}"` : '';
  if (v == null || v === '') return `<c r="${ref}"${st}/>`;
  if (typeof v === 'object' && 'd' in v) return `<c r="${ref}"${st}><v>${serialOf(v.d)}</v></c>`;
  if (typeof v === 'object' && 'f' in v) return `<c r="${ref}"${st}><f>${xml(String(v.f).replace(/^=/, ''))}</f></c>`;
  if (typeof v === 'number' && Number.isFinite(v)) return `<c r="${ref}"${st}><v>${v}</v></c>`;
  if (typeof v === 'boolean') return `<c r="${ref}"${st} t="b"><v>${v ? 1 : 0}</v></c>`;
  return `<c r="${ref}"${st} t="inlineStr"><is><t xml:space="preserve">${xml(v)}</t></is></c>`;
}
function put(s: ParsedSheet, ref: string, v: XlsxCellInput, { force = false }: { force?: boolean } = {}): boolean {
  const [c, r] = split(ref);
  if (!s.rows.has(r)) s.rows.set(r, { attrs: ` r="${r}"`, cells: new Map() });
  const row = s.rows.get(r)!, old = row.cells.get(c);
  if (hasFormula(old) && !force && !isError(old)) return false;
  row.cells.set(c, cellXml(idxToCol(c) + r, v, styleOf(old)));
  return true;
}
function putRow(s: ParsedSheet, r: number, values: XlsxCellInput[], styles: Record<number, string | undefined>): void {
  const row: ParsedRow = { attrs: ` r="${r}"`, cells: new Map() };
  values.forEach((v, i) => { if (v != null && v !== '') row.cells.set(i + 1, cellXml(idxToCol(i + 1) + r, v, styles[i + 1])); });
  s.rows.set(r, row);
}
const rowStyles = (row: ParsedRow | undefined): Record<number, string | undefined> => { const o: Record<number, string | undefined> = {}; if (row) for (const [c, x] of row.cells) o[c] = styleOf(x); return o; };
// the block of a worksheet element that must come before the first of `after` (the order the schema fixes)
const AFTER_CF = ['<dataValidations', '<hyperlinks', '<printOptions', '<pageMargins', '<pageSetup', '<headerFooter', '<rowBreaks', '<colBreaks', '<customProperties', '<cellWatches', '<ignoredErrors', '<smartTags', '<drawing', '<legacyDrawing', '<legacyDrawingHF', '<picture', '<oleObjects', '<controls', '<webPublishItems', '<tableParts', '<extLst', '</worksheet>'];
function insertBefore(x: string, list: string[], frag: string): string {
  const at = Math.min(...list.map((t) => x.indexOf(t)).filter((i) => i >= 0));
  return x.slice(0, at) + frag + x.slice(at);
}

export function patchXlsx(bytes: Uint8Array | ArrayBuffer | ArrayLike<number>, ops: Record<string, any>[], { sheet: dflt }: { sheet?: string } = {}): XlsxPatchResult {
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes as ArrayBuffer);
  if (u8.length > MAX_UPLOAD_BYTES) throw new Error('the workbook is larger than ' + Math.round(MAX_UPLOAD_BYTES / 1048576) + ' MB');
  if (!(u8[0] === 0x50 && u8[1] === 0x4B)) throw new Error('not an Excel workbook (.xlsx / .xlsm)');
  const pkg: Record<string, Uint8Array> = safeUnzip(u8);
  if (!pkg['xl/workbook.xml'] || !pkg['xl/_rels/workbook.xml.rels']) throw new Error('not an Excel workbook (no xl/workbook.xml)');
  const text = new Map<string, string>();
  const get = (p: string): string => { if (!text.has(p)) text.set(p, pkg[p] ? strFromU8(pkg[p]) : ''); return text.get(p)!; };
  const set = (p: string, x: string): Map<string, string> => text.set(p, x);
  const sheets = new Map<string, ParsedSheet>(); // name -> parsed sheet (written back at the end)
  const list = (): { name: string; path: string }[] => listSheets({ 'xl/workbook.xml': strToU8(get('xl/workbook.xml')), 'xl/_rels/workbook.xml.rels': strToU8(get('xl/_rels/workbook.xml.rels')) });
  const pathOf = (name: string): string => { const s = list().find((x) => x.name === name); if (!s) throw new Error(`the book has no sheet '${name}'`); return s.path; };
  const sheetOf = (name?: string): ParsedSheet => { const n = name || dflt; if (!n) throw new Error('an op names no sheet'); const p = pathOf(n); if (!sheets.has(p)) sheets.set(p, parseSheet(get(p))); return sheets.get(p)!; };
  const report: XlsxPatchReport = { cells: 0, formulas: 0, kept: [], rows: 0, sheets: [], hidden: [], renamed: [], charts: 0, names: 0, links: 0, validations: 0, cf: 0, notes: [] };
  const nextNo = (re: RegExp): number => Math.max(0, ...Object.keys(pkg).concat([...text.keys()]).map((p) => +(re.exec(p) || [])[1] || 0)) + 1;
  const addCt = (part: string, ct: string): Map<string, string> => set('[Content_Types].xml', get('[Content_Types].xml').replace('</Types>', `<Override PartName="/${part}" ContentType="${ct}"/></Types>`));
  const addRel = (relsPath: string, type: string, target: string): string => {
    const x = get(relsPath) || '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"></Relationships>';
    const id = 'rId' + (Math.max(0, ...[...x.matchAll(/Id="rId(\d+)"/g)].map((m) => +m[1])) + 1);
    set(relsPath, x.replace('</Relationships>', `<Relationship Id="${id}" Type="${NS}/${type}" Target="${target}"/></Relationships>`));
    return id;
  };
  const newSheet = (name: string): ParsedSheet => {
    if (name.length > 31 || /[[\]:*?/\\]/.test(name)) throw new Error(`'${name}' is not a valid sheet name`);
    const n = nextNo(/^xl\/worksheets\/sheet(\d+)\.xml$/), part = `xl/worksheets/sheet${n}.xml`;
    set(part, '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="' + NS + '"><sheetData/></worksheet>');
    addCt(part, SHEET_CT);
    const rid = addRel('xl/_rels/workbook.xml.rels', 'worksheet', `worksheets/sheet${n}.xml`);
    const wb = get('xl/workbook.xml'), id = Math.max(0, ...[...wb.matchAll(/<sheet\b[^>]*\bsheetId="(\d+)"/g)].map((m) => +m[1])) + 1;
    set('xl/workbook.xml', wb.replace('</sheets>', `<sheet name="${xml(name)}" sheetId="${id}" r:id="${rid}"/></sheets>`));
    report.sheets.push(name);
    return sheetOf(name);
  };
  const exists = (name: string): boolean => list().some((x) => x.name === name);
  const cellCount = (s: ParsedSheet): number => [...s.rows.values()].reduce((n, r) => n + r.cells.size, 0);

  for (const o of ops) {
    if (o.op === 'set') { if (put(sheetOf(o.sheet), o.ref, o.v)) report.cells++; else report.kept.push(o.ref); if (o.note) report.notes.push([o.ref, o.note]); }
    else if (o.op === 'formula') { put(sheetOf(o.sheet), o.ref, { f: o.f }, { force: true }); report.formulas++; }
    else if (o.op === 'note') report.notes.push([o.ref, o.note]);
    else if (o.op === 'hide') {
      sheetOf(o.sheet); // throws on an unknown sheet
      set('xl/workbook.xml', get('xl/workbook.xml').replace(/<sheet\b[^>]*\/>/g, (m) => (m.includes(`name="${xml(o.sheet)}"`) ? m.replace(/\s*state="[^"]*"/, '').replace(/\s*\/>$/, ' state="hidden"/>') : m)));
      report.hidden.push(o.sheet);
    } else if (o.op === 'rename') {
      if (exists(o.to)) throw new Error(`the book already holds '${o.to}'`);
      sheetOf(o.from);
      const from = new RegExp(`(^|[^A-Za-z0-9_'.])${esc(quoteName(o.from))}!`, 'g'), to = quoteName(o.to) + '!';
      set('xl/workbook.xml', get('xl/workbook.xml').replace(`name="${xml(o.from)}"`, `name="${xml(o.to)}"`).replace(/(<definedName\b[^>]*>)([^<]*)/g, (_m, a: string, f: string) => a + f.replace(from, (_q, p: string) => p + xml(to))));
      for (const s of sheets.values()) for (const row of s.rows.values()) for (const [c, x] of row.cells) if (hasFormula(x)) row.cells.set(c, x.replace(/(<f[^>]*>)([^<]*)/, (_m, a: string, f: string) => a + f.replace(from, (_q, p: string) => p + xml(to))));
      for (const p of list().map((x) => x.path)) if (!sheets.has(p)) { const x = get(p); if (x.includes(xml(quoteName(o.from)) + '!')) set(p, x.replace(/(<f[^>]*>)([^<]*)/g, (_m, a: string, f: string) => a + f.replace(from, (_q, pp: string) => pp + xml(to)))); }
      report.renamed.push([o.from, o.to]);
    } else if (o.op === 'sheet') {
      const s = exists(o.name) ? sheetOf(o.name) : newSheet(o.name);
      const styles = new Map([...s.rows].map(([r, row]) => [r, rowStyles(row)]));
      s.rows.clear();
      o.values.forEach((vals: XlsxCellInput[], i: number) => putRow(s, i + 1, vals || [], styles.get(i + 1) || {}));
      report.cells += cellCount(s);
    } else if (o.op === 'rows' || o.op === 'append') {
      const s = sheetOf(o.sheet), last = Math.max(0, ...s.rows.keys());
      let from: number = o.op === 'rows' ? o.from : last + 1;
      if (o.op === 'append' && o.before != null) {
        const at = [...s.rows.entries()].find(([, row]) => { const c = row.cells.get(1); return !!c && c.includes('>' + xml(o.before) + '<'); });
        if (!at) throw new Error(`no row reads '${o.before}' on ${o.sheet}`);
        from = at[0];
        const tail = [...s.rows.entries()].filter(([r]) => r >= from).sort((p, q) => q[0] - p[0]);
        for (const [r, row] of tail) { s.rows.delete(r); s.rows.set(r + o.rows.length, moveRow(row, o.rows.length)); }
      }
      const proto = rowStyles(s.rows.get(from) || s.rows.get(from - 1));
      if (o.op === 'rows') {
        const to: number = o.to ?? last, k = o.rows.length - (to - from + 1);
        for (const r of [...s.rows.keys()]) if (r >= from && r <= to) s.rows.delete(r);
        // shortcut: rows below the block move down, their formulas are not re-pointed; a block above other tables would need that
        for (const [r, row] of [...s.rows.entries()].filter(([r]) => r > to).sort((p, q) => (k > 0 ? q[0] - p[0] : p[0] - q[0]))) { s.rows.delete(r); s.rows.set(r + k, moveRow(row, k)); }
      }
      o.rows.forEach((vals: XlsxCellInput[], i: number) => putRow(s, from + i, vals, proto));
      report.rows += o.rows.length;
    } else if (o.op === 'chart') addChart(o);
    else if (o.op === 'deleteName') {
      const wb = get('xl/workbook.xml'), next = wb.replace(new RegExp(`<definedName\\b[^>]*\\bname="${esc(xml(o.name))}"[^>]*>[^<]*</definedName>`), '');
      if (next !== wb) { set('xl/workbook.xml', next.replace(/<definedNames>\s*<\/definedNames>/, '')); report.names++; }
    } else if (o.op === 'breakLink') breakLink(o.target);
    else if (o.op === 'validation') {
      const s = sheetOf(o.sheet), dv = `<dataValidation type="list" allowBlank="1" showErrorMessage="1" sqref="${xml(o.range)}"><formula1>${xml(String(o.list).replace(/^=/, ''))}</formula1></dataValidation>`;
      s.post = s.post.replace(new RegExp(`<dataValidation\\b[^>]*\\bsqref="${esc(xml(o.range))}"[^>]*>[\\s\\S]*?</dataValidation>`), '');
      s.post = s.post.includes('<dataValidations') ? s.post.replace(/(<dataValidations\b[^>]*>)/, `$1${dv}`) : insertBefore(s.post, AFTER_CF.slice(1), `<dataValidations>${dv}</dataValidations>`);
      s.post = s.post.replace(/<dataValidations\b[^>]*>([\s\S]*?)<\/dataValidations>/, (_m, b: string) => `<dataValidations count="${(b.match(/<dataValidation\b/g) || []).length}">${b}</dataValidations>`);
      report.validations++;
    } else if (o.op === 'deleteCf') {
      const s = sheetOf(o.sheet), want = String(o.formula).replace(/^=/, '');
      const next = s.post.replace(new RegExp(`(<conditionalFormatting\\b[^>]*\\bsqref="${esc(xml(o.range))}"[^>]*>)([\\s\\S]*?)</conditionalFormatting>`), (_m, a: string, b: string) => {
        const rules = b.replace(/<cfRule\b[\s\S]*?<\/cfRule>/g, (r) => ([...r.matchAll(/<formula>([\s\S]*?)<\/formula>/g)].some((f) => f[1] === xml(want)) ? '' : r));
        return /<cfRule\b/.test(rules) ? a + rules + '</conditionalFormatting>' : '';
      });
      if (next !== s.post) { s.post = next; report.cf++; }
    } else throw new Error('unknown write: ' + o.op);
  }
  if (report.notes.length) {
    const name = 'Solvarium notes', s = exists(name) ? sheetOf(name) : newSheet(name);
    s.rows.clear();
    [['Cell', 'Note'], ...report.notes].forEach((r, i) => putRow(s, i + 1, r, {}));
  }
  for (const [p, s] of sheets) set(p, writeSheet(s));
  // Excel rebuilds the calculation chain and recalculates on open: a chain naming a cell that no longer holds a formula is a repair prompt
  if (pkg['xl/calcChain.xml']) {
    delete pkg['xl/calcChain.xml'];
    set('[Content_Types].xml', get('[Content_Types].xml').replace(/<Override PartName="\/xl\/calcChain\.xml"[^>]*\/>/, ''));
    set('xl/_rels/workbook.xml.rels', get('xl/_rels/workbook.xml.rels').replace(/<Relationship\b[^>]*calcChain[^>]*\/>/, ''));
  }
  const wb = get('xl/workbook.xml');
  set('xl/workbook.xml', /<calcPr\b/.test(wb) ? wb.replace(/<calcPr\b([^>]*?)(\/?)>/, (_m, a: string, sl: string) => `<calcPr${a.replace(/\s+fullCalcOnLoad="[^"]*"/, '').trimEnd()} fullCalcOnLoad="1"${sl}>`)
    : insertBefore(wb, ['<oleSize', '<customWorkbookViews', '<pivotCaches', '<smartTagPr', '<smartTagTypes', '<webPublishing', '<fileRecoveryPr', '<webPublishObjects', '<extLst', '</workbook>'], '<calcPr fullCalcOnLoad="1"/>'));
  const out: Record<string, Uint8Array> = {};
  for (const p of Object.keys(pkg)) out[p] = text.has(p) ? strToU8(text.get(p)!) : pkg[p];
  for (const [p, x] of text) if (!(p in out) && x) out[p] = strToU8(x);
  return { bytes: zipSync(out, { level: 6 }), report };

  function moveRow(row: ParsedRow, k: number): ParsedRow {
    const r = +(/\br="(\d+)"/.exec(row.attrs) || [])[1] + k, cells = new Map<number, string>();
    for (const [c, x] of row.cells) cells.set(c, x.replace(/\br="([A-Z]+)\d+"/, `r="$1${r}"`));
    return { attrs: row.attrs.replace(/\br="\d+"/, `r="${r}"`), cells };
  }
  function breakLink(target: string): void {
    const rels = get('xl/_rels/workbook.xml.rels');
    const links = [...rels.matchAll(/<Relationship\b([^>]*)\/>/g)].map((m) => m[1]).filter((a) => /\/externalLink"/.test(a))
      .map((a) => ({ id: /Id="([^"]+)"/.exec(a)![1], part: 'xl/' + /Target="([^"]+)"/.exec(a)![1].replace(/^\/?xl\//, '') }));
    const wb0 = get('xl/workbook.xml'), order = [...wb0.matchAll(/<externalReference\b[^>]*r:id="([^"]+)"/g)].map((m) => m[1]);
    const hit = links.find((l) => ((/Target="([^"]+)"/.exec(get(relsOf(l.part))) || [])[1] || '').endsWith(target));
    if (!hit) return;
    const k = order.indexOf(hit.id) + 1; // formulas name the link by its 1-based position: [k]
    // every formula that reads the link keeps its last value; later links are renumbered
    const fix = (x: string): string => x.replace(/<c\b([^>]*?)>([\s\S]*?)<\/c>/g, (m, a: string, b: string) => {
      const f = /<f[^>]*>([^<]*)<\/f>/.exec(b);
      if (!f) return m;
      if (f[1].includes(`[${k}]`)) return `<c${a}>${b.replace(/<f[^>]*>[^<]*<\/f>|<f[^>]*\/>/, '')}</c>`;
      return m.replace(/\[(\d+)\]/g, (q, n: string) => (+n > k ? `[${+n - 1}]` : q));
    });
    for (const p of list().map((x) => x.path)) { if (sheets.has(p)) { const s = sheets.get(p)!; set(p, fix(writeSheet(s))); sheets.set(p, parseSheet(get(p))); } else set(p, fix(get(p))); }
    set('xl/workbook.xml', get('xl/workbook.xml').replace(new RegExp(`<externalReference\\b[^>]*r:id="${hit.id}"[^>]*/>`), '').replace(/<externalReferences>\s*<\/externalReferences>/, '')
      .replace(/(<definedName\b[^>]*>)([^<]*)(<\/definedName>)/g, (_m, a: string, f: string, z: string) => (f.includes(`[${k}]`) ? '' : a + f.replace(/\[(\d+)\]/g, (q, n: string) => (+n > k ? `[${+n - 1}]` : q)) + z)));
    set('xl/_rels/workbook.xml.rels', get('xl/_rels/workbook.xml.rels').replace(new RegExp(`<Relationship\\b[^>]*Id="${hit.id}"[^>]*/>`), ''));
    set('[Content_Types].xml', get('[Content_Types].xml').replace(new RegExp(`<Override PartName="/${esc(hit.part)}"[^>]*/>`), ''));
    delete pkg[hit.part]; delete pkg[relsOf(hit.part)]; text.delete(hit.part); text.delete(relsOf(hit.part));
    report.links++;
  }
  function addChart(o: Record<string, any>): void {
    const s = sheetOf(o.sheet), sp = pathOf(o.sheet);
    const [c0, r0, c1, r1] = (/^([A-Z]+\d+):([A-Z]+\d+)$/.exec(o.range) || []).slice(1).flatMap(split);
    if (c0 == null || c1 <= c0 || r1 <= r0) throw new Error('a chart needs a range of at least two rows and columns: ' + o.range);
    const [a0, ar0, a1, ar1] = (/^([A-Z]+\d+):([A-Z]+\d+)$/.exec(o.anchor || 'H2:P20') || []).slice(1).flatMap(split);
    const sheetRef = quoteName(o.sheet), abs = (c: number, r: number): string => `${sheetRef}!$${idxToCol(c)}$${r}`, span = (r: number): string => xml(abs(c0 + 1, r) + ':' + abs(c1, r).split('!')[1]);
    // series in rows: the range's first row holds the categories (from its second column), each later row is a series named by its first cell
    const cat = `<c:cat><c:strRef><c:f>${span(r0)}</c:f></c:strRef></c:cat>`;
    const ser = (r: number, i: number): string => `<c:ser><c:idx val="${i}"/><c:order val="${i}"/><c:tx><c:strRef><c:f>${xml(abs(c0, r))}</c:f></c:strRef></c:tx>${cat}<c:val><c:numRef><c:f>${span(r)}</c:f></c:numRef></c:val></c:ser>`;
    const name = (r: number): string => { const x = (s.rows.get(r) || { cells: new Map<number, string>() }).cells.get(c0) || ''; return (/<t[^>]*>([^<]*)<\/t>/.exec(x) || [])[1] || ''; };
    const cols: number[] = []; for (let r = r0 + 1; r <= r1; r++) cols.push(r);
    // 'bar+line': cumulative series ('cum' in the name) as lines over the period series as bars, the S-curve look; 'line': all lines
    const bars = o.kind === 'line' ? [] : cols.filter((r) => !/cum/i.test(name(r))), lines = o.kind === 'line' ? cols : cols.filter((r) => /cum/i.test(name(r)));
    const ax = '<c:axId val="5001"/><c:axId val="5002"/>';
    const plot = (bars.length ? `<c:barChart><c:barDir val="col"/><c:grouping val="clustered"/><c:varyColors val="0"/>${bars.map((c) => ser(c, cols.indexOf(c))).join('')}${ax}</c:barChart>` : '')
      + (lines.length ? `<c:lineChart><c:grouping val="standard"/><c:varyColors val="0"/>${lines.map((c) => ser(c, cols.indexOf(c))).join('')}<c:marker val="1"/>${ax}</c:lineChart>` : '')
      + '<c:catAx><c:axId val="5001"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:delete val="0"/><c:axPos val="b"/><c:crossAx val="5002"/></c:catAx>'
      + '<c:valAx><c:axId val="5002"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:delete val="0"/><c:axPos val="l"/><c:majorGridlines/><c:crossAx val="5001"/></c:valAx>';
    const title = o.title ? `<c:title><c:tx><c:rich><a:bodyPr/><a:p><a:r><a:t>${xml(o.title)}</a:t></a:r></a:p></c:rich></c:tx><c:overlay val="0"/></c:title><c:autoTitleDeleted val="0"/>` : '';
    const n = nextNo(/^xl\/charts\/chart(\d+)\.xml$/), chart = `xl/charts/chart${n}.xml`;
    set(chart, `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><c:chartSpace xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="${NS}"><c:chart>${title}<c:plotArea><c:layout/>${plot}</c:plotArea><c:legend><c:legendPos val="b"/><c:overlay val="0"/></c:legend><c:plotVisOnly val="1"/></c:chart></c:chartSpace>`);
    addCt(chart, 'application/vnd.openxmlformats-officedocument.drawingml.chart+xml');
    // the sheet's own drawing part takes the chart, or a new one
    const srels = relsOf(sp), have = [...get(srels).matchAll(/<Relationship\b([^>]*)\/>/g)].map((m) => m[1]).find((a) => /\/drawing"/.test(a));
    let drawing: string;
    if (have) drawing = 'xl/' + /Target="([^"]+)"/.exec(have)![1].replace(/^(\.\.\/)+/, '').replace(/^\/?xl\//, '');
    else {
      drawing = `xl/drawings/drawing${nextNo(/^xl\/drawings\/drawing(\d+)\.xml$/)}.xml`;
      set(drawing, '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"></xdr:wsDr>');
      addCt(drawing, 'application/vnd.openxmlformats-officedocument.drawing+xml');
      const rid = addRel(srels, 'drawing', '../' + drawing.slice(3));
      s.post = insertBefore(s.post, AFTER_CF.slice(AFTER_CF.indexOf('<legacyDrawing')), `<drawing r:id="${rid}"/>`);
      if (!/xmlns:r=/.test(s.pre)) s.pre = s.pre.replace(/<worksheet\b/, `<worksheet xmlns:r="${NS}"`);
    }
    const cid = addRel(relsOf(drawing), 'chart', '../charts/' + chart.split('/').pop()), id = 100 + n;
    const anchor = `<xdr:twoCellAnchor><xdr:from><xdr:col>${a0 - 1}</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>${ar0 - 1}</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:from><xdr:to><xdr:col>${a1}</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>${ar1}</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:to><xdr:graphicFrame macro=""><xdr:nvGraphicFramePr><xdr:cNvPr id="${id}" name="Chart ${n}"/><xdr:cNvGraphicFramePr/></xdr:nvGraphicFramePr><xdr:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/></xdr:xfrm><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/chart"><c:chart xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:r="${NS}" r:id="${cid}"/></a:graphicData></a:graphic></xdr:graphicFrame><xdr:clientData/></xdr:twoCellAnchor>`;
    set(drawing, get(drawing).replace('</xdr:wsDr>', anchor + '</xdr:wsDr>'));
    report.charts++;
  }
}

/** a book model (readDsvBook shape: sheets with rows of values / { v, f }, hidden, cf, validations; names) as .xlsx bytes, so the synthetic
 *  sample book can be written into like an imported one. shortcut: a number of 20,000,000 or more is taken for a date in minutes (2008 on) and
 *  written as a dated serial; fine for the synthetic sample, never used on an imported book (that one is patched, not rebuilt) */
export function bookToXlsx(book: Record<string, any>): Uint8Array {
  const DATE = 20000000, files: Record<string, string> = {}, ct: string[] = [], wbRels: string[] = [];
  book.sheets.forEach((sh: Record<string, any>, i: number) => {
    const s: ParsedSheet = { pre: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="' + NS + '">', post: '', rows: new Map() };
    (sh.rows || []).forEach((row: any[], r: number) => {
      const cells = new Map<number, string>();
      (row || []).forEach((v: any, c: number) => {
        if (v == null) return;
        const ref = idxToCol(c + 1) + (r + 1), isNumDate = (x: unknown): x is number => typeof x === 'number' && x >= DATE;
        if (typeof v === 'object') cells.set(c + 1, `<c r="${ref}"${isNumDate(v.v) ? ' s="1"' : ERR.test(v.v) ? ' t="e"' : typeof v.v === 'string' ? ' t="str"' : ''}><f>${xml(v.f.replace(/^=/, ''))}</f>${v.v == null ? '' : `<v>${xml(isNumDate(v.v) ? serialOf(v.v) : v.v)}</v>`}</c>`);
        else cells.set(c + 1, isNumDate(v) ? `<c r="${ref}" s="1"><v>${serialOf(v)}</v></c>` : cellXml(ref, v));
      });
      if (cells.size) s.rows.set(r + 1, { attrs: ` r="${r + 1}"`, cells });
    });
    const cf = (sh.cf || []).map((c: any, k: number) => `<conditionalFormatting sqref="${xml(c.range)}"><cfRule type="expression" priority="${k + 1}"><formula>${xml(c.formula.replace(/^=/, ''))}</formula></cfRule></conditionalFormatting>`).join('');
    const dv = (sh.validations || []).map((v: any) => `<dataValidation type="list" allowBlank="1" sqref="${xml(v.range)}"><formula1>${xml(String(v.list).replace(/^=/, ''))}</formula1></dataValidation>`).join('');
    s.post = cf + (dv ? `<dataValidations count="${sh.validations.length}">${dv}</dataValidations>` : '') + '</worksheet>';
    files[`xl/worksheets/sheet${i + 1}.xml`] = writeSheet(s);
    ct.push(`<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="${SHEET_CT}"/>`);
    wbRels.push(`<Relationship Id="rId${i + 1}" Type="${NS}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`);
  });
  const n = book.sheets.length, links = (book.links || []).map((l: any, k: number) => {
    files[`xl/externalLinks/externalLink${k + 1}.xml`] = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><externalLink xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="${NS}"><externalBook r:id="rId1"/></externalLink>`;
    files[`xl/externalLinks/_rels/externalLink${k + 1}.xml.rels`] = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${NS}/externalLinkPath" Target="${xml(l.target)}" TargetMode="External"/></Relationships>`;
    ct.push(`<Override PartName="/xl/externalLinks/externalLink${k + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.externalLink+xml"/>`);
    wbRels.push(`<Relationship Id="rId${n + 2 + k}" Type="${NS}/externalLink" Target="externalLinks/externalLink${k + 1}.xml"/>`);
    return `<externalReference r:id="rId${n + 2 + k}"/>`;
  });
  files['[Content_Types].xml'] = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${ct.join('')}</Types>`;
  files['_rels/.rels'] = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${NS}/officeDocument" Target="xl/workbook.xml"/></Relationships>`;
  files['xl/_rels/workbook.xml.rels'] = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${wbRels.join('')}<Relationship Id="rId${n + 1}" Type="${NS}/styles" Target="styles.xml"/></Relationships>`;
  files['xl/styles.xml'] = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="1"><font><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="2"><xf/><xf numFmtId="22" applyNumberFormat="1"/></cellXfs></styleSheet>';
  const names = (book.names || []).map((d: any) => `<definedName name="${xml(d.name)}">${xml(String(d.ref).replace(/^=/, ''))}</definedName>`).join('');
  files['xl/workbook.xml'] = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="${NS}"><sheets>${book.sheets.map((s: any, i: number) => `<sheet name="${xml(s.name)}" sheetId="${i + 1}"${s.hidden ? ' state="hidden"' : ''} r:id="rId${i + 1}"/>`).join('')}</sheets>${links.length ? `<externalReferences>${links.join('')}</externalReferences>` : ''}${names ? `<definedNames>${names}</definedNames>` : ''}</workbook>`;
  const out: Record<string, Uint8Array> = {};
  for (const [p, x] of Object.entries(files)) out[p] = strToU8(x);
  return zipSync(out, { level: 6 });
}

/** the Logbook rewrite of dsvLog fixDays (XLG-33) for a book model (readDsvBook) and its readTemplate: the data rows and the Last Row sentinel
 *  replaced in the book's own column order, Date / Start as dates, End = the next row's Start and Dur h as formulas, other columns from the row */
export function logRowsOp(book: Record<string, any>, read: Record<string, any>, fixed: Record<string, any>[], end: number): { op: 'rows'; sheet: string; from: number; to: number; rows: XlsxCellInput[][] } {
  const L = read.log, sh = book.sheets.find((s: any) => s.name === L.sheet), txt = (x: any): string => String((x && typeof x === 'object' ? x.v : x) ?? '').trim();
  const head: string[] = sh.rows[L.headerRow].map(txt), col = (n: string): number => head.indexOf(n), last: number = sh.rows.findIndex((r: any) => (r || []).some((x: any) => txt(x) === 'Last Row'));
  const first = L.headerRow + 2, A = (n: string): string => idxToCol(col(n) + 1); // 1-based number of the first data row; column letters by header
  const FIELDS: Record<string, string> = { 'Activity type': 'type', 'Work description': 'desc', Sealine: 'sealine', Platform: 'platform', 'Spool No.': 'spool', Note: 'note' };
  const rows: XlsxCellInput[][] = fixed.map((r, i) => {
    const R = first + i, out: XlsxCellInput[] = [];
    head.forEach((h, c) => {
      if (h === 'Date') out[c] = { d: Math.floor(r.start / 1440) * 1440 };
      else if (h === 'Start') out[c] = { d: r.start };
      else if (h === 'End') out[c] = { f: `=${A('Start')}${R + (r.endRef ?? 1)}` };
      else if (h === 'Dur h' && col('End') >= 0) out[c] = { f: `=(${A('End')}${R}-${A('Start')}${R})*24` };
      else if (FIELDS[h]) out[c] = r[FIELDS[h]] ?? null;
      else out[c] = null;
    });
    return out;
  });
  const sentinel: XlsxCellInput[] = []; sentinel[Math.max(0, col('Date'))] = 'Last Row'; sentinel[col('Start')] = { d: end };
  return { op: 'rows', sheet: L.sheet, from: first, to: last + 1, rows: [...rows, sentinel] };
}
