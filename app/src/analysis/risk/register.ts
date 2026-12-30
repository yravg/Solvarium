// Risk register (F26): bands for the 5×5 map, proposals from schedule findings, CSV round trip.
// Rows: { id, title, acts:[actId], prob (%), postProb (%), o, ml, p (wd), cost, owner, due,
//         mitigation, mitigationCost, category, source (kind of finding), description (free text),
//         status: 'accepted' | 'proposed' | 'closed', weather? }
import { computeDragTable } from '../../engine/engine.js';
import { calcEngineOptions } from '../../workspace/logic/calcEngine.ts';
import { runHealth } from '../../agent/dcma.js';
import { safeUnzip } from '../../io/safeZip.ts';
import { writeXlsx } from '../quality/xlsx.ts';
import { impactBand } from './bands.ts';
import { listSheets, parseSheet, parseSharedStrings, toU8 } from '../../io/xlsxGantt.js';
import { requireAnalysisWasm, wasmRiskRegisterScoresAndHeat } from '../../engine/analysisWasmBridge.ts';

export const PROB_BANDS = ['VL', 'L', 'M', 'H', 'VH']; // ≤ 10, < 30, < 45, < 70, ≥ 70 % (bands as drawn on the Exposure board)
export const IMPACT_BANDS = ['<2', '2–4', '5–9', '10–19', '20+']; // most-likely impact, wd

export const probBand = (p: number): 0 | 1 | 2 | 3 | 4 => (p <= 10 ? 0 : p < 30 ? 1 : p < 45 ? 2 : p < 70 ? 3 : 4);
export { impactBand };
// Weather risks carry no O/ML/P (modelled from the hindcast); they sit in the second impact band.
export const cellOf = (r: any, post?: boolean): string => `${PROB_BANDS[probBand(post && r.postProb != null ? r.postProb : r.prob)]}:${r.weather || r.ml == null ? 1 : impactBand(post && r.postMl != null ? r.postMl : r.ml)}`;
export const score = (r: any, post?: boolean): number => { const [pb, ib] = cellOf(r, post).split(':'); return (PROB_BANDS.indexOf(pb) + 1) * (+ib + 1); }; // probability × impact band, 1..25
// Heat colour of a cell (row = prob band 0..4, col = impact band 0..4), as drawn on the Exposure board.
export const heat = (pb: number, ib: number): string => { const s = (pb + 1) * (ib + 1); return s <= 4 ? '#DCE8DF' : s < 10 ? '#F3E5C3' : s < 15 ? '#F2CBBE' : '#E7A08C'; };

export function validateRisk(r: any, actIds?: Iterable<any> | null): string {
  const idSet = actIds ? (actIds instanceof Set ? actIds : new Set(actIds)) : null;
  if (!r.title || !String(r.title).trim()) return `${r.id}: title is empty`;
  if (!(r.prob >= 0 && r.prob <= 100)) return `${r.id}: probability must be 0–100%`;
  if (!r.acts || !r.acts.length) return `${r.id}: map it to at least one activity`;
  const bad = idSet ? r.acts.filter((a: string) => !idSet.has(a)) : [];
  if (bad.length) return `${r.id}: unknown activity ${bad.join(', ')}`;
  if (!r.weather && !(Number.isFinite(r.o) && Number.isFinite(r.ml) && Number.isFinite(r.p) && r.o <= r.ml && r.ml <= r.p)) return `${r.id}: impact needs O ≤ ML ≤ P`;
  return '';
}

// Categories a risk can carry (free text is allowed; the editor offers these as suggestions).
export const CATEGORIES = ['Schedule logic', 'Float', 'Constraint', 'Resource', 'Duration', 'Calendar', 'Merge bias', 'Data quality'];

