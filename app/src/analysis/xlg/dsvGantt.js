// XLG-20..23 the DSV hourly Gantt sheet (board 26): timescale, durations, status codes, summaries, links read from cell formulas, and an
// hourly forward / backward pass. Pure; every moment is an integer minute (analysis/xlg/dsvTime.js), durations are minutes.
//
// parseDuration(text) -> minutes: '19h', '3h20m', '200m', '19:00', '3.33h' (to the minute), '0.79d' (to the quarter hour: two decimals of a
//   day are 14.4 min apart, so '0.79d' is the planner's 19 h). Throws on anything else (typed cells are a trust boundary).
// openView({ dataDate, dayStartHour = 6, daysBefore = 1 }) -> the report-day start (06:00) daysBefore days before the one holding dataDate.
// timescale({ start, days = 4, intervalMin = 240, dayStartHour = 6 }) -> { start, intervalMin, perDay, cols: [{ t, hour, newDay, weekday }] }
//   (weekday 0 = Sunday); the interval must divide a day.
// scrollView(start, days, intervalMin = 240) -> { start, cols }: +-1 d moves 6 columns of 4 h, +-7 d 42.
// dataDateCheck({ start, scrollDays, dataDate }) -> { expected (start + scroll), diffMin, ok (within 1 day) }.
// printSetup({ sheet, headerRows: [r1, r2], taskCols: [c1, c2] }) -> A3 landscape with the header rows and task columns repeated.
// decodeRows(rows, dataDate) rows: [{ no, text, loc, level, progress (fraction; 1e-05 / 2e-05 / 3e-05 are status codes; null = blank), start, end }]
//   -> { rows: [{ ...row, kind, pct (0..1), bar, weighted }], coded, counts: { complete, active, planned }, windows: [{ no, text, start, end }] }
//   kind: task | summary (level < 3 with children below) | buffer (FLOAT / BUFFER text) | window (shutdown code + 'window' text) |
//   fabrication | shutdown | operator (the codes, progress 0) | hold (blank: elapsed time at the data date). Buffers and windows weigh 0.
// summaryPct(rows, dataDate) -> { average (the sheet's AVERAGE over the typed numbers, codes included), weighted (duration-weighted, decoded) } in %.
// formulaLinks({ rows: [{ no, row, text, loc, startF?, endF? }], startCol, endCol, older?: same shape for an older cut-off sheet })
//   -> { links: [{ from, to, type FS|SS|FF|SF, lagMin, formula, cell, source }], tasks: [{ no, source formula|older|open }], counts }
//   A start formula referring to another row's end is FS, to its start SS; an end formula to another end is FF, to a start SF. MAX(...) gives
//   one link per argument; MIN(...) or a range is a summary (formula, no link). A typed start takes the links of the same task text in `older`.
// placeHours({ tasks: [{ id, dur, start?, snet?, aStart?, aFinish? }], links }) -> [{ id, start, finish, float }]: earliest start from the
//   links (lags in minutes), a typed start when a task has no link, actual dates kept as they are; float to the latest finish. Throws on a cycle.
import { MIN_DAY } from './dsvTime.js';

export function parseDuration(text) {
  const s = String(text ?? '').trim().toLowerCase().replace(/\s+/g, '');
  let m;
  if ((m = /^(\d+(?:\.\d+)?)d$/.exec(s))) return Math.round((+m[1] * MIN_DAY) / 15) * 15;
  if ((m = /^(\d+):([0-5]\d)$/.exec(s))) return +m[1] * 60 + +m[2];
  if ((m = /^(?:(\d+(?:\.\d+)?)h)?(?:(\d+)m(?:in)?)?$/.exec(s)) && (m[1] || m[2])) return Math.round((m[1] ? +m[1] * 60 : 0) + (m[2] ? +m[2] : 0));
  throw new Error(`not a duration: ${text}`);
}
export function fmtDuration(min) {
  const h = Math.floor(min / 60), r = min - h * 60;
  return r ? (h ? `${h}h${r}m` : `${r}m`) : `${h}h`;
}

