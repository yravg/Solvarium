// Risk register (F26): bands for the 5×5 map, proposals from schedule findings, CSV round trip.
// Rows: { id, title, acts:[actId], prob (%), postProb (%), o, ml, p (wd), cost, owner, due,
//         mitigation, mitigationCost, status: 'accepted' | 'proposed' | 'closed', weather? }
import { computeDragTable } from '../../engine/engine.js';
import { runHealth } from '../../agent/dcma.js';
import { unzipSync } from 'fflate';
import { writeXlsx } from '../quality/xlsx.js';
import { listSheets, parseSheet, parseSharedStrings, toU8 } from '../../io/xlsxGantt.js';

export const PROB_BANDS = ['VL', 'L', 'M', 'H', 'VH']; // ≤ 10, < 30, < 45, < 70, ≥ 70 % (bands as drawn on the Exposure board)
export const IMPACT_BANDS = ['<2', '2–4', '5–9', '10–19', '20+']; // most-likely impact, wd

export const probBand = p => (p <= 10 ? 0 : p < 30 ? 1 : p < 45 ? 2 : p < 70 ? 3 : 4);
export const impactBand = ml => (ml < 2 ? 0 : ml < 5 ? 1 : ml < 10 ? 2 : ml < 20 ? 3 : 4);
// Weather risks carry no O/ML/P (modelled from the hindcast); they sit in the second impact band.
export const cellOf = (r, post) => `${PROB_BANDS[probBand(post && r.postProb != null ? r.postProb : r.prob)]}:${r.weather || r.ml == null ? 1 : impactBand(post && r.postMl != null ? r.postMl : r.ml)}`;
export const score = (r, post) => { const [pb, ib] = cellOf(r, post).split(':'); return (PROB_BANDS.indexOf(pb) + 1) * (+ib + 1); }; // probability × impact band, 1..25
// Heat colour of a cell (row = prob band 0..4, col = impact band 0..4), as drawn on the Exposure board.
export const heat = (pb, ib) => { const s = (pb + 1) * (ib + 1); return s <= 4 ? '#DCE8DF' : s < 10 ? '#F3E5C3' : s < 15 ? '#F2CBBE' : '#E7A08C'; };

export function validateRisk(r, actIds) {
  if (!r.title || !String(r.title).trim()) return `${r.id}: title is empty`;
  if (!(r.prob >= 0 && r.prob <= 100)) return `${r.id}: probability must be 0–100%`;
  if (!r.acts || !r.acts.length) return `${r.id}: map it to at least one activity`;
  const bad = actIds ? r.acts.filter(a => !actIds.has(a)) : [];
  if (bad.length) return `${r.id}: unknown activity ${bad.join(', ')}`;
  if (!r.weather && !(r.o <= r.ml && r.ml <= r.p)) return `${r.id}: impact needs O ≤ ML ≤ P`;
  return '';
}

