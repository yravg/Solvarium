// General Report ("spend report", Spider PROJSETSPENDREP* / PROJMAKESPENDREP*): one row per object, one column per period and parameter.
// Pure: the day-grid plan in, a table out ({ cols, rows } as docSheets.fromTable takes it). Every number comes from a module a window already uses:
// hours from reportGrid.costItems (the F11 assignment rows placed on the working days of the plan), materials from materials.consumptionEvents, cost
// components from costModel.calcModel, volume from resModel.volumeOf. Ground truth: Spider GUI exports of the probe pack (spendrep_wbs_day(.cum).txt).
// Column order and names follow those exports: per period `_MM_DD_YY_<param>`, parameters in the order materials, cost components, general fields,
// then `<Res>_<field>` per resource. A rule the exports do not show is marked ASSUMED.
import { makeCtx, hpdOf } from './ctx.js';
import { costItems, periodGrid, isoOfDay, epochDay } from './reportGrid.js';
import { occupiedDays } from './loading.js';
import { volumeOf, readAssignments } from './resModel.js';
import { normalizeMaterials, consumptionEvents } from './materials.js';
import { normalizeModel, calcModel } from './costModel.js';
import { extOf, computeTable } from './userFields.js';

export const COMMON_FIELDS = ['CostTotal', 'DurSum', 'WorkLoadSum', 'VolSum']; // ASSUMED: the PRD list ("CostTotal - Total Cost, DurSum - Duration (Hours), VolSum - ...") is cut off; WorkLoadSum is the field the exports use
export const PERIODS = ['DAY', 'WEEK', 'MONTH', 'QUARTER', 'YEAR']; // ASSUMED: the PRD names the PERIOD parameter, not its values
const UNIT = { DAY: 'day', WEEK: 'week', MONTH: 'month', QUARTER: 'quarter', YEAR: 'year' };
const head = (iso) => '_' + iso.slice(5, 7) + '_' + iso.slice(8, 10) + '_' + iso.slice(2, 4); // 2026-01-19 -> _01_19_26
const part = (x, s, i, n) => (s ? x * s.w[i] : x / n); // an amount's share on day i: a Spider plan by working time, else equal (x / n, bit for bit as on the day grid)
const clean = (v) => (Math.abs(v) < 1e-9 ? '' : Number(v.toPrecision(15)));

/** def: { unit, cumulative, mats: [code], costs: [code], common: [field], res: { resId: [field] }, delBlankRow, delBlankCol, plan?, actual?, fromTo?, from?, to? }
 *  plan / actual (default true): ASSUMED: Spider's WithPlan / WithFact are the part of the report from / before the data date (what the cost model calls planned and actual).
 *  userFields (default false, S-02): ASSUMED: every number user field (F49) gets a column per period; an activity's value is spread over its days like its volume, a group row adds its
 *  activities only when the field rolls up by sum (sumToPhase), an assignment or material row is blank. No Spider export shows this, so it is behind the switch.
 *  fromTo + from / to (ISO days, either may be empty = open): only those days count, and the period grid starts at the first day left.
 *  layout: [{ code, name, acts: [id], res?: resId, mat?: materialCode, leaf?: bool }] (a node row sums its activities; a leaf row also shows VolSum; a res row is one assignment;
 *  a mat row shows only the consumption of its material)
 *  -> { ok, cols, rows, warnings } */