const startOfReportDay = (t, dayStartHour) => {
  const off = dayStartHour * 60;
  return Math.floor((t - off) / MIN_DAY) * MIN_DAY + off;
};
export function openView({ dataDate, dayStartHour = 6, daysBefore = 1 }) {
  return startOfReportDay(dataDate, dayStartHour) - daysBefore * MIN_DAY;
}
export function timescale({ start, days = 4, intervalMin = 240, dayStartHour = 6 }) {
  if (!Number.isInteger(intervalMin) || intervalMin <= 0 || MIN_DAY % intervalMin) throw new Error(`interval ${intervalMin} min does not divide a day`);
  const s = startOfReportDay(start, dayStartHour), perDay = MIN_DAY / intervalMin, cols = [];
  for (let i = 0; i < days * perDay; i++) {
    const t = s + i * intervalMin, dayIdx = Math.floor((t - dayStartHour * 60) / MIN_DAY);
    cols.push({ t, hour: Math.floor((((t % MIN_DAY) + MIN_DAY) % MIN_DAY) / 60), newDay: i % perDay === 0, weekday: (((dayIdx + 4) % 7) + 7) % 7 });
  }
  return { start: s, intervalMin, perDay, cols };
}
export function scrollView(start, days, intervalMin = 240) {
  return { start: start + days * MIN_DAY, cols: (days * MIN_DAY) / intervalMin };
}
export function dataDateCheck({ start, scrollDays, dataDate }) {
  const expected = start + scrollDays * MIN_DAY, diffMin = dataDate - expected;
  return { expected, diffMin, ok: Math.abs(diffMin) <= MIN_DAY };
}
export function printSetup({ sheet, headerRows, taskCols }) {
  const q = "'" + String(sheet).replace(/'/g, "''") + "'";
  return { paperSize: 8, paper: 'A3', orientation: 'landscape', titles: `${q}!$${taskCols[0]}:$${taskCols[1]},${q}!$${headerRows[0]}:$${headerRows[1]}` };
}

export const STATUS_CODES = [[1e-5, 'fabrication'], [2e-5, 'shutdown'], [3e-5, 'operator']];
const codeOf = (p) => (p == null ? null : (STATUS_CODES.find(([v]) => Math.abs(p - v) < 1e-9) || [])[1] || null);
const isBuffer = (text) => /\bfloat\b|\bbuffer\b/i.test(String(text));

export function decodeRows(rows, dataDate) {
  const out = rows.map((r, i) => {
    const next = rows[i + 1], code = codeOf(r.progress);
    let kind = 'task', pct = r.progress == null ? 0 : Math.max(0, Math.min(1, r.progress));
    if (r.level != null && r.level < 3 && next && next.level > r.level) kind = 'summary';
    else if (isBuffer(r.text)) { kind = 'buffer'; pct = 0; }
    else if (code === 'shutdown' && /window/i.test(r.text)) { kind = 'window'; pct = 0; }
    else if (code) { kind = code; pct = 0; }
    else if (r.progress == null) { kind = 'hold'; pct = r.end > r.start ? Math.max(0, Math.min(1, (dataDate - r.start) / (r.end - r.start))) : 0; }
    return { ...r, kind, pct };
  });
  // a summary's % = duration-weighted over the rows below it up to the next row of its level or higher
  out.forEach((r, i) => {
    if (r.kind !== 'summary') return;
    let w = 0, s = 0;
    for (let j = i + 1; j < out.length && out[j].level > r.level; j++) {
      const c = out[j];
      if (c.kind === 'summary' || c.kind === 'buffer' || c.kind === 'window') continue;
      const dur = Math.max(0, c.end - c.start);
      w += dur; s += dur * c.pct;
    }
    r.pct = w ? s / w : 0;
  });
  const counts = { complete: 0, active: 0, planned: 0 };
  for (const r of out) {
    r.bar = r.pct >= 1 ? 'complete' : r.pct > 0 ? 'active' : 'planned';
    r.weighted = r.kind !== 'summary' && r.kind !== 'buffer' && r.kind !== 'window';
    counts[r.bar]++;
  }
  return {
    rows: out, counts, coded: out.filter((r) => codeOf(r.progress)).length,
    windows: out.filter((r) => r.kind === 'window').map((r) => ({ no: r.no, text: r.text, start: r.start, end: r.end, snet: r.start, fnlt: r.end })),
  };
}

export function summaryPct(rows, dataDate) {
  const typed = rows.filter((r) => r.progress != null && Number.isFinite(r.progress));
  const average = typed.length ? (typed.reduce((s, r) => s + r.progress, 0) / typed.length) * 100 : 0;
  const dec = decodeRows(rows.map((r) => ({ ...r, level: 3 })), dataDate).rows.filter((r) => r.weighted);
  const w = dec.reduce((s, r) => s + Math.max(0, r.end - r.start), 0);
  return { average, weighted: w ? (dec.reduce((s, r) => s + Math.max(0, r.end - r.start) * r.pct, 0) / w) * 100 : 0, minutes: w };
}

const PLATFORM_COLORS = { 'PB-01': '#5B8DB8', 'PB-02': '#7A9E5A', 'PB-03': '#B07AA1', 'PB-04': '#D98B3A', 'PB-05': '#4E9A94', 'PB-06': '#A3763D' };
export const locationColor = (loc) => PLATFORM_COLORS[(/PB-0\d/.exec(String(loc)) || [])[0]] || '#8A8F98';
export const WBS_COLORS = ['#14332C', '#2C5247', '#4A6E62'];
export const wbsColor = (level) => WBS_COLORS[Math.max(1, Math.min(3, level || 3)) - 1];

// ---- formulas -> links
function lagOf(s) {
  let m;
  if ((m = /^(\d+(?:\.\d+)?)\/24$/.exec(s))) return Math.round(+m[1] * 60);
  if ((m = /^(\d+(?:\.\d+)?)\/1440$/.exec(s))) return Math.round(+m[1]);
  if ((m = /^time\((\d+),(\d+),(\d+)\)$/i.exec(s))) return +m[1] * 60 + +m[2];
  if ((m = /^(\d+(?:\.\d+)?)$/.exec(s))) return Math.round(+m[1] * MIN_DAY);
  return null;
}
// split on top-level commas / signs
function splitTop(s, seps) {
  const parts = [];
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
export function parseFormula(f) {
  const s = String(f).replace(/^=/, '').replace(/\s+/g, '');
  if (/:/.test(s) || /^(min|average|sum)\(/i.test(s)) return { summary: true, refs: [] };
  const refs = [];
  const walk = (expr, outerLag) => {
    const terms = splitTop(expr, '+-');
    let lag = 0;
    const heads = [];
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

const norm = (t) => String(t ?? '').toLowerCase().replace(/\s+/g, ' ').trim();

function linksOfSheet(rows, startCol, endCol, source) {
  const byRow = new Map(rows.map((r) => [r.row, r]));
  const per = new Map();
  for (const r of rows) {
    const out = [];
    let has = false;
    for (const [f, cellCol, isStart] of [[r.startF, startCol, true], [r.endF, endCol, false]]) {
      if (!f) continue;
      if (isStart) has = true;
      const p = parseFormula(f);
      for (const ref of p.refs) {
        const from = byRow.get(ref.row);
        if (!from || from.row === r.row || (ref.col !== startCol && ref.col !== endCol)) continue;
        const toEnd = ref.col === endCol;
        const type = isStart ? (toEnd ? 'FS' : 'SS') : (toEnd ? 'FF' : 'SF');
        out.push({ from, type, lagMin: ref.lagMin, formula: f, cell: cellCol + r.row, source });
      }
    }
    per.set(r.row, { has, links: out });
  }
  return per;
}

export function formulaLinks({ rows, startCol = 'N', endCol = 'O', older = null }) {
  const cur = linksOfSheet(rows, startCol, endCol, 'formula');
  const old = older ? linksOfSheet(older.rows, older.startCol || startCol, older.endCol || endCol, 'older') : null;
  const curByText = new Map();
  for (const r of rows) { const k = norm(r.text) + '|' + norm(r.loc); if (!curByText.has(k)) curByText.set(k, r); }
  const oldByText = new Map();
  if (older) for (const r of older.rows) { const k = norm(r.text) + '|' + norm(r.loc); if (!oldByText.has(k)) oldByText.set(k, r); }
  const links = [], tasks = [];
  for (const r of rows) {
    const c = cur.get(r.row);
    if (c.has) {
      tasks.push({ no: r.no, source: 'formula' });
      for (const l of c.links) links.push({ from: l.from.no, to: r.no, type: l.type, lagMin: l.lagMin, formula: l.formula, cell: l.cell, source: 'formula' });
      continue;
    }
    const k = norm(r.text) + '|' + norm(r.loc), o = old && oldByText.get(k), ol = o ? old.get(o.row).links : [];
    const mapped = ol.map((l) => ({ l, to: curByText.get(norm(l.from.text) + '|' + norm(l.from.loc)) })).filter((x) => x.to && x.to.no !== r.no);
    if (mapped.length) {
      tasks.push({ no: r.no, source: 'older' });
      for (const { l, to } of mapped) links.push({ from: to.no, to: r.no, type: l.type, lagMin: l.lagMin, formula: l.formula, cell: l.cell, source: 'older' });
    } else tasks.push({ no: r.no, source: 'open' });
  }
  // the endF FF link of a row that also has a start formula stays with it; nothing above adds links twice
  const counts = { formula: 0, older: 0, open: 0, links: links.length, FS: 0, SS: 0, FF: 0, SF: 0 };
  for (const t of tasks) counts[t.source]++;
  for (const l of links) counts[l.type]++;
  return { links, tasks, counts };
}

export function placeHours({ tasks, links }) {
  const idx = new Map(tasks.map((t, i) => [t.id, i]));
  const preds = tasks.map(() => []), succs = tasks.map(() => []), indeg = tasks.map(() => 0);
  for (const l of links) {
    const a = idx.get(l.from), b = idx.get(l.to);
    if (a == null || b == null) throw new Error(`link ${l.from} -> ${l.to}: unknown task`);
    preds[b].push({ i: a, l }); succs[a].push({ i: b, l }); indeg[b]++;
  }
  const order = [], q = [];
  indeg.forEach((d, i) => { if (!d) q.push(i); });
  while (q.length) { const i = q.shift(); order.push(i); for (const s of succs[i]) if (!--indeg[s.i]) q.push(s.i); }
  if (order.length !== tasks.length) throw new Error('the links form a cycle');
  const es = [], ef = [];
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
  const end = Math.max(...ef), lf = tasks.map(() => end), ls = [];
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
