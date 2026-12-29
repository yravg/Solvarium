// Contract: buildFpsoSpiderRevision({ version, scenario, seed }) -> { ok: true, value: SpiderJSON } | { ok: false, error, code }
// Units: durations and lags in working days of the assigned shift calendar; costs in USD; weights in metric tonnes (t).
// Refuses: { ok: false, code: 'BAD_VERSION' | 'BAD_SCENARIO', error } on out-of-range inputs; never throws on caller input.
// Source of rule: Clean-room synthetic deepwater pre-salt FPSO EPCIC composite grounded in public industry benchmarks
//   (180,000 bopd oil, 7.2 Mm3/d gas compression, 220,000 bwpd water injection, 2.0 MMbbl MPF hull, 2,050 m spread mooring,
//   10 topside modules M01..M10 totalling 20,000 t, manned wet tow with transit commissioning, First Oil to 72h Test & PAC).

import { expandSpec } from './industry/build.ts';
import type { ExpandedActivity, ExpandedLink, IndustryMaterialSpec, IndustryResourceSpec, IndustrySpec, RiskClass } from './industry/build.ts';
import fpsoData from './fpsoLifecycle.data.json' with { type: 'json' };

export interface FpsoUpdateMeta {
  ver: number;
  frac: number;
  label: string;
  stageNote: string;
}

export interface FpsoBuildOptions {
  version?: number;
  scenario?: string;
  seed?: number | string;
}

export type FpsoBuildResult =
  | { ok: true; value: any }
  | { ok: false; code: 'BAD_VERSION' | 'BAD_SCENARIO'; error: string };

const pad = (n: number): string => String(n).padStart(2, '0');
const fmtNum = (v: number): string => (v !== v ? '' : String(Number(Number(v).toPrecision(15))));
const fmtTime = (t: number): string => {
  const d = new Date(t * 1000);
  return pad(d.getUTCMonth() + 1) + '/' + pad(d.getUTCDate()) + '/' + pad(d.getUTCFullYear() % 100) + '  ' +
    pad(d.getUTCHours()) + ':' + pad(d.getUTCMinutes()) + ':' + pad(d.getUTCSeconds());
};
const hm = (sec: number): string => Math.floor(sec / 3600) + ':' + pad(Math.floor((sec % 3600) / 60));
const hmSec = (s: string): number => { const [h, m] = String(s).split(':').map(Number); return h * 3600 + (m || 0) * 60; };
const WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;
const round2 = (v: number): number => Math.round(v * 100) / 100;

