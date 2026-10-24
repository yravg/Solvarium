// XLG-58..59 the DSV book template reader and workbook health check (board 35). Pure; works on a book model the xlsx reader builds:
//   book = { sheets: [{ name, hidden, rows: [[value | { v, f }]] (0-based), shapes: [text], cf: [{ range, formula }], validations: [{ range, list }] }],
//            names: [{ name, ref }], links: [{ target, found (true | false | null = not checked) }], pivots: [{ sheet, name, cacheRows }], charts: [{ sheet, title }] }
//   dates are integer minutes (dsvTime.js); a formula cell is { v (cached), f }.
//
// readTemplate(book, { sheet }) -> { activities, log, types, spools, punch, shutdowns, dashBlocks, missing } every table found by its anchor text, not a
//   fixed address: activities = the header row with 'Task' and 'Progress' on the latest cut-off sheet (or the sheet named), to the first row without a task; log =
//   the Logbook header 'Date' in column A to the 'Last Row' text (rows in the dsvLog.js shape, endRef from the End formula: 0 when it reads its own row or one above); types = the
//   rows under 'Category Drop Down List.'; spools = Spools header row 3 to 'Total Tie-in Points ='; punch = Punch List header row 1 to the
//   first blank row; shutdowns = shapes 'Shutdown (dd - dd Mon yyyy)'; dashBlocks = Dashboard column H cells 'SL-nn'. A missing anchor is
//   listed in `missing`, never guessed.
// bookHealth(book, read, { dashStale, mentions, spools }) -> findings worst first: [{ id, severity error | warning | info, title, where,
//   count, cells, action fix | open | refresh | archive | none, writes, detail }]; 12 detectors (names, links, drop-down, log days, End two
//   rows down, spool name variants, pivots, CF, typed dashboard dates, progress vs actuals, leftovers, row number formulas).
// fixOps(findings, selected, read) -> ops for the selected findings with action 'fix' only: deleteName | breakLink | validation + set (to
//   confirm) | formula | deleteCf. Never a sheet, a pivot or a typed value.
// decide(findings, decisions) -> decisions checked: an Ignore needs a reason.
// reportSheet(findings, decisions, { maxCells = 20 }) -> 2D values of the 'Solvarium Report' sheet, one row per finding.
import { dayCheck } from './dsvLog.js';
import { parseSheetName } from './dsvRevisions.js';
import { mergeVariants } from './dsvRegisters.js';

