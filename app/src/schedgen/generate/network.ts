// SchedGen network: an industry template (knowledge.ts) + the learned library -> activities with quantities, productivity, crews and logic, at
// zone detail (floor, section, block, module, unit, ward). Pure; the RNG is forked per purpose so one change does not reshuffle the rest.
//
// Contract
//   zonesOf(ind, size, detail)                     -> [{ label, units }]  units = size units the zone covers (the last one may be partial)
//   buildNetwork({ ind, indId, size, detail, lib, rng }) -> { acts, meta: { id: { type, item, zone, qty, unit, crews, prod, phase } }, milestones }
//     acts: engine activities { id, name, dur, preds: [{ id, type, lag }], req: { ROLE: n }, wbs, cal: 'SG1' } (resources are the role ids)
//   tightenFloat(project, meta, limitDays)         -> number of links added so no activity or milestone keeps more total float than limitDays (the
//                                                     engine's TF unit, which DCMA #6 reads); never to an ancestor (no loop), never moving the finish
//   linkBudget                                     { nonFs: 0.08, lag: 0.04 } shares of all links the learned SS / lag links may take (DCMA 14)
// Logic: zones of one item chained by crew flow (FS); consecutive items zone to zone; approvals and procurement on side paths into the work
// they release; one start and one finish milestone; phase-complete milestones; no open ends.
import { TYPES, PHASES, crewOf, ROLES } from '../knowledge.ts';
import type { IndustryDef } from '../knowledge.ts';
import { typeView, succView } from '../learn/library.ts';
import type { PatternLibrary, TypeViewResult } from '../learn/library.ts';
import type { Rng } from '../rng.ts';
import { solveCPM } from '../../engine/engine.js';
import { wasmTightenFloat } from '../../engine/analysisWasmBridge.ts';

export interface ZoneEntry {
  label: string;
  units: number;
}

export interface NetworkActivity {
  id: string;
  name: string;
  dur: number;
  preds: Array<{ id: string; type: string; lag: number }>;
  req: Record<string, number>;
  wbs: string;
  cal: string;
}

export interface NetworkMeta {
  type: string;
  item: number | null;
  zone: number | null;
  qty?: number;
  unit?: string;
  crews?: number;
  prod?: number | null;
  phase: string;
  part?: number;
}

export interface BuildNetworkResult {
  acts: NetworkActivity[];
  meta: Record<string, NetworkMeta>;
  milestones: string[];
  zones: ZoneEntry[];
}

export const linkBudget = { nonFs: 0.08, lag: 0.04 };
const SIDE = new Set(['APR', 'SHD', 'PRC', 'DEL']);
const FEEDS: Record<string, string> = { facade: 'FAC', lifts: 'LFT', 'MEP plant': 'HVA', 'bearings and girders': 'FAB', 'long-lead equipment': 'HUP', 'turnaround materials': 'TPS', 'modules and inverters': 'MOD',
  'line pipe': 'ROW', 'mills and crushers': 'PLT', 'medical equipment': 'MEQ' };
const CURE: Record<string, number> = { FND: 7, SLB: 5, BRP: 7, DCK: 14 }; // prior lags (concrete curing) before the next item of the same zone, when nothing is learned
const fmt = (x: number): string => (Math.round(x * 100) / 100).toString();

export function zonesOf(ind: IndustryDef, size: number, detail: string): ZoneEntry[] {
  const per = ind.zone.per, n = Math.max(1, Math.ceil(size / per - 1e-9)), cap = detail === 'summary' ? 3 : detail === 'standard' ? 8 : 40, g = Math.min(n, cap), out: ZoneEntry[] = [];
  for (let i = 0; i < g; i++) {
    const a = Math.floor((i * n) / g), b = Math.floor(((i + 1) * n) / g), lo = a * per, hi = Math.min(size, b * per);
    const one = b - a === 1, nm = ind.zone.name;
    const label = nm === 'Section' ? `Section ${i + 1} (km ${fmt(lo)}-${fmt(hi)})` : nm === 'Spread section' ? `Spread section ${i + 1} (KP ${fmt(lo)}-${fmt(hi)})`
      : one ? `${nm} ${a + 1}` : `${nm}s ${a + 1}-${b}`;
    out.push({ label, units: (hi - lo) / per });
  }
  return out;
}

