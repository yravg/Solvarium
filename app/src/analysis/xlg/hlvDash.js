// HLV book, Dashboard (canvas row 8, board 40, cards XLG-76, XLG-77). Pure; moments in minutes (fieldTime.js), hours decimal.
//   vesselTime     XLG-76 hours per charter class to the cut-off and in the last 24 h from the Logbook rows, utilisation = productive / total
//   hlvTiles       XLG-76 the KPI tiles, each with the sheet and rows behind it and readOnly (no tile can be typed)
//   wbsRows / weightedProgress XLG-77 platform weights, the jacket and topside templates, hook-up weight x tracker steps; weights sum to 1.000
// The change log and file-name checks (XLG-78, 79) are fieldIssue.js.
import { DAY, round } from './fieldTime.js';

export const TIME_CLASSES = ['Productive', 'Transit', 'Standby Operator', 'Standby Contractor', 'WOW', 'Equipment', 'Mob / Demob'];

/** rows [{ cls, start, end }] -> per class hours to the cut-off and in [cutoff - 24 h, cutoff) */
export function vesselTime({ rows, cutoff }) {
  const clip = (r, a, b) => Math.max(0, Math.min(r.end, b) - Math.max(r.start, a));
  const by = new Map(TIME_CLASSES.map(c => [c, { toDate: 0, last24: 0 }]));
  for (const r of rows) {
    if (!by.has(r.cls)) throw new Error(`hlvDash: unknown time class ${r.cls}`);
    const b = by.get(r.cls); b.toDate += clip(r, -Infinity, cutoff); b.last24 += clip(r, cutoff - DAY, cutoff);
  }
  const total = [...by.values()].reduce((s, b) => s + b.toDate, 0), t24 = [...by.values()].reduce((s, b) => s + b.last24, 0);
  return {
    rows: TIME_CLASSES.map(c => ({ cls: c, toDate: round(by.get(c).toDate / 60, 1), pct: total ? round(100 * by.get(c).toDate / total, 1) : 0, last24: round(by.get(c).last24 / 60, 1) })),
    total: round(total / 60, 1), last24: round(t24 / 60, 1), utilisation: total ? round(100 * by.get('Productive').toDate / total, 1) : 0,
  };
}

// Template step weights as fractions of a platform's weight (jacket 0.776 + topside 0.224 = 1)
export const JACKET_TEMPLATE = [['Launch', 0.036], ['Upend', 0.06], ['Set-down', 0.04], ['Pile stab', 0.06], ['Piling', 0.352], ['Grouting', 0.152], ['Pile cut', 0.036], ['Boatlanding', 0.02], ['Jacket survey', 0.02]];
export const TOPSIDE_TEMPLATE = [['Lift', 0.112], ['Hook-up', 0.08], ['Post-survey', 0.016], ['Weigh anchors', 0.016]];

/** platforms [{ id, weight, complete }] + current { id, weight, actual: { step: 0..1 }, plan: { step: 0..1 }, hookup: { done, total } } -> rows */
export function wbsRows({ platforms = [], current }) {
  const rows = platforms.map(p => ({ id: p.id + ' jacket + topside', weight: p.weight, progress: p.complete ? 1 : 0, plan: 1, source: 'tracker' }));
  if (current) for (const [part, tpl] of [['jacket', JACKET_TEMPLATE], ['topside', TOPSIDE_TEMPLATE]]) for (const [step, f] of tpl) {
    const hook = step === 'Hook-up' && current.hookup;
    rows.push({ id: `${current.id} ${part} · ${step}`, weight: current.weight * f, progress: hook ? (current.hookup.total ? current.hookup.done / current.hookup.total : 0) : (current.actual[step] || 0), plan: current.plan[step] || 0, source: hook ? 'Hook-up Tracker' : step === 'Lift' ? 'Lift Register' : step === 'Piling' ? 'Pile Log' : 'Gantt' });
  }
  return rows;
}

/** rows [{ id, weight, progress, plan }] -> earned and planned per row, overall %, SPI; weights must sum to 1.000 (3 decimals) */
export function weightedProgress(rows) {
  const sum = rows.reduce((s, r) => s + r.weight, 0);
  if (round(sum, 3) !== 1) throw new Error(`hlvDash: weights sum to ${round(sum, 3)}, not 1.000`);
  const earned = rows.reduce((s, r) => s + r.weight * r.progress, 0), planned = rows.reduce((s, r) => s + r.weight * r.plan, 0);
  return {
    rows: rows.map(r => ({ ...r, weight: round(r.weight, 3), earned: round(r.weight * r.progress, 3), planned: round(r.weight * r.plan, 3), pct: round(100 * r.progress) })),
    weights: round(sum, 3), overall: round(100 * earned, 1), plan: round(100 * planned, 1), spi: planned ? round(earned / planned, 3) : null,
  };
}

/** The tiles: every value comes from a core result, every tile names the sheet and rows behind it and is readOnly */
export function hlvTiles({ wbs, hookup, lifts, piles, time, finish, punch }) {
  const t = (id, value, sub, sheet, rows) => ({ id, value, sub, source: { sheet, rows }, readOnly: true });
  return [
    t('structures', `${piles.platformsDone} / ${piles.platforms}`, `piles ${piles.driven} / ${piles.total}`, 'Pile Log', 'all'),
    t('overall', `${wbs.overall} %`, `plan ${wbs.plan} % · SPI ${wbs.spi}`, 'Dashboard', 'weighted progress'),
    t('finish', `${finish.varDays >= 0 ? '+' : ''}${finish.varDays} d`, `forecast ${finish.forecast} · base ${finish.base}`, 'Aurora-Sch.', 'forecast finish'),
    t('hookup', `${hookup.pct} %`, `${hookup.done} / ${hookup.total} steps · ${hookup.late} past target`, 'Hook-up Tracker', hookup.platform),
    t('lifts', `${lifts.lifts} · ${lifts.dryT} t`, `${lifts.lifted} of ${lifts.total} lifts · ${lifts.hPerPile} h per pile`, 'Lift Register', 'DPR period'),
    t('punch', `${punch.open} open`, `A ${punch.a} · B ${punch.b}`, 'Punch List', 'open'),
    t('time', `${time.utilisation} %`, `${time.total} h to date`, 'Logbook', 'all'),
  ];
}
