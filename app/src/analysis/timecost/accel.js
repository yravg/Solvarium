// Acceleration (F44 · US-CX01, PRD v1.3.3): an acceleration plan capped at 20% of each remaining duration (or the
// measure's own limit), its days saved against the contract variance, its price against the LD avoided, and the
// write-back into a copy of the original XER that changes only TASK remaining durations, plus one activity note per
// changed task (measure, cost, revision). Logic, lags, constraints and every other line are untouched.
import { wdBetween } from '../../engine/engine.js';
import { xerToProject, diffProjects, parseXER } from '../../io/xer.js';
import { drivingNet, optionsFor, HARD, cutsAtStep } from './crash.js';
import { ldExposure, newCrashOption } from './costs.js';
import { dateIdx } from './model.js';

export const ACCEL_PCT = 20;
const remOf = (a) => (a.status === 'Active' ? (a.remain ?? a.dur) : a.dur);

/** Rows per cut activity: {id, name, rem, cut, cap, take, why}. take = what the plan applies (never > cap, 0 if complete).
 *  caps = { id: cap } for activities whose measure sets its own limit; the rest use ACCEL_PCT of the remaining duration. */
export function accelPlan(project, cuts, caps) {
  const map = new Map(project.activities.map(a => [a.id, a]));
  return Object.entries(cuts || {}).filter(([, c]) => c > 0).map(([id, cut]) => {
    const a = map.get(id);
    if (!a) return { id, name: id, rem: 0, cut, cap: 0, take: 0, why: 'not in the schedule' };
    const rem = remOf(a), own = caps && caps[id] != null, cap = own ? caps[id] : Math.floor(rem * ACCEL_PCT / 100 + 1e-9);
    if (a.status === 'Complete') return { id, name: a.name, rem: 0, cut, cap: 0, take: 0, why: 'complete' };
    return { id, name: a.name, rem, cut, cap, take: Math.min(cut, cap), why: cut > cap ? (own ? 'capped at the measure limit' : 'capped at ' + ACCEL_PCT + '%') : '' };
  });
}
// T-42-02 / US-CX01 · candidate filter (PRD v1.3.3). An activity is a candidate when
//   - its duration drives the indirect end milestone: it sits on the driving path to the milestone with both its start and
//     finish events on it, its finish not pushed by an FF/SF link in and its start not decoupled by an SS/SF link out
//     (= xer_parity dur_on_path from the float-to-milestone pass; drivingNet is its port on the engine CPM);
//   - it is not ALAP and has no hard constraint (SO FO MSO MFO SNLT FNLT, either constraint slot);
//   - some cost source prices it (priced.per[id].total: XER, rate card, spread, lump sum, WBS estimate) or setup holds a
//     crash option or slope for it. An activity with no resources is not dropped for that: a spread day rate prices it.
// include = ids the user added back; they become rows whatever the filter says. Remaining durations above placeholderWd
// are flagged for review, never taken automatically. → { rows, excluded }; excluded = driving-path activities dropped, with why.
export const PLACEHOLDER_WD = 100;
const NOCRASH = new Set([...HARD, 'ALAP']);
const pinned = (a) => [a.cstr, a.cstr2].some(c => c && NOCRASH.has(c.type));
export function accelCandidates(project, cpm, { endId, priced, inputs, include = [], placeholderWd = PLACEHOLDER_WD } = {}) {
  const out = { rows: [], excluded: [] };
  if (!cpm || !cpm.ok) return out;
  const live = (a) => a.status !== 'Complete' && a.kind !== 'LOE' && a.kind !== 'WBS' && remOf(a) > 0;
  const end = endId && project.activities.some(a => a.id === endId) ? endId
    : project.activities.filter(a => a.kind !== 'LOE').reduce((b, a) => (!b || cpm.EF[a.id] > cpm.EF[b.id] ? a : b), null)?.id;
  const net = drivingNet(project, cpm, end), inc = new Set(include);
  const opts = optionsFor(project, inputs || {}), custom = new Set(((inputs && inputs.crashOptions) || []).map(o => o.act));
  const slope = (id) => ((inputs && inputs.activities && inputs.activities[id]) || {}).slope > 0;
  const hasCost = (id) => custom.has(id) || slope(id) || !!(priced && priced.per[id] && priced.per[id].total != null);
  for (const a of project.activities) {
    if (!live(a)) continue;
    const onPath = net.durOn.has(a.id) && net.events.has(a.id + '|S') && net.events.has(a.id + '|F'), added = inc.has(a.id);
    if (!onPath && !added) continue;
    const why = pinned(a) ? 'constraint' : !hasCost(a.id) ? 'no_cost' : null, rem = remOf(a);
    if (why && !added) { out.excluded.push({ id: a.id, name: a.name, rem, why }); continue; }
    const os = opts[a.id] || [], own = custom.has(a.id);
    const cap = own ? Math.max(0, Math.min(os.reduce((t, o) => t + o.cap, 0), rem - 1)) : Math.floor(rem * ACCEL_PCT / 100 + 1e-9);
    out.rows.push({ id: a.id, name: a.name, rem, cap, own, flag: rem > placeholderWd ? 'placeholder' : null,
      added: !!(why || !onPath), addedWhy: why || (onPath ? null : 'off_path'), measure: own ? [...new Set(os.map(o => o.measure || o.label))].join(' / ') : null });
  }
  const byRem = (p, q) => q.rem - p.rem || (p.id < q.id ? -1 : 1);
  out.rows.sort(byRem); out.excluded.sort(byRem);
  return out;
}
/** Per-row caps for accelPlan: only rows whose measure sets its own limit. */
export const candidateCaps = (rows) => Object.fromEntries(rows.filter(r => r.own).map(r => [r.id, r.cap]));
/** Editor rows → cuts. picks = { id: { on, cut } } (cut as typed). Bad input is named per row
 *  ('whole' | 'negative' | 'over_cap') and left out of the cuts; unticked or blank rows cut nothing. */