const roleOk = (r: string): boolean => !!ROLES[r];
// learned value shrunk toward the seed prior (log scale, prior worth K observations) and kept within a factor of 3 of it
const K = 5, shrink = (learned: number | null | undefined, n: number, prior: number): number => (learned != null && learned > 0 && n >= 3 ? Math.min(prior * 3, Math.max(prior / 3, Math.exp((n * Math.log(learned) + K * Math.log(prior)) / (n + K)))) : prior);
function sizing(type: string, qty: number, lib: PatternLibrary | null | undefined, indId: string, detail: string, rng: Rng): { dur: number; crews: number; prod: number | null; v: TypeViewResult | null } {
  const T = TYPES[type], v = typeView(lib, indId, type), noise = Math.exp(0.12 * rng.normal());
  if (T.p > 0) {
    const prod = shrink(v && v.prod[T.u], v ? v.n : 0, T.p) * noise;
    const target = detail === 'summary' ? 40 : detail === 'standard' ? 30 : 22, raw = qty / prod;
    const crews = Math.max(1, Math.min(4, Math.ceil(raw / target)));
    return { dur: Math.max(1, Math.round(raw / crews)), crews, prod: Math.round(prod * 1000) / 1000, v };
  }
  const base = shrink(v && v.dur, v ? v.n : 0, T.f);
  return { dur: Math.max(1, Math.round(base * Math.exp(0.15 * rng.normal()))), crews: 1, prod: null, v };
}
function crewReq(type: string, crews: number, v: TypeViewResult | null): Record<string, number> {
  const learned = v && v.n >= 3 ? Object.fromEntries(Object.entries(v.crew).filter(([r]) => roleOk(r))) : null;
  const base = learned && Object.keys(learned).length ? learned : crewOf(TYPES[type].c), req: Record<string, number> = {};
  for (const [r, n] of Object.entries(base)) req[r] = n * crews;
  return req;
}

