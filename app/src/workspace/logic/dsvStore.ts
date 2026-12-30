// View models of the DSV tie-in book (windows F118-F121, canvas rows 6-7): the synthetic sample book (analysis/xlg/dsvSample.js) or a
// book the planner imported (io/xlsxDsvBook.js, kept in this tab's memory only, never on the project) run through the pure cores. The
// planner's decisions are kept on the project as api.ext('F118') with undo:
//   { loaded, renames: { pairKey: 'same' | 'different' }, baseline: key, left, right, dash: { topic: 'use' | 'keep' },
//     punch: { no: { evidence, by, at } }, health: { id: { fixed } | { ignore: reason } }, swl }
// A section the imported book cannot feed (no table found) shows the sample and says so (`src: 'sample'`). Pure apart from the held book.
import { readDsvBook } from '../../io/xlsxDsvBook.ts';
import { patchXlsx, bookToXlsx, logRowsOp } from '../../io/xlsxPatch.ts';
import { readTemplate, bookHealth, fixOps, decide, reportSheet } from '../../analysis/xlg/bookHealth.ts';
import { bookInputs } from '../../analysis/xlg/dsvBookInputs.ts';
import { openView, timescale, dataDateCheck, printSetup, decodeRows, summaryPct, formulaLinks } from '../../analysis/xlg/dsvGantt.ts';
import { parseSheetName, fileStamp, sheetStats, readCutoffs, finishTrend, matchSheets, pairKey, chainIds, revDiff, pickBaseline } from '../../analysis/xlg/dsvRevisions.ts';
import { deriveLog, lastDays, dayCheck, fixDays, breakdowns, typePicker, logToSchedule, hoursBy, mapTypes, greyArea, charterTable, allowances, charterPeriod, charterSheet } from '../../analysis/xlg/dsvLog.ts';
import { register, tieInCounts, removalLog, mergeVariants, spoolChain, liftCheck, punchSummary, closePunch, certificates, fragnet, deliverables, archiveSheet } from '../../analysis/xlg/dsvRegisters.ts';
import { stepTable, dashKpis, dprBlock, dprText, dashboardCells, staleCheck, writePlan, periodEnds, plannedCurve, actualCurve, forecastCurve, spoolCurve, logCharts, scurveSheet, scurveWrite } from '../../analysis/xlg/dsvDash.ts';
import { tmin, MIN_DAY } from '../../analysis/xlg/dsvTime.ts';
import * as S from '../../analysis/xlg/dsvSample.ts';

export const DSV_EXT = 'F118';
export const DUE_BY = tmin('2026-02-22');
const CAT = Object.fromEntries(S.CATEGORIES);

// ---- the imported book: this tab only; windows subscribe so all four follow an import
let held: any = null;
const subs = new Set<any>();
export const heldBook = () => held;
export const onBook = (f?: any) => { subs.add(f); return () => subs.delete(f); };
/** reads an .xlsx / .xlsm (the trust boundary: size, zip and package checks in readDsvBook; a personal-data sheet is never read) */
export function holdBook(name?: any, bytes?: any) {
  const book = readDsvBook(bytes), read = readTemplate(book);
  held = { name, bytes, book, read, inputs: bookInputs(book, read) };
  subs.forEach((f?: any) => f());
  return held;
}
export function dropBook() { held = null; folder = null; subs.forEach((f?: any) => f()); }

// ---- XLG-24: a folder of books (this tab only, like the held book). Every sheet with a Task + Progress header is read; the cut-off comes
// from the sheet name (readCutoffs), the data date of its status from the name (a bare 'DSV-Sch.' from the file name), never from a guess.
let folder: any = null;
export const heldFolder = () => folder;
/** list: [{ name, bytes }] -> { files, refused: [{ name, why }], start }: a file that is not a workbook is refused and named, the rest are read */
export function holdFolder(list?: any) {
  const files: any[] = [], refused: any[] = [];
  for (const f of list) {
    let book: any, sheets: any;
    try {
      book = readDsvBook(f.bytes);
      const stamp = fileStamp(f.name);
      sheets = book.sheets.map((sh?: any) => {
        const one = { ...book, sheets: [sh] }, g = bookInputs(one, readTemplate(one, { sheet: sh.name })).gantt;
        if (!g || !g.rows.length) return { name: sh.name, hidden: !!sh.hidden, stats: null };
        const p = parseSheetName(sh.name), dd = p && (p as any).bare ? (stamp ? Date.UTC(stamp.y, stamp.m - 1, stamp.d) / 60000 + 6 * 60 : null) : p ? sheetDataDate(sh.name, g.rows) : null;
        return { name: sh.name, hidden: !!sh.hidden, stats: sheetStats(g.rows, dd ?? 0), rows: g.rows };
      });
    } catch (e: any) { refused.push({ name: f.name, why: e.message }); continue; }
    if (!sheets.some((x?: any) => x.rows)) { refused.push({ name: f.name, why: 'no schedule sheet (no Task + Progress header)' }); continue; }
    files.push({ name: f.name, saved: book.saved ?? 0, active: book.active, sheets });
  }
  const starts = files.flatMap((f?: any) => f.sheets.flatMap((x?: any) => (x.rows || []).map((r?: any) => r.start)));
  folder = files.length ? { files, refused, start: Math.min(...starts) } : null;
  subs.forEach((f?: any) => f());
  return { files, refused };
}