export function editorCuts(cands, picks, { step = '1', options = null } = {}) {
  const cuts = {}, errors = {};
  for (const c of cands) {
    const p = picks && picks[c.id];
    if (!p || !p.on || p.cut === '' || p.cut == null) continue;
    const n = Number(p.cut);
    if (!Number.isInteger(n)) errors[c.id] = 'whole';
    else if (n < 0) errors[c.id] = 'negative';
    else if (n > c.cap) errors[c.id] = 'over_cap';
    else if (n > 0 && !stepSizes(options && options[c.id], c.cap, step).includes(n)) errors[c.id] = 'step';
    else if (n > 0) cuts[c.id] = n;
  }
  return { cuts, errors };
}
/** Editor picks seeded from cuts: rows with a cut are ticked with it (at most the cap). Rows flagged as possible placeholders stay unticked. */
export const seedPicks = (cands, cuts) => Object.fromEntries(cands.map(c => { const n = c.flag ? 0 : (cuts && cuts[c.id]) | 0; return [c.id, { on: n > 0 && c.cap > 0, cut: n > 0 ? String(Math.min(n, c.cap)) : '' }]; }));
/** The 20% rule: every unflagged row ticked at its cap. */
export const rulePicks = (cands, { step = '1', options = null } = {}) => Object.fromEntries(cands.map(c => {
  const n = c.flag ? 0 : Math.max(0, ...stepSizes(options && options[c.id], c.cap, step));
  return [c.id, { on: n > 0, cut: n > 0 ? String(n) : '' }];
}));

// Step selector of the Candidates board: the cut sizes an activity offers up to its cap.
//   '1' every whole day · '2' every second day · 'discrete' only where a crash option ends (a STEP option is all or nothing).
export const ACCEL_STEPS = ['1', '2', 'discrete'];
export function stepSizes(opts, cap, step = '1') {
  const out = [];
  if (step === 'discrete') {
    let t = 0;
    for (const o of opts || []) { t += o.cap; if (t <= cap) out.push(t); }
    if (!out.length && cap > 0 && !(opts || []).length) out.push(cap);
    return out;
  }
  const w = step === '2' ? 2 : 1;
  for (let n = w; n <= cap; n += w) out.push(n);
  return out;
}
/** Every ticked cut moved down to the nearest size the step allows; a cut with none left is unticked. */
export function snapPicks(cands, picks, { step = '1', options = null } = {}) {
  return Object.fromEntries(cands.map(c => {
    const p = (picks && picks[c.id]) || { on: false, cut: '' }, n = Number(p.cut);
    if (!p.on || !Number.isInteger(n) || n <= 0) return [c.id, p];
    const ok = stepSizes(options && options[c.id], c.cap, step).filter(x => x <= n), m = ok.length ? Math.max(...ok) : 0;
    return [c.id, m ? { on: true, cut: String(m) } : { on: false, cut: '' }];
  }));
}
// cutsAtStep(log, n): the cuts after the first n steps of a crash log lives in crash.js (shared with the scenario comparison)
export { cutsAtStep };
/** The US-CC01 least-cost sequence as a starting plan: the cuts at the least-cost step of the full crash run. Null when the run is unpriced. */
export function leastCostCuts(model) {
  const st = model.run(model.start()), lc = model.leastCost(st.log);
  return lc ? { step: lc.step, cuts: cutsAtStep(st.log, lc.step) } : null;
}
/** Price of cuts from the crash options of setup: { total (null when one is unpriced), per: { id: { cost, measures[], discrete } } }. A STEP option charges once. */
export function priceCuts(options, cuts) {
  const per = {}; let total = 0;
  for (const [id, d] of Object.entries(cuts || {})) {
    if (!(d > 0)) continue;
    let k = d, cost = 0, discrete = false; const measures = [];
    for (const o of options[id] || []) {
      if (k <= 0) break;
      const take = Math.min(k, o.cap); k -= take;
      cost += o.mode === 'STEP' ? o.total : o.slope * take; discrete = discrete || o.mode === 'STEP'; measures.push(o.measure || o.label);
    }
    per[id] = { cost: k > 0 || !measures.length ? null : cost, measures, discrete };
    total = total == null || per[id].cost == null ? null : total + per[id].cost;
  }
  return { total, per };
}
/** The crash side-table of setup by activity task_code (library project + task_code; never proj_short_name or task_id):
 *  { task_code: [{ optionId, measure, label, kind: 'discrete' | 'per-day', daysSaved, cost, risk }] }. */