export function buildNetwork({ ind, indId, size, detail, lib, rng }: { ind: IndustryDef; indId: string; size: number; detail: string; lib?: PatternLibrary | null; rng: Rng }): BuildNetworkResult {
  const zones = zonesOf(ind, size, detail), acts: NetworkActivity[] = [], meta: Record<string, NetworkMeta> = {}, items: Array<{ k: number; type: string; mode: string; suffix?: string; acts: NetworkActivity[] }> = [];
  let seq = 0;
  const id = (): string => 'A' + (1000 + 10 * ++seq);
  const add = (type: string, name: string, qty: number, zone: number | null, item: number, extra: Partial<NetworkMeta> = {}): NetworkActivity => {
    const T = TYPES[type], s = sizing(type, qty, lib, indId, detail, rng.fork('size' + seq));
    const a: NetworkActivity = { id: id(), name, dur: s.dur, preds: [], req: crewReq(type, s.crews, s.v), wbs: PHASES[T.ph] + (zone != null ? ' / ' + zones[zone].label : ''), cal: 'SG1' };
    acts.push(a);
    meta[a.id] = { type, item, zone, qty: Math.round(qty * 100) / 100, unit: T.u, crews: s.crews, prod: s.prod, phase: T.ph, ...extra };
    return a;
  };
  // activities, item by item
  for (const [k, itemDef] of ind.items.entries()) {
    const [type, q, mode, suffix] = itemDef;
    const T = TYPES[type], base = T.n + (suffix ? ' - ' + suffix : ''), it = { k, type, mode, suffix, acts: [] as NetworkActivity[] };
    if (mode === 'z') zones.forEach((z, zi) => it.acts.push(add(type, base + ', ' + z.label, q * z.units, zi, k)));
    else {
      const qty = mode === 's' ? q * size : q, probe = sizing(type, qty, lib, indId, detail, rng.fork('probe' + k));
      const parts = Math.max(1, Math.min(T.p > 0 ? 8 : 4, Math.ceil(probe.dur / (T.p > 0 ? (detail === 'summary' ? 45 : 30) : 40)))); // a long fixed-duration item (design, procurement) becomes stages too
      for (let i = 0; i < parts; i++) {
        const a = add(type, base + (parts > 1 ? (T.p > 0 ? ` (part ${i + 1} of ${parts})` : ` (stage ${i + 1} of ${parts})`) : ''), qty / parts, null, k, parts > 1 ? { part: i + 1 } : {});
        if (!(T.p > 0)) a.dur = Math.max(1, Math.round(probe.dur / parts));
        it.acts.push(a);
      }
    }
    items.push(it);
  }
  const byId = new Map(acts.map(a => [a.id, a])), link = (from: NetworkActivity | string, to: NetworkActivity | string, type = 'FS', lag = 0): void => {
    const toId = typeof to === 'string' ? to : to.id, fromId = typeof from === 'string' ? from : from.id;
    const s = byId.get(toId);
    if (s && !s.preds.some(p => p.id === fromId)) s.preds.push({ id: fromId, type, lag });
  };
  // crew flow inside an item
  for (const it of items) for (let i = 1; i < it.acts.length; i++) link(it.acts[i - 1], it.acts[i]);
  // main chain, item to item; zone items zone to zone
  // before the first zone item: in series; zone items: zone to zone; a single item between zone items hangs off the zone item before it and feeds
  // the first item after the zone work; after the zone work: in series from the end of every zone item
  const main = items.filter(it => !SIDE.has(it.type)), cand: [NetworkActivity, NetworkActivity, string, string][] = [], last = (it: { acts: NetworkActivity[] }) => it.acts[it.acts.length - 1];
  const zi = main.map((it, i) => (it.mode === 'z' ? i : -1)).filter(i => i >= 0), fz = zi.length ? zi[0] : main.length, lz = zi.length ? zi[zi.length - 1] : main.length;
  for (let i = 1; i < main.length; i++) {
    const a = main[i - 1], b = main[i];
    if (i <= fz || i > lz + 1) { link(last(a), b.acts[0]); continue; }
    if (i === lz + 1) { for (const k of zi) link(last(main[k]), b.acts[0]); continue; }
    if (b.mode !== 'z') { const prevZ = main[Math.max(...zi.filter(k => k < i))]; link(last(prevZ), b.acts[0]); if (main[lz + 1]) link(last(b), main[lz + 1].acts[0]); continue; }
    const pz = main[Math.max(...zi.filter(k => k < i))];
    pz.acts.forEach((x, z) => { link(x, b.acts[z]); cand.push([x, b.acts[z], pz.type, b.type]); });
  }
  // side paths: approvals after design into the first site work; shop drawings into the first structure / services work; procurement into what it supplies
  const first = (pred: (x: (typeof main)[number]) => boolean) => main.find(pred), design = items.find(it => it.type === 'DES' || it.type === 'TAP'), mob = items.find(it => it.type === 'MOB');
  const anchor = design || mob || main[0];
  const firstSite = first(x => ['SIT', 'LIN', 'SUB', 'SHD'].includes(TYPES[x.type].ph) || x.type === 'SET');
  for (const it of items.filter(x => SIDE.has(x.type))) {
    link(anchor.acts[anchor.acts.length - 1], it.acts[0]);
    let to = it.type === 'APR' ? firstSite
      : it.type === 'SHD' ? first(x => ['STR', 'ENV', 'MEP', 'FIN'].includes(TYPES[x.type].ph))
        : (it.suffix && FEEDS[it.suffix] && first(x => x.type === FEEDS[it.suffix!])) || first(x => ['STR', 'INS', 'MEP', 'PRO', 'HUC'].includes(TYPES[x.type].ph) && x !== anchor);
    // materials for the first repetitive work: the site mobilises for them, so they release the first site work (no idle float before them)
    if (it.type === 'PRC' && to && to === main[fz] && firstSite && main.indexOf(firstSite) < fz) to = firstSite;
    if (to) link(it.acts[it.acts.length - 1], to.acts[0]);
  }
  // learned overlaps and lags, within the DCMA budgets (FS at least 92 %, lags on at most 4 % of the links)
  const nLinks = (): number => acts.reduce((s, a) => s + a.preds.length, 0) + acts.length * 0.15; // milestones add about this many
  let nonFs = 0, lags = 0;
  for (const [x, y, ta, tb] of cand) {
    const sv = succView(lib, indId, ta, tb), pl = y.preds.find(p => p.id === x.id);
    if (!pl) continue;
    if (sv && sv.n >= 3 && sv.ss >= 0.4 && nonFs + 1 <= linkBudget.nonFs * nLinks() && x.dur > 2) { pl.type = 'SS'; pl.lag = Math.max(1, Math.round(sv.lag || x.dur * 0.4)); nonFs++; continue; }
    const cure = sv && sv.n >= 3 ? (sv.lagShare >= 0.5 ? Math.round(sv.lag) : 0) : CURE[ta] || 0;
    if (cure > 0 && lags + 1 <= linkBudget.lag * nLinks()) { pl.lag = cure; lags++; }
  }
  // milestones: start, phase completions, finish
  const ms = (mid: string, name: string, wbs: string): NetworkActivity => { const a: NetworkActivity = { id: mid, name, dur: 0, preds: [], req: {}, wbs, cal: 'SG1' }; acts.push(a); byId.set(mid, a); meta[mid] = { type: 'MS', item: null, zone: null, phase: 'MS' }; return a; };
  const M0 = ms('M0010', 'Notice to proceed', 'Key milestones'), milestones = [M0.id];
  for (const ph of ['SUB', 'STR', 'ENV', 'LIN', 'INS', 'HUC', 'SHD', 'MEP']) {
    const inPh = acts.filter(a => meta[a.id].phase === ph);
    if (inPh.length < 2) continue;
    const ends = inPh.filter(a => !acts.some(s => meta[s.id].phase === ph && s.preds.some(p => p.id === a.id)));
    const m = ms('M' + String(10 * (milestones.length + 1)).padStart(4, '0'), PHASES[ph] + ' complete', 'Key milestones');
    for (const e of ends) link(e, m);
    milestones.push(m.id);
  }
  const MF = ms('M9990', 'Project completion', 'Key milestones'); milestones.push(MF.id);
  const hasSucc = new Set(acts.flatMap(a => a.preds.map(p => p.id)));
  for (const a of acts) {
    if (a !== M0 && !a.preds.length) link(M0, a);
    if (a !== MF && !hasSucc.has(a.id)) link(a, MF);
  }
  return { acts, meta, milestones, zones };
}