// Starting probability (%) and O/ML/P (wd) of each kind of proposal. They are editable placeholders, not
// estimates: nothing enters the register or a simulation until the analyst accepts the risk.
const DEFAULTS: Record<string, { category: string; prob: number; o: number; ml: number; p: number }> = {
  'near-critical path': { category: 'Float', prob: 40, o: 1, ml: 3, p: 6 },
  'constrained milestone': { category: 'Constraint', prob: 30, o: 2, ml: 4, p: 8 },
  'deadline squeeze': { category: 'Constraint', prob: 50, o: 2, ml: 5, p: 10 },
  'resource conflict': { category: 'Resource', prob: 50, o: 1, ml: 3, p: 7 },
  'missing resources': { category: 'Resource', prob: 30, o: 1, ml: 3, p: 6 },
  drag: { category: 'Schedule logic', prob: 30, o: 1, ml: 3, p: 6 },
  DCMA: { category: 'Data quality', prob: 25, o: 1, ml: 2, p: 5 },
  'high float': { category: 'Float', prob: 15, o: 1, ml: 2, p: 5 },
  'long duration': { category: 'Duration', prob: 35, o: 2, ml: 4, p: 9 },
  'open end': { category: 'Schedule logic', prob: 20, o: 1, ml: 3, p: 6 },
  'large lag': { category: 'Schedule logic', prob: 25, o: 1, ml: 3, p: 6 },
  'calendar mismatch': { category: 'Calendar', prob: 20, o: 1, ml: 2, p: 5 },
  'merge hub': { category: 'Merge bias', prob: 45, o: 1, ml: 3, p: 6 },
  'fan-out': { category: 'Schedule logic', prob: 30, o: 1, ml: 3, p: 7 },
  'overlap link': { category: 'Schedule logic', prob: 30, o: 1, ml: 2, p: 5 },
  'critical density': { category: 'Float', prob: 35, o: 1, ml: 3, p: 7 },
};
// Thresholds of the generators below, in working days unless stated.
export const PROPOSE = { nearTf: 10, highFloorWd: 20, highShare: 0.25, longFloorWd: 10, longMedian: 2, lagWd: 10, mergeGap: 2, mergePreds: 3, mergeNear: 2, fanOut: 4, deadlineBuffer: 0.15, densityShare: 0.4, densityMin: 5 };