export function crashSideTable(inputs) {
  const t = {};
  for (const o of (inputs && inputs.crashOptions) || []) (t[o.act] || (t[o.act] = [])).push({ optionId: o.optionId, measure: o.measure || o.label, label: o.label, kind: o.mode === 'STEP' ? 'discrete' : 'per-day', daysSaved: o.daysSaved, cost: o.totalCost, risk: o.risk || null });
  return t;
}
/** The least-cost sequence over the ticked candidates (AccelCandidates, Sequence panel): every step takes the cheapest cost per day
 *  of finish actually gained, measured on the crash model; it stops when the finish reaches `target` (an exclusive day index), or
 *  when every remaining candidate gains no time (a lock: float, or a parallel path holds the finish).
 *  goal = { kind: 'finish' | 'milestone', id, target } watches that activity's early finish instead of the model end. Same exclusive day index.
 *  rank 'days' prefers the larger gain, then the longer remaining duration (used only when nothing has a crash cost).
 *  → { steps: [{ n, id, cut, total, cost, gain, wd, end }], stop: 'target' | 'lock' | 'exhausted', locked: [{ id, from, to }], cuts, price, from, to }
 *  ponytail: single-activity steps; parallel driving paths only give in together, so use the crash log's least-cost start for those. */
export function accelSequence(model, rows, { step = '1', target = null, cal = null, goal = null, rank = 'cost' } = {}) {
  const used = {}, steps = [], locked = new Map(), base = model.measure({}, false);
  if (!base.ok) return { steps, stop: 'exhausted', locked: [], cuts: {}, price: 0, from: null, to: null };
  const watch = (m) => (goal && goal.kind === 'milestone' ? m.res.EF[goal.id] : m.end);
  const tgt = goal && goal.target != null ? goal.target : target;
  const met = (m) => {
    if (tgt == null || !m.ok) return false;
    const at = watch(m);
    if (at == null) return false;
    if (goal) return cal != null ? signedWd(cal, tgt, at) <= 0 : at <= tgt;
    return cal != null && signedWd(cal, tgt, at) <= 0;
  };
  const gainOf = (prev, next) => {
    if (!next.ok) return 0;
    if (!(goal && goal.kind === 'milestone')) return prev.wd - next.wd;
    const a = prev.res.EF[goal.id], b = next.res.EF[goal.id];
    if (a == null || b == null) return 0;
    return cal != null ? signedWd(cal, b, a) : a - b;
  };
  const costOf = (id, n) => (n > 0 ? priceCuts(model.options, { [id]: n }).per[id].cost : 0);
  let cur = base, stop = null, price = 0;
  while (!stop) {
    if (met(cur)) { stop = 'target'; break; }
    if (steps.length >= 60) { stop = 'exhausted'; break; }
    let best = null;
    for (const r of rows) {
      if (locked.has(r.id)) continue;
      const u = used[r.id] || 0, inc = stepSizes(model.options[r.id], r.cap, step).find(x => x > u);
      if (inc == null) continue;
      const m = model.measure({ ...used, [r.id]: inc }, false), gain = gainOf(cur, m);
      if (gain <= 0) { locked.set(r.id, { id: r.id, from: u + 1, to: r.cap }); continue; }
      const a = costOf(r.id, u), b = costOf(r.id, inc), cost = a == null || b == null ? null : b - a;
      const score = rank === 'days' ? -gain : (cost == null ? Infinity : cost / gain);
      const longer = rank === 'days' && best && score === best.score && (r.rem || 0) > (best.r.rem || 0);
      if (!best || score < best.score || longer) best = { r, inc, m, gain, cost, score, u };
    }
    if (!best) { stop = locked.size ? 'lock' : 'exhausted'; break; }
    used[best.r.id] = best.inc; cur = best.m; price = price == null || best.cost == null ? null : price + best.cost;
    steps.push({ n: steps.length + 1, id: best.r.id, cut: best.inc - best.u, total: best.inc, cost: best.cost, gain: best.gain, wd: cur.wd, end: cur.end });
  }
  return { steps, stop, locked: [...locked.values()], cuts: used, price, from: base.end, to: cur.end };
}

