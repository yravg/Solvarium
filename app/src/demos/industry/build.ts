// Industry demo projects (owner, 2026-11-11): one plain-data spec per industry -> the Spider JSON shape of progress update `version` (1-5) of
// scenario `scenario` ('base' | 'opt' | 'exp' | 'pes'), the shape io/sprj.js reads from a .sprj and io/sprjWrite.js writes back. Pure and
// deterministic: the same spec, version, scenario and seed give the same object (every random draw is a hash of the spec id, the seed and a key,
// so an activity keeps its slippage across the versions and the scenarios).
//
//   buildIndustryProject(spec, { version = 5, scenario = 'base', seed = 1 }) -> Spider JSON shape (activities, links, resources, assigns, costs, ...)
//
// What a version is: version 1 is the baseline (data date = project start, no actuals); versions 2-5 move the data date forward (spec.updates,
// fractions of the baseline duration) and carry the performance archive up to it: one activity row and one row per assignment for each input
// period an activity worked in (actual start / finish, volume done, hours, actual cost), as Spider keeps them. The actual work follows a hidden
// "as built" run where each activity takes its planned duration times a seeded factor (risk class, spec.perf) and costs its rate times a cost
// factor, so the later versions slip and over-run: SPI / CPI move away from 1 over the versions. Remaining work is the planned rate on what is
// left (DurPlan / VolPlan hold the REMAINING work, Spider's convention). The scenario siblings (_opt / _exp / _pes) carry the same actuals and the
// remaining durations times the optimistic / expected / pessimistic factor of each activity's risk class (and the unit rates times spec.risk cost
// factors), so the three-point risk and the Monte Carlo read them as Spider's three scenarios.
// Units: durations and lags in working days of the project calendar (spec.calendar); Spider fields in hours (DurPlan) / days (DurPlanD); times in
// unix seconds (UTC wall clock, as the decoder formats them).

export type RiskClass = 'low' | 'med' | 'high';
export type LinkType = 'FS' | 'SS' | 'FF' | 'SF';
export type ScenarioKey = 'base' | 'opt' | 'exp' | 'pes';
export type SpecLinkTuple = [string] | [string, LinkType] | [string, LinkType, number];
export type SpecTieTuple = [string, string] | [string, string, LinkType] | [string, string, LinkType, number];

export interface IndustryCalendarSpec {
  name: string;
  days: number[];
  shifts: [string, string][];
}

export interface IndustryResourceSpec {
  code: string;
  name: string;
  kind: 'Labour' | 'Equipment' | 'Subcontract' | string;
  number: number;
  rate: number;
  fuel?: number;
}

export interface IndustryMaterialSpec {
  code: string;
  name: string;
  unit: string;
  price: number;
}

export interface IndustryCrewSpec {
  code: string;
  name: string;
  members: [string, number][];
}

export interface IndustryPoolSpec {
  code: string;
  name: string;
  members: string[];
}

export interface IndustryStepSpec {
  code: string;
  name: string;
  dur?: number;
  qty?: [number, string];
  res?: [string, number][];
  crew?: [string, number];
  pool?: [string, number];
  mats?: [string, number][];
  fix?: number;
  risk?: RiskClass;
  milestone?: boolean;
  notes?: string;
  prior?: number;
  alap?: boolean;
  after?: SpecLinkTuple[];
  flow?: boolean;
  units?: number[];
}

export interface IndustryAreaSpec {
  code: string;
  name: string;
  risk?: RiskClass;
  prior?: number;
  after?: SpecLinkTuple[];
  units?: { names: string[]; code: string; scale?: number[] };
  flow?: { type?: LinkType; lag?: number };
  steps: IndustryStepSpec[];
}

export interface IndustrySpec {
  id: string;
  file: string;
  code: string;
  name: string;
  industry: string;
  place?: string;
  planner?: string;
  orgName?: string;
  description: string;
  durScale?: number;
  start: string;
  calendar: IndustryCalendarSpec;
  holidays?: ([string] | [string, string])[];
  resources: IndustryResourceSpec[];
  materials: IndustryMaterialSpec[];
  crews?: IndustryCrewSpec[];
  pools?: IndustryPoolSpec[];
  areas: IndustryAreaSpec[];
  ties?: Array<SpecTieTuple | (string | number)[]>;
  risk?: Partial<Record<RiskClass, [number, number, number]>>;
  perf?: Partial<Record<RiskClass, [number, number]>>;
  costRisk?: [number, number, number];
  costPerf?: [number, number];
  priceRisk?: [number, number, number];
  updates?: number[];
  markup?: number;
  dieselPrice?: number;
  mcRows?: number;
  targetSlack?: number;
}

export interface ExpandedActivity {
  code: string;
  name: string;
  area: string;
  unit: string | null;
  step: string;
  dur: number;
  qty: number;
  uom: string;
  res: [string, number][];
  crew: [string, number] | null;
  pool: [string, number] | null;
  mats: [string, number][];
  fix: number;
  risk: RiskClass;
  milestone: boolean;
  notes: string;
  prior: number;
  alap: boolean;
  uf: [number, number];
}

export interface ExpandedLink {
  p: string;
  s: string;
  type: LinkType;
  lag: number;
}

export interface ExpandedWbsNode {
  code: string;
  name: string;
  level: number;
  acts: string[];
}

export interface ExpandedSpec {
  acts: ExpandedActivity[];
  links: ExpandedLink[];
  wbs: ExpandedWbsNode[];
}

export interface BuildIndustryOptions {
  version?: number;
  scenario?: ScenarioKey | string;
  seed?: number | string;
}

const fmtNum = (v: number): string => (v !== v ? '' : String(Number(Number(v).toPrecision(15)))); // the decoder's number text
const pad = (n: number): string => String(n).padStart(2, '0');
const fmtTime = (t: number): string => { const d = new Date(t * 1000); return pad(d.getUTCMonth() + 1) + '/' + pad(d.getUTCDate()) + '/' + pad(d.getUTCFullYear() % 100) + '  ' + pad(d.getUTCHours()) + ':' + pad(d.getUTCMinutes()) + ':' + pad(d.getUTCSeconds()); };
const hm = (sec: number): string => Math.floor(sec / 3600) + ':' + pad(Math.floor((sec % 3600) / 60));
const hmSec = (s: string): number => { const [h, m] = String(s).split(':').map(Number); return h * 3600 + (m || 0) * 60; };
const WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;
const round2 = (v: number): number => Math.round(v * 100) / 100;

