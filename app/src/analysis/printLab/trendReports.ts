import { milestoneTrend, sCurve, trendOverUpdates } from '../reports/controlKpis.ts';
import type { PrintContext, PrintReportData, PrintReportSection, PrintReportTemplate } from './context.ts';

const fmt = (n: unknown): number | 'N/A' => typeof n === 'number' && Number.isFinite(n) ? +n.toFixed(3) : 'N/A';
const section = (title: string, headers: string[], rows: unknown[][]): PrintReportSection => ({ title, headers, rows });

function template<T>(
  id: string,
  title: string,
  description: string,
  compute: (revisions: unknown[]) => { ok: boolean; n?: number; code?: string; value?: T },
  report: (value: T) => PrintReportData,
): PrintReportTemplate {
  return {
    id: 'trend-' + id,
    title,
    description,
    build(c: PrintContext): PrintReportData {
      const revisions = c.revisions || [];
      const r = revisions.length > 1 ? compute(revisions) : null;
      if (!r?.ok || !r.value) return { metrics: [['Usable versions', r?.n ?? revisions.length]], note: r?.code === 'no-milestones' ? 'No milestones in the latest version.' : 'Select a project cutoff with at least two usable updates. Scenario alternatives do not count as historical updates.', sections: [] };
      const data = report(r.value);
      data.note = (data.note || '') + ' Project history through the open cutoff, excluding scenario edits.';
      if (c.omitted) data.note += ` ${c.omitted} unavailable or excluded versions.`;
      return data;
    },
  };
}

const series = <T extends Record<string, unknown>, K extends keyof T>(name: string, rows: T[], key: K) => ({
  name,
  values: rows.map(a => a[key] as number | null | undefined),
});

export const trendTemplates: PrintReportTemplate[] = [
  template(
    'finish',
    'Finish drift and float erosion',
    'Compare finish movement, critical work and execution indices by update.',
    revs => trendOverUpdates(revs as Parameters<typeof trendOverUpdates>[0]) as { ok: boolean; n?: number; code?: string; value?: { rows: Array<{ dd: string; finish: string; movePrev: number | null; moveBase: number | null; critical: number; eroded: number; bei: number | null; spit: number | null }>; slipped: number; baseline: string } },
    ({ rows, slipped, baseline }) => {
      const latest = rows[rows.length - 1];
      return {
        metrics: [['Updates', rows.length], ['Slipping periods', slipped], ['Latest move (wd)', fmt(latest.movePrev)], ['Critical', latest.critical]],
        note: `Reference: ${baseline}. Positive movement means a later finish. BEI compares completed with planned work. SPI(t) measures time-based schedule performance.`,
        plot: { title: 'Finish movement from reference', kind: 'bar', unit: 'working days', labels: rows.map(r => r.dd), series: [series('Finish change', rows, 'moveBase')] },
        sections: [section('Period comparison', ['Cutoff', 'Forecast', 'Move (wd)', 'From reference (wd)', 'Critical', 'Losing float', 'BEI', 'SPI(t)'], rows.map(a => [a.dd, a.finish, ...[a.movePrev, a.moveBase, a.critical, a.eroded, a.bei, a.spit].map(fmt)]))],
      };
    },
  ),
  template(
    'mta',
    'Milestone trend analysis',
    'Trace gate slippage back to the update that introduced it.',
    revs => milestoneTrend(revs as Parameters<typeof milestoneTrend>[0]) as { ok: boolean; n?: number; code?: string; value?: { versions: Array<{ dd: string }>; rows: Array<{ id: string; name: string; dates: Array<string | null>; lastCd: number | null; moveCd: number | null }> } },
    ({ versions, rows }) => {
      const top = rows.filter(a => typeof a.moveCd === 'number' && Number.isFinite(a.moveCd)).sort((a, b) => Math.abs(b.moveCd!) - Math.abs(a.moveCd!)).slice(0, 3);
      const change = (date: string | null | undefined, base: string | null | undefined): number | null => date && base ? (Date.parse(date) - Date.parse(base)) / 86400000 : null;
      return {
        metrics: [['Versions', versions.length], ['Current milestones', rows.length], ['Slipped since last', rows.filter(a => (a.lastCd ?? 0) > 0).length]],
        note: 'Movement from the first observed date for each milestone, in calendar days. Missing observations are gaps. The chart shows up to three gates with the largest absolute movement.',
        plot: { title: 'Milestone forecast movement', unit: 'calendar days', kind: 'line', labels: versions.map(r => r.dd), series: top.map(r => ({ name: r.id, values: r.dates.map(d => change(d, r.dates.find(Boolean))) })) },
        sections: [section('Milestone register', ['ID', 'Milestone', 'First observed', 'Previous', 'Current', 'Last move (days)', 'Total move (days)'], rows.map(r => [r.id, r.name, r.dates.find(Boolean) || 'N/A', r.dates[r.dates.length - 2] || 'N/A', r.dates[r.dates.length - 1] || 'N/A', fmt(r.lastCd), fmt(r.moveCd)]))],
      };
    },
  ),
  template(
    'earned',
    'Planned and earned S-curve',
    'Measure earned progress at each actual update, without interpolated history.',
    revs => sCurve(revs as Parameters<typeof sCurve>[0]) as { ok: boolean; n?: number; code?: string; value?: { basis: string; points: Array<{ dd: string; label: string; planned: number; earned: number; plannedPct: number; earnedPct: number }>; baseline: string; months: Array<{ month: string; planned: number; pct: number }> } },
    ({ basis, points, baseline, months }) => {
      const latest = points[points.length - 1];
      return {
        metrics: [['Updates', points.length], ['Basis', basis === 'cost' ? 'Cost' : 'Activity count'], ['Planned (%)', fmt(latest.plannedPct)], ['Earned (%)', fmt(latest.earnedPct)]],
        note: `Reference: ${baseline}. Percentages use the earliest schedule total. Each point represents a recorded update; periods are equally spaced.`,
        plot: { title: 'Cumulative progress by cutoff', unit: '%', kind: 'line', labels: points.map(r => r.dd), series: [series('Planned', points, 'plannedPct'), series('Earned', points, 'earnedPct')] },
        sections: [section('Update evidence', ['Cutoff', 'Version', 'Planned', 'Earned', 'Plan (%)', 'Earned (%)'], points.map(a => [a.dd, a.label, ...[a.planned, a.earned, a.plannedPct, a.earnedPct].map(fmt)])), section('Reference curve', ['Month end', 'Cumulative plan', 'Plan (%)'], months.map(a => [a.month, fmt(a.planned), fmt(a.pct)]))],
      };
    },
  ),
];
