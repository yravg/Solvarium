// F52 Dashboard indicator tiles: finish date, cost, SPI, CPI, success probability and buffer consumption, each coloured by a signal
// (workspace/logic/signals.js). Every number is computed from the schedule the app has; a tile whose input does not exist says why
// ("cost not set up", "no actual cost entered", "run a Monte Carlo") instead of drawing a made-up value.
//
//   indicatorTiles({ project, cpm, risk, fmtDate, signals, finishText })   finishText = the finish the header shows (else fmtDate of the CPM finish) -> [{ key, label, value, sub, num, signal, hit, title, state, note }]
//     state 'ok' | 'unavailable'; hit = { code, color, glyph } of the signal for `num`; title = the tooltip (what it is, the thresholds, the value)
//   earnedFraction(a) / plannedFraction(...)   the pieces of SPI, exported for the tests
import * as E from '../../engine/engine.js';
import { probBy } from '../../analysis/risk/sensitivity.js';
import { activityBac, progressPct } from '../../analysis/gantt/progress.js';
import { signalFor, describeSignal, markerOf, signalsOf } from './signals.js';
import { projectBac, moneyShort } from '../../util/projFmt.js';
import { tr } from '../../i18n/index.js';

const money = moneyShort; // B4: the one money look (util/projFmt.js)
const COLOR_NAMES = { '#D9482B': 'red', '#E0A02D': 'amber', '#2F6B4F': 'green', '#3E7CB1': 'blue', '#D9A400': 'yellow' };
const colorName = (c) => COLOR_NAMES[String(c).toUpperCase()] || c;

/** The share of an activity's budget earned: physical % when the file carries one, else from its status (complete 100 %, active 1 - remaining / duration). */
export function earnedFraction(a) {
  const pct = progressPct(a, 'phys', { bac: 1 });
  if (pct != null) return pct / 100;
  if (a.status === 'Complete') return 1;
  if (a.status === 'Active' && a.dur > 0) return Math.max(0, Math.min(1, 1 - (a.remain == null ? a.dur : a.remain) / a.dur));
  return 0;
}
/** Planned share at day t: linear over the CPM span of the activity. */
export function plannedFraction(S, F, t) { return t <= S ? 0 : t >= F || F <= S ? 1 : (t - S) / (F - S); }

const deadlineDay = (project) => {
  if (project.deadlineWd == null) return null;
  const cal = project.calendars && project.calendars[project.defaultCal];
  if (!cal || !cal.workList.length) return null;
  return cal.workList[Math.min(project.deadlineWd - 1, cal.workList.length - 1)]; // last working day of the deadline; probBy counts finishes <= day + 1
};