/** Group of each activity: its WBS when the schedule has any, otherwise its first activity-code value (ext.F16.codes).
 *  → { by: 'wbs' | 'code' | null, of: { activityId: groupKey } } */
export function accelGroups(project) {
  const acts = (project && project.activities) || [];
  if (acts.some(a => a.wbs)) return { by: 'wbs', of: Object.fromEntries(acts.filter(a => a.wbs).map(a => [a.id, String(a.wbs)])) };
  const codes = project && project.ext && project.ext.F16 && project.ext.F16.codes;
  const of = {};
  if (codes) for (const a of acts) {
    const c = codes[a.id];
    if (!c || typeof c !== 'object') continue;
    const v = Object.values(c).find(x => x != null && String(x) !== '');
    if (v != null) of[a.id] = String(v);
  }
  return { by: Object.keys(of).length ? 'code' : null, of };
}
const groupCap = (rem, pct) => Math.floor(rem * Number(pct) / 100 + 1e-9);
/** Row caps after caps = { groupKey: maxPct }. A blank caps object leaves every row cap alone. */
function applyGroupCaps(project, rows, caps) {
  if (!caps || !Object.keys(caps).length) return rows.map(r => ({ ...r }));
  const g = accelGroups(project), map = new Map((project.activities || []).map(a => [a.id, a]));
  return rows.map(r => {
    const pct = caps[g.of[r.id]];
    if (pct == null || !(Number(pct) >= 0)) return { ...r };
    const a = map.get(r.id), rem = a ? remOf(a) : (r.rem || 0);
    return { ...r, rem: r.rem ?? rem, cap: Math.min(r.cap, Math.max(0, groupCap(rem, pct))) };
  });
}
/** Activities whose duration drives endId. Cap is the crash-option days, or rem − 1 when the activity has none.
 *  Hard constraints and completed work stay out. Activities with no crash cost stay in. */
export function goalRows(project, cpm, endId, inputs) {
  const net = drivingNet(project, cpm, endId), opts = optionsFor(project, inputs || {}), rows = [];
  for (const a of project.activities) {
    if (a.status === 'Complete' || a.kind === 'LOE' || a.kind === 'WBS' || pinned(a) || !net.durOn.has(a.id)) continue;
    const rem = remOf(a);
    if (!(rem > 0)) continue;
    const own = opts[a.id];
    const cap = own && own.length ? Math.max(0, Math.min(own.reduce((t, o) => t + o.cap, 0), rem - 1)) : Math.max(0, rem - 1);
    if (cap > 0) rows.push({ id: a.id, name: a.name, rem, cap });
  }
  return rows;
}
const rowPriced = (model, id) => (model.options[id] || []).some(o => o.slope > 0 || (o.total != null && o.total >= 0));
/** Targeted optimization (G33, ALICE TO-01 to TO-04).
 *  goal = { kind: 'finish' | 'milestone', id, target } — target is an exclusive day index.
 *  caps = { groupKey: maxPct } — largest share of remaining duration a group may lose. Omit for no limit.
 *  → { reached, status: 'reached' | 'not reached', daysGained, addedCost, note, activities: [{ id, name, cut, cost }], steps, stop, cuts, from, to }
 *  note is 'no cost data, ranked by days' when no activity has a crash cost. */