// Candidate risks from schedule findings. Nothing enters the register until the analyst accepts it. Every item
// is built from a condition found in this schedule (floats, links, calendars, resources, constraints, DCMA);
// a schedule without such conditions gets few or no proposals rather than padding. Each carries
// { id, kind, category, title, text, acts (the source activities, in path order), prob, o, ml, p }.
export function proposeRisks(project: any, cpm: any, res?: any) {
  if (!project || !cpm || !cpm.TF) return [];
  const out: Array<Record<string, any>> = [];
  const add = (kind: string, title: string, text: string, acts: string[]) => out.push({ kind, ...DEFAULTS[kind], title, text, acts });
  const live: any[] = project.activities.filter((a: any) => a.status !== 'Complete' && a.kind !== 'LOE');
  const liveIds = new Set<string>(live.map(a => a.id)), byId = new Map<string, any>(live.map(a => [a.id, a]));
  const cal = project.calendars[project.defaultCal];
  const wd = (s: number, f: number) => (cal ? cal.idxBefore[Math.min(f, cal.idxBefore.length - 1)] - cal.idxBefore[Math.min(s, cal.idxBefore.length - 1)] : f - s);
  const tfWd = (a: any) => Math.max(0, cpm.TF[a.id]); // TF is already working days of the activity's own calendar
  const mk = cpm.makespanWd != null ? cpm.makespanWd : wd(0, cpm.makespan);
  const work = live.filter(a => a.dur > 0);
  const succs = new Map<string, Array<{ a: any; p: any }>>(live.map(a => [a.id, []]));
  for (const a of live) for (const p of a.preds || []) if (succs.has(p.id)) succs.get(p.id)!.push({ a, p });
  // 1 near-critical: positive float ≤ 10 wd, ranked by simulated criticality when a run exists
  const near = live.filter(a => cpm.TF[a.id] > 0 && tfWd(a) > 0 && tfWd(a) <= PROPOSE.nearTf && a.dur > 0)
    .map(a => ({ a, tf: tfWd(a), ci: res && res.crit ? res.crit[a.id] || 0 : null }))
    .sort((x, y) => (y.ci ?? 0) - (x.ci ?? 0) || x.tf - y.tf).slice(0, 3);
  for (const n of near) add('near-critical path', `Near-critical ${n.a.id}`, `${n.a.id} ${n.a.name} can close its +${n.tf} wd float${n.ci != null ? ` (index ${Math.round(n.ci * 100)}%)` : ''}`, [n.a.id]);
  // 2 constrained milestones / activities (finish-no-later / mandatory)
  let nc = 0;
  for (const a of live) {
    const c = [a.cstr, a.cstr2].find(x => x && ['FNLT', 'SNLT', 'MFO', 'MSO', 'FO', 'SO'].includes(x.type));
    if (!c) continue;
    const drivers = (a.preds || []).map((p: any) => p.id).filter((id: string) => liveIds.has(id)).slice(0, 2);
    add('constrained milestone', `${c.type} on ${a.id}`, `${a.id} ${a.name} carries ${c.type} and has ${tfWd(a)} wd float`, drivers.length ? drivers : [a.id]);
    if (++nc >= 3) break;
  }
  // 3 contract deadline squeeze: forecast finish within 15 % of the deadline (or past it)
  if (project.deadlineWd > 0 && mk >= project.deadlineWd * (1 - PROPOSE.deadlineBuffer)) {
    const last = live.filter(a => cpm.EF[a.id] === cpm.makespan).slice(0, 2).map(a => a.id);
    const gap = project.deadlineWd - mk;
    if (last.length) add('deadline squeeze', 'Finish close to the deadline', `The CPM finish (${mk} wd) is ${gap >= 0 ? gap + ' wd inside' : -gap + ' wd past'} the ${project.deadlineWd} wd contract deadline, so a small slip costs liquidated damages`, last);
  }
  // 4 resource conflicts: first day a resource is over its capacity in the CPM (unlevelled) schedule
  for (const r of project.resources || []) {
    if (!(r.cap > 0)) continue;
    const use = new Map<number, { n: number; acts: Set<string> }>();
    for (const a of live) {
      const q = a.req && a.req[r.id];
      if (!q) continue;
      for (let t = cpm.ES[a.id]; t < cpm.EF[a.id]; t++) { const u = use.get(t) || { n: 0, acts: new Set<string>() }; u.n += q; u.acts.add(a.id); use.set(t, u); }
    }
    const over = [...use.entries()].filter(([, u]) => u.n > r.cap).sort((x, y) => x[0] - y[0])[0];
    if (over) add('resource conflict', `${r.name} over-allocated`, `${r.name} over-allocated (${over[1].n} of ${r.cap}) where ${[...over[1].acts].slice(0, 3).join(' and ')} overlap`, [...over[1].acts].slice(0, 2));
  }
  // 5 work with no resource while the project does carry resources
  if ((project.resources || []).length) {
    const bare = work.filter(a => !(Object.values(a.req || {}) as number[]).some(v => v > 0));
    if (bare.length) add('missing resources', 'Work without resources', `${bare.length} working ${bare.length === 1 ? 'activity has' : 'activities have'} no resource assigned (${bare.slice(0, 3).map(a => a.id).join(', ')}${bare.length > 3 ? ', …' : ''}), so cost and crew risk is not visible`, bare.slice(0, 3).map(a => a.id));
  }
  // 6 drag: the live activities that hold the finish most (removal drag, CPM), cached per CPM result
  for (const d of dragOf(project, cpm).filter((d: any) => d.dragWd > 0 && liveIds.has(d.id)).slice(0, 3))
    add('drag', `High drag ${d.id}`, `${d.id} ${d.name} holds the finish: ${d.dragWd} wd of drag, so each day it slips moves completion`, [d.id]);
  // 7 merge hubs: several predecessors finish within 2 wd of the hub's start, so each can delay it (merge bias)
  const hubs = live.map(a => {
    const near = (a.preds || []).filter((p: any) => p.type === 'FS' && liveIds.has(p.id) && Math.abs(wd(Math.min(cpm.ES[a.id], cpm.EF[p.id] + (p.lag || 0)), Math.max(cpm.ES[a.id], cpm.EF[p.id] + (p.lag || 0)))) <= PROPOSE.mergeGap);
    return { a, n: (a.preds || []).filter((p: any) => liveIds.has(p.id)).length, near };
  }).filter(h => h.n >= PROPOSE.mergePreds && h.near.length >= PROPOSE.mergeNear).sort((x, y) => y.near.length - x.near.length || cpm.TF[x.a.id] - cpm.TF[y.a.id]).slice(0, 2);
  for (const h of hubs) add('merge hub', `Merge hub ${h.a.id}`, `${h.a.id} ${h.a.name} waits for ${h.n} predecessors and ${h.near.length} of them finish within ${PROPOSE.mergeGap} wd of its start: the later of several uncertain finishes sets its date`, [...h.near.map((p: any) => p.id).slice(0, 2), h.a.id]);
  // 8 fan-out: one activity feeding many successors
  const fan = live.map(a => ({ a, n: succs.get(a.id)!.length })).filter(x => x.n >= PROPOSE.fanOut).sort((x, y) => y.n - x.n)[0];
  if (fan) add('fan-out', `Fan-out ${fan.a.id}`, `${fan.a.id} ${fan.a.name} feeds ${fan.n} successors, so a delay to it spreads to all of them`, [fan.a.id, ...succs.get(fan.a.id)!.slice(0, 2).map(x => x.a.id)]);
  // 9 long duration: long activities carry the widest absolute spread
  const med = (() => { const d = work.map(a => a.dur).sort((x, y) => x - y); return d.length ? d[Math.floor(d.length / 2)] : 0; })();
  for (const a of work.filter(a => a.dur >= PROPOSE.longFloorWd && a.dur >= PROPOSE.longMedian * med).sort((x, y) => y.dur - x.dur).slice(0, 2))
    add('long duration', `Long activity ${a.id}`, `${a.id} ${a.name} lasts ${a.dur} wd, ${med ? (a.dur / med).toFixed(1) + '× the median activity' : 'well above the rest'}; a small percentage error is many days`, [a.id]);
  // 10 high float: float over a quarter of the project suggests logic that is not yet complete
  const high = work.filter(a => tfWd(a) >= PROPOSE.highFloorWd && tfWd(a) >= PROPOSE.highShare * mk).sort((x, y) => tfWd(y) - tfWd(x));
  if (high.length) add('high float', 'High-float path', `${high.length} ${high.length === 1 ? 'activity has' : 'activities have'} ${tfWd(high[high.length - 1])}+ wd float (${high.slice(0, 3).map(a => a.id).join(', ')}${high.length > 3 ? ', …' : ''}): float that large usually means a missing link, and a late link would surface a hidden path`, high.slice(0, 3).map(a => a.id));
  // 11 open ends: live activities other than the finish with no successor
  const open = live.filter(a => !succs.get(a.id)!.length && cpm.EF[a.id] !== cpm.makespan && a.dur > 0);
  if (open.length) add('open end', 'Open-ended activities', `${open.length} ${open.length === 1 ? 'activity has' : 'activities have'} no successor (${open.slice(0, 3).map(a => a.id).join(', ')}${open.length > 3 ? ', …' : ''}), so a delay to ${open.length === 1 ? 'it' : 'them'} never reaches the finish in the logic`, open.slice(0, 3).map(a => a.id));
  // 12 large lags
  const lags = live.flatMap(a => (a.preds || []).filter((p: any) => liveIds.has(p.id) && (p.lag || 0) >= PROPOSE.lagWd).map((p: any) => ({ a, p }))).sort((x, y) => y.p.lag - x.p.lag).slice(0, 2);
  for (const l of lags) add('large lag', `Large lag ${l.p.id} → ${l.a.id}`, `${l.p.id} → ${l.a.id} (${l.p.type}) carries a ${l.p.lag} wd lag: work hidden in a lag has no duration, resource or progress`, [l.p.id, l.a.id]);
  // 13 calendar mismatch: a link between activities on different calendars
  const mism = live.flatMap(a => (a.preds || []).filter((p: any) => byId.has(p.id) && byId.get(p.id).cal && a.cal && byId.get(p.id).cal !== a.cal).map((p: any) => ({ a, p })));
  if (mism.length) add('calendar mismatch', 'Calendar mismatch on links', `${mism.length} ${mism.length === 1 ? 'link joins' : 'links join'} activities on different calendars (${mism[0].p.id} on ${byId.get(mism[0].p.id).cal} → ${mism[0].a.id} on ${mism[0].a.cal}), so lags and floats count different working days on each side`, [mism[0].p.id, mism[0].a.id]);
  // 14 overlap links (SS / FF / SF) feeding near-critical work
  const ovl = live.flatMap(a => (a.preds || []).filter((p: any) => p.type !== 'FS' && liveIds.has(p.id) && tfWd(a) <= PROPOSE.nearTf).map((p: any) => ({ a, p })));
  if (ovl.length) add('overlap link', 'Overlap links on near-critical work', `${ovl.length === 1 ? 'Overlap link' : ovl.length + ' overlap links'} (${ovl[0].p.id} →${ovl[0].p.type} ${ovl[0].a.id}${ovl.length > 1 ? ', …' : ''}) ${ovl.length === 1 ? 'feeds' : 'feed'} work within ${PROPOSE.nearTf} wd of critical, so a change in either activity moves the other`, [ovl[0].p.id, ovl[0].a.id]);
  // 15 critical density: little float anywhere
  const crit = work.filter(a => cpm.TF[a.id] <= 0);
  if (work.length >= PROPOSE.densityMin && crit.length >= PROPOSE.densityShare * work.length) add('critical density', 'Little schedule float', `${crit.length} of ${work.length} working activities (${Math.round(100 * crit.length / work.length)}%) are critical, so there is little float to absorb a slip`, crit.sort((x, y) => cpm.ES[x.id] - cpm.ES[y.id]).slice(0, 3).map(a => a.id));
  // 16 health: failing metrics of the active set that name live activities
  for (const f of runHealth(project, cpm).filter((f: any) => f.status === 'fail' && (f.ids || []).some((id: string) => liveIds.has(id))).slice(0, 3))
    add('DCMA', `DCMA ${f.title}`, `DCMA ${f.title}: ${f.message}`, f.ids.filter((id: string) => liveIds.has(id)).slice(0, 3));
  return out.map((x, i) => ({ id: 'P-' + String(i + 1).padStart(2, '0'), ...x }));
}

