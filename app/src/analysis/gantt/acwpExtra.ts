import { getLocale, tr } from '../../i18n/index.js';

export interface AcwpReadResult {
  bad?: boolean;
  good?: number;
  rows?: number | null;
  dd: number;
  ac?: number | null;
}

export interface AcwpPanelSource {
  read?: AcwpReadResult | null;
  bad?: boolean;
  budget?: number | null;
}

export interface AcwpExtraResult {
  badge?: string;
  rows?: number | null;
  warn?: string;
  ddLabel?: { x: number; y: number; text: string } | null;
  budgetLine?: { y: number; text: string } | null;
}

const fqn = (x: number | null | undefined): string => (x == null ? '—' : Math.round(x).toLocaleString(getLocale() || undefined));
const fk = (x: number): string => (Math.abs(x) >= 1000 ? Math.round(x / 1000).toLocaleString(getLocale() || undefined) + 'k' : fqn(x));

/** G-04: what only the ACWP pane draws: the data-date value with its dot, the budget line, the rows read, the archive warning, the "new" badge */
export const acwpExtra = (key: string, res: AcwpPanelSource, h: number, vmin: number, vmax: number, ppd: number): AcwpExtraResult => {
  if (key !== 'acwp') return {};
  const yOf = (v: number): number => h - 6 - ((v - vmin) / (vmax - vmin)) * (h - 12);
  const r = res.read, bad = r ? r.bad : res.bad;
  return { badge: tr('ws.gt.new'), rows: r ? r.rows : null, warn: bad ? (r ? tr('ws.gt.acwp_bad', { n: r.good }) : tr('ws.gt.acwp_bad0')) : '',
    ddLabel: r && r.ac != null ? { x: r.dd * ppd, y: yOf(r.ac), text: tr('ws.gt.acwp_label', { n: fk(r.ac) }) } : null,
    budgetLine: res.budget != null ? { y: yOf(res.budget), text: tr('ws.gt.acwp_budget', { n: fk(res.budget) }) } : null };
};