export function targetedOptimize(model, project, rows, { goal, caps = null, step = '1', cal = null } = {}) {
  const byId = new Map((project.activities || []).map(a => [a.id, a]));
  const capped = applyGroupCaps(project, rows, caps).map(r => {
    const a = byId.get(r.id);
    return { ...r, name: r.name || (a && a.name) || r.id, rem: r.rem ?? (a ? remOf(a) : 0) };
  });
  const priced = capped.some(r => rowPriced(model, r.id));
  const seq = accelSequence(model, capped, { step, cal, goal, rank: priced ? 'cost' : 'days' });
  const order = [];
  for (const s of seq.steps) if (!order.includes(s.id)) order.push(s.id);
  const activities = order.map(id => {
    const pr = priceCuts(model.options, { [id]: seq.cuts[id] }).per[id];
    return { id, name: (capped.find(r => r.id === id) || {}).name || id, cut: seq.cuts[id], cost: pr ? pr.cost : null };
  });
  const reached = seq.stop === 'target';
  return {
    reached, status: reached ? 'reached' : 'not reached', daysGained: seq.steps.reduce((t, s) => t + s.gain, 0),
    addedCost: priced ? seq.price : null, note: priced ? null : 'no cost data, ranked by days',
    activities, steps: seq.steps, stop: seq.stop, cuts: seq.cuts, from: seq.from, to: seq.to,
  };
}

/** Change-log preview rows for a plan: remaining duration before and after, the measure and its price. */
export function changeLog(rows, options, byId = new Map()) {
  const pr = priceCuts(options, planCuts(rows));
  return rows.filter(r => r.take > 0).map(r => ({ id: r.id, oldRem: r.rem, newRem: r.rem - r.take,
    measure: ((pr.per[r.id] || {}).measures || []).join(' / ') || (byId.get(r.id) || {}).measure || null, cost: pr.per[r.id] ? pr.per[r.id].cost : null }));
}

/** Setup crash options with the Candidates row edits applied: edits = { act: { measure, days, cost, mode, risk } } (typed strings).
 *  A row edits its activity's first option, or starts one; a blank cost stays unpriced, never free. */
export function withRowOptions(inputs, edits) {
  const list = [...((inputs && inputs.crashOptions) || [])], num = (v) => (v === '' || v == null || !isFinite(Number(v)) ? null : Number(v));
  for (const [act, e] of Object.entries(edits || {})) {
    let i = list.findIndex(o => o.act === act);
    if (i < 0) { i = list.length; list.push(newCrashOption({ crashOptions: list }, act)); }
    const patch = {};
    if ('measure' in e) { patch.measure = e.measure || undefined; patch.label = e.measure || list[i].optionId; }
    if ('mode' in e) patch.mode = e.mode === 'STEP' ? 'STEP' : 'LINEAR';
    if ('risk' in e) patch.risk = e.risk || undefined;
    if ('days' in e) patch.daysSaved = num(e.days);
    if ('cost' in e) patch.totalCost = num(e.cost);
    list[i] = { ...list[i], ...patch };
  }
  return { ...inputs, crashOptions: list };
}
export const planCuts = (rows) => Object.fromEntries(rows.filter(r => r.take > 0).map(r => [r.id, r.take]));
// Agent proposal edits for a plan (T-51-11): one duration edit per activity that takes a cut; the schedule
// changes only when the planner accepts the proposal card.
export function accelEdits(project, rows) {
  const map = new Map(project.activities.map(a => [a.id, a]));
  return rows.filter(r => r.take > 0 && map.has(r.id)).map(r => { const a = map.get(r.id); return { activityId: a.id, activityName: a.name, field: 'duration', before: a.dur, after: Math.max(0, a.dur - r.take) }; });
}

// working days from a to b on cal, negative when b is before a
const signedWd = (cal, a, b) => (b >= a ? wdBetween(cal, a, b) : -wdBetween(cal, b, a));

/**
 * normal / now = crash log rows ({end, wd, added}); main = the register's main milestone {contractDate, ldDate};
 * money = setup money. Dates come from the register only, never from the schedule.
 */
