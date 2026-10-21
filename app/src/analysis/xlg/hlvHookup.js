// HLV book, Hook-up tracker (canvas row 8, board 38, cards XLG-69..72). Pure; dates are whole day numbers (fieldTime.js minute / 1440).
// A platform holds items (steps Fit-up, Weld, Visual, NDT, Paint, Others) and painting rows (coats B/P, 2nd, Top, Touch-up, Washdown);
// a step absent from an item is not applicable. A step is { target, done } (done = null while open). Links { from, to, lag } join steps
// across items ('8.N' = item 8 NDT, 'C4.BP' = coat row C4 B/P coat).
//   tick         XLG-69 / 70 a tick writes the cut-off date; a coat waits for the coat before it; a frozen platform takes no tick
//   counts       XLG-69 done / total steps and percent of a platform
//   delays       XLG-71 open steps past target at the cut-off, with the steps they hold up (next step of the item, FS + 0, and links)
//   stepPlan     XLG-71 the generated day plan: past-target steps first on day 01, then each open step on its target day
//   rollup       XLG-72 done / total per Gantt bar; Paint steps and every coat roll up to the paint bar, all to the summary bar
//   importRemainingWorks XLG-72 the legacy "Remaining Hook-up Works" sheet: checkboxes to ticks, typed and chained dates to targets and links
import { round } from './fieldTime.js';

export const STEPS = ['F', 'W', 'V', 'N', 'P', 'O'];
export const STEP_NAMES = { F: 'Fit-up', W: 'Weld', V: 'Visual', N: 'NDT', P: 'Paint', O: 'Others' };
export const COATS = ['BP', 'C2', 'TOP', 'TU', 'WASH'];
export const COAT_NAMES = { BP: 'B/P coat', C2: '2nd coat', TOP: 'Top coat', TU: 'Touch-up', WASH: 'Washdown' };

const rowsOf = (p) => [...p.items.map(i => ({ row: i, keys: STEPS, cells: i.steps, coat: false })), ...(p.coats || []).map(c => ({ row: c, keys: COATS, cells: c.coats, coat: true }))];
function* allSteps(p) { for (const r of rowsOf(p)) for (const k of r.keys) if (r.cells[k]) yield { ref: r.row.no + '.' + k, row: r.row, key: k, step: r.cells[k], coat: r.coat }; }

export function counts(p) {
  let done = 0, total = 0;
  for (const s of allSteps(p)) { total++; if (s.step.done != null) done++; }
  return { done, total, pct: total ? round(100 * done / total) : 0 };
}

/** Tick { no, key } on the cut-off day; returns { platform } or { error } */
export function tick(p, { no, key }, cutoffDay) {
  if (p.frozen) return { error: `${p.id} is frozen at ${p.rev}` };
  const r = rowsOf(p).find(x => String(x.row.no) === String(no)), s = r && r.cells[key];
  if (!s) return { error: `${no} has no step ${key}` };
  if (s.done != null) return { error: `${no}.${key} is already done` };
  if (r.coat) { const before = r.keys.slice(0, r.keys.indexOf(key)).filter(k => r.cells[k]); const open = before.find(k => r.cells[k].done == null); if (open) return { error: `${no}: ${COAT_NAMES[open]} must be done before ${COAT_NAMES[key]}` }; }
  const upd = (row) => String(row.no) !== String(no) ? row : r.coat ? { ...row, coats: { ...row.coats, [key]: { ...s, done: cutoffDay } } } : { ...row, steps: { ...row.steps, [key]: { ...s, done: cutoffDay } } };
  return { platform: { ...p, items: p.items.map(upd), coats: (p.coats || []).map(upd) } };
}

function holdsOf(p) {
  const holds = new Map(), add = (a, b) => { if (!holds.has(a)) holds.set(a, []); if (!holds.get(a).includes(b)) holds.get(a).push(b); };
  for (const r of rowsOf(p)) { const ks = r.keys.filter(k => r.cells[k]); for (let i = 0; i + 1 < ks.length; i++) add(r.row.no + '.' + ks[i], r.row.no + '.' + ks[i + 1]); }
  for (const l of p.links || []) add(l.from, l.to);
  return holds;
}

