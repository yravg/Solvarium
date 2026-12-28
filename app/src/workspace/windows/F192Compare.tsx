// F192 Optimize compare (O-08): two or more ticked solutions -> metrics table and CSV; exactly two -> the same metrics as deltas, the activities
// that move and both schedules on one Gantt overlay, with a CSV. Numbers: analysis/optimize/solutionSet.js (metricsTable, toCsv, compareTwo, movedActivities).
import React from 'react';
import { tr } from '../../i18n/index.js';
import { metricsTable, toCsv, compareTwo, movedActivities } from '../../analysis/optimize/solutionSet.js';
import { downloadFile } from '../../util/download.js';
import { money } from './F192Chart.jsx';

export interface OptSolutionRecord {
  key: string;
  n: number;
  calendarDays: number;
  cost: number;
  S: Record<string, number>;
  ms: Record<string, number>;
  [key: string]: unknown;
}

export interface OptProjectActivity {
  id: string;
  name?: string;
}

export interface F192CompareProps {
  recs: OptSolutionRecord[];
  project: { activities: OptProjectActivity[] };
  onClose: () => void;
}

interface MovedActivityRow {
  id: string;
  name: string;
  a: number;
  b: number;
  delta: number;
}

const LABELS = (): Record<string, string> => ({
  n: tr('ws.opt.col_n'),
  scenarioName: tr('ws.opt.col_scen'),
  calendarDays: tr('ws.opt.col_cal'),
  cost: tr('ws.opt.col_cost'),
  utilization: tr('ws.opt.col_util'),
  critical: tr('ws.opt.col_crit'),
});
const sg = (n: number, f: (v: number) => string = String): string => (n > 0 ? '+' : n < 0 ? '-' : '') + f(Math.abs(n));

function Overlay({ a, b, project }: { a: OptSolutionRecord; b: OptSolutionRecord; project: { activities: OptProjectActivity[] } }) {
  const acts = project.activities.filter((x) => a.S[x.id] != null && b.S[x.id] != null).slice(0, 30);
  const W = 560;
  const rowH = 16;
  const L = 8;
  const H = acts.length * rowH + 8;
  const span = Math.max(a.calendarDays, b.calendarDays, 1);
  const sx = (d: number) => L + (d / span) * (W - 2 * L);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={tr('ws.opt.overlay')} className="opt-svg" data-testid="f192-overlay">
      {acts.map((x, i) => (
        <g key={x.id} transform={`translate(0 ${4 + i * rowH})`}>
          <title>{x.name || x.id}</title>
          <rect x={sx(a.S[x.id])} y={0} width={Math.max(2, sx(a.ms[x.id]) - sx(a.S[x.id]))} height={6} className="opt-bar-a" />
          <rect x={sx(b.S[x.id])} y={7} width={Math.max(2, sx(b.ms[x.id]) - sx(b.S[x.id]))} height={6} className="opt-bar-b" />
        </g>
      ))}
    </svg>
  );
}

export default function Compare({ recs, project, onClose }: F192CompareProps) {
  const table = metricsTable(recs) as { cols: string[]; rows: Array<Array<string | number>> };
  const csv = () => downloadFile(tr('ws.opt.csv_name'), toCsv(table, LABELS()), 'text/csv', { stamp: false });
  const two = recs.length === 2 ? ([recs[0], recs[1]] as const) : null;
  const d = two ? (compareTwo(two[0], two[1]) as { calendarDays: number; cost: number }) : null;
  const names = Object.fromEntries(project.activities.map((x) => [x.id, x.name || x.id]));
  const moved = two ? (movedActivities(two[0].S, two[1].S, names) as MovedActivityRow[]) : [];
  const labels = LABELS();
  return (
    <section className="opt-cmp" aria-label={tr('ws.opt.compare_n', { n: recs.length })} data-testid="f192-compare">
      <header className="opt-pop-h">
        <b>{two ? tr('ws.opt.cmp_two', { a: two[0].n, b: two[1].n }) : tr('ws.opt.compare_n', { n: recs.length })}</b>
        <span className="opt-row">
          <button type="button" className="c4-btn" onClick={csv} data-testid="f192-csv">{tr('ws.opt.csv')}</button>
          <button type="button" className="c4-btn" onClick={onClose} data-testid="f192-compare-close">{tr('ws.opt.close')}</button>
        </span>
      </header>
      <div className="opt-scroll">
        <table className="c4-tbl" data-testid="f192-compare-table">
          <thead><tr>{table.cols.map((c) => <th key={c}>{labels[c]}</th>)}</tr></thead>
          <tbody>
            {table.rows.map((r, i) => (
              <tr key={recs[i].key}>
                {r.map((v, j) => {
                  const c = table.cols[j];
                  return (
                    <td key={c} className={typeof v === 'number' ? 'n' : ''}>
                      {c === 'cost' ? money(Number(v)) : c === 'utilization' || c === 'critical' ? Math.round(Number(v) * 100) + '%' : v}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {two && d ? (
        <>
          <p data-testid="f192-cmp-line">{tr('ws.opt.cmp_line', { da: two[0].calendarDays, ca: money(two[0].cost), db: two[1].calendarDays, cb: money(two[1].cost) })} · {sg(d.calendarDays)} / {sg(d.cost, money)}</p>
          <Overlay a={two[0]} b={two[1]} project={project} />
          <p className="opt-legend"><span className="opt-swatch a" /> {tr('ws.opt.sol_n', { n: two[0].n })} <span className="opt-swatch b" /> {tr('ws.opt.sol_n', { n: two[1].n })}</p>
          <h4>{tr('ws.opt.moved')}</h4>
          {moved.length ? (
            <ul className="opt-moved" data-testid="f192-moved">
              {moved.slice(0, 12).map((m) => <li key={m.id}>{m.name}: {m.a} → {m.b} ({sg(m.delta)})</li>)}
            </ul>
          ) : <p className="opt-muted">{tr('ws.opt.moved_none')}</p>}
        </>
      ) : null}
    </section>
  );
}
