// XLG-120..123 DPR to schedule (board 51): time log to Logbook rows, actuals at the cut-off, forecast re-run with what moved it, and the
// write-back plan for the vessel book. Pure; moments are minutes (fieldUtil), hours print to 2 decimals.
// logbookRows(dpr, { types, dayStart }) -> { rows, total, closes, toConfirm, leftOut }
//   dpr: { id, date: ISO (report day, from dayStart to dayStart next day), confirmed, streams: [{ name, meanwhile, rows: [{ from: 'hh:mm',
//   to, type (as written), desc, sealine, loc, spool, activity }] }] }; types: [{ name, category }] (the book's lookup). A written type that
//   equals a lookup name (case, spaces and punctuation aside) is sure; anything else gets the closest name by word overlap, to confirm.
//   A meanwhile stream (ROV dive next to the divers) is named in leftOut and never posted. The day closes at exactly 24.00 h.
// actualsFromLog(rows, plan, { cutoff }) -> { [activity]: { start, finish, progress, remainingH, status } }
//   plan: { id: planned hours }. Only Operational rows are progress; downtime rows stay on their activity as standby (board 52 reads them).
// forecastRerun({ finish, dprs, buffer, open }) -> { before, after, deltaH, lines, shifted, stay }
//   Each downtime row (and each row flagged rework) of a confirmed DPR is a line; a row with `until` runs on to that clock (the weather
//   restart). The buffer absorbs min(its remaining hours, the sum of the lines). open: [{ id, offPath }].
// writeBackPlan(book, { logbook, actuals }) -> { append, cells, progress, starts, finishes, formulasOverwritten, complete, wasComplete }
//   book: { rows: [{ id, progress, start: { value, f }, finish: { value, f } }] }; matched by the stable ID, never by the activity text.
import { clock, span, moment, momentIso, h2, dayNo, isoOf } from './fieldUtil.js';