const TF_LINK: Record<string, number> = { FS: 0, SS: 1, FF: 2, SF: 3 };

function tryTightenFloatWasm(project: any, meta: Record<string, NetworkMeta>, limitDays: number): number | null {
  const acts: any[] = project && project.activities;
  const calsObj = project && project.calendars;
  if (!Array.isArray(acts) || !acts.length || !calsObj) return null;
  const n = acts.length;
  const at = new Map<string, number>();
  const calKeys: string[] = [];
  const calIdx = new Map<string, number>();
  for (let i = 0; i < n; i++) {
    const a = acts[i];
    if (!Number.isInteger(a.dur) || a.kind === 'LOE' || (a.status && a.status !== 'NotStart') || (a.cstr && a.cstr.type) || (a.cstr2 && a.cstr2.type) || (a.intr && a.intr.continuous)) return null;
    const ck = a.cal || project.defaultCal;
    const cal = calsObj[ck];
    if (!cal || !cal.workList || !cal.firstIdxAtOrAfter || !cal.idxBefore) return null;
    if (!calIdx.has(ck)) { calIdx.set(ck, calKeys.length); calKeys.push(ck); }
    at.set(a.id, i);
  }
  const durs = new Int32Array(n), calIds = new Uint32Array(n), itemOrder = new Int32Array(n), zoneIds = new Int32Array(n);
  const sortedIds = acts.map((a, i) => ({ id: String(a.id), i })).sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : a.i - b.i));
  const idRanks = new Uint32Array(n);
  for (let r = 0; r < n; r++) idRanks[sortedIds[r].i] = r;

  const predOffsets = new Uint32Array(n + 1);
  let m = 0;
  for (let i = 0; i < n; i++) {
    const a = acts[i], mt = meta[a.id];
    durs[i] = a.dur | 0;
    calIds[i] = calIdx.get(a.cal || project.defaultCal)!;
    itemOrder[i] = mt && mt.item != null ? mt.item | 0 : -1;
    zoneIds[i] = !mt ? -2 : mt.zone != null ? mt.zone | 0 : -1;
    predOffsets[i] = m;
    for (const p of a.preds || []) {
      if (!at.has(p.id)) continue;
      if (!((p.type || 'FS') in TF_LINK)) return null;
      m++;
    }
  }
  predOffsets[n] = m;
  const predFrom = new Uint32Array(m), predTypes = new Uint8Array(m), predLags = new Int32Array(m);
  let q = 0;
  for (let i = 0; i < n; i++) {
    for (const p of acts[i].preds || []) {
      const pi = at.get(p.id);
      if (pi === undefined) continue;
      predFrom[q] = pi;
      predTypes[q] = TF_LINK[p.type || 'FS'];
      predLags[q] = (p.lag || 0) | 0;
      q++;
    }
  }

  const nc = calKeys.length;
  const wlOffsets = new Uint32Array(nc + 1), fiOffsets = new Uint32Array(nc + 1), ibOffsets = new Uint32Array(nc + 1), horizons = new Int32Array(nc);
  let wlLen = 0, fiLen = 0, ibLen = 0;
  for (let c = 0; c < nc; c++) {
    const cal = calsObj[calKeys[c]];
    wlOffsets[c] = wlLen; wlLen += cal.workList.length;
    fiOffsets[c] = fiLen; fiLen += cal.firstIdxAtOrAfter.length;
    ibOffsets[c] = ibLen; ibLen += cal.idxBefore.length;
    horizons[c] = cal.horizon | 0;
  }
  wlOffsets[nc] = wlLen; fiOffsets[nc] = fiLen; ibOffsets[nc] = ibLen;
  const wlData = new Int32Array(wlLen), fiData = new Int32Array(fiLen), ibData = new Int32Array(ibLen);
  for (let c = 0; c < nc; c++) {
    const cal = calsObj[calKeys[c]];
    wlData.set(cal.workList, wlOffsets[c]);
    fiData.set(cal.firstIdxAtOrAfter, fiOffsets[c]);
    ibData.set(cal.idxBefore, ibOffsets[c]);
  }

  const pairs = wasmTightenFloat(
    durs, calIds, itemOrder, zoneIds, idRanks,
    predOffsets, predFrom, predTypes, predLags,
    wlOffsets, wlData, fiOffsets, fiData, ibOffsets, ibData, horizons,
    (project.dataDate || 0) | 0, limitDays | 0,
  );
  if (!pairs) return null;
  const added = pairs.length >> 1;
  for (let k = 0; k < pairs.length; k += 2) {
    acts[pairs[k + 1]].preds.push({ id: acts[pairs[k]].id, type: 'FS', lag: 0 });
  }
  return added;
}

