// XLG-149..152 HLV profile of the report standard (board 58): section 5 of a heavy lift vessel's DPR. Pure; integer arithmetic (tonnes,
// hundredths of DAF, weights in 1/10,000) so the JS and the Rust port round alike, half up.
// liftRegister(lifts, { flagAt }) -> rows with hook load = (dry + rigging) x DAF x (1 + contingency), utilisation = hook / capacity at radius
//   (0.1 %), flagged above flagAt (90 %); totals of the lifts set on the report day. lifts: [{ id, item, dry, rig, daf, cont (%), hook, radius,
//   cap, status: 'planned'|'ready'|'set', set: 'YYYY-MM-DD hh:mm' | null, coa: certificate id | null }].
// setStatus(lift, status) -> { ok, lift } | { ok: false, reason }: 'ready' (and 'set') need the MWS certificate of approval.
// pileRegister(piles) -> per step C (done) / P (in progress) / L (later) counts, driven = drive step C, refusals. piles: [{ id, steps: { upend,
//   stab, drive, restrike, grip, grout }, target, penetration, blows, refusal }].
// hookup(rows) -> steps done of applicable per platform (0.1 %), open items = items not through every per-item step.
//   rows: [{ platform, items, fitup, weld, visual, ndt, paint, other: [done, applicable], target }].
// weightedWbs(platforms, template) -> per platform and project: earned weight and %. A platform weighs 0.25 = jacket 0.194 + topside 0.056;
//   jacket earns its done steps (piling per pile credited), topside its earned weight. platforms: [{ id, jacket: [step], piles, topside }].
// limitWindows(forecast, limit) -> the windows ['from', 'to'] where every forecast step is inside the operation's limits; goAt(windows, at).
// downtimeFlags(log) -> downtime h (classes WX, SBO, SBC, BD), weather h and %, critical / non-critical, weather agreed / not agreed.
// hlvKpis({ lifts, piles, hookup, wbs, log, day, campaign }) -> the KPI card of the DPR.
import { atMoment } from './fieldUtil.js';
import { classRollup, DOWNTIME_CLASSES, parseCode, rowMin } from './stdCore.js';

/** a / b rounded half up, both non-negative integers */
const rdiv = (a, b) => Math.floor((2 * a + b) / (2 * b));
const hund = (x) => Math.round(x * 100);

export function liftRegister(lifts, { flagAt = 90, from = null, to = null } = {}) {
  const rows = lifts.map(l => {
    const hook = rdiv((l.dry + l.rig) * hund(l.daf) * (100 + l.cont), 10000), util = rdiv(hook * 1000, l.cap) / 10;
    return { id: l.id, item: l.item, dry: l.dry, rig: l.rig, daf: l.daf, cont: l.cont, hookLoad: hook, hook: l.hook, radius: l.radius, cap: l.cap,
      util, flag: util > flagAt, status: l.status, set: l.set || null, coa: l.coa || null, blocked: l.status !== 'set' && !l.coa };
  });
  const f = atMoment(from), t = atMoment(to), day = rows.filter(r => r.status === 'set' && r.set && f != null && atMoment(r.set) >= f && atMoment(r.set) < t);
  return { rows, today: { lifts: day.length, dry: day.reduce((a, r) => a + r.dry, 0), hook: day.reduce((a, r) => a + r.hookLoad, 0) } };
}
export function setStatus(lift, status) {
  if ((status === 'ready' || status === 'set') && !lift.coa) return { ok: false, reason: 'MWS certificate of approval required' };
  return { ok: true, lift: { ...lift, status } };
}

export const PILE_STEPS = ['upend', 'stab', 'drive', 'restrike', 'grip', 'grout'];
export function pileRegister(piles) {
  const steps = Object.fromEntries(PILE_STEPS.map(s => [s, { C: 0, P: 0, L: 0 }]));
  for (const p of piles) for (const s of PILE_STEPS) steps[s][p.steps[s] || 'L']++;
  return { piles: piles.length, steps, driven: steps.drive.C, refusals: piles.filter(p => p.refusal).map(p => p.id) };
}