export function accelSummary({ cal, day0, main, money, normal, now }) {
  const saved = normal.wd - now.wd;
  const cIdx = main && main.contractDate ? dateIdx(day0, main.contractDate) + 1 : null; // exclusive: end of that day
  const lIdx = main && main.ldDate ? dateIdx(day0, main.ldDate) + 1 : null;
  const variance = cIdx == null ? null : signedWd(cal, cIdx, normal.end); // + = late
  const lateBefore = lIdx == null ? null : Math.max(0, signedWd(cal, lIdx, normal.end));
  const lateAfter = lIdx == null ? null : Math.max(0, signedWd(cal, lIdx, now.end));
  const ldBefore = lateBefore == null ? null : ldExposure(money || {}, lateBefore);
  const ldAfter = lateAfter == null ? null : ldExposure(money || {}, lateAfter);
  const net = variance == null ? null : saved - Math.max(0, variance);
  // state: no-gain (cuts miss the driving path) · no-contract (register has no date) · recovered · amber (saves days, still late)
  const state = saved <= 0 ? 'no-gain' : net == null ? 'no-contract' : net >= 0 ? 'recovered' : 'amber';
  return {
    saved, variance, net, state, lateBefore, lateAfter,
    price: now.added ?? null, ldBefore, ldAfter, ldAvoided: ldBefore == null || ldAfter == null ? null : ldBefore - ldAfter,
  };
}

/**
 * Patch the TASK durations of an XER text by cuts {activityId: working days}. Not-started work loses the days
 * from both planned and remaining duration, in-progress work from remaining only; completed work is untouched.
 * With opts.rev (e.g. 'ACC01') each changed task also gets a task notebook entry: measure, cost, revision, old and new
 * remaining days (notes = { activityId: { measure, cost } }). No activity, resource or relationship is added.
 * Every other line is copied byte for byte. → { text, patched, check, log: [{ id, name, oldRem, newRem, measure, cost }] }
 */
export function patchXER(text, cuts, { rev = null, notes = {} } = {}) {
  const { project, meta } = xerToProject(text);
  const taskOf = new Map(Object.entries(meta.taskIdMap).map(([t, id]) => [id, t]));
  const byTask = new Map(), log = [];
  for (const a of project.activities) {
    const c = cuts[a.id]; if (!(c > 0) || a.status === 'Complete') continue;
    const hpd = (project.calendars[a.cal] && project.calendars[a.cal].hoursPerDay) || 8, note = notes[a.id] || {};
    const row = { id: a.id, name: a.name, oldRem: remOf(a), newRem: Math.max(0, remOf(a) - c), measure: note.measure ?? null, cost: note.cost ?? null };
    byTask.set(String(taskOf.get(a.id)), { hrs: c * hpd, active: a.status === 'Active', row, proj: null });
    log.push(row);
  }
  const lines = String(text).split(/(\r?\n)/); // keep the original line endings
  let table = null, f = null, n = 0;
  for (let i = 0; i < lines.length; i += 2) {
    const L = lines[i];
    if (L.startsWith('%T')) { table = L.slice(3).trim(); f = null; continue; }
    if (table !== 'TASK') continue;
    if (L.startsWith('%F')) { const fs = L.slice(3).split('\t').map(s => s.trim()); f = { id: fs.indexOf('task_id'), proj: fs.indexOf('proj_id'), tgt: fs.indexOf('target_drtn_hr_cnt'), rem: fs.indexOf('remain_drtn_hr_cnt') }; continue; }
    if (!L.startsWith('%R') || !f) continue;
    const v = L.slice(3).split('\t'), p = byTask.get(v[f.id]); if (!p) continue;
    const cut = (k) => { if (k >= 0 && v[k] !== '') v[k] = String(Math.max(0, +v[k] - p.hrs)); };
    if (!p.active) cut(f.tgt);
    cut(f.rem);
    p.proj = f.proj >= 0 ? v[f.proj] : ''; p.task = v[f.id];
    lines[i] = '%R\t' + v.join('\t'); n++;
  }
  let out = lines.join('');
  if (rev && n) out = addTaskNotes(out, [...byTask.values()].filter(p => p.task != null).map(p => ({ proj: p.proj, task: p.task, text: noteText(rev, p.row) })));
  return { text: out, patched: n, check: checkPatched(project, xerToProject(out).project, cuts), log };
}

// Notebook topic and text written for every changed task
export const ACCEL_MEMO_TYPE = 'Solvarium acceleration';
const LEGACY_MEMO_TYPES = ['SchedMate acceleration']; // the name before the rebrand: a file exported then keeps its one notebook topic
const esc = (t) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
export const noteLine = (rev, r) => 'Solvarium ' + rev + ' | measure: ' + (r.measure || 'duration cut') + ' | cost: ' + (r.cost == null ? 'not priced' : +r.cost.toFixed(2))
  + ' | remaining duration ' + r.oldRem + ' wd to ' + r.newRem + ' wd';
const noteText = (rev, r) => '<HTML><BODY>' + esc(noteLine(rev, r)) + '</BODY></HTML>';