/** Open steps whose target is before the cut-off day, latest first */
export function delays(p, cutoffDay) {
  const holds = holdsOf(p), out = [];
  for (const s of allSteps(p)) if (s.step.done == null && s.step.target != null && s.step.target < cutoffDay) out.push({ ref: s.ref, no: s.row.no, key: s.key, target: s.step.target, delay: cutoffDay - s.step.target, holds: holds.get(s.ref) || [] });
  return out.sort((a, b) => b.delay - a.delay || a.ref.localeCompare(b.ref));
}

/** Open steps on day 1..days of the plan (day 1 = cut-off day): late steps first on day 1, then by target day */
export function stepPlan(p, cutoffDay, days = 6) {
  const late = new Set(delays(p, cutoffDay).map(d => d.ref)), out = [];
  for (const s of allSteps(p)) {
    if (s.step.done != null || s.step.target == null) continue;
    const day = Math.max(s.step.target, cutoffDay) - cutoffDay + 1;
    if (day <= days) out.push({ ref: s.ref, no: s.row.no, key: s.key, day, late: late.has(s.ref), delay: late.has(s.ref) ? cutoffDay - s.step.target : 0 });
  }
  return out.sort((a, b) => (b.late - a.late) || b.delay - a.delay || a.day - b.day || a.ref.localeCompare(b.ref));
}

/** done / total / percent per bar and for the summary bar */
export function rollup(p, { paintBar, summary }) {
  const bars = new Map(), add = (bar, done) => { if (!bars.has(bar)) bars.set(bar, { bar, done: 0, total: 0 }); const b = bars.get(bar); b.total++; if (done) b.done++; };
  for (const s of allSteps(p)) add(s.coat || s.key === 'P' ? paintBar : s.row.bar, s.step.done != null);
  const list = [...bars.values()].map(b => ({ ...b, pct: round(100 * b.done / b.total) })), c = counts(p);
  return { bars: list, summary: { bar: summary, done: c.done, total: c.total, pct: c.pct } };
}

// Legacy sheet: item columns C..H = F W V N P O, coat columns C..G = BP C2 TOP TU WASH; a cell is { v: day, f: '=E6+1', checked, red }
const COLS = 'CDEFGH';
/** rows [{ row, no, text, bar, cells: { C: cell, ... } }], coatRows likewise -> { items, coats, links, confirm } */
export function importRemainingWorks({ rows = [], coatRows = [] }) {
  const at = new Map(), links = [], confirm = [];
  const read = (r, keys) => {
    const out = {};
    keys.forEach((k, i) => {
      const c = r.cells && r.cells[COLS[i]]; if (!c || (c.v == null && !c.f)) return;
      out[k] = { target: c.v ?? null, done: c.checked ? c.v ?? null : null };
      at.set(COLS[i] + r.row, { ref: r.no + '.' + k, cell: c, step: out[k] });
      if (c.red) confirm.push({ ref: r.no + '.' + k, why: 'red font' });
    });
    return out;
  };
  const items = rows.map(r => ({ no: r.no, text: r.text, bar: r.bar, steps: read(r, STEPS) }));
  const coats = coatRows.map(r => ({ no: r.no, text: r.text, bar: r.bar, coats: read(r, COATS) }));
  for (const [, { ref, cell, step }] of at) { // ponytail: one pass, a chain of uncached formulas fills only its first link
    const m = /^=\s*([C-H])(\d+)\s*([+-]\s*\d+)?\s*$/.exec(cell.f || '');
    const src = m && at.get(m[1] + m[2]), lag = m && m[3] ? +m[3].replace(/\s/g, '') : 0;
    if (!src) continue;
    links.push({ from: src.ref, to: ref, lag });
    if (step.target == null && src.step.target != null) step.target = src.step.target + lag;
  }
  return { items, coats, links, confirm };
}