/** XLG-33 / 39 / 44 / 49 / 57 / 58: the writes into the imported book (or the sample book as bytes) -> { name, bytes, report }; the planner saves
 *  the file, nothing is written behind them. A held book is replaced by the written one so the windows read what was written. */
export function writeIntoBook(ops?: any, { sheet }: any = {}, hb = held) {
  const src = hb ? hb.bytes : bookToXlsx(base().book), out = patchXlsx(src, ops, { sheet });
  const name = hb ? hb.name.replace(/(\.xls[xm])?$/i, (m?: any) => ' (Solvarium)' + (m || '.xlsx')) : 'DSV Petrel book (sample, Solvarium).xlsx';
  if (hb) holdBook(hb.name, out.bytes);
  return { name, bytes: out.bytes, report: out.report };
}
/** the Logbook fix of XLG-33 as one write (rows in the book order, the Last Row moved) */
export const logFixOp = (fix?: any, hb = held) => { const b = hb || base(); return logRowsOp(b.book, b.read, fix.rows, b.read.log.end); };
export const sampleBook = () => base().book;
/** the vessel book F128 writes back into (XLG-123): the imported book, else the sample, with its read tables and inputs */
export const dsvBookFor = (hb = held) => (hb ? { book: hb.book, read: hb.read, inputs: hb.inputs, src: 'book' } : { book: base().book, read: base().read, inputs: bookInputs(base().book, base().read), src: 'sample' });

// ---- the sample, built once (deterministic)
let sample: any = null;
function base() {
  if (sample) return sample;
  const chain = S.dsvChain(), sheets = S.CUTOFFS.map((_?: any, i?: any) => S.chainSheet(chain, i)), g = S.dsvGanttSheets(chain);
  const steps = S.dsvSteps(), spools = S.dsvSpools(steps), L = S.dsvLog(), book = S.dsvBook();
  sample = { sheets, g, steps, spools, L, D: deriveLog(L.rows as any, { end: L.end }), files: S.dsvFolder(sheets), book, read: readTemplate(book) };
  return sample;
}
const catOfLookup = (lookup?: any) => { const m = new Map<any, any>(lookup.map((t?: any) => [t.type, t.category])); return (t?: any): any => m.get(t); };

// an imported Gantt sheet takes its data date from its own name (DSV-Sch. 14-FEB at 06:00, the first such day on or after its
// earliest start); a name without a day keeps the sample's date and says so (dataDateFrom 'sample')
export function sheetDataDate(sheet?: any, rows?: any) {
  const p = parseSheetName(sheet);
  if (!p || (p as any).bare || !rows.length) return null;
  const first = Math.floor(Math.min(...rows.map((r?: any) => r.start)) / MIN_DAY) * MIN_DAY;
  for (let y = new Date(first * 60000).getUTCFullYear(), k = 0; k < 9; y++, k++) {
    const d = new Date(Date.UTC(y, (p as any).mon - 1, (p as any).day));
    if (d.getUTCDate() === (p as any).day && d.getTime() / 60000 >= first) return d.getTime() / 60000 + 6 * 60;
  }
  return null;
}

// ---- F118: Gantt, links, cut-offs, revision diff (XLG-20..31)
export function ganttModel(st: any = {}, hb = held) {
  const b = base(), inp = hb && hb.inputs.gantt, rows = inp ? inp.rows : b.g.cur, own = inp ? sheetDataDate(inp.sheet, rows) : null, dataDate = own ?? S.DATA_DATE;
  const dec = decodeRows(rows, dataDate), start = openView({ dataDate });
  const links = inp ? formulaLinks({ rows, startCol: inp.startCol, endCol: inp.endCol }) : formulaLinks({ rows, older: { rows: b.g.old } });
  return {
    src: inp ? 'book' : 'sample', sheet: inp ? inp.sheet : 'DSV-Sch. 14-FEB', dataDate, dataDateFrom: inp && own == null ? 'sample' : 'sheet', dec, sum: summaryPct(rows, dataDate), scale: timescale({ start }),
    check: inp ? null : dataDateCheck({ start: S.CAMPAIGN_START, scrollDays: S.SCROLL[S.SCROLL.length - 1], dataDate }), // the scroll offset of a held sheet is not read
    print: printSetup({ sheet: inp ? inp.sheet : 'DSV-Sch. 14-FEB', headerRows: [29, 33], taskCols: ['B', 'R'] }), links, names: new Map<any, any>(rows.map((r?: any) => [r.no, r.text])), view: { from: start, to: start + 4 * MIN_DAY },
  };
}