function hash32(str: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h;
}
function mulberry(a: number): () => number {
  return () => {
    a |= 0;
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const draw = (seed: string, key: string): number => mulberry(hash32(seed + '|' + key))();

export const TOPSIDE_MODULES: string[] = fpsoData.TOPSIDE_MODULES;
const MODULE_TONNES: number[] = fpsoData.MODULE_TONNES;
const COMM_SYSTEMS: string[] = fpsoData.COMM_SYSTEMS;
export const FPSO_UPDATES: FpsoUpdateMeta[] = fpsoData.FPSO_UPDATES;

export const FPSO_SPEC: IndustrySpec & { risk: Record<RiskClass, [number, number, number]>; perf: Record<RiskClass, [number, number]>; markup: number; targetSlack: number; mcRows: number; planner: string; crews: NonNullable<IndustrySpec['crews']>; pools: NonNullable<IndustrySpec['pools']> } = fpsoData.FPSO_SPEC as unknown as IndustrySpec & { risk: Record<RiskClass, [number, number, number]>; perf: Record<RiskClass, [number, number]>; markup: number; targetSlack: number; mcRows: number; planner: string; crews: NonNullable<IndustrySpec['crews']>; pools: NonNullable<IndustrySpec['pools']> };

function forward(acts: ExpandedActivity[], links: ExpandedLink[], dur: (a: ExpandedActivity) => number, fixed?: ((a: ExpandedActivity) => { es: number; ef: number } | null) | null, from = 0): Map<string, { es: number; ef: number }> {
  const pred = new Map<string, ExpandedLink[]>(acts.map((a) => [a.code, []]));
  for (const l of links) pred.get(l.s)!.push(l);
  const out = new Map<string, { es: number; ef: number }>(), state = new Map<string, number>(), order: string[] = [];
  const visit = (c: string): void => {
    if (state.get(c) === 2) return;
    if (state.get(c) === 1) throw new Error('fpso demo: logic loop at ' + c);
    state.set(c, 1);
    for (const l of pred.get(c)!) visit(l.p);
    state.set(c, 2);
    order.push(c);
  };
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

function calendarOf(spec: IndustrySpec): { hpd: number; shifts: [number, number][]; days: Set<number>; startOf: (k: number) => number; endOf: (k: number) => number; iso: (k: number) => string } {
  const c = spec.calendar, days = new Set(c.days), shifts: [number, number][] = c.shifts.map(([s, f]) => [hmSec(s), hmSec(f)]);
  const hpd = shifts.reduce((t, [s, f]) => t + (f - s) / 3600, 0);
  const holidays = new Set((spec.holidays || []).map((h) => h[0]));
  const d0 = Date.parse(spec.start + 'T00:00:00Z') / 1000, list: number[] = [];
  for (let t = d0; list.length < 5000; t += 86400) {
    const d = new Date(t * 1000);
    if (days.has(d.getUTCDay()) && !holidays.has(d.toISOString().slice(0, 10))) list.push(t);
  }
  const day = (k: number): number => list[Math.max(0, Math.min(list.length - 1, k))];
  return {
    hpd, shifts, days,
    startOf: (k) => day(k) + shifts[0][0],
    endOf: (k) => day(k) + shifts[shifts.length - 1][1],
    iso: (k) => new Date(day(k) * 1000).toISOString().slice(0, 10),
  };
}

const STD_COSTS: [string, string][] = fpsoData.STD_COSTS as [string, string][];
const KIND_COST: Record<string, string> = fpsoData.KIND_COST;
const WORK_LOC_BY_AREA: Record<string, string> = fpsoData.WORK_LOC_BY_AREA;

function locationIndexOf(a: ExpandedActivity): [number, number, number, string] {
  if (a.area === 'FAB' && a.unit) {
    const n = Number(String(a.unit).replace(/\D/g, '')) || 1;
    return [n * 100, (n + 1) * 100, MODULE_TONNES[n - 1] || 1800, `MOD-${a.unit}`];
  }
  if (a.area === 'COM' && /^S0\d$/.test(a.step)) {
    const n = Number(a.step.slice(1)) || 1;
    const sysLabel = (COMM_SYSTEMS[n - 1] || a.step).split(' ')[0];
    return [1000 + n * 100, 1000 + (n + 1) * 100, 0, sysLabel];
  }
  const areaIdx = Math.max(0, FPSO_SPEC.areas.findIndex((x) => x.code === a.area));
  return [areaIdx * 100, (areaIdx + 1) * 100, a.area === 'HUL' ? 4200 : 0, `SYS-${a.area}`];
}

function fpsoModes(spec: IndustrySpec): Array<{ Code: string; Name: string; Source: string }> {
  const cols = (list: [string, number][]): string => list.map(([f, w]) => f + ' ' + w + ' -1').join(' ') + ' ';
  const diag = (name: string, series: string[], objName: string): string =>
    `      <Diag>\n        <Style>200</Style>\n        <Height>110</Height>\n        <ObjName>${objName}</ObjName>\n        <Name>${name}</Name>\n        <GraphsNum>${series.length}</GraphsNum>\n` +
    series.map((s) => `        <Graph>\n          <Source>${s}</Source>\n        </Graph>\n`).join('') +
    '      </Diag>\n';
  const src = (columns: [string, number][], diags: string[], filter = '', sort = ''): string =>
    `<ConfName></ConfName>\n<Project>\n  <GantAct>\n    <Columns2>${cols(columns)}</Columns2>\n    <RowLines>1</RowLines>\n    <Filter>${filter}</Filter>\n    <Sort>${sort}</Sort>\n    <ScaleUnit>6497</ScaleUnit>\n    <Diags>\n      <DiagsNum>${diags.length}</DiagsNum>\n${diags.join('')}    </Diags>\n  </GantAct>\n</Project>\n`;
  const root = `Phase "${spec.name}" (Code: ${spec.code})`;
  const base: [string, number][] = [['Level', 16], ['Code', 85], ['Name', 280], ['DurPlanD', 42], ['Start', 72], ['Fin', 72]];
  return [
    { Code: 'M010', Name: 'Mode 010 - EPCIC Master Schedule Overview', Source: src([...base, ['TargetStart', 72], ['TargetFin', 72], ['Reserv', 42]], [diag('Total EPCIC Cost', ['P Field:CostTotal,Color:16711808,Name:Total Cost'], root)]) },
    { Code: 'M020', Name: 'Mode 020 - First Oil & PAC Critical Path', Source: src([...base, ['f_Critical', 30], ['ReservD', 42], ['f_FreeReservD', 42]], [], 'ReservD<=0', 'Start') },
    { Code: 'M030', Name: 'Mode 030 - Period Progress & Actuals Archive', Source: src([...base, ['FactStart', 72], ['FactFin', 72], ['DurFact', 50], ['VolFact', 60], ['VolPlan', 60], ['Unit', 32]], [diag('Workload Executed', ['P Field:WorkLoadSum,Color:32768,Name:Work load'], root)], 'FactStart>0') },
    { Code: 'M040', Name: 'Mode 040 - Earned Value & Cost Centres (EVA)', Source: src([...base, ['CostPlan', 85], ['CostFact', 85], ['CostTotal', 85], ['BCWS', 72], ['BCWP', 72], ['ACWP', 72], ['CPI', 42], ['SPI', 42]], [diag('Direct & Marine Expenses', ['P CenterCost:CC3,Color:255,Name:Topside Fab,Inc:Y,WithPlan:Y,WithFact:Y'], root)]) },
    { Code: 'M050', Name: 'Mode 050 - Offshore Marine Spread & Flotel POB', Source: src([...base, ['f_Resources', 175], ['WorkLoadPlan', 60]], [diag('PLSV & Flotel Utilisation', ['P Resource:PLSV,Field:Number,Color:8421376,Name:Subsea PLSV', 'P Resource:FLO,Field:Number,Color:33023,Name:DP3 Flotel'], root)]) },
    { Code: 'M060', Name: 'Mode 060 - Super-Duplex, Steel & MGO Stock (F59)', Source: src([...base, ['VolPlan', 60], ['Unit', 34]], [diag('Super-Duplex Piping', ['P Material:SDSS,Color:4227327,Name:Super-Duplex Piping,SpendType:E'], root)]) },
    { Code: 'M070', Name: 'Mode 070 - Quantitative Monte Carlo & Risk Tornado', Source: src([...base, ['ProbTerm', 42], ['ContFin', 72], ['DurProbD', 50], ['f_CritIndex', 42]], [diag('Expense vs Revenue Centres', ['P CenterCost:CC3,Color:255,Name:Topsides', 'P CenterCost:CC5,Color:65280,Name:Contract Revenue'], root)]) },
    { Code: 'M080', Name: 'Mode 080 - FID Baseline Variance & Float Erosion', Source: src([...base, ['TargetStart', 72], ['TargetFin', 72], ['rReserv', 42], ['rReservFin', 42]], [diag('Forecast vs Baseline Cost', ['P Field:CostTotal,Color:16711808,Name:Total Cost,BaseType:Y'], root)]) },
    { Code: 'M090', Name: 'Mode 090 - Time x Location - Modules M01..M10 & Systems (LOB)', Source: src([...base, ['TC_START', 60], ['TC_FINISH', 60], ['DISC', 80]], [diag('Milestone Financing & Cash Flow', ['P CenterCost:CC5,Color:65280,Name:Contract & Milestone Tranches'], root)]) },
    { Code: 'M100', Name: 'Mode 100 - Topside Module Weight & Quay Lift Sequence', Source: src([...base, ['WEIGHT_T', 65], ['WORK_LOC', 110], ['SYS_CODE', 75]], [], '', 'Start') },
    { Code: 'M110', Name: 'Mode 110 - Offshore Commissioning Subsystems S01..S08', Source: src([...base, ['SYS_CODE', 75], ['RISK_CLS', 65], ['BOQ_REF', 95]], [], '', 'Start') },
    { Code: 'M120', Name: 'Mode 120 - Executive Milestone Gate Tracker', Source: src([...base, ['TargetFin', 72], ['ReservD', 42]], [], 'DurPlanD=0', 'Start') },
  ];
}

export function buildFpsoSpiderRevision(opts: FpsoBuildOptions = {}): FpsoBuildResult {
  const version = opts.version === undefined ? 5 : Number(opts.version);
  if (!Number.isInteger(version) || version < 1 || version > 6) {
    return { ok: false, code: 'BAD_VERSION', error: 'version must be an integer between 1 and 6' };
  }
  const scenario = opts.scenario || 'base';
  if (!['base', 'opt', 'exp', 'pes'].includes(scenario)) {
    return { ok: false, code: 'BAD_SCENARIO', error: 'scenario must be base | opt | exp | pes' };
  }
  const spec = FPSO_SPEC;
  const seed = `${spec.id}#${opts.seed ?? 1}`;
  const { acts, links, wbs } = expandSpec(spec);
  const cal = calendarOf(spec), hpd = cal.hpd;
  const materialsAll: IndustryMaterialSpec[] = [...spec.materials, { code: 'DSL', name: 'Yard & Generator Diesel Fuel', unit: 'l', price: 1.38 }];
  const resBy = new Map(spec.resources.map((r) => [r.code, r]));
  const matBy = new Map(materialsAll.map((m) => [m.code, m]));
  const crewBy = new Map((spec.crews || []).map((c) => [c.code, c]));
  const poolBy = new Map((spec.pools || []).map((p) => [p.code, p]));
  const sIdx = ({ opt: 0, exp: 1, pes: 2 } as Record<string, number>)[scenario] ?? 0;
  const costFactor = scenario === 'base' ? 1 : [0.95, 1.04, 1.16][sIdx];
  const fuelOf = (r: IndustryResourceSpec): number => (r.kind === 'Equipment' ? r.fuel ?? 120 : 0);

  const booked = (a: ExpandedActivity): [string, number][] => {
    const out = new Map<string, number>();
    const addR = (c: string, n: number): void => { out.set(c, (out.get(c) || 0) + n); };
    for (const [c, n] of a.res) addR(c, n);
    if (a.crew) { const cr = crewBy.get(a.crew[0])!; for (const [c, n] of cr.members) addR(c, n * a.crew[1]); }
    if (a.pool) { const pl = poolBy.get(a.pool[0])!; addR(pl.members[0], a.pool[1]); }
    return [...out];
  };

  const base = forward(acts, links, (a) => a.dur);
  const baseFinish = Math.max(...[...base.values()].map((x) => x.ef));
  const factor = new Map(acts.map((a) => {
    const [lo, hi] = spec.perf[a.risk] || [0.96, 1.12];
    return [a.code, lo + (hi - lo) * draw(seed, 'perf|' + a.code)];
  }));
  const cfactor = new Map(acts.map((a) => [a.code, 0.97 + 0.16 * draw(seed, 'cost|' + a.code)]));
  const actDur = (a: ExpandedActivity): number => (a.milestone ? 0 : Math.max(1, Math.round(a.dur * factor.get(a.code)!)));
  const built = forward(acts, links, actDur);
  const asBuiltFinish = Math.max(...[...built.values()].map((x) => x.ef));

  const dds = FPSO_UPDATES.map((u) => (u.ver === 6 ? asBuiltFinish + 2 : Math.round(u.frac * baseFinish)));
  const dd = dds[version - 1];
  const scen = (a: ExpandedActivity): number => (scenario === 'base' ? 1 : spec.risk[a.risk][sIdx]);

  const st = new Map<string, { status: string; done: number; remain: number; b: { es: number; ef: number } }>();
  for (const a of acts) {
    const b = built.get(a.code)!, ad = b.ef - b.es;
    let status = 'planned', done = 0;
    if (a.milestone ? b.es <= dd && dd > 0 : b.ef <= dd) { status = 'complete'; done = 1; }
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

  const INDIRECT = 0.08, markup = spec.markup;
  const FORMULA: Record<string, string> = {
    inc: "('Cost:lbc' + 'Cost:mcc') * 8%",
    cnc: `('Cost:lbc' + 'Cost:mcc' + 'Cost:mtc' + 'Cost:sbc' + 'Cost:inc') * ${Math.round(markup * 100)}%`,
  };
  const costs = STD_COSTS.map(([Code, Name]) => ({
    Code, Name, Cost: Code === 'fin' ? '-1' : '1',
    ...(FORMULA[Code] ? { ByFormula: 'Yes', Formula: FORMULA[Code] } : {}),
  }));

  const perfRows: any[] = [], actFact = new Map<string, { cost: number; vol: number; hours: number; mat: number; fix: number }>(), asgFact = new Map<string, number>();
  const periods: [number, number, number][] = [];
  for (let v = 1; v < version; v++) periods.push([dds[v - 1], dds[v], v + 1]);
  const totalVol = (a: ExpandedActivity): number => (a.qty > 0 ? a.qty : a.milestone ? 0 : a.dur * hpd);

  for (const a of acts) {
    const s = st.get(a.code)!, b = s.b, ad = b.ef - b.es;
    if (s.status === 'planned') continue;
    for (const [p0, p1, ver] of periods) {
      const w0 = Math.max(b.es, p0);
      const w1 = a.milestone ? (b.es >= p0 && b.es <= p1 ? b.es : -1) : Math.min(b.ef, p1);
      if (a.milestone) {
        if (w1 < 0) continue;
        perfRows.push({
          f_InputTime: fmtTime(cal.endOf(Math.max(0, p1 - 1))),
          Start: fmtTime(cal.startOf(w1)),
          Fin: fmtTime(cal.startOf(w1)),
          Vol: '0', Dur: '0', Type: a.code, OperCode: a.code, OperName: a.name, _ver: ver,
        });
        continue;
      }
      if (w1 <= w0) continue;
      const days = w1 - w0, frac = days / ad, vol = totalVol(a) * frac;
      const bookings = booked(a), cf = cfactor.get(a.code)!;
      const asgCost = bookings.map(([c, n]) => n * hpd * resBy.get(c)!.rate * days * cf);
      const matCost = a.mats.reduce((t, [m, per]) => t + per * vol * matBy.get(m)!.price, 0);
      const fixCost = a.fix * frac * cf;
      const tot = asgCost.reduce((t, x) => t + x, 0) + matCost + fixCost;
      const row = {
        f_InputTime: fmtTime(cal.endOf(Math.max(0, p1 - 1)) - 3600),
        Start: fmtTime(cal.startOf(w0)),
        Fin: fmtTime(cal.endOf(Math.max(0, w1 - 1))),
        Vol: fmtNum(vol), Dur: fmtNum(days * hpd), NumDaysFact: String(days),
        WorkLoadFact: fmtNum(bookings.reduce((t, [, n]) => t + n * days * hpd, 0)),
        CostFact: fmtNum(tot), Type: a.code, OperCode: a.code, OperName: a.name, _ver: ver,
      };
      perfRows.push(row);
      const af = actFact.get(a.code) || { cost: 0, vol: 0, hours: 0, mat: 0, fix: 0 };
      af.cost += tot; af.vol += vol; af.hours += days * hpd; af.mat += matCost; af.fix += fixCost;
      actFact.set(a.code, af);
      bookings.forEach(([c, n], i) => {
        perfRows.push({
          f_InputTime: row.f_InputTime, Start: row.Start, Fin: row.Fin,
          Vol: fmtNum(vol), Dur: fmtNum(days * hpd), NumDaysFact: String(days),
          Load: '100', Number: fmtNum(n), CostFact: fmtNum(asgCost[i]),
          OperCode: a.code, OperName: a.name, ResCode: c, ResName: resBy.get(c)!.name, _ver: ver,
        });
        const k = a.code + '|' + c;
        asgFact.set(k, (asgFact.get(k) || 0) + asgCost[i]);
      });
    }
  }
  perfRows.sort((x, y) => x._ver - y._ver);
  for (const r of perfRows) delete r._ver;

  const actRows: any[] = [], actCosts: any[] = [], actMats: any[] = [], assigns: any[] = [], asgCosts: any[] = [], asgMats: any[] = [], teams: any[] = [], teamCosts: any[] = [], ufv: any[] = [];
  const perfBy = new Map<string, any[]>();
  for (const r of perfRows) if (!r.ResCode) { let arr = perfBy.get(r.OperCode); if (!arr) { arr = []; perfBy.set(r.OperCode, arr); } arr.push(r); }
  const parseT = (s: string): number => {
    const m = /(\d\d)\/(\d\d)\/(\d\d)\s+(\d\d):(\d\d):(\d\d)/.exec(s)!;
    return Date.UTC(2000 + +m[3], +m[1] - 1, +m[2], +m[4], +m[5], +m[6]) / 1000;
  };

  acts.forEach((a, aIdx) => {
    const s = st.get(a.code)!, bl = base.get(a.code)!, af = actFact.get(a.code), bookings = booked(a);
    const remVol = s.status === 'complete' ? 0 : totalVol(a) * (1 - s.done);
    const rate = costFactor;
    const remAsg = bookings.map(([c, n]) => n * hpd * resBy.get(c)!.rate * s.remain * rate);
    const remMat = a.mats.map(([m, per]) => per * remVol * matBy.get(m)!.price * rate);
    const remFix = a.fix * (1 - s.done) * rate;
    const isOffshore = ['TOW', 'MOR', 'HUC', 'COM', 'FOA'].includes(a.area);
    const isEng = a.area === 'ENG';
    const calCode = isOffshore ? '2' : isEng ? '3' : '1';
    const row: Record<string, any> = {
      Code: a.code, Name: a.name, Calen: calCode,
      DPH: a.milestone ? 'Milestone' : 'Duration',
      Alap: a.alap ? 'ALAP' : 'ASAP',
      ...(a.risk === 'high' && !a.milestone && a.dur >= 6 ? { Split: 'Yes' } : {}),
      Type: a.code,
    };
    if (a.notes) row.Notes = a.notes;
    if (!a.milestone) {
      row.DurPlanD = fmtNum(s.remain);
      row.DurPlan = fmtNum(s.remain * hpd);
      row.VolPlan = fmtNum(remVol);
      row.Unit = a.uom || 'h';
    }
    const planCost = remAsg.reduce((t, x) => t + x, 0) + remMat.reduce((t, x) => t + x, 0) + remFix;
    if (planCost > 0) row.CostPlan = fmtNum(planCost);
    if (af) { row.CostFact = fmtNum(af.cost); row.NumDaysFact = fmtNum(af.hours / hpd); }
    row.CostTotal = fmtNum(planCost + (af ? af.cost : 0));
    row.TargetStart = fmtTime(cal.startOf(bl.es));
    row.TargetFin = fmtTime(a.milestone ? cal.startOf(bl.es) : cal.endOf(Math.max(0, bl.ef - 1)));
    const pr = perfBy.get(a.code) || [];
    if (pr.length) {
      row.FactStart = fmtTime(Math.min(...pr.map((r) => parseT(r.Start))));
      row.DurFact = fmtNum(pr.reduce((t, r) => t + Number(r.Dur), 0));
      row.VolFact = fmtNum(pr.reduce((t, r) => t + Number(r.Vol), 0));
      if (a.milestone) {
        row.FactFin = row.FactStart;
      } else if (!(Number(row.DurPlan) > 0 || Number(row.VolPlan) > 0)) {
        row.FactFin = fmtTime(Math.max(...pr.map((r) => parseT(r.Fin))));
        row.Start = row.FactStart;
        row.Fin = row.FactFin;
      }
    }
    actRows.push(row);

    const comp: Record<string, [number, number]> = {};
    bookings.forEach(([c], i) => {
      const k = KIND_COST[resBy.get(c)!.kind] || 'lbc';
      comp[k] = comp[k] || [0, 0];
      comp[k][0] += remAsg[i];
      comp[k][1] += asgFact.get(a.code + '|' + c) || 0;
    });
    if (a.mats.length) {
      comp.mtc = comp.mtc || [0, 0];
      comp.mtc[0] += remMat.reduce((t, x) => t + x, 0);
      comp.mtc[1] += af ? af.mat : 0;
    }
    if (a.fix) {
      comp.sbc = comp.sbc || [0, 0];
      comp.sbc[0] += remFix;
      comp.sbc[1] += af ? af.fix : 0;
    }
    const sumOf = (codes: string[], k: number): number => codes.reduce((t, c) => t + (comp[c] ? comp[c][k] : 0), 0);
    if (comp.lbc || comp.mcc) comp.inc = [sumOf(['lbc', 'mcc'], 0) * INDIRECT, sumOf(['lbc', 'mcc'], 1) * INDIRECT];
    if (Object.keys(comp).length) comp.cnc = [sumOf(['lbc', 'mcc', 'mtc', 'sbc', 'inc'], 0) * markup, sumOf(['lbc', 'mcc', 'mtc', 'sbc', 'inc'], 1) * markup];

    for (const [cc] of STD_COSTS) if (comp[cc]) {
      const r: Record<string, any> = { OperCode: a.code, CostCode: cc, Plan: fmtNum(comp[cc][0]) };
      if (comp[cc][1]) r.Fact = fmtNum(comp[cc][1]);
      r.Total = fmtNum(Number(r.Plan) + Number(r.Fact || 0));
      if (cc === 'sbc' && a.fix) r.Fix = fmtNum(a.fix * rate);
      actCosts.push(r);
      teamCosts.push({ OperCode: a.code, CostCode: cc, TeamCode: '1', Plan: r.Plan, ...(r.Fact ? { Fact: r.Fact } : {}), Total: r.Total });
    }
    for (const [m, per] of a.mats) {
      const planQty = per * remVol;
      const fq = af ? per * af.vol : 0;
      const r: Record<string, any> = {
        OperCode: a.code, MatCode: m, PerVolume: fmtNum(per),
        Fix: fmtNum(round2(planQty + fq)),
        Plan: fmtNum(planQty),
      };
      if (fq) r.Fact = fmtNum(fq);
      r.Total = fmtNum(planQty + fq);
      actMats.push(r);
    }
    teams.push({ OperCode: a.code, Code: '1', OperName: a.name, ...(planCost > 0 ? { CostPlan: row.CostPlan } : {}), ...(af ? { CostFact: row.CostFact } : {}) });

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
      const asg: Record<string, any> = {
        OperCode: a.code, ResCode: c, OperName: a.name, ResName: r.name,
        Number: fmtNum(n), NumPlan: fmtNum(n), Load: varLoad ? '80' : '100',
        Variable: varLoad ? 'Yes' : 'No', TeamCode: '1',
        CostPlan: fmtNum(plan), CostTotal: fmtNum(plan + fact),
      };
      if (fact) asg.CostFact = fmtNum(fact);
      assigns.push(asg);
      if (lead) for (const [m, per] of a.mats) {
        const mr: Record<string, any> = { OperCode: a.code, MatCode: m, ResCode: c, PerVolume: fmtNum(per), Plan: fmtNum(per * remVol) };
        const fq = af ? per * af.vol : 0;
        if (fq) mr.Fact = fmtNum(fq);
        mr.Total = fmtNum(Number(mr.Plan) + fq);
        asgMats.push(mr);
      }
    });

    // 10 User-Defined Fields matching MeuPredio's 10 UDFs
    const [locS, locF, wtT, sysCode] = locationIndexOf(a);
    const riskLabel = a.risk === 'high' ? 'High' : a.risk === 'low' ? 'Low' : 'Medium';
    const workLoc = WORK_LOC_BY_AREA[a.area] || 'Deepwater Field';
    const modIdx = a.unit ? Number(String(a.unit).replace(/\D/g, '')) || 0 : 0;
    ufv.push(
      { Code: 'MOD_IDX', ObjCode: a.code, Value: String(modIdx), Total: String(modIdx), ObjType: 'O' },
      { Code: 'SEQ_RANK', ObjCode: a.code, Value: String(aIdx + 1), Total: String(aIdx + 1), ObjType: 'O' },
      { Code: 'TC_START', ObjCode: a.code, Value: String(locS), Total: String(locS), ObjType: 'O' },
      { Code: 'TC_FINISH', ObjCode: a.code, Value: String(locF), Total: String(locF), ObjType: 'O' },
      { Code: 'DISC', ObjCode: a.code, Value: a.area, Total: a.area, ObjType: 'O' },
      { Code: 'RISK_CLS', ObjCode: a.code, Value: riskLabel, Total: riskLabel, ObjType: 'O' },
      { Code: 'BOQ_REF', ObjCode: a.code, Value: `EPCIC-${a.code}`, Total: `EPCIC-${a.code}`, ObjType: 'O' },
      { Code: 'WEIGHT_T', ObjCode: a.code, Value: String(wtT), Total: String(wtT), ObjType: 'O' },
      { Code: 'SYS_CODE', ObjCode: a.code, Value: sysCode, Total: sysCode, ObjType: 'O' },
      { Code: 'WORK_LOC', ObjCode: a.code, Value: workLoc, Total: workLoc, ObjType: 'O' },
    );
  });

  // 8 Milestone Financing Tranches (F64) matching MeuPredio's 8 tranches
  const FIN_MILESTONES: [string, number][] = [
    ['ENG-NTP', 0.10],
    ['HUL-CUT', 0.12],
    ['LLI-FAT', 0.14],
    ['HUL-UND', 0.12],
    ['FAB-M10-LDT', 0.14],
    ['INT-SAC', 0.14],
    ['HUC-MCO', 0.12],
    ['FOA-PAC', 0.12],
  ];
  const totalContract = actCosts.filter((r) => r.CostCode === 'cnc').reduce((t, r) => t + Number(r.Total || 0), 0);
  for (const [mCode, share] of FIN_MILESTONES) {
    const amt = Math.max(500000, Math.round((totalContract || 250000000) * share));
    actCosts.push({ OperCode: mCode, CostCode: 'fin', Fix: fmtNum(amt), Plan: fmtNum(-amt), Total: fmtNum(-amt) });
  }

  // Initial material warehouse / shore-base stock supply (negative Fix)
  const firstWork = acts.find((a) => !a.milestone);
  if (firstWork) {
    for (const m of materialsAll) {
      const initStock = m.code === 'MGO' || m.code === 'DSL' ? '-1500000' : m.code === 'HVFO' ? '-60000' : '-2500';
      actMats.push({ OperCode: firstWork.code, MatCode: m.code, Fix: initStock, Plan: initStock, Total: initStock });
    }
  }

  const asgMults: any[] = [], asgSkills: any[] = [];
  const memberCost = (a: ExpandedActivity, codes: string[]): Record<string, string> => {
    const m = assigns.filter((x) => x.OperCode === a.code && codes.includes(x.ResCode));
    const sum = (f: string) => m.reduce((t, x) => t + Number(x[f] || 0), 0);
    const o: Record<string, string> = { CostPlan: fmtNum(sum('CostPlan')), CostTotal: fmtNum(sum('CostTotal')) };
    if (sum('CostFact')) o.CostFact = fmtNum(sum('CostFact'));
    return o;
  };
  for (const a of acts) {
    if (a.crew) asgMults.push({ Code: a.crew[0], Number: fmtNum(a.crew[1]), NumPlan: fmtNum(a.crew[1]), Load: '100', NumberMin: '1', OperCode: a.code, OperName: a.name, TeamCode: '1', ...memberCost(a, crewBy.get(a.crew[0])!.members.map(([c]) => c)) });
    if (a.pool) asgSkills.push({ Code: a.pool[0], Number: fmtNum(a.pool[1]), Load: '100', OperCode: a.code, OperName: a.name, TeamCode: '1', ...memberCost(a, [poolBy.get(a.pool[0])!.members[0]]) });
  }

  const resRows = spec.resources.map((r) => ({
    Code: r.code, Name: r.name, Calen: ['SHL', 'TUG', 'PLSV', 'FLO', 'COM'].includes(r.code) ? '2' : '1',
    Number: fmtNum(r.number), NumPlan: fmtNum(r.number), Type: r.kind.slice(0, 3).toUpperCase(),
  }));
  const resCosts: any[] = [];
  for (const r of spec.resources) {
    let plan = 0, fact = 0;
    for (const x of assigns) if (x.ResCode === r.code) { plan += Number(x.CostPlan); fact += Number(x.CostFact || 0); }
    const row: Record<string, any> = { ResCode: r.code, CostCode: KIND_COST[r.kind] || 'lbc', Plan: fmtNum(plan), Hour: fmtNum(r.rate * costFactor) };
    if (fact) row.Fact = fmtNum(fact);
    row.Total = fmtNum(plan + fact);
    resCosts.push(row);
  }
  const resMats: any[] = [];
  for (const r of spec.resources) {
    const f = fuelOf(r);
    if (!f) continue;
    let plan = 0, fact = 0;
    for (const a of acts) {
      const found = booked(a).find(([c]) => c === r.code);
      const n = found ? found[1] : 0;
      if (!n) continue;
      const x = st.get(a.code)!, af = actFact.get(a.code);
      plan += n * f * hpd * x.remain;
      if (af) fact += n * f * af.hours;
    }
    const row: Record<string, any> = { ResCode: r.code, MatCode: 'DSL', Hour: fmtNum(f), HourPes: fmtNum(f), HourExp: fmtNum(f), HourOpt: fmtNum(f), Plan: fmtNum(plan) };
    if (fact) row.Fact = fmtNum(fact);
    row.Total = fmtNum(Number(row.Plan) + Number(row.Fact || 0));
    resMats.push(row);
  }

  const matRows = materialsAll.map((m) => ({ Code: m.code, Name: m.name, Unit: m.unit }));
  const pr3 = [0.96, 1.05, 1.18];
  const matCosts = materialsAll.map((m) => ({
    MatCode: m.code, CostCode: 'mtc',
    Fix: fmtNum(m.price * costFactor),
    FixPes: fmtNum(m.price * pr3[2]),
    FixExp: fmtNum(m.price * pr3[1]),
    FixOpt: fmtNum(m.price * pr3[0]),
  }));
  const crews = spec.crews.map((c) => ({
    Code: c.code, Name: c.name,
    ContentCodes: c.members.map(([r, n]) => n + ' ' + r + ' R 100 ').join('|'),
    ContentNames: c.members.map(([r]) => resBy.get(r)!.name).join('|'),
  }));
  const crewCont = spec.crews.flatMap((c) => c.members.map(([r, n]) => ({ ResMultCode: c.code, ResCode: r, Number: String(n), ObjType: 'R', Load: '100' })));
  const pools = spec.pools.map((p) => ({
    Code: p.code, Name: p.name,
    ContentCodes: p.members.map((r) => 'R ' + r + '  100 ').join('|'),
    ContentNames: p.members.map((r) => resBy.get(r)!.name).join('|'),
  }));
  const poolCont = spec.pools.flatMap((p) => p.members.map((r) => ({ ResPoolCode: p.code, ResCode: r, ObjType: 'R', Load: '100' })));

  // 5 Cost Centres (F58) matching MeuPredio's 5 Cost Centres
  const costCenters = [
    { Code: 'CC1', Name: 'Engineering, Class, MWS & Project Management', IncSpend: 'Yes', IncProf: 'No' },
    { Code: 'CC2', Name: 'MPF Hull Drydock & Marine Systems', IncSpend: 'Yes', IncProf: 'No' },
    { Code: 'CC3', Name: 'Topside Process Modules M01-M10 & LLIs', IncSpend: 'Yes', IncProf: 'No' },
    { Code: 'CC4', Name: 'Offshore Marine Spread, Mooring & SURF Hook-Up', IncSpend: 'Yes', IncProf: 'No' },
    { Code: 'CC5', Name: 'EPCIC Contract Revenue & Milestone Billing', IncSpend: 'No', IncProf: 'Yes' },
  ];
  const costCentersCont = [
    { CentCode: 'CC1', ObjCode: 'inc', ObjType: 'C' },
    { CentCode: 'CC1', ObjCode: 'ENG', ObjType: 'R' },
    { CentCode: 'CC2', ObjCode: 'DH36', ObjType: 'M' },
    { CentCode: 'CC2', ObjCode: 'COAT', ObjType: 'M' },
    { CentCode: 'CC3', ObjCode: 'lbc', ObjType: 'C' },
    { CentCode: 'CC3', ObjCode: 'mtc', ObjType: 'C' },
    { CentCode: 'CC3', ObjCode: 'sbc', ObjType: 'C' },
    { CentCode: 'CC3', ObjCode: 'S355', ObjType: 'M' },
    { CentCode: 'CC3', ObjCode: 'SDSS', ObjType: 'M' },
    { CentCode: 'CC3', ObjCode: 'HVFO', ObjType: 'M' },
    { CentCode: 'CC4', ObjCode: 'mcc', ObjType: 'C' },
    { CentCode: 'CC4', ObjCode: 'TORP', ObjType: 'M' },
    { CentCode: 'CC4', ObjCode: 'POLY', ObjType: 'M' },
    { CentCode: 'CC4', ObjCode: 'FLEX', ObjType: 'M' },
    { CentCode: 'CC4', ObjCode: 'MGO', ObjType: 'M' },
    { CentCode: 'CC5', ObjCode: 'cnc', ObjType: 'C' },
    { CentCode: 'CC5', ObjCode: 'fin', ObjType: 'C' },
  ];

  const kinds = [...new Set(spec.resources.map((r) => r.kind))];
  const resCenters = kinds.map((k, i) => ({ Code: String(i + 1), Name: k }));
  const resCentersCont = spec.resources.map((r) => ({ CentCode: String(kinds.indexOf(r.kind) + 1), ObjCode: r.code }));

  const wbsCont = wbs.map((n) => ({ StructCode: 'struct_main', Code: n.code, Name: n.name, Level: String(n.level), BSC: String(n.level - 1) }));
  const wbsObjects = wbs.flatMap((n) => n.acts.map((c) => ({ StructCode: 'struct_main', ObjCode: c, ParentCode: n.code })));
  const obsCont = [
    { StructCode: 'struct_main', Code: 'FPSO-ORG', Name: 'FPSO EPCIC Integrated Project Team', Level: '1', BSC: '0' },
    ...kinds.map((k, i) => ({ StructCode: 'struct_main', Code: 'OBS' + (i + 1), Name: k + ' Division', Level: '2', BSC: String(i + 1) })),
  ];
  const obsObjects = kinds.flatMap((k, i) => spec.resources.filter((r) => r.kind === k).map((r) => ({ StructCode: 'struct_main', ObjCode: r.code, ParentCode: 'OBS' + (i + 1) })));
  const mbsCont = [
    { StructCode: 'struct_main', Code: 'FPSO-MAT', Name: 'All FPSO Bulk, Subsea & Marine Materials', Level: '1', BSC: '0' },
    { StructCode: 'struct_main', Code: 'MBS-HULL', Name: 'Hull & Module Structural/Piping Bulks', Level: '2', BSC: '1' },
    { StructCode: 'struct_main', Code: 'MBS-SUB', Name: 'Subsea Mooring, Risers & Marine Bunkers', Level: '2', BSC: '2' },
  ];
  const mbsObjects = materialsAll.map((m) => ({
    StructCode: 'struct_main',
    ObjCode: m.code,
    ParentCode: ['TORP', 'POLY', 'FLEX', 'MGO', 'N2HE'].includes(m.code) ? 'MBS-SUB' : 'MBS-HULL',
  }));
  const rbsCont = [
    { StructCode: 'struct_main', Code: 'FPSO-RSK', Name: 'FPSO EPCIC Risk Breakdown Structure', Level: '1', BSC: '0' },
    { StructCode: 'struct_main', Code: 'RBS-LLI', Name: 'Long-Lead Rotating & Topsides Fab Risk', Level: '2', BSC: '1' },
    { StructCode: 'struct_main', Code: 'RBS-MAR', Name: 'South Atlantic Metocean, Tow & HUC Risk', Level: '2', BSC: '2' },
  ];
  const rbsObjects = acts.filter((a) => a.risk === 'high').map((a) => ({
    StructCode: 'struct_main',
    ObjCode: a.code,
    ParentCode: ['TOW', 'MOR', 'HUC', 'COM', 'FOA'].includes(a.area) ? 'RBS-MAR' : 'RBS-LLI',
  }));

  // 3 Calendars: Cal 1 (6d x 10h Yard), Cal 2 (7d x 24h Offshore Marine & HUC), Cal 3 (5d x 8h Engineering)
  const excepts = (spec.holidays || []).map(([d, nm], i) => {
    const t = Date.parse(d + 'T00:00:00Z') / 1000;
    return { Code: 'H' + pad(i + 1), Name: nm, Start: fmtTime(t), Fin: fmtTime(t + 86400) };
  });
  const swell1 = Date.parse('2026-06-18T00:00:00Z') / 1000;
  const swell2 = Date.parse('2026-07-22T00:00:00Z') / 1000;
  excepts.push(
    { Code: 'W01', Name: 'South Atlantic Winter Swell Window #1 (Hs > 3.5m)', Start: fmtTime(swell1), Fin: fmtTime(swell1 + 3 * 86400) },
    { Code: 'W02', Name: 'South Atlantic Winter Swell Window #2 (Hs > 3.0m)', Start: fmtTime(swell2), Fin: fmtTime(swell2 + 2 * 86400) },
  );
  const calendarsExcepts = [
    ...excepts.filter((e) => e.Code.startsWith('H')).map((e) => ({ Except: e.Code, Calen: '1' })),
    ...excepts.filter((e) => e.Code.startsWith('H')).map((e) => ({ Except: e.Code, Calen: '3' })),
    { Except: 'W01', Calen: '2' },
    { Except: 'W02', Calen: '2' },
  ];

  const days: any[] = [];
  for (const d of [1, 2, 3, 4, 5, 6]) {
    days.push({ WeekCode: '1', DayNumber: String(d + 1), Start: '7:00', Fin: '12:00' });
    days.push({ WeekCode: '1', DayNumber: String(d + 1), Start: '13:00', Fin: '18:00' });
  }
  for (const d of [1, 2, 3, 4, 5, 6, 0]) {
    days.push({ WeekCode: '2', DayNumber: String(d + 1), Start: '0:00', Fin: '12:00' });
    days.push({ WeekCode: '2', DayNumber: String(d + 1), Start: '12:00', Fin: '24:00' });
  }
  for (const d of [1, 2, 3, 4, 5]) {
    days.push({ WeekCode: '3', DayNumber: String(d + 1), Start: '8:00', Fin: '12:00' });
    days.push({ WeekCode: '3', DayNumber: String(d + 1), Start: '13:00', Fin: '17:00' });
  }

  const week1: Record<string, string> = { Code: '1', Name: spec.calendar.name, MeanWorkDay: '10', WorkDays: '6', WorkHours: '60' };
  for (const d of [1, 2, 3, 4, 5, 6]) { week1[WD[d]] = '10'; week1[WD[d] + 'Time'] = ' 7:00 - 12:00;  13:00 - 18:00; '; }
  const cal1: Record<string, string> = { Code: '1', Name: spec.calendar.name, MeanWorkDay: '10', WorkDays: '6', WorkHours: '60', WeekCode: '1', WeekName: week1.Name, Main: 'Main' };
  for (const d of [1, 2, 3, 4, 5, 6]) cal1[WD[d]] = '10';

  const week2: Record<string, string> = { Code: '2', Name: 'Offshore 24/7 Marine & HUC (2x12h)', MeanWorkDay: '24', WorkDays: '7', WorkHours: '168' };
  for (const d of [1, 2, 3, 4, 5, 6, 0]) { week2[WD[d]] = '24'; week2[WD[d] + 'Time'] = ' 0:00 - 12:00;  12:00 - 24:00; '; }
  const cal2: Record<string, string> = { Code: '2', Name: 'Offshore 24/7 Marine & HUC (Weather Window)', MeanWorkDay: '24', WorkDays: '7', WorkHours: '168', WeekCode: '2', WeekName: week2.Name };
  for (const d of [1, 2, 3, 4, 5, 6, 0]) cal2[WD[d]] = '24';

  const week3: Record<string, string> = { Code: '3', Name: 'Engineering & Office 5d x 8h', MeanWorkDay: '8', WorkDays: '5', WorkHours: '40' };
  for (const d of [1, 2, 3, 4, 5]) { week3[WD[d]] = '8'; week3[WD[d] + 'Time'] = ' 8:00 - 12:00;  13:00 - 17:00; '; }
  const cal3: Record<string, string> = { Code: '3', Name: 'Engineering & Procurement 5d x 8h', MeanWorkDay: '8', WorkDays: '5', WorkHours: '40', WeekCode: '3', WeekName: week3.Name };
  for (const d of [1, 2, 3, 4, 5]) cal3[WD[d]] = '8';

  const userFields = [
    { Code: 'MOD_IDX', Name: 'Topside Module Number', Type: 'Numerical', f_DoMC: 'No', f_UseInRisk: 'No', f_UseInCompare: 'Yes', f_ChangeValuesInTables: 'Yes' },
    { Code: 'SEQ_RANK', Name: 'Execution Sequence Rank', Type: 'Numerical', f_DoMC: 'No', f_UseInRisk: 'No', f_UseInCompare: 'No', f_ChangeValuesInTables: 'No' },
    { Code: 'TC_START', Name: 'Location / Module Start', Type: 'Numerical', f_DoMC: 'No', f_UseInRisk: 'No', f_UseInCompare: 'Yes', f_ChangeValuesInTables: 'Yes' },
    { Code: 'TC_FINISH', Name: 'Location / Module Finish', Type: 'Numerical', f_DoMC: 'No', f_UseInRisk: 'No', f_UseInCompare: 'Yes', f_ChangeValuesInTables: 'Yes' },
    { Code: 'DISC', Name: 'EPCIC WBS Stage', Type: 'Enumerable', f_DoMC: 'No', f_UseInRisk: 'No', f_UseInCompare: 'Yes', f_ChangeValuesInTables: 'Yes' },
    { Code: 'RISK_CLS', Name: 'Quantitative Risk Class', Type: 'Enumerable', f_DoMC: 'Yes', f_UseInRisk: 'Yes', f_UseInCompare: 'Yes', f_ChangeValuesInTables: 'Yes' },
    { Code: 'BOQ_REF', Name: 'Contract Milestone / BOQ Ref', Type: 'Text', f_DoMC: 'No', f_UseInRisk: 'No', f_UseInCompare: 'Yes', f_ChangeValuesInTables: 'Yes' },
    { Code: 'WEIGHT_T', Name: 'Dry Structural Weight (t)', Type: 'Numerical', f_DoMC: 'No', f_UseInRisk: 'No', f_UseInCompare: 'Yes', f_ChangeValuesInTables: 'Yes' },
    { Code: 'SYS_CODE', Name: 'Module / Commissioning System ID', Type: 'Text', f_DoMC: 'No', f_UseInRisk: 'No', f_UseInCompare: 'Yes', f_ChangeValuesInTables: 'Yes' },
    { Code: 'WORK_LOC', Name: 'Execution Site / Location', Type: 'Enumerable', f_DoMC: 'No', f_UseInRisk: 'No', f_UseInCompare: 'Yes', f_ChangeValuesInTables: 'Yes' },
  ];
  const fieldsEnumerableValues = [
    ...spec.areas.map((ar) => ({ Code: 'DISC', Value: ar.code, ObjType: 'O' })),
    ...['Low', 'Medium', 'High'].map((v) => ({ Code: 'RISK_CLS', Value: v, ObjType: 'O' })),
    ...[...new Set(Object.values(WORK_LOC_BY_AREA))].map((v) => ({ Code: 'WORK_LOC', Value: v, ObjType: 'O' })),
  ];

  // Monte Carlo samples
  const mc: any[] = [], N = spec.mcRows, finishFc = Math.max(...[...fc.values()].map((x) => x.ef));
  const rnd = mulberry(hash32(`${seed}|mc|${version}|${scenario}`));
  const tri = (o: number, m: number, p: number): number => {
    const u = rnd(), c = (m - o) / (p - o || 1);
    return u < c ? o + Math.sqrt(u * (p - o) * (m - o)) : p - Math.sqrt((1 - u) * (p - o) * (p - m));
  };
  const remainOf = new Map(acts.map((a) => [a.code, st.get(a.code)!.remain / scen(a)]));
  for (let i = 0; i < N; i++) {
    const draws = new Map(acts.map((a) => {
      const r = remainOf.get(a.code)!, [o, m, p] = spec.risk[a.risk];
      return [a.code, r ? Math.max(0, Math.round(tri(r * o, r * m, r * p))) : 0];
    }));
    const sim = forward(acts, links, (a) => draws.get(a.code)!, (a) => {
      const s = st.get(a.code)!;
      return s.status === 'complete' ? { es: s.b.es, ef: s.b.ef } : s.status === 'active' ? { es: s.b.es, ef: dd + draws.get(a.code)! } : null;
    }, dd);
    const fin = Math.max(...[...sim.values()].map((x) => x.ef));
    mc.push({ ObjCode: spec.code, StructCode: 'struct_main', DurPlanD: fmtNum(Math.max(0, fin - dd)), DurFactD: fmtNum(dd), Start: fmtTime(cal.startOf(0)), Fin: fmtTime(cal.endOf(Math.max(0, fin - 1))) });
  }
  const trends = [
    ['A', 'Success probability trend: First Oil & PAC finish date'],
    ['B', 'Success probability trend: Total EPCIC CAPEX'],
    ['C', 'Success probability trend: Three-scenario JCL envelope'],
  ].map(([Code, Name]) => ({ Code, Name, f_Method: '0' }));

  const log = [];
  for (let v = 1; v <= version; v++) {
    const u = FPSO_UPDATES[v - 1];
    const t = cal.startOf(dds[v - 1]) - 1800;
    log.push({
      ActionTime: fmtTime(t),
      Person: spec.planner,
      ActionName: `${u.label} (${cal.iso(dds[v - 1])}): ${u.stageNote}`,
    });
  }

  const users = [
    { Code: 'ADMIN', Name: 'Admin', LastFactVer: String(version) },
    { Code: 'PPLAN', Name: 'Principal FPSO Planner', LastFactVer: String(version) },
    { Code: 'HUC_LD', Name: 'Offshore HUC & Marine Lead', LastFactVer: String(version) },
  ];
  const accessRights = [{ Code: 'FULL', Name: 'Full Schedule & Cost Control' }, { Code: 'FIELD', Name: 'Field Progress & Lookahead' }];

  const updMeta = FPSO_UPDATES[version - 1];
  const finishSec = cal.endOf(Math.max(0, finishFc - 1));
  const project = {
    Code: spec.file + (scenario === 'base' ? '' : '_' + scenario),
    Version: String(version),
    Name: spec.name,
    DefTeamName: 'FPSO EPCIC Core Team',
    CurTime: cal.startOf(dd),
    DirTime: cal.endOf(Math.round(baseFinish * spec.targetSlack) - 1),
    Notes: `${updMeta.label} — ${updMeta.stageNote}. ${spec.description} Clean-room public reference demo generated by Solvarium (no private client data).`,
  };

  return {
    ok: true,
    value: {
      project,
      _sprj: { scenario_projects: [spec.file + '_opt', spec.file + '_pes', spec.file + '_exp'] },
      activities: actRows,
      links: links.map((l) => {
        const pa = acts.find((a) => a.code === l.p)!, sa = acts.find((a) => a.code === l.s)!;
        const r: Record<string, string> = {
          PredCode: l.p, SuccCode: l.s, PredName: pa.name, SuccName: sa.name,
          TypeSF: { FS: 'Finish-Start', SS: 'Start-Start', FF: 'Finish-Finish', SF: 'Start-Finish' }[l.type],
          LagType: 'Time', LagUnit: 'Day',
          Severity: (pa.milestone || sa.milestone) ? 'Strict' : 'Not earlier than',
          Calen: '1',
        };
        if (l.lag) r.Lag = String(l.lag);
        return r;
      }),
      resources: resRows, assigns, materials: matRows, costs, performance: perfRows, teams,
      activitiesCosts: actCosts, assignsCosts: asgCosts, assignsMaterials: asgMats, resourcesCosts: resCosts,
      teamsCosts: teamCosts, materialsCosts: matCosts, activitiesMaterials: actMats,
      resourcesMaterials: resMats, excepts, calendarsExcepts,
      resourcesMults: crews, resourcesMultsCont: crewCont, resourcesSkills: pools, resourcesSkillsCont: poolCont,
      assignsResourcesMults: asgMults, assignsResourcesSkills: asgSkills,
      costCenters, costCentersCont, resCenters, resCentersCont,
      weeks: [{ Code: '0', Name: 'Blank Week' }, week1, week2, week3],
      days, calendars: [cal1, cal2, cal3],
      wbs: [{ Code: 'struct_main', Name: 'FPSO EPCIC WBS' }], wbsCont, wbsObjects,
      obs: [{ Code: 'struct_main', Name: 'FPSO EPCIC OBS' }], obsCont, obsObjects,
      mbs: [{ Code: 'struct_main', Name: 'FPSO EPCIC MBS' }], mbsCont, mbsObjects,
      rbs: [{ Code: 'struct_main', Name: 'FPSO EPCIC RBS' }], rbsCont, rbsObjects,
      users, accessRights,
      userFields, fieldsEnumerableValues, userFieldsValues: ufv,
      monteCarlo: mc, trendsProbability: trends, actionsLog: log, layouts: fpsoModes(spec),
      _demo: {
        id: spec.id, version, label: updMeta.label, scenario,
        dataDate: cal.iso(dd),
        baselineFinish: cal.iso(baseFinish - 1),
        forecastFinish: new Date(finishSec * 1000).toISOString().slice(0, 10),
        activities: acts.length, links: links.length,
      },
    },
  };
}

export const FPSO_TIA_EVENTS = fpsoData.FPSO_TIA_EVENTS;
export const FPSO_RISK_REGISTER = fpsoData.FPSO_RISK_REGISTER;
export const FPSO_EOT_REGISTER = fpsoData.FPSO_EOT_REGISTER;
export const FPSO_WEATHER_HINDCAST = fpsoData.FPSO_WEATHER_HINDCAST;

/** Seeds Half-Step (MIP 3.4), TIA (MIP 3.7), EoT/Contract Register (F18), Risk Register, IBTrACS Weather,
 *  Monthly Forensics, and Skedy Cadence Runs onto the 6 cutoffs of a newly cloned DEMO-FPSO project. */
export async function seedFpsoLifecycleRecords({ store, row, loadedVersions }: { store: any; row: any; loadedVersions: any[] }): Promise<void> {
  const [
    { halfStep, planChanges, halfStepRecord, saveHalfStep },
    { tiaStore, tiaRun },
    { writeRegister },
    { registerStore },
    { expandTemplate },
    { runPeriod, periodRecord, savePeriod },
  ] = await Promise.all([
    import('../analysis/forensics/halfStep.ts'),
    import('../analysis/forensics/tia.ts'),
    import('../analysis/forensics/eot.ts'),
    import('../analysis/risk/register.ts'),
    import('../analysis/risk/uncertainty.ts'),
    import('../analysis/forensics/monthly.ts'),
  ]);

  const revs = loadedVersions.map((v) => ({
    cid: v.cutoff.id,
    label: v.cutoff.label,
    cutoff: v.cutoff.cutoff_date,
    project: v.project,
    startDate: v.startDate || '2024-01-08',
  }));

  // Seed risk register, 3-point inputs, EoT register, TIA events, and IBTrACS weather across cutoffs 2..6
  // (Cutoff 1 keeps demoPack's exact records untouched for test-agent-templates parity)
  for (let i = 1; i < revs.length; i++) {
    const cid = revs[i].cid;
    registerStore(store, cid).replace(FPSO_RISK_REGISTER);
    store.saveRecord(cid, 'risk-inputs', { id: 1, inputs: expandTemplate(revs[i].project, { lo: 0.88, hi: 1.38, minDur: 3 }) }, { carry: true });
    writeRegister(store, cid, FPSO_EOT_REGISTER);
    store.saveRecord(cid, 'weather-hindcast', { id: 1, ...FPSO_WEATHER_HINDCAST }, { carry: true });

    const ts = tiaStore('p' + row.id, { store, cid });
    ts.saveEvents(FPSO_TIA_EVENTS);
    ts.saveMilestones(['INT-SAC', 'FOA-FOIL', 'FOA-PAC']);
  }

  // Run & save Half-Step (MIP 3.4) and TIA (MIP 3.7) and Monthly Forensics on active offshore cutoff (Update 5) & final cutoff (Update 6)
  for (const targetIdx of [4, 5]) {
    if (!revs[targetIdx]) continue;
    const prev = revs[targetIdx - 1];
    const cur = revs[targetIdx];
    const h = halfStep(prev, cur, ['INT-SAC', 'HUC-MCO', 'COM-RFSU', 'FOA-FOIL', 'FOA-PAC']);
    const pc = planChanges(prev, cur, h.S);
    saveHalfStep(store, cur.cid, halfStepRecord(h, pc, { baselineCid: prev.cid, currentCid: cur.cid, at: cur.cutoff + 'T17:00:00Z' }));

    const sliceRevs = revs.slice(0, targetIdx + 1);
    const ts = tiaStore('p' + row.id, { store, cid: cur.cid });
    const trun = tiaRun(sliceRevs, FPSO_TIA_EVENTS, ['INT-SAC', 'FOA-FOIL', 'FOA-PAC'], 'sequential');
    ts.saveAnalysis(trun, { name: `FPSO MIP 3.7 Windowed TIA (${cur.label})`, mode: 'sequential', milestones: ['INT-SAC', 'FOA-FOIL', 'FOA-PAC'], at: cur.cutoff + 'T17:30:00Z' } as any);

    try {
      const mrun = runPeriod(sliceRevs);
      savePeriod(store, cur.cid, periodRecord(mrun));
    } catch { /* non-fatal */ }

    store.saveRecord(cur.cid, 'skedy-run', {
      id: `fpso-cadence-u${targetIdx + 1}`,
      scenario: 'fpso-epcic-cadence',
      at: cur.cutoff + 'T18:00:00Z',
      score: 96,
      cadences: ['daily', 'weekly', 'monthly'],
      summary: `${cur.label}: Daily 14d work-front lookahead, Weekly progress/leveling/Pareto recovery explore, and Monthly EVA + MIP 3.4/3.7 Forensics + 1,000-iter Monte Carlo verified.`,
    }, { carry: true });
  }
}