// Candidate risks from schedule findings. Nothing enters the register until the analyst accepts it.
export function proposeRisks(project, cpm, res) {
  if (!project || !cpm || !cpm.TF) return [];
  const out = [];
  const live = project.activities.filter(a => a.status !== 'Complete' && a.kind !== 'LOE');
  const cal = project.calendars[project.defaultCal];
  const wd = (s, f) => (cal ? cal.idxBefore[Math.min(f, cal.idxBefore.length - 1)] - cal.idxBefore[Math.min(s, cal.idxBefore.length - 1)] : f - s);
  // 1 near-critical: positive float ≤ 10 wd, ranked by simulated criticality when a run exists
  const near = live.filter(a => cpm.TF[a.id] > 0 && wd(cpm.ES[a.id], cpm.ES[a.id] + cpm.TF[a.id]) <= 10 && a.dur > 0)
    .map(a => ({ a, tf: wd(cpm.ES[a.id], cpm.ES[a.id] + cpm.TF[a.id]), ci: res && res.crit ? res.crit[a.id] || 0 : null }))
    .sort((x, y) => (y.ci ?? 0) - (x.ci ?? 0) || x.tf - y.tf).slice(0, 2);
  for (const n of near) out.push({ kind: 'near-critical path', text: `${n.a.id} ${n.a.name} can close its +${n.tf} wd float${n.ci != null ? ` (index ${Math.round(n.ci * 100)}%)` : ''}`, acts: [n.a.id] });
  // 2 constrained milestones / activities (finish-no-later / mandatory)
  for (const a of live) {
    const c = [a.cstr, a.cstr2].find(x => x && ['FNLT', 'SNLT', 'MFO', 'MSO', 'FO', 'SO'].includes(x.type));
    if (!c) continue;
    const drivers = a.preds.map(p => p.id).filter(id => live.some(x => x.id === id)).slice(0, 2);
    out.push({ kind: 'constrained milestone', text: `${a.id} ${a.name} carries ${c.type} and has ${wd(cpm.ES[a.id], cpm.ES[a.id] + Math.max(0, cpm.TF[a.id]))} wd float`, acts: drivers.length ? drivers : [a.id] });
    if (out.length >= 4) break;
  }
  // 3 resource conflicts: first day a resource is over its capacity in the CPM (unlevelled) schedule
  for (const r of project.resources || []) {
    if (!(r.cap > 0)) continue;
    const use = new Map();
    for (const a of live) {
      const q = a.req && a.req[r.id];
      if (!q) continue;
      for (let t = cpm.ES[a.id]; t < cpm.EF[a.id]; t++) { const u = use.get(t) || { n: 0, acts: new Set() }; u.n += q; u.acts.add(a.id); use.set(t, u); }
    }
    const over = [...use.entries()].filter(([, u]) => u.n > r.cap).sort((x, y) => x[0] - y[0])[0];
    if (over) out.push({ kind: 'resource conflict', text: `${r.name} over-allocated (${over[1].n} of ${r.cap}) where ${[...over[1].acts].slice(0, 3).join(' and ')} overlap`, acts: [...over[1].acts].slice(0, 2) });
    if (out.filter(x => x.kind === 'resource conflict').length >= 2) break;
  }
  // 4 drag: the live activities that hold the finish most (removal drag, CPM), cached per CPM result
  const liveIds = new Set(live.map(a => a.id));
  for (const d of dragOf(project, cpm).filter(d => d.dragWd > 0 && liveIds.has(d.id)).slice(0, 2))
    out.push({ kind: 'drag', text: `${d.id} ${d.name} holds the finish: ${d.dragWd} wd of drag, so each day it slips moves completion`, acts: [d.id] });
  // 5 health: failing metrics of the active set that name live activities
  for (const f of runHealth(project, cpm).filter(f => f.status === 'fail' && (f.ids || []).some(id => liveIds.has(id))).slice(0, 2))
    out.push({ kind: 'DCMA', text: `DCMA ${f.title}: ${f.message}`, acts: f.ids.filter(id => liveIds.has(id)).slice(0, 3) });
  return out.map((x, i) => ({ id: 'P-' + String(i + 1).padStart(2, '0'), ...x }));
}

// ponytail: drag re-solves CPM once per activity; skipped above DRAG_CAP activities, cached per cpm object.
const DRAG_CAP = 400, dragCache = new WeakMap();
function dragOf(project, cpm) {
  if (project.activities.length > DRAG_CAP) return [];
  if (!dragCache.has(cpm)) { try { dragCache.set(cpm, computeDragTable(project).rows); } catch { dragCache.set(cpm, []); } }
  return dragCache.get(cpm);
}

// Accepting turns a proposal into a register row with default probability and impact for the analyst to edit.
export function acceptProposal(register, p) {
  const n = Math.max(0, ...register.map(r => +String(r.id).replace(/\D/g, '') || 0)) + 1;
  return [...register, { id: 'R-' + String(n).padStart(2, '0'), title: p.text, acts: p.acts, prob: 30, postProb: 30, o: 1, ml: 3, p: 6, cost: 0, owner: '', due: '', mitigation: '', status: 'accepted', source: p.kind }];
}