// ------------------------------------------------------------------------------------------------ seeded draws
function hash32(str: string): number { let h = 0x811c9dc5; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; } return h; }
function mulberry(a: number): () => number { return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const draw = (seed: string, key: string): number => mulberry(hash32(seed + '|' + key))();

// ------------------------------------------------------------------------------------------------ the spec -> activities and links
const DEF_RISK: Record<RiskClass, [number, number, number]> = { low: [0.92, 1.04, 1.18], med: [0.86, 1.08, 1.35], high: [0.8, 1.15, 1.6] }; // opt / exp / pes factors on the remaining work
const DEF_PERF: Record<RiskClass, [number, number]> = { low: [0.92, 1.08], med: [0.95, 1.2], high: [1.0, 1.32] }; // as-built duration factor range per risk class

/** spec -> { acts: [{ code, name, area, unit, dur, qty, uom, res, crew, pool, mats, fix, risk, milestone }], links: [{ p, s, type, lag }], wbs } */
export function expandSpec(spec: IndustrySpec): ExpandedSpec {
  const acts: ExpandedActivity[] = [], links: ExpandedLink[] = [], byKey = new Map<string, ExpandedActivity>(), wbs: ExpandedWbsNode[] = [{ code: spec.code, name: spec.name, level: 1, acts: [] }];
  const add = (a: ExpandedActivity, node: ExpandedWbsNode): void => { if (byKey.has(a.code)) throw new Error(`industry spec ${spec.id}: duplicate activity ${a.code}`); byKey.set(a.code, a); acts.push(a); node.acts.push(a.code); };
  const firstLast = new Map<string, { first: string[]; last: string[] }>(); // area code -> { first: [codes], last: [codes] }
  const fill = (s: string, n: number, nn: string): string => String(s).replace(/\{nn\}/g, pad(n)).replace(/\{n\}/g, String(n)).replace(/\{l\}/g, nn);
  for (const area of spec.areas) {
    const node: ExpandedWbsNode = { code: area.code, name: area.name, level: 2, acts: [] };
    wbs.push(node);
    const units = area.units ? area.units.names.map((nm, i) => ({ i: i + 1, name: nm, code: fill(area.units!.code, i + 1, nm) })) : [null];
    const fl: { first: string[]; last: string[] } = { first: [], last: [] };
    units.forEach((u, ui) => {
      const leaf: ExpandedWbsNode = u ? { code: area.code + '-' + u.code, name: u.name, level: 3, acts: [] } : node;
      if (u) wbs.push(leaf);
      const steps = area.steps.filter((st) => !u || !st.units || st.units.includes(u.i));
      const local = new Map<string, ExpandedActivity>();
      steps.forEach((st, si) => {
        const code = area.code + (u ? '-' + u.code : '') + '-' + st.code;
        const scale = u && area.units?.scale ? area.units.scale[ui] ?? 1 : 1;
        const a: ExpandedActivity = { code, name: u ? st.name + ' - ' + u.name : st.name, area: area.code, unit: u ? u.code : null, step: st.code, dur: st.milestone ? 0 : Math.max(1, Math.round((st.dur ?? 1) * scale * (spec.durScale || 1))),
          qty: st.qty ? round2(st.qty[0] * scale) : 0, uom: st.qty ? st.qty[1] : '', res: st.res || [], crew: st.crew || null, pool: st.pool || null, mats: st.mats || [], fix: st.fix ? round2(st.fix * scale) : 0,
          risk: st.risk || area.risk || 'med', milestone: !!st.milestone, notes: st.notes || '', prior: st.prior || area.prior || 0, alap: !!st.alap, uf: u ? [u.i, ui + 1] : [si + 1, si + 1] };
        add(a, leaf); local.set(st.code, a);
        const preds: SpecLinkTuple[] = st.after !== undefined ? st.after : si ? [[steps[si - 1].code]] : [];
        for (const [pc, type = 'FS', lag = 0] of preds) { const p = local.get(pc); if (p) links.push({ p: p.code, s: code, type, lag }); else if (byKey.has(pc)) links.push({ p: pc, s: code, type, lag }); else throw new Error(`industry spec ${spec.id}: ${code} after unknown ${pc}`); }
        // flow from the previous unit: the same step one unit earlier (crew continuity)
        if (u && ui > 0 && st.flow !== false) {
          const prev = area.code + '-' + units[ui - 1]!.code + '-' + st.code;
          if (byKey.has(prev)) links.push({ p: prev, s: code, type: (area.flow && area.flow.type) || 'FS', lag: (area.flow && area.flow.lag) || 0 });
        }
        if (si === 0 || st.after?.length === 0) fl.first.push(code);
        if (si === steps.length - 1) fl.last.push(code);
      });
    });
    firstLast.set(area.code, fl);
  }
  for (const area of spec.areas) for (const [pc, type = 'FS', lag = 0] of area.after || []) {
    const flPc = firstLast.get(pc);
    const from = flPc ? (type === 'SS' ? [flPc.first[0]] : flPc.last) : [pc];
    for (const p of from) { if (!byKey.has(p)) throw new Error(`industry spec ${spec.id}: area ${area.code} after unknown ${pc}`); links.push({ p, s: firstLast.get(area.code)!.first[0], type, lag }); }
  }
  for (const tie of spec.ties || []) { const [p, s, type = 'FS', lag = 0] = tie as [string, string, LinkType?, number?]; if (!byKey.has(p) || !byKey.has(s)) throw new Error(`industry spec ${spec.id}: tie ${p} -> ${s} names an unknown activity`); links.push({ p, s, type, lag }); }
  // open ends: every activity without a successor feeds the last milestone of the last area (the project finish)
  const finish = acts[acts.length - 1], hasSucc = new Set(links.map((l) => l.p)), hasPred = new Set(links.map((l) => l.s));
  for (const a of acts) if (a !== finish && !hasSucc.has(a.code)) links.push({ p: a.code, s: finish.code, type: 'FS', lag: 0 });
  const start = acts[0];
  for (const a of acts) if (a !== start && !hasPred.has(a.code) && !links.some((l) => l.s === a.code)) links.push({ p: start.code, s: a.code, type: 'FS', lag: 0 });
  return { acts, links, wbs };
}

// forward pass on working days: es / ef (ef exclusive); dur(a) and fixed(a) -> { es, ef } override (actuals)
function forward(acts: ExpandedActivity[], links: ExpandedLink[], dur: (a: ExpandedActivity) => number, fixed?: ((a: ExpandedActivity) => { es: number; ef: number } | null) | null, from = 0): Map<string, { es: number; ef: number }> {
  const pred = new Map<string, ExpandedLink[]>(acts.map((a) => [a.code, []])); for (const l of links) pred.get(l.s)!.push(l);
  const out = new Map<string, { es: number; ef: number }>(), state = new Map<string, number>(), order: string[] = [];
  const visit = (c: string): void => { if (state.get(c) === 2) return; if (state.get(c) === 1) throw new Error('industry demo: logic loop at ' + c); state.set(c, 1); for (const l of pred.get(c)!) visit(l.p); state.set(c, 2); order.push(c); };
  for (const a of acts) visit(a.code);
  const byCode = new Map(acts.map((a) => [a.code, a]));
  for (const c of order) {
    const a = byCode.get(c)!, f = fixed && fixed(a);
    if (f) { out.set(c, f); continue; }
    const d = dur(a);
    let es = from;
    for (const l of pred.get(c)!) {
      const p = out.get(l.p)!;
      if (l.type === 'SS') es = Math.max(es, p.es + l.lag);
      else if (l.type === 'FF') es = Math.max(es, p.ef + l.lag - d);
      else if (l.type === 'SF') es = Math.max(es, p.es + l.lag - d);
      else es = Math.max(es, p.ef + l.lag);
    }
    out.set(c, { es, ef: es + d });
  }
  return out;
}

// ------------------------------------------------------------------------------------------------ calendar
function calendarOf(spec: IndustrySpec): { hpd: number; shifts: [number, number][]; days: Set<number>; startOf: (k: number) => number; endOf: (k: number) => number; iso: (k: number) => string } {
  const c = spec.calendar, days = new Set(c.days), shifts: [number, number][] = c.shifts.map(([s, f]) => [hmSec(s), hmSec(f)]);
  const hpd = shifts.reduce((t, [s, f]) => t + (f - s) / 3600, 0), holidays = new Set((spec.holidays || []).map((h) => h[0]));
  const d0 = Date.parse(spec.start + 'T00:00:00Z') / 1000, list: number[] = []; // working day k -> midnight (unix s)
  for (let t = d0; list.length < 4000; t += 86400) { const d = new Date(t * 1000); if (days.has(d.getUTCDay()) && !holidays.has(d.toISOString().slice(0, 10))) list.push(t); }
  const day = (k: number): number => list[Math.max(0, Math.min(list.length - 1, k))];
  return { hpd, shifts, days, startOf: (k) => day(k) + shifts[0][0], endOf: (k) => day(k) + shifts[shifts.length - 1][1], iso: (k) => new Date(day(k) * 1000).toISOString().slice(0, 10) };
}

const STD_COSTS: [string, string][] = [['lbc', 'Labour cost'], ['mcc', 'Machine cost'], ['mtc', 'Material cost'], ['sbc', 'Subcontract cost'], ['inc', 'Indirect cost'], ['cnc', 'Contract value'], ['fin', 'Project financing']];
const KIND_COST: Record<string, string> = { Labour: 'lbc', Equipment: 'mcc', Subcontract: 'sbc' };

// ------------------------------------------------------------------------------------------------ the project
export function buildIndustryProject(spec: IndustrySpec, opts: BuildIndustryOptions = {}): any {
  const version = Math.max(1, Math.min(5, Number(opts.version) || 5)), scenario = opts.scenario || 'base', seed = String(spec.id) + '#' + (opts.seed ?? 1);
  if (!['base', 'opt', 'exp', 'pes'].includes(scenario)) throw new Error('scenario must be base | opt | exp | pes');
  const { acts, links, wbs } = expandSpec(spec), cal = calendarOf(spec), hpd = cal.hpd;
  // every project also burns diesel: the equipment consumes it per working hour (Spider's resource materials), priced like any material
  const materialsAll: IndustryMaterialSpec[] = [...spec.materials, { code: 'DSL', name: 'Diesel fuel', unit: 'l', price: spec.dieselPrice || 1.45 }];
  const fuelOf = (r: IndustryResourceSpec): number => (r.kind === 'Equipment' ? r.fuel ?? Math.round(Math.min(220, Math.max(4, r.rate / 9))) : 0); // litres per hour
  const resBy = new Map(spec.resources.map((r) => [r.code, r])), matBy = new Map(materialsAll.map((m) => [m.code, m]));
  const crewBy = new Map((spec.crews || []).map((c) => [c.code, c])), poolBy = new Map((spec.pools || []).map((p) => [p.code, p]));
  const risk: Record<RiskClass, [number, number, number]> = { ...DEF_RISK, ...(spec.risk || {}) }, perf: Record<RiskClass, [number, number]> = { ...DEF_PERF, ...(spec.perf || {}) };
  const sIdx = ({ opt: 0, exp: 1, pes: 2 } as Record<string, number>)[scenario] ?? 0;
  const costFactor = scenario === 'base' ? 1 : (spec.costRisk || [0.96, 1.04, 1.15])[sIdx];

  // the resources an activity books: [code, number] (a crew expands to its members, a pool books its first member)
  const booked = (a: ExpandedActivity): [string, number][] => {
    const out = new Map<string, number>(), addR = (c: string, n: number): void => { if (!resBy.has(c)) throw new Error(`industry spec ${spec.id}: ${a.code} books unknown resource ${c}`); out.set(c, (out.get(c) || 0) + n); };
    for (const [c, n] of a.res) addR(c, n);
    if (a.crew) { const cr = crewBy.get(a.crew[0]); if (!cr) throw new Error(`industry spec ${spec.id}: unknown crew ${a.crew[0]}`); for (const [c, n] of cr.members) addR(c, n * a.crew[1]); }
    if (a.pool) { const pl = poolBy.get(a.pool[0]); if (!pl) throw new Error(`industry spec ${spec.id}: unknown pool ${a.pool[0]}`); addR(pl.members[0], a.pool[1]); }
    return [...out];
  };

  // baseline, as-built run, data dates
  const base = forward(acts, links, (a) => a.dur);
  const baseFinish = Math.max(...[...base.values()].map((x) => x.ef));
  const factor = new Map(acts.map((a) => { const [lo, hi] = perf[a.risk]; return [a.code, lo + (hi - lo) * draw(seed, 'perf|' + a.code)]; }));
  const cfactor = new Map(acts.map((a) => [a.code, (spec.costPerf || [0.97, 1.16])[0] + ((spec.costPerf || [0.97, 1.16])[1] - (spec.costPerf || [0.97, 1.16])[0]) * draw(seed, 'cost|' + a.code)]));
  const actDur = (a: ExpandedActivity): number => (a.milestone ? 0 : Math.max(1, Math.round(a.dur * factor.get(a.code)!)));
  const built = forward(acts, links, actDur);
  const fracs = spec.updates || [0, 0.16, 0.32, 0.48, 0.62];
  const dds = fracs.map((f) => Math.round(f * baseFinish));
  const dd = dds[version - 1];
  const scen = (a: ExpandedActivity): number => (scenario === 'base' ? 1 : risk[a.risk][sIdx]);

  // status at the data date, remaining work, forecast
  const st = new Map<string, { status: string; done: number; remain: number; b: { es: number; ef: number } }>();
  for (const a of acts) {
    const b = built.get(a.code)!, ad = b.ef - b.es;
    let status = 'planned', done = 0;
    if (a.milestone ? b.es < dd : b.ef <= dd) { status = 'complete'; done = 1; }
    else if (!a.milestone && b.es < dd) { status = 'active'; done = (dd - b.es) / ad; }
    const remain = status === 'complete' ? 0 : a.milestone ? 0 : Math.max(1, Math.round(a.dur * (1 - done) * scen(a)));
    st.set(a.code, { status, done, remain, b });
  }
  const fc = forward(acts, links, (a) => st.get(a.code)!.remain, (a) => {
    const s = st.get(a.code)!;
    if (s.status === 'complete') return { es: s.b.es, ef: s.b.ef };
    if (s.status === 'active') return { es: s.b.es, ef: dd + s.remain };
    return null;
  }, dd);

  // ---- costs and the performance archive
  const markup = spec.markup || 1.12, INDIRECT = 0.08;
  const FORMULA: Record<string, string> = { inc: "('Cost:lbc' + 'Cost:mcc') * 8%", cnc: `('Cost:lbc' + 'Cost:mcc' + 'Cost:mtc' + 'Cost:sbc' + 'Cost:inc') * ${Math.round(markup * 100)}%` };
  const costs = STD_COSTS.map(([Code, Name]) => ({ Code, Name, Cost: Code === 'fin' ? '-1' : '1', ...(FORMULA[Code] ? { ByFormula: 'Yes', Formula: FORMULA[Code] } : {}) }));
  const perfRows: any[] = [], actFact = new Map<string, { cost: number; vol: number; hours: number; mat: number; fix: number; comp: Record<string, any> }>(), asgFact = new Map<string, number>();
  const periods: [number, number, number][] = []; for (let v = 1; v < version; v++) periods.push([dds[v - 1], dds[v], v + 1]);
  const totalVol = (a: ExpandedActivity): number => (a.qty > 0 ? a.qty : a.milestone ? 0 : a.dur * hpd);
  for (const a of acts) {
    const s = st.get(a.code)!, b = s.b, ad = b.ef - b.es;
    if (s.status === 'planned') continue;
    for (const [p0, p1, ver] of periods) {
      const w0 = Math.max(b.es, p0), w1 = a.milestone ? (b.es >= p0 && b.es < p1 ? b.es : -1) : Math.min(b.ef, p1);
      if (a.milestone) {
        if (w1 < 0) continue;
        const r = { f_InputTime: fmtTime(cal.endOf(p1 - 1)), Start: fmtTime(cal.startOf(w1)), Fin: fmtTime(cal.startOf(w1)), Vol: '0', Dur: '0', Type: a.code, OperCode: a.code, OperName: a.name, _ver: ver };
        perfRows.push(r); continue;
      }
      if (w1 <= w0) continue;
      const days = w1 - w0, frac = days / ad, vol = totalVol(a) * frac;
      const bookings = booked(a), cf = cfactor.get(a.code)!;
      const asgCost = bookings.map(([c, n]) => n * hpd * resBy.get(c)!.rate * days * cf);
      const matCost = a.mats.reduce((t, [m, per]) => t + per * vol * matBy.get(m)!.price, 0);
      const fixCost = a.fix * frac * cf;
      const tot = asgCost.reduce((t, x) => t + x, 0) + matCost + fixCost;
      const row = { f_InputTime: fmtTime(cal.endOf(p1 - 1) - 3600), Start: fmtTime(cal.startOf(w0)), Fin: fmtTime(cal.endOf(w1 - 1)), Vol: fmtNum(vol), Dur: fmtNum(days * hpd), NumDaysFact: String(days),
        CostFact: fmtNum(tot), Type: a.code, OperCode: a.code, OperName: a.name, _ver: ver };
      perfRows.push(row);
      const af = actFact.get(a.code) || { cost: 0, vol: 0, hours: 0, mat: 0, fix: 0, comp: {} };
      af.cost += tot; af.vol += vol; af.hours += days * hpd; af.mat += matCost; af.fix += fixCost; actFact.set(a.code, af);
      bookings.forEach(([c, n], i) => {
        perfRows.push({ f_InputTime: row.f_InputTime, Start: row.Start, Fin: row.Fin, Vol: fmtNum(vol), Dur: fmtNum(days * hpd), NumDaysFact: String(days), Load: '100', Number: fmtNum(n), CostFact: fmtNum(asgCost[i]),
          OperCode: a.code, OperName: a.name, ResCode: c, ResName: resBy.get(c)!.name, _ver: ver });
        const k = a.code + '|' + c; asgFact.set(k, (asgFact.get(k) || 0) + asgCost[i]);
      });
    }
  }
  // the archive in input order (period, then activity order), the private period tag dropped
  perfRows.sort((x, y) => x._ver - y._ver);
  for (const r of perfRows) delete r._ver;

  // ---- activities
  const actRows: any[] = [], actCosts: any[] = [], actMats: any[] = [], assigns: any[] = [], asgCosts: any[] = [], asgMats: any[] = [], teams: any[] = [], teamCosts: any[] = [], ufv: any[] = [];
  const perfBy = new Map<string, any[]>();
  for (const r of perfRows) if (!r.ResCode) { let arr = perfBy.get(r.OperCode); if (!arr) { arr = []; perfBy.set(r.OperCode, arr); } arr.push(r); }
  const parseT = (s: string): number => { const m = /(\d\d)\/(\d\d)\/(\d\d)\s+(\d\d):(\d\d):(\d\d)/.exec(s)!; return Date.UTC(2000 + +m[3], +m[1] - 1, +m[2], +m[4], +m[5], +m[6]) / 1000; };
  for (const a of acts) {
    const s = st.get(a.code)!, bl = base.get(a.code)!, af = actFact.get(a.code), bookings = booked(a);
    const remVol = s.status === 'complete' ? 0 : totalVol(a) * (1 - s.done);
    const rate = costFactor; // unit rates of the scenario
    const remAsg = bookings.map(([c, n]) => n * hpd * resBy.get(c)!.rate * s.remain * rate);
    const remMat = a.mats.map(([m, per]) => per * remVol * matBy.get(m)!.price * rate);
    const remFix = a.fix * (1 - s.done) * rate;
    const isSplit = !a.milestone && a.risk === 'high' && a.dur >= 5;
    const row: Record<string, any> = { Code: a.code, Name: a.name, Calen: '1', DPH: a.milestone ? 'Milestone' : 'Duration', Alap: a.alap ? 'ALAP' : 'ASAP', ...(isSplit ? { Split: 'Yes' } : {}), Type: a.code };
    if (a.prior) row.Prior = String(a.prior);
    if (a.notes) row.Notes = a.notes;
    if (!a.milestone) { row.DurPlanD = fmtNum(s.remain); row.DurPlan = fmtNum(s.remain * hpd); row.VolPlan = fmtNum(remVol); row.Unit = a.uom || 'h'; }
    const planCost = remAsg.reduce((t, x) => t + x, 0) + remMat.reduce((t, x) => t + x, 0) + remFix;
    if (planCost > 0) row.CostPlan = fmtNum(planCost);
    if (af) { row.CostFact = fmtNum(af.cost); row.NumDaysFact = fmtNum(af.hours / hpd); }
    row.CostTotal = fmtNum(planCost + (af ? af.cost : 0));
    row.TargetStart = fmtTime(cal.startOf(bl.es)); row.TargetFin = fmtTime(a.milestone ? cal.startOf(bl.es) : cal.endOf(bl.ef - 1));
    // the decoder's actuals (sprj.js): first performance start, the hours and volume of the activity rows, the finish once no work is left
    const pr = perfBy.get(a.code) || [];
    if (pr.length) {
      row.FactStart = fmtTime(Math.min(...pr.map((r) => parseT(r.Start))));
      row.DurFact = fmtNum(pr.reduce((t, r) => t + Number(r.Dur), 0)); row.VolFact = fmtNum(pr.reduce((t, r) => t + Number(r.Vol), 0));
      if (!(Number(row.DurPlan) > 0 || Number(row.VolPlan) > 0)) row.FactFin = fmtTime(Math.max(...pr.map((r) => parseT(r.Fin))));
      // finished work shows its actual dates as Start / Fin (what Spider displays; the rest Spider calculates, so the file leaves it out):
      // the app's day 0 is the earliest Start, so the updates keep the project start instead of opening at their data date
      if (row.FactFin && !a.milestone) { row.Start = row.FactStart; row.Fin = row.FactFin; }
    }
    actRows.push(row);
    // cost rows by component (Spider lists an activity's components in the cost table's order)
    const comp: Record<string, [number, number]> = {};
    bookings.forEach(([c], i) => { const k = KIND_COST[resBy.get(c)!.kind] || 'lbc'; comp[k] = (comp[k] || [0, 0]); comp[k][0] += remAsg[i]; comp[k][1] += asgFact.get(a.code + '|' + c) || 0; });
    if (a.mats.length) { comp.mtc = comp.mtc || [0, 0]; comp.mtc[0] += remMat.reduce((t, x) => t + x, 0); comp.mtc[1] += af ? af.mat : 0; }
    if (a.fix) { comp.sbc = comp.sbc || [0, 0]; comp.sbc[0] += remFix; comp.sbc[1] += af ? af.fix : 0; }
    // the two formula components (costs.ByFormula, evaluated by workspace/logic/costFormula.js): indirect cost and contract value
    const sumOf = (codes: string[], k: number): number => codes.reduce((t, c) => t + (comp[c] ? comp[c][k] : 0), 0);
    if (comp.lbc || comp.mcc) comp.inc = [sumOf(['lbc', 'mcc'], 0) * INDIRECT, sumOf(['lbc', 'mcc'], 1) * INDIRECT];
    if (Object.keys(comp).length) comp.cnc = [sumOf(['lbc', 'mcc', 'mtc', 'sbc', 'inc'], 0) * markup, sumOf(['lbc', 'mcc', 'mtc', 'sbc', 'inc'], 1) * markup];
    for (const [cc] of STD_COSTS) if (comp[cc]) {
      const r: Record<string, any> = { OperCode: a.code, CostCode: cc, Plan: fmtNum(comp[cc][0]) }; if (comp[cc][1]) r.Fact = fmtNum(comp[cc][1]);
      r.Total = fmtNum(Number(r.Plan) + Number(r.Fact || 0));
      if (cc === 'sbc') r.Fix = fmtNum(a.fix * rate);
      actCosts.push(r); teamCosts.push({ OperCode: a.code, CostCode: cc, TeamCode: '1', Plan: r.Plan, ...(r.Fact ? { Fact: r.Fact } : {}), Total: r.Total });
    }
    for (const [m, per] of a.mats) {
      const r: Record<string, any> = { OperCode: a.code, MatCode: m, PerVolume: fmtNum(per), Plan: fmtNum(per * remVol) };
      const fq = af ? per * af.vol : 0; if (fq) r.Fact = fmtNum(fq);
      r.Total = fmtNum(Number(r.Plan) + fq);
      actMats.push(r);
    }
    teams.push({ OperCode: a.code, Code: '1', OperName: a.name, ...(planCost > 0 ? { CostPlan: row.CostPlan } : {}), ...(af ? { CostFact: row.CostFact } : {}) });
    // the lead assignment (the first resource booked) also carries the activity's materials and lump sum, so the assignments total the whole
    // activity cost (Spider's Expenses of the Activity Gantt); its performance rows keep the resource cost only (the rate-based actual cost)
    const remMatSum = remMat.reduce((t, x) => t + x, 0);
    bookings.forEach(([c, n], i) => {
      const r = resBy.get(c)!, own = asgFact.get(a.code + '|' + c) || 0, lead = i === 0;
      const parts: Record<string, [number, number]> = { [KIND_COST[r.kind] || 'lbc']: [remAsg[i], own] };
      if (lead && a.mats.length) parts.mtc = [(parts.mtc || [0, 0])[0] + remMatSum, (parts.mtc || [0, 0])[1] + (af ? af.mat : 0)];
      if (lead && a.fix) parts.sbc = [(parts.sbc || [0, 0])[0] + remFix, (parts.sbc || [0, 0])[1] + (af ? af.fix : 0)];
      let plan = 0, fact = 0;
      for (const [cc] of STD_COSTS) if (parts[cc]) {
        const [pl, fa] = parts[cc], cr: Record<string, any> = { OperCode: a.code, CostCode: cc, ResCode: c, Plan: fmtNum(pl) };
        if (fa) cr.Fact = fmtNum(fa);
        cr.Total = fmtNum(pl + fa); plan += pl; fact += fa;
        asgCosts.push(cr);
      }
      const varLoad = !lead && bookings.length > 1;
      const asg: Record<string, any> = { OperCode: a.code, ResCode: c, OperName: a.name, ResName: r.name, Number: fmtNum(n), NumPlan: fmtNum(n), Load: varLoad ? '75' : '100', Variable: varLoad ? 'Yes' : 'No', TeamCode: '1', CostPlan: fmtNum(plan), CostTotal: fmtNum(plan + fact) };
      if (fact) asg.CostFact = fmtNum(fact);
      assigns.push(asg);
      if (lead) for (const [m, per] of a.mats) {
        const mr: Record<string, any> = { OperCode: a.code, MatCode: m, ResCode: c, PerVolume: fmtNum(per), Plan: fmtNum(per * remVol) };
        const fq = af ? per * af.vol : 0; if (fq) mr.Fact = fmtNum(fq);
        mr.Total = fmtNum(Number(mr.Plan) + fq);
        asgMats.push(mr);
      }
    });
    const locS = (a.uf[0] - 1) * 100, locF = a.uf[0] * 100;
    const riskLabel = a.risk === 'high' ? 'High' : a.risk === 'low' ? 'Low' : 'Medium';
    ufv.push(
      { Code: 'B', ObjCode: a.code, Value: String(a.uf[0]), Total: String(a.uf[0]), ObjType: 'O' },
      { Code: 'C', ObjCode: a.code, Value: String(a.uf[1]), Total: String(a.uf[1]), ObjType: 'O' },
      { Code: 'TC_START', ObjCode: a.code, Value: String(locS), Total: String(locS), ObjType: 'O' },
      { Code: 'TC_FINISH', ObjCode: a.code, Value: String(locF), Total: String(locF), ObjType: 'O' },
      { Code: 'DISC', ObjCode: a.code, Value: a.area, Total: a.area, ObjType: 'O' },
      { Code: 'RISK_CLS', ObjCode: a.code, Value: riskLabel, Total: riskLabel, ObjType: 'O' },
      { Code: 'BOQ_REF', ObjCode: a.code, Value: spec.code + '-' + a.code, Total: spec.code + '-' + a.code, ObjType: 'O' }
    );
  }
  // Financing tranches (F64): 4 milestone/phase-start inflows on negative-unitCost component 'fin'
  const finAnchors = acts.filter((a, i) => a.milestone || i % Math.max(1, Math.floor(acts.length / 4)) === 0).slice(0, 4);
  const totalContract = actCosts.filter((r) => r.CostCode === 'cnc').reduce((t, r) => t + Number(r.Total || 0), 0);
  const trancheAmt = Math.max(50000, Math.round((totalContract || 400000) / Math.max(1, finAnchors.length)));
  for (const fa of finAnchors) {
    actCosts.push({ OperCode: fa.code, CostCode: 'fin', Fix: fmtNum(trancheAmt), Plan: fmtNum(-trancheAmt), Total: fmtNum(-trancheAmt) });
  }
  // Material stock supply (F59): negative Fix delivery rows on first non-milestone activity
  const firstWork = acts.find((a) => !a.milestone);
  if (firstWork) {
    for (const m of materialsAll) {
      actMats.push({ OperCode: firstWork.code, MatCode: m.code, Fix: '-250', Plan: '-250', Total: '-250' });
    }
  }
  // a crew / pool assignment row (Spider's assignsResourcesMults / Skills) next to the member assignments it books
  const asgMults: any[] = [], asgSkills: any[] = [];
  // (their cost: the member assignments they book, so a crew row of the Activity Gantt totals its members)
  const memberCost = (a: ExpandedActivity, codes: string[]): Record<string, string> => { const m = assigns.filter((x) => x.OperCode === a.code && codes.includes(x.ResCode)), sum = (f: string) => m.reduce((t, x) => t + Number(x[f] || 0), 0); const o: Record<string, string> = { CostPlan: fmtNum(sum('CostPlan')), CostTotal: fmtNum(sum('CostTotal')) }; if (sum('CostFact')) o.CostFact = fmtNum(sum('CostFact')); return o; };
  for (const a of acts) {
    if (a.crew) asgMults.push({ Code: a.crew[0], Number: fmtNum(a.crew[1]), NumPlan: fmtNum(a.crew[1]), Load: '100', NumberMin: '1', OperCode: a.code, OperName: a.name, TeamCode: '1', ...memberCost(a, crewBy.get(a.crew[0])!.members.map(([c]) => c)) });
    if (a.pool) asgSkills.push({ Code: a.pool[0], Number: fmtNum(a.pool[1]), Load: '100', OperCode: a.code, OperName: a.name, TeamCode: '1', ...memberCost(a, [poolBy.get(a.pool[0])!.members[0]]) });
  }

  // ---- resources and their rates, materials, crews, pools, centres
  const resRows = spec.resources.map((r) => ({ Code: r.code, Name: r.name, Calen: '1', Number: fmtNum(r.number), NumPlan: fmtNum(r.number), Type: r.kind.slice(0, 3).toUpperCase() }));
  const resCosts: any[] = [];
  for (const r of spec.resources) {
    let plan = 0, fact = 0; for (const x of assigns) if (x.ResCode === r.code) { plan += Number(x.CostPlan); fact += Number(x.CostFact || 0); }
    const row: Record<string, any> = { ResCode: r.code, CostCode: KIND_COST[r.kind] || 'lbc', Plan: fmtNum(plan) }; if (fact) row.Fact = fmtNum(fact);
    row.Total = fmtNum(plan + fact); row.Hour = fmtNum(r.rate * costFactor);
    resCosts.push(row);
  }
  // resource fuel: litres per hour, the planned (remaining) and actual litres of its assignments
  const resMats: any[] = [];
  for (const r of spec.resources) {
    const f = fuelOf(r); if (!f) continue;
    let plan = 0, fact = 0;
    for (const a of acts) { const found = booked(a).find(([c]) => c === r.code); const n = found ? found[1] : 0; if (!n) continue; const x = st.get(a.code)!, af = actFact.get(a.code); plan += n * f * hpd * x.remain; if (af) fact += n * f * af.hours; }
    const row: Record<string, any> = { ResCode: r.code, MatCode: 'DSL', Hour: fmtNum(f), HourPes: fmtNum(f), HourExp: fmtNum(f), HourOpt: fmtNum(f), Plan: fmtNum(plan) }; if (fact) row.Fact = fmtNum(fact);
    row.Total = fmtNum(Number(row.Plan) + Number(row.Fact || 0)); resMats.push(row);
  }
  const matRows = materialsAll.map((m) => ({ Code: m.code, Name: m.name, Unit: m.unit }));
  const pr3 = spec.priceRisk || [0.97, 1.05, 1.18];
  const matCosts = materialsAll.map((m) => ({ MatCode: m.code, CostCode: 'mtc', Fix: fmtNum(m.price * costFactor), FixPes: fmtNum(m.price * pr3[2]), FixExp: fmtNum(m.price * pr3[1]), FixOpt: fmtNum(m.price * pr3[0]) }));
  const crews = (spec.crews || []).map((c) => ({ Code: c.code, Name: c.name, ContentCodes: c.members.map(([r, n]) => n + ' ' + r + ' R 100 ').join('|'), ContentNames: c.members.map(([r]) => resBy.get(r)!.name).join('|') }));
  const crewCont = (spec.crews || []).flatMap((c) => c.members.map(([r, n]) => ({ ResMultCode: c.code, ResCode: r, Number: String(n), ObjType: 'R', Load: '100' })));
  const pools = (spec.pools || []).map((p) => ({ Code: p.code, Name: p.name, ContentCodes: p.members.map((r) => 'R ' + r + '  100 ').join('|'), ContentNames: p.members.map((r) => resBy.get(r)!.name).join('|') }));
  const poolCont = (spec.pools || []).flatMap((p) => p.members.map((r) => ({ ResPoolCode: p.code, ResCode: r, ObjType: 'R', Load: '100' })));
  const costCenters = [{ Code: 'E', Name: 'Expenses' }, { Code: 'C', Name: 'Contract Cost' }];
  const costCentersCont = [...materialsAll.map((m) => ({ CentCode: 'E', ObjCode: m.code, ObjType: 'M' })), ...['lbc', 'mcc', 'mtc', 'sbc', 'inc'].map((c) => ({ CentCode: 'E', ObjCode: c, ObjType: 'C' })), { CentCode: 'C', ObjCode: 'cnc', ObjType: 'C' }];
  const kinds = [...new Set(spec.resources.map((r) => r.kind))];
  const resCenters = kinds.map((k, i) => ({ Code: String(i + 1), Name: k }));
  const resCentersCont = spec.resources.map((r) => ({ CentCode: String(kinds.indexOf(r.kind) + 1), ObjCode: r.code }));

  // ---- structures: WBS (areas, units), OBS (resource kinds), MBS (one root), RBS (risk classes)
  const wbsCont = wbs.map((n) => ({ StructCode: 'struct_main', Code: n.code, Name: n.name, Level: String(n.level), BSC: String(n.level - 1) }));
  const wbsObjects = wbs.flatMap((n) => n.acts.map((c) => ({ StructCode: 'struct_main', ObjCode: c, ParentCode: n.code })));
  const obsCont = [{ Code: spec.code + '-ORG', Name: spec.orgName || spec.name + ' organisation', Level: '1', BSC: '0' }, ...kinds.map((k, i) => ({ Code: 'OBS' + (i + 1), Name: k, Level: '2', BSC: String(i + 1) }))];
  const obsObjects = kinds.flatMap((k, i) => spec.resources.filter((r) => r.kind === k).map((r) => ({ StructCode: 'struct_main', ObjCode: r.code, ParentCode: 'OBS' + (i + 1) })));
  const mbsCont = [{ Code: spec.code + '-MAT', Name: 'All materials', Level: '1', BSC: '0' }];
  const mbsObjects = materialsAll.map((m) => ({ StructCode: 'struct_main', ObjCode: m.code, ParentCode: spec.code + '-MAT' }));
  const rbsCont = [{ Code: spec.code + '-RSK', Name: 'All risks', Level: '1', BSC: '0' }];
  const rollup = (rows: any[], mk: () => Record<string, string>) => materialsAll.map((m) => {
    let plan = 0, fact = 0; for (const r of rows) if (r.MatCode === m.code) { plan += Number(r.Plan || 0); fact += Number(r.Fact || 0); }
    const o: Record<string, any> = { ...mk(), MatCode: m.code, StructCode: 'struct_main', Plan: fmtNum(plan) }; if (fact) o.Fact = fmtNum(fact); o.Total = fmtNum(plan + fact); return o;
  }).filter((o) => Number(o.Total) > 0);
  const wbsMaterials = rollup([...actMats, ...resMats], () => ({ PhaseCode: spec.code }));
  const obsMaterials = rollup(resMats, () => ({ PhaseCode: spec.code + '-ORG' }));
  const teamMats = actMats.map((r) => ({ OperCode: r.OperCode, MatCode: r.MatCode, TeamCode: '1', ...(r.PerVolume ? { PerVolume: r.PerVolume } : {}), Plan: r.Plan, ...(r.Fact ? { Fact: r.Fact } : {}), Total: r.Total }));
  // calendar exceptions: the spec's public holidays, one non-working day each
  const excepts = (spec.holidays || []).map(([d, nm], i) => { const t = Date.parse(d + 'T00:00:00Z') / 1000; return { Code: 'H' + pad(i + 1), Name: nm || 'Public holiday ' + d, Start: fmtTime(t), Fin: fmtTime(t + 86400) }; });
  const weatherStart = Date.parse(spec.start + 'T00:00:00Z') / 1000 + 60 * 86400;
  excepts.push({ Code: 'W01', Name: 'Seasonal weather / metocean stand-down', Start: fmtTime(weatherStart), Fin: fmtTime(weatherStart + 2 * 86400) });
  const calendarsExcepts = excepts.filter((e) => e.Code !== 'W01').map((e) => ({ Except: e.Code, Calen: '1' }));
  calendarsExcepts.push({ Except: 'W01', Calen: '2' });

  // ---- calendar
  const spans = cal.shifts;
  const days: any[] = [];
  for (const d of [1, 2, 3, 4, 5, 6, 0]) if (cal.days.has(d)) for (const [s, f] of spans) days.push({ WeekCode: '1', DayNumber: String(d + 1), Start: hm(s), Fin: hm(f) });
  const week: Record<string, string> = { Code: '1', Name: spec.calendar.name, MeanWorkDay: fmtNum(hpd), WorkDays: String(cal.days.size), WorkHours: fmtNum(hpd * cal.days.size) };
  const timeText = ' ' + spans.map(([s, f]) => hm(s) + ' - ' + hm(f) + '; ').join(' ');
  for (const d of [1, 2, 3, 4, 5, 6, 0]) if (cal.days.has(d)) { week[WD[d]] = fmtNum(hpd); week[WD[d] + 'Time'] = timeText; }
  const calendar: Record<string, string> = { Code: '1', Name: spec.calendar.name, MeanWorkDay: week.MeanWorkDay, WorkDays: week.WorkDays, WorkHours: week.WorkHours, WeekCode: '1', WeekName: spec.calendar.name, Main: 'Main' };
  for (const d of [1, 2, 3, 4, 5, 6, 0]) if (cal.days.has(d)) calendar[WD[d]] = fmtNum(hpd);
  const week2: Record<string, string> = { Code: '2', Name: '7-day Continuous Shift', MeanWorkDay: '12', WorkDays: '7', WorkHours: '84' };
  for (const d of [1, 2, 3, 4, 5, 6, 0]) { week2[WD[d]] = '12'; week2[WD[d] + 'Time'] = ' 6:00 - 18:00; '; days.push({ WeekCode: '2', DayNumber: String(d + 1), Start: '6:00', Fin: '18:00' }); }
  const calendar2: Record<string, string> = { Code: '2', Name: '7-day Continuous (Weather Window)', MeanWorkDay: '12', WorkDays: '7', WorkHours: '84', WeekCode: '2', WeekName: week2.Name };
  for (const d of [1, 2, 3, 4, 5, 6, 0]) calendar2[WD[d]] = '12';
  const userFields = [
    { Code: 'B', Name: 'Zone / Unit Index', Type: 'Numerical', f_DoMC: 'No', f_UseInRisk: 'No' },
    { Code: 'C', Name: 'Sequence Rank', Type: 'Numerical', f_DoMC: 'No', f_UseInRisk: 'No' },
    { Code: 'TC_START', Name: 'Location Start', Type: 'Numerical', f_DoMC: 'No', f_UseInRisk: 'No' },
    { Code: 'TC_FINISH', Name: 'Location Finish', Type: 'Numerical', f_DoMC: 'No', f_UseInRisk: 'No' },
    { Code: 'DISC', Name: 'WBS Discipline', Type: 'Enumerable', f_DoMC: 'No', f_UseInRisk: 'No' },
    { Code: 'RISK_CLS', Name: 'Risk Class', Type: 'Enumerable', f_DoMC: 'Yes', f_UseInRisk: 'Yes' },
    { Code: 'BOQ_REF', Name: 'Contract BOQ Ref', Type: 'Text', f_DoMC: 'No', f_UseInRisk: 'No' },
  ];
  const fieldsEnumerableValues = [
    ...spec.areas.map((ar) => ({ Code: 'DISC', Value: ar.code, ObjType: 'O' })),
    ...['Low', 'Medium', 'High'].map((v) => ({ Code: 'RISK_CLS', Value: v, ObjType: 'O' })),
  ];

  // ---- Monte Carlo samples (Spider keeps its own run in the file): remaining project duration of the scenario spread
  const mc: any[] = [], N = spec.mcRows || 300, finishFc = Math.max(...[...fc.values()].map((x) => x.ef));
  if (version >= 1) {
    const rnd = mulberry(hash32(seed + '|mc|' + version + '|' + scenario));
    const tri = (o: number, m: number, p: number): number => { const u = rnd(), c = (m - o) / (p - o || 1); return u < c ? o + Math.sqrt(u * (p - o) * (m - o)) : p - Math.sqrt((1 - u) * (p - o) * (p - m)); };
    const remainOf = new Map(acts.map((a) => [a.code, st.get(a.code)!.remain / scen(a)]));
    for (let i = 0; i < N; i++) {
      const draws = new Map(acts.map((a) => { const r = remainOf.get(a.code)!, [o, m, p] = risk[a.risk]; return [a.code, r ? Math.max(0, Math.round(tri(r * o, r * m, r * p))) : 0]; }));
      const sim = forward(acts, links, (a) => draws.get(a.code)!, (a) => { const s = st.get(a.code)!; return s.status === 'complete' ? { es: s.b.es, ef: s.b.ef } : s.status === 'active' ? { es: s.b.es, ef: dd + draws.get(a.code)! } : null; }, dd);
      const fin = Math.max(...[...sim.values()].map((x) => x.ef));
      mc.push({ ObjCode: spec.code, StructCode: 'struct_main', DurPlanD: fmtNum(fin - dd), DurFactD: fmtNum(dd), Start: fmtTime(cal.startOf(0)), Fin: fmtTime(cal.endOf(fin - 1)) });
    }
  }
  const trends = [['A', 'Success probability trend: finish date'], ['B', 'Success probability trend: total cost'], ['C', 'Success probability trend: three scenarios']].map(([Code, Name]) => ({ Code, Name, f_Method: '0' }));

  // ---- change log, Modes (layouts)
  const log: any[] = [];
  for (let v = 1; v <= version; v++) {
    const t = cal.startOf(dds[v - 1]) - 1800;
    if (v === 1) log.push({ ActionTime: fmtTime(t), Person: spec.planner || 'Planner', ActionName: `Baseline approved: ${acts.length} activities, ${links.length} dependencies, target finish ${cal.iso(baseFinish - 1)}` });
    else log.push({ ActionTime: fmtTime(t), Person: spec.planner || 'Planner', ActionName: `Performance data entered up to ${cal.iso(dds[v - 1])} (progress update ${v - 1})` }, { ActionTime: fmtTime(t + 600), Person: spec.planner || 'Planner', ActionName: `Current time moved to ${cal.iso(dds[v - 1])}; project rescheduled` });
  }
  const layouts = modes(spec);

  const finishSec = cal.endOf(finishFc - 1);
  const project = { Code: spec.file + (scenario === 'base' ? '' : '_' + scenario), Version: String(version), Name: spec.name, CurTime: cal.startOf(dd), DirTime: cal.endOf(Math.round(baseFinish * (spec.targetSlack || 1.06)) - 1),
    Notes: `${spec.industry} demo, ${scenario === 'base' ? 'plan' : scenario + ' scenario'}, progress update ${version - 1} of 4. ${spec.description} Invented project (no client data), generated by Solvarium; the .sprj is written by Solvarium's own writer and has not been opened in SDPM Layout.` };
  return {
    project, _sprj: { scenario_projects: [spec.file + '_opt', spec.file + '_pes', spec.file + '_exp'] },
    activities: actRows, links: links.map((l) => {
      const pa = acts.find((a) => a.code === l.p)!, sa = acts.find((a) => a.code === l.s)!;
      const r: Record<string, string> = { PredCode: l.p, SuccCode: l.s, PredName: pa.name, SuccName: sa.name, TypeSF: { FS: 'Finish-Start', SS: 'Start-Start', FF: 'Finish-Finish', SF: 'Start-Finish' }[l.type], LagType: 'Time', LagUnit: 'Day', Severity: (pa.milestone || sa.milestone) ? 'Strict' : 'Not earlier than', Calen: '1' };
      if (l.lag) r.Lag = String(l.lag);
      return r;
    }),
    resources: resRows, assigns, materials: matRows, costs, performance: perfRows, teams,
    activitiesCosts: actCosts, assignsCosts: asgCosts, assignsMaterials: asgMats, resourcesCosts: resCosts, teamsCosts: teamCosts, materialsCosts: matCosts, activitiesMaterials: actMats, wbsMaterials, obsMaterials, resourcesMaterials: resMats, teamsMaterials: teamMats, excepts, calendarsExcepts,
    resourcesMults: crews, resourcesMultsCont: crewCont, resourcesSkills: pools, resourcesSkillsCont: poolCont, assignsResourcesMults: asgMults, assignsResourcesSkills: asgSkills,
    costCenters, costCentersCont, resCenters, resCentersCont,
    weeks: [{ Code: '0', Name: 'Blank Week' }, week, week2], days, calendars: [calendar, calendar2],
    wbsCont, wbsObjects, obsCont, obsObjects, mbsCont, mbsObjects, rbsCont,
    userFields, fieldsEnumerableValues, userFieldsValues: ufv, monteCarlo: mc, trendsProbability: trends, actionsLog: log, layouts,
    _demo: { id: spec.id, version, scenario, dataDate: cal.iso(dd), baselineFinish: cal.iso(baseFinish - 1), forecastFinish: new Date(finishSec * 1000).toISOString().slice(0, 10), activities: acts.length, links: links.length },
  };
}

// Spider Modes (the layouts table): a Gantt layout per screen with its columns, filter, sort and a diagram pane (spiderModes.js reads them)
function modes(spec: IndustrySpec): Array<{ Code: string; Name: string; Source: string }> {
  const cols = (list: [string, number][]): string => list.map(([f, w]) => f + ' ' + w + ' -1').join(' ') + ' ';
  const diag = (name: string, series: string[], objName: string): string => `      <Diag>\n        <Style>200</Style>\n        <Height>110</Height>\n        <ObjName>${objName}</ObjName>\n        <Name>${name}</Name>\n        <GraphsNum>${series.length}</GraphsNum>\n` + series.map((s) => `        <Graph>\n          <Source>${s}</Source>\n        </Graph>\n`).join('') + '      </Diag>\n';
  const src = (columns: [string, number][], diags: string[], filter = '', sort = ''): string => `<ConfName></ConfName>\n<Project>\n  <GantAct>\n    <Columns2>${cols(columns)}</Columns2>\n    <RowLines>1</RowLines>\n    <Filter>${filter}</Filter>\n    <Sort>${sort}</Sort>\n    <ScaleUnit>6497</ScaleUnit>\n    <Diags>\n      <DiagsNum>${diags.length}</DiagsNum>\n${diags.join('')}    </Diags>\n  </GantAct>\n</Project>\n`;
  const root = `Phase "${spec.name}" (Code: ${spec.code})`, main = spec.resources[0], mat = spec.materials[0];
  const base: [string, number][] = [['Level', 16], ['Code', 70], ['Name', 260], ['DurPlanD', 40], ['Start', 70], ['Fin', 70]];
  return [
    { Code: 'M010', Name: 'Mode 010 - Schedule overview', Source: src([...base, ['TargetStart', 70], ['TargetFin', 70], ['Reserv', 40]], [diag('Total cost', ['P Field:CostTotal,Color:16711808,Name:Total Cost'], root)]) },
    { Code: 'M020', Name: 'Mode 020 - Critical path', Source: src([...base, ['f_Critical', 30], ['ReservD', 40], ['f_FreeReservD', 40]], [], 'ReservD<=0', 'Start') },
    { Code: 'M030', Name: 'Mode 030 - Progress and actuals', Source: src([...base, ['FactStart', 70], ['FactFin', 70], ['DurFact', 50], ['VolFact', 60], ['VolPlan', 60], ['Unit', 30]], [diag('Volume done', ['P Field:WorkLoadSum,Color:32768,Name:Work load'], root)], 'FactStart>0') },
    { Code: 'M040', Name: 'Mode 040 - Cost control (EVA)', Source: src([...base, ['CostPlan', 85], ['CostFact', 85], ['CostTotal', 85], ['BCWS', 70], ['BCWP', 70], ['ACWP', 70], ['CPI', 40], ['SPI', 40]], [diag('Expenses', ['P CenterCost:E,Color:255,Name:Expenses,Inc:Y,WithPlan:Y,WithFact:Y'], root)]) },
    { Code: 'M050', Name: 'Mode 050 - Resource loading', Source: src([...base, ['f_Resources', 160], ['WorkLoadPlan', 60]], [diag(main.name, [`P Resource:${main.code},Field:Number,Color:8421376,Name:${main.name}`], root)]) },
    { Code: 'M060', Name: 'Mode 060 - Materials', Source: src([...base, ['VolPlan', 60], ['Unit', 30]], [diag(mat.name, [`P Material:${mat.code},Color:4227327,Name:${mat.name},SpendType:E`], root)]) },
    { Code: 'M070', Name: 'Mode 070 - Risk and probabilities', Source: src([...base, ['ProbTerm', 40], ['ContFin', 70], ['DurProbD', 50], ['f_CritIndex', 40]], [diag('Cost centres', ['P CenterCost:E,Color:255,Name:Expenses', 'P CenterCost:C,Color:65280,Name:Contract value'], root)]) },
    { Code: 'M080', Name: 'Mode 080 - Baseline comparison', Source: src([...base, ['TargetStart', 70], ['TargetFin', 70], ['rReserv', 40], ['rReservFin', 40]], [diag('Total cost vs baseline', ['P Field:CostTotal,Color:16711808,Name:Total Cost,BaseType:Y'], root)]) },
    { Code: 'M090', Name: 'Mode 090 - Time x Location (LOB)', Source: src([...base, ['TC_START', 60], ['TC_FINISH', 60], ['DISC', 80]], [diag('Financing & cash flow', ['P CenterCost:C,Color:65280,Name:Contract & Financing'], root)]) },
  ];
}