// ponytail: drag re-solves CPM once per activity; skipped above DRAG_CAP activities, cached per cpm object.
const DRAG_CAP = 400, dragCache = new WeakMap<object, any[]>();
function dragOf(project: any, cpm: any): any[] {
  if (project.activities.length > DRAG_CAP) return [];
  if (!dragCache.has(cpm)) { try { dragCache.set(cpm, computeDragTable(project, { cpm: calcEngineOptions(project).opts }).rows); } catch { dragCache.set(cpm, []); } }
  return dragCache.get(cpm) || [];
}

// IMP-001: the risks of the imported P6 file (project.ext.F16.risks, kept by the import) as proposals, like every other source: none enters
// the register until the analyst accepts it. The file holds no probability in % or impact in days, so an accepted one gets the same
// placeholders as any proposal (acceptProposal) for the analyst to set. A risk already in the register (same title) is not offered again.
export function p6Risks(project: any, register: any[] = []) {
  const kept = (project && project.ext && project.ext.F16 && project.ext.F16.risks) || [];
  const ids = new Set(((project && project.activities) || []).map((a: any) => a.id)), have = new Set(register.map(r => r.title));
  return kept.filter((r: any) => !have.has(r.name)).map((r: any) => ({ id: String(r.code), kind: 'P6 risk', category: r.type, title: r.name, mitigation: r.response,
    text: 'P6 risk ' + r.code + ': ' + r.name + (r.text ? '. ' + r.text : ''), acts: (r.acts || []).filter((a: any) => ids.has(a)) }));
}

