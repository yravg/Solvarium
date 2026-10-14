import { getLocale, tr } from '../../i18n/index.js';

const fqn = (x) => (x == null ? '—' : Math.round(x).toLocaleString(getLocale()));
const fk = (x) => (Math.abs(x) >= 1000 ? Math.round(x / 1000).toLocaleString(getLocale()) + 'k' : fqn(x));

/** G-04: what only the ACWP pane draws: the data-date value with its dot, the budget line, the rows read, the archive warning, the "new" badge */
export const acwpExtra = (key, res, h, vmin, vmax, ppd) => {
  if (key !== 'acwp') return {};
  const yOf = (v) => h - 6 - ((v - vmin) / (vmax - vmin)) * (h - 12), r = res.read, bad = r ? r.bad : res.bad;
  return { badge: tr('ws.gt.new'), rows: r ? r.rows : null, warn: bad ? (r ? tr('ws.gt.acwp_bad', { n: r.good }) : tr('ws.gt.acwp_bad0')) : '',
    ddLabel: r && r.ac != null ? { x: r.dd * ppd, y: yOf(r.ac), text: tr('ws.gt.acwp_label', { n: fk(r.ac) }) } : null,
    budgetLine: res.budget != null ? { y: yOf(res.budget), text: tr('ws.gt.acwp_budget', { n: fk(res.budget) }) } : null };
};