const COLS = ['id', 'title', 'acts', 'prob', 'postProb', 'o', 'ml', 'p', 'cost', 'mitigationCost', 'owner', 'due', 'mitigation', 'status'];
const q = v => { const s = v == null ? '' : String(v); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
export function registerToCsv(register) {
  return [COLS.join(','), ...register.map(r => COLS.map(k => q(k === 'acts' ? (r.acts || []).join(' ') : r[k])).join(','))].join('\n');
}
function splitCsv(line) {
  const out = []; let cur = '', inQ = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (inQ) { if (c === '"' && line[i + 1] === '"') { cur += '"'; i++; } else if (c === '"') inQ = false; else cur += c; }
    else if (c === '"') inQ = true; else if (c === ',') { out.push(cur); cur = ''; } else cur += c;
  }
  out.push(cur); return out;
}
export function registerFromCsv(text) {
  const lines = String(text).replace(/\r/g, '').split('\n').filter(l => l.trim());
  return registerFromGrid(splitCsv(lines.shift()), lines.map(splitCsv));
}
// head: column names, rows: arrays of cell text; columns outside COLS are ignored (CSV and xlsx share this)
function registerFromGrid(head0, rows) {
  const head = head0.map(h => String(h == null ? '' : h).trim());
  const num = new Set(['prob', 'postProb', 'o', 'ml', 'p', 'cost', 'mitigationCost']);
  return rows.map(c => {
    const r = {};
    head.forEach((h, i) => { if (!COLS.includes(h)) return; const v = String(c[i] ?? '').trim(); r[h] = h === 'acts' ? v.split(/[\s;]+/).filter(Boolean) : num.has(h) ? (v === '' ? null : +v) : v; });
    if (r.o == null && r.ml == null) r.weather = true;
    r.status = r.status || 'accepted';
    return r;
  }).filter(r => r.id);
}

// Excel round trip: one sheet 'Risk register', header row = COLS, numbers stay numbers. The reader takes the first
// sheet whose header holds an 'id' and a 'title' column.
export const registerToXlsx = (register) => writeXlsx([{ name: 'Risk register', rows: [COLS, ...register.map(r => COLS.map(k => (k === 'acts' ? (r.acts || []).join(' ') : r[k] == null ? '' : r[k])))] }]);
export function registerFromXlsx(input) {
  const pkg = unzipSync(toU8(input)), sst = parseSharedStrings(pkg['xl/sharedStrings.xml'] ? new TextDecoder().decode(pkg['xl/sharedStrings.xml']) : '');
  for (const sh of listSheets(pkg)) {
    if (!sh.path || !pkg[sh.path]) continue;
    const grid = [...parseSheet(new TextDecoder().decode(pkg[sh.path]), sst).rows.entries()].sort((a, b) => a[0] - b[0]).map(([, cells]) => { const row = []; for (const [c, cell] of cells) row[c - 1] = cell.v == null ? '' : cell.v; return row; });
    const hi = grid.findIndex(r => r.some(x => String(x).trim() === 'id') && r.some(x => String(x).trim() === 'title'));
    if (hi >= 0) return registerFromGrid(grid[hi], grid.slice(hi + 1));
  }
  throw new Error('No sheet with an id and a title column');
}

// Register rows per Projects-store version: record kind 'risk' (id = register id, e.g. 'R-03'), carried into the
// next saved version. Only open risks carry forward: a closed risk is stamped closedIn = the version it was closed
// on, and a read on any other version leaves it out, so the older version keeps it and the newer one does not.
export const RISK_KIND = 'risk';
export function registerStore(store, cid) {
  const rows = () => { try { return store.loadRecords(cid, RISK_KIND); } catch { return []; } };
  const put = r => store.saveRecord(cid, RISK_KIND, r.status === 'closed' ? { ...r, closedIn: r.closedIn ?? cid } : { ...r, closedIn: undefined }, { carry: true });
  return {
    list: () => rows().filter(r => r.status !== 'closed' || r.closedIn === cid),
    // → { row } or { error } naming the risk and the problem
    saveRisk(r, actIds) { const e = validateRisk(r, actIds); return e ? { error: e } : { row: put(r) }; },
    deleteRisk: id => store.deleteRecord(cid, RISK_KIND, id),
    // the editor saves the whole register: rows missing from the list are deleted
    replace(list) {
      const keep = new Set(list.map(r => r.id));
      for (const r of rows()) if (!keep.has(r.id)) store.deleteRecord(cid, RISK_KIND, r.id);
      for (const r of list) put(r);
    },
  };
}