export function spendReport(P, cpm, def, layout) {
  const ctx = makeCtx(P, cpm, P.startDate), day0 = epochDay(ctx.startIso), warnings = [];
  const byAct = new Map(P.activities.map(a => [a.id, a]));
  // the period grid spans the working days any activity occupies
  const days = new Map(), sh = new Map(); // sh: a Spider plan splits an amount by the working time of each day (weights w, hours h), else equally
  for (const a of P.activities) {
    const S = cpm.S && cpm.S[a.id], sl = cpm.slices && cpm.slices.get(a.id), tot = sl ? sl.reduce((s, x) => s + x[1], 0) : 0;
    if (sl) { days.set(a.id, sl.map(x => day0 + x[0])); sh.set(a.id, { w: sl.map(x => (tot ? x[1] / tot : 1 / sl.length)), h: sl.map(x => x[1] / 3600000) }); }
    else if (S !== undefined) days.set(a.id, a.dur > 0 ? occupiedDays(P, a, S, a.dur, cpm.pieces).map(t => day0 + t) : [day0 + S]);
  } // a milestone sits on its one day
  const dd = day0 + ctx.dd, lo0 = def.fromTo && def.from ? epochDay(def.from) : -Infinity, hi0 = def.fromTo && def.to ? epochDay(def.to) : Infinity;
  const allow = (d) => d >= lo0 && d <= hi0 && (d < dd ? def.actual !== false : def.plan !== false); // a day before the data date is actual, from it plan
  const every = [...days.values()].flat(), all = every.filter(allow);
  if (!all.length) return { ok: true, cols: ['Code', 'Name'], rows: layout.map(r => [r.code, r.name]), warnings: ['no activity has working days' + (every.length ? ' in the chosen range / plan / actual' : '') + ': the report has no period columns'] };
  const lo = all.reduce((m, x) => (x < m ? x : m), Infinity), hi = all.reduce((m, x) => (x > m ? x : m), -Infinity), g = periodGrid({ start: isoOfDay(lo), end: isoOfDay(hi), unit: UNIT[def.unit] || 'day' });
  if (!g.ok) return { ok: false, error: g.error === 'too_many' ? 'too many periods: use a longer PERIOD' : 'period grid: ' + g.error };
  const periods = g.periods; // every calendar day from the first to the last day any activity sits on, weekends and holidays too (CPM16, CPM39 exports)
  const at = (d) => periods.findIndex(p => d >= p.d0 && d <= p.d1);
  const zero = () => periods.map(() => 0);
  const add = (v, d, x) => { const i = allow(d) ? at(d) : -1; if (i >= 0) v[i] += x; };

  const mm = normalizeMaterials(P.ext && P.ext.F59), cm = normalizeModel(P.ext && P.ext.F32, P);
  const matCode = new Map(mm.materials.map(m => [m.id, m.code]));
  const spiderComps = cm.components.filter(c => String(c.id).startsWith('sp_')); // ASSUMED: the cost components the report lists are the user's, not the engine's own (time-dependent, fixed, rate card)
  const compCode = new Map(cm.components.map(c => [c.id, c.code]));
  const model = calcModel(P.ext && P.ext.F32, ctx, { materials: P.ext && P.ext.F59 });

  // number user fields (def.userFields only; absent = this block does nothing and the table is the one it always was)
  const ufDefs = def.userFields ? extOf(P).fields.filter(f => f.type === 'number') : [];
  if (def.userFields && !ufDefs.length) warnings.push('USERFIELDS : Y but the project has no number user field: nothing to add');
  const ufVal = ufDefs.length ? computeTable(P, { cpm, day0: Date.parse(P.startDate + 'T00:00:00Z') }).values : null;

  // base metrics per activity and per (activity, resource)
  // the volume of an activity: the planner's, else the imported VolPlan, which a milestone carries too (CPM22 / MAT02 exports show 100 on a supply milestone)
  const volOf = (id) => { const v = volumeOf(P, id), sp = (byAct.get(id).spider || {}).volPlan; return v || (+sp > 0 ? { vol: +sp } : null); };
  const base = new Map();
  const get = (id) => base.get(id) || (() => { const b = { dur: zero(), vol: zero(), mat: {}, cost: {}, tot: zero(), res: {}, uf: {} }; base.set(id, b); return b; })();
  const resOf = (b, r) => b.res[r] || (b.res[r] = { dur: zero(), vol: zero(), work: zero(), cost: {}, tot: zero() });
  for (const a of P.activities) {
    const ds = days.get(a.id) || [], b = get(a.id), vol = volOf(a.id), hpd = hpdOf(ctx, a);
    const s = sh.get(a.id);
    ds.forEach((d, i) => { add(b.dur, d, a.dur > 0 ? (s ? s.h[i] : hpd) : 0); if (vol) add(b.vol, d, part(vol.vol, s, i, ds.length)); });
    for (const f of ufDefs) { const v = ufVal.get(a.id)[f.code]; if (typeof v === 'number' && Number.isFinite(v)) { const u = b.uf[f.code] = zero(); ds.forEach((d, i) => add(u, d, part(v, s, i, ds.length))); } }
  }
  // ASSUMED: a crew / skill row whose members all appear as plain assignment rows of the activity is the expansion Spider's assign table already lists (RSC40 export: WorkLoadSum of the activity = R1 + R2, not + the crew): not counted twice
  const dup = new Set(), asg = readAssignments(P).rows;
  for (const r of asg) if (r.members && r.members.length && r.members.every(m => m.res && asg.some(x => x.act === r.act && x.kind === 'res' && x.code === m.res))) dup.add(r.key);
  for (const it of costItems(P, cpm, day0, { measure: 'hours' })) {
    if (dup.has(it.key) && sh.has(it.act)) continue;
    const a = byAct.get(it.act), b = get(it.act), r = resOf(b, it.res), ds = days.get(it.act) || [], vol = volOf(it.act), hpd = a ? hpdOf(ctx, a) : 8;
    const s = sh.get(it.act);
    // ASSUMED: an assignment with no workload (Load blank / 0) has nothing to split the volume by: it all lands on the last day (RSC09 export, resource row of a 2-day activity: blank, then 100)
    const volPart = (i) => (it.value === 0 && s ? (i === ds.length - 1 ? vol.vol : 0) : part(vol.vol, s, i, ds.length));
    ds.forEach((d, i) => { add(r.work, d, part(it.value, s, i, ds.length)); add(r.dur, d, s ? s.h[i] : hpd); if (vol) add(r.vol, d, volPart(i)); });
  }
  for (const e of consumptionEvents(mm, ctx)) { const code = matCode.get(e.mat); if (code == null || !byAct.has(e.act)) continue; add((get(e.act).mat[code] || (get(e.act).mat[code] = zero())), day0 + e.t, e.qty); }
  // the rate card line of an assignment (hours x the resource's cost per hour) belongs to the cost components the file gives that resource (resourcesCosts -> F17), in the share of their hourly rates (COST03 / COST04 exports)
  const rateComps = new Set(cm.components.filter(c => c.system === 'res').map(c => c.id)), f17 = (P.ext && P.ext.F17 && P.ext.F17.res) || {};
  const rateSplit = (rid) => { const cs = (f17[rid] && f17[rid].costs) || [], tot = cs.reduce((s, c) => s + (+c.perHour || 0), 0); return tot > 0 ? cs.filter(c => compCode.has(c.comp)).map(c => [compCode.get(c.comp), c.perHour / tot]) : []; };
  for (const ln of model.lines) {
    const code = compCode.get(ln.comp), [aid, rid] = String(ln.obj || '').split('|'), b = byAct.has(aid) ? get(aid) : null; if (!b) continue;
    const split = rid && rateComps.has(ln.comp) ? rateSplit(rid) : [];
    for (const [t, v] of ln.daily) {
      add(b.tot, day0 + t, v); add(b.cost[code] || (b.cost[code] = zero()), day0 + t, v);
      if (rid) { const r = resOf(b, rid); add(r.tot, day0 + t, v); add(r.cost[code] || (r.cost[code] = zero()), day0 + t, v); for (const [cc, sh] of split) { add(b.cost[cc] || (b.cost[cc] = zero()), day0 + t, v * sh); add(r.cost[cc] || (r.cost[cc] = zero()), day0 + t, v * sh); } }
    }
  }

  // columns
  const keys = [...(def.mats || []).filter(c => matCode.size && [...matCode.values()].includes(c)).map(c => ['M', c]), ...spiderComps.filter(c => (def.costs || []).includes(c.code)).map(c => ['C', c.code]),
    ...COMMON_FIELDS.filter(f => (def.common || []).includes(f)).map(f => ['F', f]), ...ufDefs.map(f => ['U', f.code, f.sumToPhase === 'sum'])];
  const resKeys = Object.entries(def.res || {}).flatMap(([r, fs]) => (P.resources || []).some(x => x.id === r) ? COMMON_FIELDS.filter(f => fs.includes(f)).map(f => ['R', r + '_' + f, r, f]) : []);
  const colsOf = [...keys, ...resKeys];
  const sum = (vs) => vs.reduce((s, v) => s.map((x, i) => x + v[i]), zero());
  const cell = (row, k) => {
    if (row.mat && k[0] !== 'M') return zero(); // ASSUMED: a material row has nothing but its consumption
    const bs = row.acts.map(id => base.get(id)).filter(Boolean);
    const pick = (b, f) => (row.res ? (b.res[row.res] ? f(b.res[row.res]) : zero()) : f(b));
    if (k[0] === 'M') return row.res || (row.mat && row.mat !== k[1]) ? zero() : sum(bs.map(b => b.mat[k[1]] || zero()));
    if (k[0] === 'C') return sum(bs.map(b => pick(b, o => o.cost[k[1]] || zero())));
    if (k[0] === 'R') {
      const [, , rid, f] = k, fieldOf = (r) => (f === 'CostTotal' ? r.tot : f === 'DurSum' ? r.dur : f === 'VolSum' ? r.vol : r.work);
      if (row.res && row.res !== rid) return zero();
      return f === 'VolSum' && !row.leaf && !row.res ? zero() : sum(bs.map(b => (b.res[rid] ? fieldOf(b.res[rid]) : zero())));
    }
    if (k[0] === 'U') return row.res || row.mat || !(row.leaf || k[2]) ? zero() : sum(bs.map(b => b.uf[k[1]] || zero())); // a group row adds only a field that rolls up by sum
    const f = k[1];
    if (f === 'VolSum') return row.leaf || row.res ? sum(bs.map(b => pick(b, o => o.vol))) : zero(); // ASSUMED: a group row does not add up volumes (the exports leave the project row empty)
    if (f === 'CostTotal') return sum(bs.map(b => pick(b, o => o.tot)));
    if (f === 'DurSum') return sum(bs.map(b => pick(b, o => o.dur)));
    return sum(bs.map(b => pick(b, o => (row.res ? o.work : sum(Object.values(b.res).map(r => r.work))))));
  };
  const running = (v) => (def.cumulative ? v.map((_, i) => v.slice(0, i + 1).reduce((s, x) => s + x, 0)) : v);
  const vecs = layout.map(row => colsOf.map(k => running(cell(row, k))));
  let colIdx = periods.flatMap((p, pi) => colsOf.map((k, ki) => [pi, ki]));
  if (def.delBlankCol) colIdx = colIdx.filter(([pi, ki]) => vecs.some(v => clean(v[ki][pi]) !== ''));
  let rowIdx = layout.map((_, i) => i);
  if (def.delBlankRow) rowIdx = rowIdx.filter(i => colIdx.some(([pi, ki]) => clean(vecs[i][ki][pi]) !== ''));
  const cols = ['Code', 'Name', ...colIdx.map(([pi, ki]) => head(periods[pi].from) + '_' + colsOf[ki][1])];
  const rows = rowIdx.map(i => [layout[i].code, layout[i].name, ...colIdx.map(([pi, ki]) => clean(vecs[i][ki][pi]))]);
  return { ok: true, cols, rows, warnings, periods: periods.length };
}