// Accepting turns a proposal into a register row with its default probability and impact for the analyst to edit.
// category and source (the kind of finding) travel with the row; description keeps the full finding text.
export function acceptProposal(register: any[], p: any) {
  const n = Math.max(0, ...register.map(r => +String(r.id).replace(/\D/g, '') || 0)) + 1;
  const prob = p.prob ?? 30, o = p.o ?? 1, ml = p.ml ?? 3, hi = p.p ?? 6;
  return [...register, { id: 'R-' + String(n).padStart(2, '0'), title: p.title || p.text, category: p.category || '', source: p.kind, description: p.text, acts: p.acts, prob, postProb: prob, o, ml, p: hi, cost: 0, owner: '', due: '', mitigation: p.mitigation || '', status: 'accepted' }];
}

// Register rows, high risk first: score descending (pre- or post-mitigation), then id in numeric order.
export function sortRegister<T extends Record<string, any>>(rows: T[], post?: boolean): T[] {
  const n = rows.length;
  if (!n) return [];
  const prob = new Float64Array(n), postProb = new Float64Array(n), ml = new Float64Array(n), postMl = new Float64Array(n);
  const isWeather = new Uint8Array(n), idNum = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const r = rows[i];
    prob[i] = r.prob ?? 0;
    postProb[i] = r.postProb != null ? r.postProb : Number.NaN;
    ml[i] = r.ml != null ? r.ml : Number.NaN;
    postMl[i] = r.postMl != null ? r.postMl : Number.NaN;
    isWeather[i] = r.weather ? 1 : 0;
    idNum[i] = +String(r.id).replace(/\D/g, '') || 0;
  }
  const w = requireAnalysisWasm(
    'sortRegister',
    wasmRiskRegisterScoresAndHeat(prob, postProb, ml, postMl, isWeather, idNum, post ? 1 : 0),
    new Float64Array(n * 5),
  );
  const out: T[] = new Array(n);
  for (let i = 0; i < n; i++) out[i] = rows[w[n * 4 + i] | 0];
  return out;
}
// Colour of a 1..25 score: the same four bands as the heat map cells (green low → red high).
export const scoreHeat = (s: number): string => (s <= 4 ? '#DCE8DF' : s < 10 ? '#F3E5C3' : s < 15 ? '#F2CBBE' : '#E7A08C');