export function indicatorTiles({ project, cpm, risk, fmtDate = (t) => 'day ' + t, signals, finishText = null }) {
  const sigs = signals || signalsOf(project && project.ext);
  const unit = project.defaultCal === 'wd5' ? 'wd' : 'd';
  const span = unit === 'wd' ? cpm.makespanWd : cpm.makespan;
  const f52 = (project.ext && project.ext.F52) || {};
  const rates = Object.fromEntries((project.resources || []).map(r => [r.id, +r.rate || 0]));
  const tile = (key, label, signalCode, num, value, sub, extra = {}) => {
    const sig = sigs[signalCode], hit = sig && num != null ? markerOf(sig, num) : null;
    const thresholds = sig ? describeSignal(sig, colorName) : '';
    return { key, label, value, sub, num, signal: signalCode, hit, state: 'ok', note: '',
      title: (extra.what || label) + (sig ? '\n' + signalCode + ': ' + thresholds : '') + (num != null ? '\n= ' + (extra.numText || String(Math.round(num * 1000) / 1000)) : ''), ...extra.tile };
  };
  const off = (key, label, signalCode, note) => ({ key, label, value: '—', sub: note, num: null, signal: signalCode, hit: null, state: 'unavailable', note, title: label + '\n' + note });

  const out = [];
  // finish date and the margin to the deadline
  const margin = project.deadlineWd == null ? null : project.deadlineWd - cpm.makespanWd;
  out.push(tile('finish', 'Finish date', 'SIG_FIN', margin, finishText || fmtDate(E.finishDayOf(cpm.makespan)), margin == null ? 'no deadline set' : (margin >= 0 ? margin + ' ' + unit + ' margin to the deadline' : -margin + ' ' + unit + ' past the deadline'), { what: 'Finish date and its margin to the deadline', numText: margin == null ? '' : margin + ' ' + unit }));

  // cost (AUD2-B5): the budget at completion the header and the grid total (util/projFmt.js projectBac); the engine's schedule cost (time + idle + LDs)
  // is the sub line; a budget (ext.F52.budget) makes BAC / budget a ratio the signal can colour
  const costs = E.computeCosts(project, cpm), bac = projectBac(project);
  const priced = (project.dayCost > 0) || Object.values(rates).some(r => r > 0) || (project.activities || []).some(a => a.cost > 0);
  if (!priced || !(bac > 0)) out.push(off('cost', tr('fmt.bac'), 'SIG_COST', 'cost not set up'));
  else {
    const budget = +f52.budget > 0 ? +f52.budget : null, ratio = budget ? bac / budget : null;
    out.push(tile('cost', tr('fmt.bac'), 'SIG_COST', ratio, money(bac, project.currency), 'schedule cost ' + money(costs.total, project.currency) + ' = time-related overhead ' + money(costs.timeCost, project.currency) + ' · idle ' + money(costs.idleCost, project.currency) + (costs.penalty ? ' · LDs ' + money(costs.penalty, project.currency) : ''), { what: tr('fmt.bac') + (budget ? ' against the budget of ' + money(budget, project.currency) : ' (set a budget to colour it)'), numText: ratio == null ? '' : Math.round(ratio * 1000) / 10 + ' % of budget' }));
  }

  // SPI / CPI from earned value at the data date
  const acts = project.activities.filter(a => cpm.S[a.id] !== undefined);
  const bacOf = (a) => activityBac(a, rates), dd = project.dataDate | 0;
  const withBac = acts.filter(a => bacOf(a) > 0);
  if (!withBac.length) {
    out.push(off('spi', 'SPI', 'SIG_SPI', 'cost not set up'));
    out.push(off('cpi', 'CPI', 'SIG_CPI', 'cost not set up'));
  } else {
    // planned value: the schedule as planned (progress stripped), spread linearly over each activity's planned span
    const planned = dd > 0 ? E.solveCPM({ ...project, dataDate: 0, activities: project.activities.map(({ status, actStart, actFinish, remain, ...a }) => a) }) : null;
    const pv = planned && planned.ok ? withBac.reduce((t, a) => t + (planned.S[a.id] === undefined ? 0 : bacOf(a) * plannedFraction(planned.S[a.id], planned.F[a.id], dd)), 0) : 0;
    const ev = withBac.reduce((t, a) => t + bacOf(a) * earnedFraction(a), 0);
    if (dd > 0 && pv > 0) out.push(tile('spi', 'SPI', 'SIG_SPI', ev / pv, (ev / pv).toFixed(2), 'EV / PV at the data date', { what: 'Schedule performance index: earned value over planned value at the data date' }));
    else out.push(off('spi', 'SPI', 'SIG_SPI', 'no progress yet: the data date is the project start'));
    const ac = withBac.reduce((t, a) => t + (+a.actCost || 0), 0);
    if (ac > 0 && ev > 0) out.push(tile('cpi', 'CPI', 'SIG_CPI', ev / ac, (ev / ac).toFixed(2), 'EV / AC', { what: 'Cost performance index: earned value over actual cost' }));
    else out.push(off('cpi', 'CPI', 'SIG_CPI', 'no actual cost entered'));
  }

  // success probability: the share of Monte Carlo finishes within the deadline
  const dl = deadlineDay(project);
  if (dl == null) out.push(off('sp', 'Success probability', 'SIG_SP', 'no deadline set'));
  else if (!risk || !risk.result || !risk.result.finish) out.push(off('sp', 'Success probability', 'SIG_SP', 'run a Monte Carlo (Risk tab)'));
  else { const p = probBy(risk.result, 0, dl); out.push(tile('sp', 'Success probability', 'SIG_SP', p, Math.round(p * 100) + '%', 'P(finish within the deadline)', { what: 'Probability that the project finishes within the deadline (Monte Carlo)', numText: Math.round(p * 1000) / 10 + ' %' })); }

  // buffer consumption: finish slip over the baseline, as a share of the buffer (ext.F52.buffer = { sizeWd, baseWd })
  const buf = f52.buffer;
  if (!buf || !(+buf.sizeWd > 0) || buf.baseWd == null) out.push(off('buffer', 'Buffer used', 'SIG_BUF', 'no buffer defined'));
  else {
    const used = Math.max(0, cpm.makespanWd - buf.baseWd) / buf.sizeWd;
    out.push(tile('buffer', 'Buffer used', 'SIG_BUF', used, Math.round(used * 100) + '%', Math.max(0, cpm.makespanWd - buf.baseWd) + ' of ' + buf.sizeWd + ' wd consumed', { what: 'Buffer consumption: how much of the buffer the finish slip has used' }));
  }
  return out;
}

export { signalFor };