// Insert %R rows into one XER table (created before %E when missing), keeping every other byte and the file's line endings.
function addRows(text, name, fields, rows) {
  const parts = String(text).split(/(\r?\n)/), eol = (parts[1] || '\r\n'), line = (o, fs) => '%R\t' + fs.map(k => String(o[k] ?? '').replace(/[\t\r\n]/g, ' ')).join('\t');
  let t = -1, last = -1, fs = fields, endAt = -1;
  for (let i = 0; i < parts.length; i += 2) {
    const L = parts[i];
    if (L.startsWith('%T')) { if (t >= 0) break; if (L.slice(3).trim() === name) { t = i; last = i; } }
    else if (L.startsWith('%E') && t < 0) endAt = i;
    else if (t >= 0) { if (L.startsWith('%F')) fs = L.slice(3).split('\t').map(s => s.trim()); if (L.startsWith('%F') || L.startsWith('%R')) last = i; }
  }
  if (t >= 0) { parts.splice(last + 1, 0, ...rows.flatMap(r => [eol, line(r, fs)])); return parts.join(''); }
  const add = ['%T\t' + name, eol, '%F\t' + fields.join('\t'), eol, ...rows.flatMap(r => [line(r, fields), eol])];
  if (endAt >= 0) parts.splice(endAt, 0, ...add); else parts.push(...(parts[parts.length - 1] === '' ? [] : [eol]), ...add);
  return parts.join('');
}
const nextId = (rows, k) => rows.reduce((m, r) => Math.max(m, parseInt(r[k], 10) || 0), 0) + 1;
function addTaskNotes(text, items) {
  const px = parseXER(text), mt = px.tables.MEMOTYPE, tm = px.tables.TASKMEMO;
  const hit = mt && mt.rows.find(r => r.memo_type === ACCEL_MEMO_TYPE || LEGACY_MEMO_TYPES.includes(r.memo_type));
  const typeId = hit ? hit.memo_type_id : String(nextId(mt ? mt.rows : [], 'memo_type_id'));
  if (!hit) text = addRows(text, 'MEMOTYPE', ['memo_type_id', 'seq_num', 'eps_flag', 'proj_flag', 'wbs_flag', 'task_flag', 'memo_type'],
    [{ memo_type_id: typeId, seq_num: (mt ? mt.rows.length : 0) + 1, eps_flag: 'N', proj_flag: 'N', wbs_flag: 'N', task_flag: 'Y', memo_type: ACCEL_MEMO_TYPE }]);
  let id = nextId(tm ? tm.rows : [], 'memo_id');
  return addRows(text, 'TASKMEMO', ['memo_id', 'proj_id', 'task_id', 'memo_type_id', 'task_memo'],
    items.map(it => ({ memo_id: id++, proj_id: it.proj, task_id: it.task, memo_type_id: typeId, task_memo: it.text })));
}

/** Accelerated file name: `<source>_ACC01.xer`; a source already ending _ACCnn gives the next number (…_ACC02.xer). → { name, rev } */
export function accXerName(source, n) {
  const base = String(source || 'schedule').replace(/\.xer$/i, ''), m = base.match(/^(.*)_ACC(\d+)$/i);
  const k = n || (m ? +m[2] + 1 : 1), rev = 'ACC' + String(k).padStart(2, '0');
  return { name: (m ? m[1] : base) + '_' + rev + '.xer', rev };
}

// Self-check run before every download: same activities, relationships, lags, WBS, constraints and statuses,
// and only the cut activities shorter, by exactly their cut. → { ok, problems: ['links: …', …] }
export function checkPatched(A, B, cuts) {
  const d = diffProjects(A, B), problems = [];
  for (const k of ['activities', 'links', 'lags', 'wbs']) if (d.mismatches[k]) problems.push(k + ': ' + d.details[k].slice(0, 3).join('; '));
  const byB = new Map(B.activities.map(b => [b.id, b]));
  const key = (a) => JSON.stringify([a.cstr || null, a.cstr2 || null, a.status || null]);
  const rem = (a) => (a.status === 'Active' ? a.remain : a.dur);
  const cons = [], durs = [];
  for (const a of A.activities) {
    const b = byB.get(a.id); if (!b) continue;
    if (key(a) !== key(b)) cons.push(a.id);
    const want = rem(a) - (a.status === 'Complete' ? 0 : Math.max(0, cuts[a.id] || 0));
    if (rem(b) !== Math.max(0, want)) durs.push(a.id + ' ' + rem(a) + ' → ' + rem(b));
  }
  if (cons.length) problems.push('constraints: ' + cons.slice(0, 3).join(', '));
  if (durs.length) problems.push('durations: ' + durs.slice(0, 3).join('; '));
  return { ok: !problems.length, problems };
}