// Due dates are free text: dd/mm/yyyy, dd-mm-yyyy, yyyy-mm-dd, or dd/mm (year of asOf). → Date (UTC midnight) or null.
export function parseDue(s: unknown, asOf?: Date | null): Date | null {
  const t = String(s == null ? '' : s).trim();
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(t), y: number | null, mo: number, d: number;
  if (m) { y = +m[1]; mo = +m[2]; d = +m[3]; }
  else if ((m = /^(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{2,4}))?$/.exec(t))) { d = +m[1]; mo = +m[2]; y = m[3] ? (+m[3] < 100 ? 2000 + +m[3] : +m[3]) : asOf ? asOf.getUTCFullYear() : null; }
  else return null;
  if (y == null || mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  const dt = new Date(Date.UTC(y, mo - 1, d));
  return dt.getUTCMonth() === mo - 1 ? dt : null;
}
// A risk is overdue when it is not closed, has a readable due date, and that date is before asOf (a Date, e.g. the data date).
export function isOverdue(r: any, asOf?: Date | null): boolean {
  if (!r || r.status === 'closed' || !asOf) return false;
  const d = parseDue(r.due, asOf);
  return !!d && d.getTime() < Date.UTC(asOf.getUTCFullYear(), asOf.getUTCMonth(), asOf.getUTCDate());
}