export function revModel(st: any = {}, fd = folder) {
  const b = base(), R = readCutoffs({ files: fd ? fd.files : b.files, campaignStart: fd ? fd.start : S.CAMPAIGN_START }), C = R.cutoffs;
  const sheets = fd ? C.map((c?: any) => fd.files.find((f?: any) => f.name === c.kept).sheets.find((x?: any) => x.name === c.sheet).rows) : b.sheets;
  const decisions = st.renames || {}, texts = sheets.map((rows?: any) => rows.map((r?: any) => ({ text: r.text })));
  const ch = chainIds(texts, decisions), confirm: any[] = [];
  for (let s = 1; s < texts.length; s++) for (const p of matchSheets(texts[s - 1], texts[s], { decisions }).pairs) {
    if (p.how === 'waiting') confirm.push({ at: C[s].label, from: texts[s - 1][p.a].text, to: texts[s][p.b].text, score: p.score, key: pairKey(texts[s - 1][p.a].text, texts[s][p.b].text) });
  }
  const decided = Object.entries(decisions).map(([key, v]: any) => ({ key, v }));
  const left = st.left ?? C.length - 2, right = st.right ?? C.length - 1, bl = pickBaseline(C, st.baseline ?? null), bi = bl.baseline ? C.indexOf(bl.baseline) : -1;
  const waiting = new Set<any>();
  ch.how.forEach((hw?: any, s?: any) => hw.forEach((h?: any, y?: any) => { if (h === 'waiting') waiting.add(ch.ids[s][y]); }));
  const rowsOf = (i?: any) => sheets[i].map((r?: any) => ({ text: r.text, finish: r.end, progress: r.progress }));
  const diff = revDiff({ left: rowsOf(left), right: rowsOf(right), leftIds: ch.ids[left], rightIds: ch.ids[right], base: bi >= 0 ? rowsOf(bi) : null, baseIds: bi >= 0 ? ch.ids[bi] : null, waiting });
  return { src: fd ? 'folder' : 'sample', refused: fd ? fd.refused : [], R, C, trend: finishTrend(C as any), confirm, decided, left, right, baseline: bl, diff, stats: sheetStats };
}

// ---- F119: Logbook and Charter (XLG-32..39)
export function logModel(st: any = {}, hb = held) {
  const b = base(), inp = hb && hb.inputs.log && hb.inputs.log.rows.length ? hb.inputs.log : null;
  const rows = inp ? inp.rows : b.L.rows, end = inp ? inp.end : b.L.end, lookup = inp && inp.lookup.length ? inp.lookup : b.L.lookup;
  const D = inp ? deriveLog(rows, { end }) : b.D, catOf = catOfLookup(lookup), days = Math.round((end - D[0].day) / MIN_DAY);
  // a row whose type is not in the lookup (#N/A after a broken drop-down) stops the charter, never a guess: the Health tab fixes it first
  let tb: any = null, charterError: any = null;
  try { tb = charterTable(D, { lookup, rateDay: 48000, shares: CAT }); } catch (e: any) { charterError = e.message; }
  return {
    src: inp ? 'book' : 'sample', D, catOf, end, last7: lastDays(D), dayCheck: dayCheck(rows, { end }), fix: fixDays(rows, { end }), breakdowns: breakdowns(D, catOf),
    picker: typePicker(lookup), toSchedule: logToSchedule(D, catOf, inp ? {} : b.L.acts), byCat: hoursBy(D, (r?: any) => catOf(r.type)), types: mapTypes(lookup, S.CATEGORIES.map(([c]: any) => c)),
    grey: greyArea(D), charter: tb, charterError, allow: tb && allowances(tb, { days }), period: charterPeriod(D, { onHire: inp ? D[0].start : b.L.onHire }), days,
    sheet: () => tb && charterSheet(tb, { title: 'Charter summary · DSV Petrel', categories: S.CATEGORIES.map(([c]: any) => c) }),
  };
}