export function hookup(rows) {
  return rows.map(r => {
    const per = [r.fitup, r.weld, r.visual, r.ndt, r.paint], done = per.reduce((a, b) => a + b, 0) + r.other[0], appl = r.items * per.length + r.other[1];
    return { platform: r.platform, items: r.items, done, applicable: appl, pct: rdiv(done * 1000, appl) / 10, openItems: r.items - Math.min(...per), target: r.target };
  });
}

// jacket steps in 1/10,000 of the project (4 platforms = 1.0); piling = 8 piles x 0.011
export const HLV_TEMPLATE = { platform: 2500, topside: 560,
  jacket: { positioning: 90, presurvey: 70, seafastening: 70, launch: 90, upend: 70, pile: 110, piles: 8, levelling: 140, grouting: 380, other: 150 } };
export function weightedWbs(platforms, template = HLV_TEMPLATE) {
  const J = template.jacket;
  const rows = platforms.map(p => {
    const jacket = p.jacket.reduce((a, s) => a + (J[s] || 0), 0) + Math.min(p.piles || 0, J.piles) * J.pile, topside = Math.round((p.topside || 0) * 10000);
    return { id: p.id, jacket: jacket / 10000, topside: topside / 10000, pct: rdiv((jacket + topside) * 1000, template.platform) / 10, earned: jacket + topside };
  });
  const earned = rows.reduce((a, r) => a + r.earned, 0), whole = template.platform * rows.length;
  return { rows: rows.map(({ earned: e, ...r }) => r), jacket: rows.reduce((a, r) => a + Math.round(r.jacket * 10000), 0) / 10000,
    topside: rows.reduce((a, r) => a + Math.round(r.topside * 10000), 0) / 10000, pct: whole ? rdiv(earned * 1000, whole) / 10 : 0 };
}

/** forecast: [{ at: 'YYYY-MM-DD hh:mm', hs, wind, curr }] in time order; limit: { op, hs, wind, curr (optional) } */
export function limitWindows(forecast, limit) {
  const inside = (f) => f.hs <= limit.hs && f.wind <= limit.wind && (limit.curr == null || f.curr == null || f.curr <= limit.curr);
  const out = [];
  let open = null;
  forecast.forEach((f, i) => {
    if (inside(f)) { if (open == null) open = f.at; }
    else if (open != null) { out.push([open, f.at]); open = null; }
    if (open != null && i === forecast.length - 1) out.push([open, f.at]);
  });
  return out;
}
export function goAt(windows, at) {
  const t = atMoment(at);
  return windows.some(([a, b]) => t >= atMoment(a) && t < atMoment(b));
}

export function downtimeFlags(log) {
  const c = { total: 0, weather: 0, critical: 0, nonCritical: 0, agreed: 0, notAgreed: 0 };
  for (const r of log) {
    const p = parseCode(r.code);
    if (!p || !DOWNTIME_CLASSES.includes(p.cls)) continue;
    const m = rowMin(r);
    c.total += m; c[r.critical ? 'critical' : 'nonCritical'] += m;
    if (p.cls === 'WX') { c.weather += m; if (r.weather === 'agreed') c.agreed += m; else if (r.weather === 'not agreed') c.notAgreed += m; }
  }
  const h = (m) => Math.round(m / 60 * 100) / 100;
  return { total: h(c.total), weather: h(c.weather), weatherPct: c.total ? rdiv(c.weather * 1000, c.total) / 10 : 0,
    critical: h(c.critical), nonCritical: h(c.nonCritical), agreed: h(c.agreed), notAgreed: h(c.notAgreed) };
}

export function hlvKpis({ lifts, piles, hookupRows, platforms, log, day, campaign }) {
  const lr = liftRegister(lifts, day), pr = pileRegister(piles), next = lr.rows.filter(r => r.status !== 'set').sort((a, b) => b.util - a.util)[0] || null;
  return { lifts: lr.today.lifts, dry: lr.today.dry, driven: pr.driven, piles: pr.piles, campaignDriven: campaign.driven, campaignPiles: campaign.piles,
    hPerPile: Math.round(campaign.pileHours / campaign.driven * 10) / 10, hookupOpen: hookup(hookupRows).map(r => r.openItems),
    utilisation: Math.round(classRollup(log).hours.OP / 24 * 100), pct: weightedWbs(platforms).pct, next: next && { id: next.id, util: next.util } };
}