const key = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '');
const words = (s) => new Set(String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').split(' ').filter(Boolean));
function proposeType(written, types) {
  const exact = types.find(t => key(t.name) === key(written));
  if (exact) return { type: exact.name, category: exact.category, sure: true };
  const W = words(written);
  const score = (t) => { const T = words(t.name); let k = 0; for (const w of W) if (T.has(w)) k++; return k / Math.max(1, Math.max(W.size, T.size)); };
  const best = [...types].sort((a, b) => score(b) - score(a))[0];
  return best && score(best) > 0 ? { type: best.name, category: best.category, sure: false } : { type: null, category: null, sure: false };
}

export function logbookRows(dpr, { types = [], dayStart = '06:00' } = {}) {
  const d0 = clock(dayStart), rows = [], leftOut = [];
  for (const st of dpr.streams || []) {
    if (st.meanwhile) { leftOut.push(st.name); continue; }
    for (const r of st.rows || []) {
      const a = clock(r.from), mins = span(r.from, r.to);
      if (a == null || mins == null) throw new Error(`${dpr.id}: bad time ${r.from}-${r.to}`);
      const start = moment(dpr.date, a) + (a < d0 ? 1440 : 0), p = proposeType(r.type, types);
      rows.push({ dpr: dpr.id, date: isoOf(Math.floor(start / 1440)), from: r.from, to: r.to, start, end: start + mins, hours: h2(mins), written: r.type,
        type: p.type, category: p.category, sure: p.sure, desc: r.desc || '', sealine: r.sealine || '', loc: r.loc || '', spool: r.spool || '',
        activity: r.activity || null, rework: !!r.rework, until: r.until || null });
    }
  }
  rows.sort((p, q) => p.start - q.start);
  const minutes = rows.reduce((s, r) => s + r.end - r.start, 0);
  return { rows, total: h2(minutes), closes: minutes === 1440, toConfirm: rows.filter(r => !r.sure), leftOut };
}

export function actualsFromLog(rows, plan = {}, { cutoff } = {}) {
  const out = {};
  for (const id of Object.keys(plan)) {
    const mine = rows.filter(r => r.activity === id && (cutoff == null || r.start < cutoff));
    if (!mine.length) { out[id] = { start: null, finish: null, progress: 0, remainingH: plan[id], status: 'Not started' }; continue; }
    const work = mine.filter(r => r.category === 'Operational');
    const done = work.reduce((s, r) => s + r.end - r.start, 0) / 60, progress = Math.min(1, Math.round(done / plan[id] * 100) / 100);
    const finish = progress >= 1 ? Math.max(...mine.map(r => r.end)) : null;
    out[id] = { start: momentIso(Math.min(...mine.map(r => r.start))), finish: finish == null ? null : momentIso(finish), progress,
      remainingH: Math.max(0, Math.round((plan[id] - done) * 100) / 100), status: progress >= 1 ? 'Complete' : 'In progress' };
  }
  return out;
}

export function forecastRerun({ finish, dprs = [], buffer = null, open = [] }) {
  const lines = [];
  for (const d of dprs) {
    if (!d.confirmed) continue;
    for (const r of d.rows) {
      if (r.category === 'Operational' && !r.rework) continue;
      let mins = r.end - r.start;
      if (r.until) { const u = clock(r.until); let t = Math.floor(r.end / 1440) * 1440 + u; if (t < r.end) t += 1440; mins += t - r.end; }
      lines.push({ dpr: d.id, activity: r.activity, text: r.desc || r.written, h: Math.round(mins / 6) / 10 });
    }
  }
  const sum = lines.reduce((s, l) => s + l.h, 0);
  if (buffer) lines.push({ dpr: null, activity: buffer.id, text: 'Buffer ' + buffer.id + ' absorbed', h: -Math.min(buffer.remainingH, sum) });
  const deltaH = Math.round(lines.reduce((s, l) => s + l.h, 0) * 10) / 10;
  const [day, hm] = finish.split(' '), before = moment(day, clock(hm));
  return { before: momentIso(before), after: momentIso(before + Math.round(deltaH * 60)), deltaH, lines,
    shifted: open.filter(o => !o.offPath).length, stay: open.filter(o => o.offPath).length };
}

export function writeBackPlan(book, { logbook = [], actuals = {} }) {
  const cells = []; let progress = 0, starts = 0, finishes = 0;
  const wasComplete = book.rows.filter(r => r.progress >= 1).length;
  const byId = new Map(book.rows.map(r => [r.id, r]));
  for (const [id, a] of Object.entries(actuals)) {
    const row = byId.get(id);
    if (!row || a.status === 'Not started') continue;
    if (row.progress !== a.progress) { cells.push({ id, col: 'progress', value: a.progress }); progress++; }
    for (const k of ['start', 'finish']) {
      if (!a[k] || (row[k] && row[k].value === a[k])) continue;
      // a cell holding a formula keeps it; the actual goes in the Solvarium actual column next to it
      cells.push({ id, col: row[k] && row[k].f ? 'solvarium ' + k : k, value: a[k] });
      if (k === 'start') starts++; else finishes++;
    }
  }
  const formulasOverwritten = cells.filter(c => { const cell = byId.get(c.id)[c.col]; return cell && cell.f; }).length;
  const after = book.rows.filter(r => (actuals[r.id] ? actuals[r.id].progress : r.progress) >= 1).length;
  return { append: logbook.length, cells, progress, starts, finishes, formulasOverwritten, complete: after, wasComplete, total: book.rows.length };
}

/** the cut-off window: confirmed DPRs whose report day falls in [from, to) (ISO days); an unconfirmed one is never posted */
export function inWindow(dprs, from, to) {
  const a = dayNo(from), b = dayNo(to);
  return { posted: dprs.filter(d => d.confirmed && dayNo(d.date) >= a && dayNo(d.date) < b), waiting: dprs.filter(d => !d.confirmed && dayNo(d.date) >= a && dayNo(d.date) < b) };
}
