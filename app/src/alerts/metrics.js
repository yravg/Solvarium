// Alert metrics (ALR-001..004): cost, days and start-days-change of a scenario, kept as unrounded decimals; deltas are taken from the
// unrounded numbers and only the chip text is rounded. Pure: the engine module is passed in (engine.js stays untouched).

/** stable text hash of a schedule's inputs: moves when an activity, link, constraint or resource changes */
export function fingerprint(project) {
  const acts = (project.activities || []).map(a => [a.id, a.dur, a.status || '', (a.preds || []).map(p => p.id + p.type + (p.lag || 0)).join(','),
    Object.entries(a.req || {}).map(([k, v]) => k + v).join(','), a.cstr ? a.cstr.type + a.cstr.day : '', a.cstr2 ? a.cstr2.type + a.cstr2.day : ''].join(':'));
  const res = (project.resources || []).map(r => r.id + r.cap + (r.rate || 0));
  return hashText(acts.join('|') + '#' + res.join('|') + '#' + (project.dayCost || 0) + '#' + (project.dataDate | 0));
}
/** djb2 text hash, base 36 plus length */
export function hashText(s) {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36) + '.' + s.length;
}

/** does the project carry a cost model at all (day cost or a resource rate)? Without one every cost is 0 and no cost ranking is shown. */
export const costModelOn = (project) => (project.dayCost || 0) > 0 || (project.resources || []).some(r => (r.rate || 0) > 0);

export const FAITH_TAU = 30; // days: a start change at day t weighs exp(-t / tau), so near-term changes cost more than far ones

/** the baseline reference every scenario is measured against: the live plan placed by AIRL in LST order */
export function baselineOf(E, project) {
  const order = E.makeOrder(project, 'LST');
  const res = E.airl(project, order);
  if (!res || !res.ok) throw new Error((res && res.error) || 'the schedule cannot be placed');
  return { order, S: res.S, ...measure(E, project, res, null, 0) };
}

/** { cost, days, sdc, faith } of a placed schedule; sdc / faith are against base.S (start-days-change, decayed change) */
export function measure(E, project, res, base, extraCost = 0) {
  let sdc = 0, faith = 0;
  if (base) for (const a of project.activities) {
    const b = base.S[a.id];
    if (b == null || res.S[a.id] == null) continue;
    const d = Math.abs(res.S[a.id] - b);
    sdc += d; faith += d * Math.exp(-b / FAITH_TAU);
  }
  return { cost: E.computeCosts(project, res).total + extraCost, days: res.makespan, sdc, faith };
}

/** place a scenario project with a priority order and measure it against the baseline */
export function evaluate(E, project, order, base, extraCost = 0) {
  const res = E.airl(project, order);
  if (!res || !res.ok) return null;
  return { ...measure(E, project, res, base, extraCost), S: res.S };
}

/** the levelling of one timeline overlay, as plain data (alerts/overlay.js; the job 'place' of workspace/logic/offPageJobs.js) */
export const placeOrder = (E, project, order) => { const res = E.airl(project, order), ok = !!(res && res.ok); return ok ? { ok, S: res.S, F: res.F, makespan: res.makespan, crit: E.airlCritical(project, res) } : { ok, error: res && res.error }; };

/** unrounded difference of two metric sets */
export const deltas = (a, b) => ({ cost: a.cost - b.cost, days: a.days - b.days, sdc: a.sdc - b.sdc });

/** The chip of one delta (ALR-003): red up when higher, green down when lower, none when it rounds to zero.
 *  Rounding happens here and nowhere earlier (ALR-004). Returns null or { dir, tone, text, value }. */
export function chip(delta, fmt = (n) => String(n)) {
  const r = Math.round(delta);
  if (!Number.isFinite(delta) || r === 0) return null;
  return r > 0 ? { dir: 'up', tone: 'bad', text: '↑+' + fmt(r), value: r } : { dir: 'down', tone: 'good', text: '↓-' + fmt(-r), value: r };
}
const group = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
export const fmtInt = (n) => group(Math.round(n));
export const fmtCost = (n, cur = '$') => cur + group(Math.round(n));
/** the three display rows of a card: whole currency, integer days, integer start-days-change */
export function cardRows(m, d, cur = '$') {
  return {
    cost: { text: fmtCost(m.cost, cur), chip: d ? chip(d.cost, group) : null },
    days: { text: fmtInt(m.days) + ' days', chip: d ? chip(d.days, group) : null },
    sdc: { text: fmtInt(m.sdc) + ' start-days-change', chip: d ? chip(d.sdc, group) : null },
  };
}