// ---- F120: Dashboard and S-curve (XLG-40..49)
export function dashModel(st: any = {}) {
  const b = base(), catOf = catOfLookup(b.L.lookup), T = stepTable(b.steps, S.SEALINES), reg = register(b.spools, b.steps);
  const cur = S.CUTOFFS[S.CUTOFFS.length - 1], prev = S.CUTOFFS[S.CUTOFFS.length - 2];
  const K = dashKpis({ table: T, cutoff: cur, prevCutoff: prev, derived: b.D, catOf, logEnd: b.L.end });
  const P = dprBlock({ derived: b.D, catOf, table: T, punch: S.PUNCH, dataDate: S.DATA_DATE, dueBy: DUE_BY });
  const cells = dashboardCells({ table: T, register: reg, kpis: K, dpr: P, dataDate: S.DATA_DATE }), sheet = S.dsvDashSheet(b.steps);
  const E = periodEnds({ firstDay: b.D[0].start, dataDate: S.DATA_DATE, finish: cur.finish });
  const pts = [{ at: b.D[0].start, pct: 0 }, ...S.CUTOFFS.slice(0, 10).map((c?: any, k?: any) => ({ at: c.dataDate, pct: S.SNAPSHOT_PCT[k] })),
    { at: S.PREV_DATE, pct: T.total.prevPct }, { at: S.DATA_DATE, pct: T.total.pct }];
  const PL = plannedCurve(b.steps, E), AC = actualCurve(pts, E, S.DATA_DATE), FC = forecastCurve(b.steps, E, S.DATA_DATE), SC = spoolCurve(reg.rows as any, E, S.DATA_DATE);
  const V = scurveSheet({ ends: E, planned: PL, actual: AC, forecast: FC, spools: SC, baseLabel: '05 Dec', dataLabel: '14 Feb' });
  return {
    T, K, P, text: dprText(P), cells, lines: [...reg.byLine.entries()], regTotal: reg.total, stale: staleCheck(sheet, cells), ops: writePlan(sheet, cells, { decisions: st.dash || {} }), ends: E, planned: PL, actual: AC, forecast: FC,
    spools: SC, charts: logCharts(b.D, catOf), scurve: V, write: scurveWrite(['DSV-Sch. 14-FEB', 'Dashboard', 'S-Curve'], V),
  };
}

// ---- F121: Spools, Punch, Fragnet, Health, Leftovers (XLG-50..59)
export function regModel(st: any = {}, hb = held) {
  const b = base(), sp = hb && hb.inputs.spools ? hb.inputs.spools : b.spools, steps = hb && hb.inputs.spools ? [] : b.steps;
  const closed = st.punch || {}, items0 = hb && hb.inputs.punch ? hb.inputs.punch : S.PUNCH;
  const items = items0.map((p?: any) => (closed[p.no] ? closePunch(p, closed[p.no]) : p));
  const reg = register(sp, steps), lines = [...new Set(sp.map((s?: any) => s.sealine))];
  const chains = lines.map((l?: any) => { try { return { sealine: l, chain: spoolChain(sp, l) }; } catch (e: any) { return { sealine: l, error: e.message }; } });
  return {
    src: { spools: hb && hb.inputs.spools ? 'book' : 'sample', punch: hb && hb.inputs.punch ? 'book' : 'sample' }, reg, counts: tieInCounts(sp),
    removals: sp.filter((s?: any) => s.kind === 'removal').map((s?: any) => ({ id: s.id, ...removalLog(s) })), variants: hb ? null : mergeVariants(S.SPOOL_MENTIONS, sp), chains,
    lift: liftCheck(sp, { swl: st.swl || 50 }), punch: items, punchSum: punchSummary(items, { dueBy: DUE_BY }), certs: certificates(items, S.CERTIFICATES),
    fragnet: fragnet(S.FRAGNET, { predecessorFinish: S.FRAGNET.predecessorFinish }), deliv: deliverables(S.dsvDeliverables()), archive: archiveSheet('Final Deliverables'),
  };
}

export function healthModel(st: any = {}, hb = held) {
  const b = base(), book = hb ? hb.book : b.book, read = hb ? hb.read : b.read;
  let dashStale: any = null;
  if (!hb) { const d = dashModel(st); dashStale = d.stale; }
  const F = bookHealth(book, read, { dashStale, mentions: hb ? [] : S.SPOOL_MENTIONS, spools: hb ? hb.inputs.spools || [] : b.spools });
  const dec = st.health || {}, picked = F.filter((f?: any) => f.action === 'fix' && dec[f.id] && dec[f.id].fixed).map((f?: any) => f.id);
  return { src: hb ? 'book' : 'sample', name: hb ? hb.name : null, read, F, ops: fixOps(F, picked, read), report: () => reportSheet(F, decide(F, dec)), dec };
}