const col = (c) => { let s = ''; for (let n = c + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s; return s; };
const ref = (r, c) => col(c) + (r + 1);
const val = (x) => (x && typeof x === 'object' ? x.v : x);
const fx = (x) => (x && typeof x === 'object' ? x.f || null : null);
const txt = (x) => String(val(x) ?? '').trim();
const sheetOf = (book, name) => book.sheets.find((s) => s.name === name);
const findCell = (sh, test) => {
  for (let r = 0; r < sh.rows.length; r++) for (let c = 0; c < (sh.rows[r] || []).length; c++) if (test(txt(sh.rows[r][c]))) return { r, c };
  return null;
};

export function readTemplate(book, { sheet } = {}) {
  const missing = [], out = { missing };
  // the latest cut-off sheet holds the activity table
  const cuts = book.sheets.map((s) => ({ s, p: parseSheetName(s.name) })).filter((x) => x.p && !x.p.bare && !x.s.hidden);
  const cur = sheet != null ? book.sheets.filter((s) => s.name === sheet).map((s) => ({ s }))[0] : cuts.sort((a, b) => b.p.mon - a.p.mon || b.p.day - a.p.day)[0];
  const head = cur && cur.s.rows.findIndex((row) => (row || []).some((x) => txt(x) === 'Task') && (row || []).some((x) => txt(x) === 'Progress'));
  if (!cur || head < 0) missing.push('activities: no sheet with a Task + Progress header');
  else {
    const h = cur.s.rows[head].map(txt), ci = (n) => h.indexOf(n), rows = [];
    for (let r = head + 1; r < cur.s.rows.length && txt(cur.s.rows[r][ci('Task')]); r++) {
      const row = cur.s.rows[r];
      rows.push({ row: r, no: row[ci('No')], text: txt(row[ci('Task')]), progress: +val(row[ci('Progress')]) || 0, aStart: val(row[ci('Actual start')]) ?? null });
    }
    out.activities = { sheet: cur.s.name, headerRow: head, rows, cols: Object.fromEntries(h.map((n, i) => [n, i]).filter(([n]) => n)) };
  }
  const lg = sheetOf(book, 'Logbook');
  const lh = lg ? lg.rows.findIndex((row) => txt((row || [])[0]) === 'Date') : -1, last = lg ? lg.rows.findIndex((row) => (row || []).some((x) => txt(x) === 'Last Row')) : -1;
  if (lh < 0 || last < 0) missing.push('log: Logbook header or Last Row not found');
  else {
    const h = lg.rows[lh].map(txt), ci = (n) => h.indexOf(n), rows = [];
    for (let r = lh + 1; r < last; r++) {
      const row = lg.rows[r], m = /^=B(\d+)$/.exec(fx(row[ci('End')]) || ''), t = m ? +m[1] - 1 : null; // t: the row the End formula reads
      rows.push({ row: r, start: val(row[ci('Start')]), type: txt(row[ci('Activity type')]), desc: txt(row[ci('Work description')]), sealine: txt(row[ci('Sealine')]),
        platform: txt(row[ci('Platform')]), spool: txt(row[ci('Spool No.')]), note: txt(row[ci('Note')]), endRef: t == null ? 1 : t > r ? t - r : 0 });
    }
    out.log = { sheet: 'Logbook', headerRow: lh, rows, end: val(lg.rows[last][ci('Start')]), typeCol: ci('Activity type') };
  }
  const tAt = book.sheets.map((s) => ({ s, at: findCell(s, (t) => t === 'Category Drop Down List.') })).find((x) => x.at);
  if (!tAt) missing.push("types: 'Category Drop Down List.' not found");
  else {
    const { s, at } = tAt, types = [];
    for (let r = at.r + 1; r < s.rows.length && txt((s.rows[r] || [])[at.c]); r++) types.push({ type: txt(s.rows[r][at.c]), category: txt(s.rows[r][at.c + 1]), row: r });
    const abs = (r, c) => `$${col(c)}$${r + 1}`;
    out.types = { sheet: s.name, range: `${ref(at.r + 1, at.c)}:${ref(at.r + types.length, at.c + 1)}`, list: `='${s.name}'!${abs(at.r + 1, at.c)}:${abs(at.r + types.length, at.c)}`, rows: types };
  }
  const sp = sheetOf(book, 'Spools'), tot = sp && findCell(sp, (t) => t.startsWith('Total Tie-in Points ='));
  if (!sp || !tot) missing.push("spools: Spools sheet or 'Total Tie-in Points =' not found");
  else out.spools = { sheet: 'Spools', rows: sp.rows.slice(3, tot.r).filter((row) => txt((row || [])[0])).map((row) => row.map(val)) };
  const pl = sheetOf(book, 'Punch List');
  if (!pl) missing.push('punch: Punch List sheet not found');
  else { const rows = []; for (let r = 1; r < pl.rows.length && txt((pl.rows[r] || [])[0]); r++) rows.push(pl.rows[r].map(val)); out.punch = { sheet: 'Punch List', rows }; }
  out.shutdowns = book.sheets.flatMap((s) => (s.shapes || []).filter((t) => /^Shutdown \(\d{1,2} - \d{1,2} [A-Z][a-z]{2} \d{4}\)/.test(t)).map((text) => ({ sheet: s.name, text })));
  const db = sheetOf(book, 'Dashboard');
  out.dashBlocks = db ? db.rows.map((row, r) => ({ r, t: txt((row || [])[7]) })).filter((x) => /^SL-\d+$/.test(x.t)).map((x) => ({ sealine: x.t, row: x.r })) : [];
  if (!db) missing.push('dashBlocks: Dashboard sheet not found');
  return out;
}

const SEV = { error: 0, warning: 1, info: 2 };
const nearestType = (rows, i, types) => {
  for (let k = i - 1; k >= 0; k--) if (rows[k].platform === rows[i].platform && types.has(rows[k].type)) return rows[k].type;
  return null;
};
const rowsOfRange = (range) => { const m = /^[A-Z]+(\d+):[A-Z]+(\d+)$/.exec(range); return m ? [+m[1] - 1, +m[2] - 1] : null; };
const brokenCf = (sh, rule) => /#REF/i.test(rule.formula + rule.range)
  || [...String(rule.formula).matchAll(/\$?([A-Z]{1,3})\$?(\d+)/g)].some(([, c, r]) => !(sh.rows[+r - 1] || []).some((x) => txt(x)));

export function bookHealth(book, read, { dashStale = null, mentions = [], spools = [] } = {}) {
  const F = [], add = (f) => F.push({ cells: [], detail: null, ...f });
  const bad = book.names.filter((n) => /#REF/i.test(n.ref));
  if (bad.length) add({ id: 'names', severity: 'error', title: 'Broken defined names (#REF)', where: 'Name Manager', count: bad.length, cells: bad.map((n) => n.name), action: 'fix', writes: 'Deletes them; the list stays on Solvarium Report' });
  // found: false = the linked file is missing; null = not checked (a browser cannot see the file), reported only when none is known dead
  const dead = book.links.filter((l) => l.found === false), unchecked = book.links.filter((l) => l.found == null);
  if (dead.length) add({ id: 'links', severity: 'error', title: 'Dead external links', where: 'External links', count: dead.length, cells: dead.map((l) => l.target), action: 'fix', writes: 'Breaks the links; cached values stay' });
  else if (unchecked.length) add({ id: 'links', severity: 'warning', title: 'External links (not checked)', where: 'External links', count: unchecked.length, cells: unchecked.map((l) => l.target), action: 'fix', writes: 'Breaks the links; cached values stay' });
  const lg = sheetOf(book, 'Logbook');
  if (lg && read.log) {
    const v = (lg.validations || []).filter((x) => /#REF/i.test(x.list)), na = read.log.rows.filter((r) => /^#N\/A$/i.test(r.type));
    if (v.length || na.length) {
      const types = new Set((read.types?.rows || []).map((t) => t.type)), all = read.log.rows;
      add({ id: 'dropdown', severity: 'error', title: 'Broken drop-down', where: `Logbook ${v.map((x) => x.range).join(', ')}`, count: `${v.length} + ${na.length}`,
        cells: na.map((r) => ref(r.row, read.log.typeCol)), action: 'fix', writes: `Re-points the list to Types (${types.size}); ${na.length} cells get the nearest type to confirm`,
        detail: { lists: v, suggest: na.map((r) => ({ ref: ref(r.row, read.log.typeCol), type: nearestType(all, all.indexOf(r), types) })) } });
    }
    const dc = dayCheck(read.log.rows, { end: read.log.end });
    if (dc.flagged.length) add({ id: 'days', severity: 'warning', title: 'Log days not 24 h', where: 'Logbook, by Date', count: dc.flagged.length, action: 'open', writes: 'A flag column only; each day is fixed in Logbook',
      detail: { days: dc.flagged, gapMin: dc.flagged.reduce((a, d) => a + d.typedMin - 1440, 0) } });
    const two = read.log.rows.filter((r) => r.endRef !== 1);
    if (two.length) add({ id: 'end', severity: 'warning', title: 'End formula not on the next Start', where: 'Logbook C', count: two.length, cells: two.map((r) => ref(r.row, 2)), action: 'fix', writes: 'End computed from the next Start, never stored',
      detail: { rows: two.map((r) => r.row) } });
  }
  const mv = mergeVariants(mentions, spools), variants = [...mv.bySpool.values()].filter((e) => e.spellings.length > 1).reduce((a, e) => a + e.spellings.length, 0);
  if (variants) add({ id: 'variants', severity: 'warning', title: 'Spool name variants', where: 'Logbook, Gantt, Dashboard, Punch List', count: variants, action: 'open', writes: 'Opens Registers > Spools to merge' });
  const logN = read.log ? read.log.rows.length : 0, stale = book.pivots.filter((p) => p.cacheRows !== logN);
  if (stale.length) add({ id: 'pivots', severity: 'warning', title: 'Stale pivot caches', where: `Pivot: ${stale.length} caches hold ${stale.reduce((a, p) => a + p.cacheRows, 0)} of ${logN} rows`, count: stale.length, action: 'refresh', writes: 'Live tables replace them; caches refreshed or left' });
  const cf = book.sheets.flatMap((s) => (s.cf || []).filter((r) => brokenCf(s, r)).map((r) => ({ sheet: s.name, ...r })));
  if (cf.length) add({ id: 'cf', severity: 'warning', title: 'Broken conditional formats', where: [...new Set(cf.map((r) => `${r.sheet} ${r.range}`))].join(', '), count: cf.length, cells: cf.map((r) => `${r.sheet}!${r.range}`), action: 'fix', writes: `Deletes the ${cf.length} rules`, detail: { rules: cf } });
  const dates = dashStale && dashStale.findings.find((f) => f.topic === 'dates');
  if (dates) add({ id: 'dates', severity: 'warning', title: 'Typed Dashboard dates', where: 'Dashboard M / N vs the Gantt, over 1 h', count: dates.cells.length, cells: dates.cells.map((c) => c.ref), action: 'open', writes: 'Opens Progress > Dashboard' });
  if (read.activities) {
    const a = read.activities, col0 = (n) => a.cols[n], noAct = a.rows.filter((r) => r.progress > 0 && r.aStart == null), zero = a.rows.filter((r) => r.progress === 0 && r.aStart != null);
    if (noAct.length || zero.length) add({ id: 'progress', severity: 'warning', title: 'Progress and actual dates disagree', where: `${a.sheet}: % without actual start, or actual at 0 %`, count: `${noAct.length} + ${zero.length}`,
      cells: [...noAct, ...zero].map((r) => ref(r.row, col0('Progress'))), action: 'open', writes: 'Flags the rows; the planner decides' });
    const offs = a.rows.map((r) => /^=ROW\(\)-(\d+)$/.exec(fx(r.no) || '')).filter(Boolean);
    if (new Set(offs.map((m) => m[1])).size > 1) add({ id: 'rownums', severity: 'info', title: 'Row number formulas differ', where: `${a.sheet} B: ${[...new Set(offs.map((m) => `ROW()-${m[1]}`))].join(', ')}`, count: offs.length, action: 'none', writes: 'Nothing; Solvarium keeps its own IDs' });
  }
  const left = [
    ...book.sheets.filter((s) => s.name === 'Final Deliverables').map((s) => `${s.name}${s.hidden ? ' (hidden)' : ''}`),
    ...book.sheets.flatMap((s) => { const at = findCell(s, (t) => /^20\d\d-\d\d charter/i.test(t)); return at ? [`${s.name}!${ref(at.r, at.c)} ${txt(s.rows[at.r][at.c])}`] : []; }),
  ];
  const insp = book.charts.filter((c) => /^Inspection chart/i.test(c.title));
  if (insp.length) left.push(insp.map((c) => `${c.sheet}: ${c.title}`).join(', '));
  if (left.length) add({ id: 'leftovers', severity: 'info', title: 'Template leftovers', where: left.join('; '), count: left.length, cells: left, action: 'archive', writes: 'Archive: hidden and listed, nothing deleted' });
  return F.map((f, i) => ({ ...f, i })).sort((a, b) => SEV[a.severity] - SEV[b.severity] || a.i - b.i).map(({ i, ...f }) => f);
}

export function fixOps(findings, selected, read) {
  const ops = [], sel = new Set(selected);
  for (const f of findings) {
    if (!sel.has(f.id) || f.action !== 'fix') continue;
    if (f.id === 'names') for (const name of f.cells) ops.push({ op: 'deleteName', name });
    if (f.id === 'links') for (const target of f.cells) ops.push({ op: 'breakLink', target });
    if (f.id === 'dropdown') {
      for (const l of f.detail.lists) ops.push({ op: 'validation', sheet: 'Logbook', range: l.range, list: read.types.list });
      for (const s of f.detail.suggest) ops.push({ op: 'set', sheet: 'Logbook', ref: s.ref, v: s.type, note: 'Solvarium: nearest type, confirm' });
    }
    if (f.id === 'end') for (const r of f.detail.rows) ops.push({ op: 'formula', sheet: 'Logbook', ref: ref(r, 2), f: `=B${r + 2}` });
    if (f.id === 'cf') for (const r of f.detail.rules) ops.push({ op: 'deleteCf', sheet: r.sheet, range: r.range, formula: r.formula });
  }
  return ops;
}

export function decide(findings, decisions) {
  for (const f of findings) {
    const d = decisions[f.id];
    if (d && d.ignore != null && !String(d.ignore).trim()) throw new Error(`${f.title}: Ignore needs a reason`);
  }
  return decisions;
}

export function reportSheet(findings, decisions = {}, { maxCells = 20 } = {}) {
  const rows = [['Severity', 'Finding', 'Where', 'Count', 'Cells', 'What the add-in writes', 'Decision']];
  for (const f of findings) {
    const d = decisions[f.id], cells = f.cells.length > maxCells ? `${f.cells.slice(0, maxCells).join(', ')} ... ${f.cells.length - maxCells} more` : f.cells.join(', ');
    rows.push([f.severity, f.title, f.where, String(f.count), cells, f.writes, d ? (d.ignore != null ? `Ignored: ${d.ignore}` : d.fixed ? 'Fixed' : 'Open') : f.action === 'none' ? 'Ignored' : 'Open']);
  }
  return rows;
}