// T-42-04 · Acceleration records in the Projects store (per version; not carried into later versions):
//   'acceleration-plan'      on the version it was proposed from:
//     { id, v: 1, at, name, cuts: {activityId: wd}, rows: accelPlan rows, saved, variance, net, state, price, ldAvoided,
//       placeholder: { price, ld } }   placeholder = the money figures used placeholder (demo) rates, not saved setup rates
//   'acceleration-accepted'  on the version that accepting the plan created:
//     { id, v: 1, at, planId, name, fromCid, cuts, changed: [activity ids whose duration changed] }
export const ACCEL_PLAN_KIND = 'acceleration-plan', ACCEL_ACCEPTED_KIND = 'acceleration-accepted';
export function accelPlanRecord({ name, rows, summary, placeholder, at = new Date().toISOString() }) {
  if (!name || !String(name).trim()) throw new Error('Plan name is required');
  const s = summary || {};
  return { v: 1, at, name: String(name).trim(), cuts: planCuts(rows), rows: rows.map(r => ({ ...r })),
    saved: s.saved ?? null, variance: s.variance ?? null, net: s.net ?? null, state: s.state || null, price: s.price ?? null, ldAvoided: s.ldAvoided ?? null,
    placeholder: { price: !!placeholder, ld: !!placeholder } };
}
export const saveAccelPlan = (store, cid, rec) => store.saveRecord(cid, ACCEL_PLAN_KIND, rec);
export const loadAccelPlans = (store, cid) => store.loadRecords(cid, ACCEL_PLAN_KIND);
export const acceptedOf = (store, cid) => store.loadRecords(cid, ACCEL_ACCEPTED_KIND)[0] || null;

// the engine project with the cuts applied like patchXER: not-started work loses the days from its duration (and any
// remaining duration), in-progress work from its remaining duration only, completed work is untouched. Source not mutated.
export function applyCuts(project, cuts) {
  return { ...project, activities: project.activities.map(a => {
    const c = cuts[a.id];
    if (!(c > 0) || a.status === 'Complete') return a;
    if (a.status === 'Active') return { ...a, remain: Math.max(0, (a.remain ?? a.dur) - c) };
    return { ...a, dur: Math.max(0, a.dur - c), ...(a.remain != null ? { remain: Math.max(0, a.remain - c) } : {}) };
  }) };
}

// T-42-07 · Accept a plan: save a new version named after the plan with only the cut durations changed (the source
// version is never written), record it on the new version, add an Updates feed entry and an agent lesson.
// feed = pushUpdate(kind, title, detail) | null; lessons = createLessons(...) | null. → the new cutoff row.
export async function acceptAccelPlan(store, cid, plan, { feed = null, lessons = null, projectCode = '', at = new Date().toISOString() } = {}) {
  const cuts = plan.cuts || {};
  if (!Object.keys(cuts).length) throw new Error('The plan cuts no activity');
  const { project, startDate } = await store.loadVersion(cid);
  const next = applyCuts(project, cuts), check = checkPatched(project, next, cuts);
  if (!check.ok) throw new Error('Self-check failed: ' + check.problems.join(' · '));
  const changed = next.activities.filter((a, i) => a !== project.activities[i]).map(a => a.id);
  const c = await store.saveVersion(cid, { project: next, startDate, label: plan.name, notes: 'acceleration: ' + plan.name });
  store.saveRecord(c.id, ACCEL_ACCEPTED_KIND, { v: 1, at, planId: plan.id ?? null, name: plan.name, fromCid: cid, cuts: { ...cuts }, changed });
  const detail = changed.length + ' duration' + (changed.length === 1 ? '' : 's') + ' cut' + (plan.saved != null ? ' · saves ' + plan.saved + ' wd' : '') + ' · ' + c.label;
  if (feed) feed('accepted', 'Acceleration · ' + plan.name, detail);
  if (lessons) lessons.add({ project: projectCode, version: c.label, request: 'Accelerate: ' + plan.name, summary: 'Acceleration plan ' + plan.name + ': ' + changed.map(id => id + ' −' + cuts[id]).join(', '),
    impact: plan.saved != null ? '−' + plan.saved + ' wd' : detail, nodes: changed.map(id => 'a:' + projectCode + '/' + id) });
  return c;
}