export function tightenFloat(project: any, meta: Record<string, NetworkMeta>, limitDays: number): number {
  const wasmAdded = tryTightenFloatWasm(project, meta, limitDays);
  if (wasmAdded !== null) return wasmAdded;
  let added = 0;
  const skip = new Set<string>(), byId = new Map<string, any>(project.activities.map((a: any) => [a.id, a])), order = (a: any): number => (meta[a.id] && meta[a.id].item != null ? meta[a.id].item! : -1); // milestones may feed any later work
  while (added < 400) {
    const c: any = solveCPM(project);
    if (!c || c.ok === false) return added;
    const acts: any[] = project.activities, x = acts.filter(a => !skip.has(a.id) && c.TF[a.id] > limitDays && a.preds.length).sort((a, b) => c.TF[b.id] - c.TF[a.id] || (a.id < b.id ? -1 : 1))[0];
    if (!x) return added;
    const ef = c.EF ? c.EF[x.id] : c.ES[x.id] + x.dur, up = new Set<string>(), stack: string[] = [x.id];
    while (stack.length) { const k = stack.pop()!; for (const p of (byId.get(k) || { preds: [] }).preds) if (!up.has(p.id)) { up.add(p.id); stack.push(p.id); } } // x's ancestors: a link to one would close a loop
    let best: any = null, bs = Infinity;
    for (const y of acts) {
      if (y === x || y.dur <= 0 || up.has(y.id) || y.preds.some((p: any) => p.id === x.id) || order(y) < order(x)) continue; // never back to an earlier work item
      const ls = c.ES[y.id] + c.TF[y.id];
      if (ls < ef || ls - ef > limitDays) continue; // y can wait for x without moving the finish
      const sc = ls - ef + (meta[y.id] && meta[x.id] && meta[y.id].zone === meta[x.id].zone ? -5 : 0);
      if (sc < bs) { bs = sc; best = y; }
    }
    if (best) { best.preds.push({ id: x.id, type: 'FS', lag: 0 }); added++; continue; } // one link per solve: the next one sees its effect
    // else hold x back: a predecessor w that finishes close to x's late start (not one of x's descendants, which would close a loop)
    const down = new Set<string>([x.id]); let grew = true;
    while (grew) { grew = false; for (const a of acts) if (!down.has(a.id) && a.preds.some((p: any) => down.has(p.id))) { down.add(a.id); grew = true; } }
    const ls = c.ES[x.id] + c.TF[x.id];
    let w: any = null, ws = Infinity;
    for (const a of acts) {
      if (down.has(a.id) || a.dur <= 0 || x.preds.some((p: any) => p.id === a.id)) continue;
      const efA = c.EF ? c.EF[a.id] : c.ES[a.id] + a.dur;
      if (efA > ls || ls - efA > limitDays || efA <= c.ES[x.id]) continue;
      const sc = ls - efA + (meta[a.id] && meta[x.id] && meta[a.id].zone === meta[x.id].zone ? -5 : 0);
      if (sc < ws) { ws = sc; w = a; }
    }
    if (w) { x.preds.push({ id: w.id, type: 'FS', lag: 0 }); added++; } else skip.add(x.id);
  }
  return added;
}