const COLS = ['id', 'title', 'category', 'source', 'description', 'acts', 'prob', 'postProb', 'o', 'ml', 'p', 'cost', 'mitigationCost', 'owner', 'due', 'mitigation', 'status', 'kind', 'enabled'];
const q = (v: unknown): string => { const s = v == null ? '' : String(v); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
export function registerToCsv(register: any[]): string {
  return [COLS.join(','), ...register.map(r => COLS.map(k => q(k === 'acts' ? (r.acts || []).join(' ') : k === 'enabled' ? (r.enabled === false ? 'false' : 'true') : k === 'kind' ? (r.kind || (r.ml < 0 || r.cost < 0 ? 'opportunity' : 'threat')) : r[k])).join(','))].join('\n');
}
function splitCsv(line: string): string[] {
  const out: string[] = []; let cur = '', inQ = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (inQ) { if (c === '"' && line[i + 1] === '"') { cur += '"'; i++; } else if (c === '"') inQ = false; else cur += c; }
    else if (c === '"') inQ = true; else if (c === ',') { out.push(cur); cur = ''; } else cur += c;
  }
  out.push(cur); return out;
}
export function registerFromCsv(text: unknown) {
  const lines = String(text).replace(/\r/g, '').split('\n').filter(l => l.trim());
  return registerFromGrid(splitCsv(lines.shift() || ''), lines.map(splitCsv));
}
// head: column names, rows: arrays of cell text; columns outside COLS are ignored (CSV and xlsx share this)
function registerFromGrid(head0: unknown[], rows: unknown[][]) {
  const head = head0.map(h => String(h == null ? '' : h).trim());
  const num = new Set(['prob', 'postProb', 'o', 'ml', 'p', 'cost', 'mitigationCost']);
  return rows.map(c => {
    const r: Record<string, any> = {};
    head.forEach((h, i) => {
      if (!COLS.includes(h)) return;
      const v = String(c[i] ?? '').trim();
      r[h] = h === 'acts' ? v.split(/[\s;]+/).filter(Boolean)
        : h === 'enabled' ? !(v.toLowerCase() === 'false' || v === '0')
        : num.has(h) ? (v === '' ? null : +v)
        : v;
    });
    if (r.o == null && r.ml == null) r.weather = true;
    r.status = r.status || 'accepted';
    if (r.enabled == null) r.enabled = true;
    if (!r.kind) r.kind = (r.ml != null && r.ml < 0) || (r.cost != null && r.cost < 0) ? 'opportunity' : 'threat';
    return r;
  }).filter(r => r.id);
}

// Excel round trip: one sheet 'Risk register', header row = COLS, numbers stay numbers. The reader takes the first
// sheet whose header holds an 'id' and a 'title' column.
export const registerToXlsx = (register: any[]) => writeXlsx([{ name: 'Risk register', rows: [COLS, ...register.map(r => COLS.map(k => (k === 'acts' ? (r.acts || []).join(' ') : r[k] == null ? '' : r[k])))] }]);
export function registerFromXlsx(input: any) {
  const pkg = safeUnzip(toU8(input)), sst = parseSharedStrings(pkg['xl/sharedStrings.xml'] ? new TextDecoder().decode(pkg['xl/sharedStrings.xml']) : '');
  for (const sh of listSheets(pkg)) {
    if (!sh.path || !pkg[sh.path]) continue;
    const grid = [...parseSheet(new TextDecoder().decode(pkg[sh.path]), sst).rows.entries()].sort((a: any, b: any) => a[0] - b[0]).map(([, cells]: any) => { const row: unknown[] = []; for (const [c, cell] of cells) row[c - 1] = cell.v == null ? '' : cell.v; return row; });
    const hi = grid.findIndex((r: unknown[]) => r.some(x => String(x).trim() === 'id') && r.some(x => String(x).trim() === 'title'));
    if (hi >= 0) return registerFromGrid(grid[hi], grid.slice(hi + 1));
  }
  throw new Error('No sheet with an id and a title column');
}

// Register rows per Projects-store version: record kind 'risk' (id = register id, e.g. 'R-03'), carried into the
// next saved version. Only open risks carry forward: a closed risk is stamped closedIn = the version it was closed
// on, and a read on any other version leaves it out, so the older version keeps it and the newer one does not.
export const RISK_KIND = 'risk';
export function registerStore(store: any, cid: any) {
  const rows = (): any[] => { try { return store.loadRecords(cid, RISK_KIND); } catch { return []; } };
  const put = (r: any) => store.saveRecord(cid, RISK_KIND, r.status === 'closed' ? { ...r, closedIn: r.closedIn ?? cid } : { ...r, closedIn: undefined }, { carry: true });
  return {
    list: () => rows().filter(r => r.status !== 'closed' || r.closedIn === cid),
    // → { row } or { error } naming the risk and the problem
    saveRisk(r: any, actIds?: Set<string> | null) { const e = validateRisk(r, actIds); return e ? { error: e } : { row: put(r) }; },
    deleteRisk: (id: any) => store.deleteRecord(cid, RISK_KIND, id),
    // the editor saves the whole register: rows missing from the list are deleted
    replace(list: any[]) {
      const keep = new Set(list.map(r => r.id));
      for (const r of rows()) if (!keep.has(r.id)) store.deleteRecord(cid, RISK_KIND, r.id);
      for (const r of list) put(r);
    },
  };
}
