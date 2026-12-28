import type { ReactElement } from 'react';
import { RiskStyle, RunBar, RunStamp, riskState, currentResult, pctS, fmtFinish } from './common.tsx';
import { PathsPanel, pathThresholds } from './Results.tsx';
import { nearCritical, mergeBias, heuristic, wdAt, ciColor, CI_GRADIENT, NEAR_CRITICAL_TOP } from '../../../analysis/risk/sensitivity.js';
import { tr } from '../../../i18n/index.js';

interface RiskActivity {
  id: string;
  name: string;
  status?: string;
  kind?: string;
}

interface PathThresholds {
  nc: number;
  hidden: number;
  gap: number;
  q: string;
}

interface HeuristicRow {
  wbs: string;
  minTF: number;
  share: number;
  score: number;
}

interface NearCriticalRow {
  id: string;
  name?: string;
  tf: number;
  ci: number;
}

interface MergeBiasRow {
  id: string;
  name?: string;
  det: number;
  p80: number;
  gap: number;
}

interface RiskPathsResult {
  det: { ES: Record<string, number>; EF: Record<string, number> };
  crit: Record<string, number>;
  projSdWd: number;
  paths: unknown[];
  rc?: boolean;
  finish: number[][];
  iterations: number;
}

interface RiskPathsCtx {
  project?: { activities: RiskActivity[] } | null;
  cpm?: Record<string, unknown> | null;
  isDemo?: boolean;
  startDate: string;
  setAn: (area: string, patch: Record<string, unknown>) => void;
  [key: string]: unknown;
}

// Risk · probabilistic critical paths (F28): criticality Gantt, near-critical list, merge bias,
// optional resource-constrained run. Before a run only the WBS "criticality heuristic" is shown.

function Gantt({ ctx, res }: { ctx: RiskPathsCtx; res: RiskPathsResult | null }): ReactElement | null {
  const P = ctx.project;
  if (!P || !res) return null;
  const acts = P.activities.filter(a => a.status !== 'Complete' && a.kind !== 'LOE' && res.det.ES[a.id] != null)
    .sort((a, b) => res.det.ES[a.id] - res.det.ES[b.id] || a.id.localeCompare(b.id));
  const lo = Math.min(...acts.map(a => res.det.ES[a.id])), hi = Math.max(...acts.map(a => res.det.EF[a.id])) + 1;
  const W = 1340, X = (t: number): number => 150 + (t - lo) / Math.max(1, hi - lo) * (W - 200), rh = 14;
  return (
    <div className="panel" style={{ display: 'flex', flexDirection: 'column', minHeight: 0, overflow: 'hidden' }} data-testid="risk-ci-gantt">
      <div className="hd"><span className="lbl">{tr('risk.criticality_gantt')}</span><span className="cap">{tr('risk.deterministic_bars_coloured_by')}</span><div style={{ flexGrow: 1 }} />
        <span className="mono" data-testid="risk-ci-legend" style={{ fontSize: 11, display: 'inline-flex', alignItems: 'center', gap: 4 }}>0%<i style={{ width: 70, height: 8, borderRadius: 2, background: CI_GRADIENT, display: 'inline-block' }} />100%</span></div>
      <div style={{ overflow: 'auto', padding: '4px 10px 8px 10px' }}>
        <svg viewBox={`0 0 ${W} ${acts.length * rh + 6}`} width="100%" style={{ display: 'block', fontFamily: 'var(--font-mono)' }}>
          {acts.map((a, i) => {
            const ci = res.crit[a.id] || 0, y = 3 + i * rh, ms = res.det.EF[a.id] === res.det.ES[a.id];
            return <g key={a.id}><title>{`${a.id} ${a.name} · CI ${pctS(ci)}`}</title>
              <text x="0" y={y + 9} fontSize="8.5" fill="var(--text-2)">{(a.id + ' ' + a.name).slice(0, 28)}</text>
              {ms ? <rect x={X(res.det.ES[a.id]) - 4} y={y + 2} width="7" height="7" transform={`rotate(45 ${X(res.det.ES[a.id])} ${y + 5.5})`} fill={ciColor(ci)} />
                : <rect x={X(res.det.ES[a.id])} y={y + 2} width={Math.max(2, X(res.det.EF[a.id]) - X(res.det.ES[a.id]))} height="9" rx="1.5" fill={ciColor(ci)} />}
              <text x={W - 2} y={y + 9} fontSize="8" fill="var(--dim)" textAnchor="end">{pctS(ci)}</text></g>;
          })}
        </svg>
      </div>
    </div>
  );
}

// Threshold and filter controls for the near-critical, driving-path and merge-bias tables.
function Thresholds({ ctx, thr }: { ctx: RiskPathsCtx; thr: PathThresholds }): ReactElement {
  const set = (patch: Partial<PathThresholds>): void => ctx.setAn('risk', { thr: { ...thr, ...patch } });
  const num = (k: 'nc' | 'hidden' | 'gap', label: string, unit: string, max: number): ReactElement => <label className="mono" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>{label}
    <input className="cell mono" style={{ width: 40 }} type="number" min="0" max={max} aria-label={label} value={thr[k]} onChange={e => set({ [k]: Math.min(max, Math.max(0, +e.target.value || 0)) })} />{unit}</label>;
  return (
    <div className="panel" style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', padding: '8px 14px', fontSize: 11 }} data-testid="risk-thresholds">
      <span className="lbl">{tr('risk.thresholds_and_filter')}</span>
      {num('nc', tr('risk.near_critical_from'), '%', 100)}{num('hidden', tr('risk.hidden_critical_from'), '%', 100)}{num('gap', tr('risk.merge_gap_from'), 'wd', 999)}
      <input className="cell" style={{ width: 120 }} aria-label={tr('risk.filter_by_id_or_name')} placeholder={tr('risk.filter_by_id_or_name')} value={thr.q} onChange={e => set({ q: e.target.value })} />
    </div>
  );
}

function Side({ ctx, res }: { ctx: RiskPathsCtx; st: Record<string, unknown>; res: RiskPathsResult | null }): ReactElement {
  if (!res) {
    const h = heuristic(ctx.project, ctx.cpm) as HeuristicRow[];
    return (
      <div className="panel" style={{ display: 'flex', flexDirection: 'column', minHeight: 0, overflow: 'hidden' }} data-testid="risk-heuristic">
        <div className="hd"><span className="lbl">{tr('risk.criticality_heuristic')}</span><span className="cap">{tr('risk.per_wbs_chain_before_a_run')}</span><div style={{ flexGrow: 1 }} /><span className="tag warn sm">{tr('risk.heuristic_not_an_index')}</span></div>
        {h.length ? h.map(g => <div key={g.wbs} className="tr" style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 120px 110px', height: 24, padding: '0 14px' }}>
          <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{g.wbs}</span><span className="mono" title={tr('risk.rr_heuristic_share', { pct: Math.round(g.share * 100) })}>min TF {g.minTF} · {Math.round(g.share * 100)}%</span>
          <div className="trk"><i style={{ width: g.score * 100 + '%', background: 'var(--dim)' }} /></div></div>)
          : <div className="cap" style={{ padding: 14 }}>{ctx.isDemo ? tr('risk.demo_view_run_the_simulation_to_replace') : tr('risk.open_a_schedule_to_see_the_heuristic')}</div>}
        <div className="cap" style={{ padding: '8px 14px' }}>{tr('risk.score_1_smallest_float_in_the_chain')}</div>
      </div>
    );
  }
  const thr = pathThresholds(ctx) as PathThresholds;
  const q = thr.q.trim().toLowerCase();
  const hit = (m: { id: string; name?: string }): boolean => !q || (m.id + ' ' + (m.name || '')).toLowerCase().includes(q);
  const nc = (nearCritical(res, Infinity, thr.nc / 100) as NearCriticalRow[]).filter(hit).slice(0, NEAR_CRITICAL_TOP);
  const mb = (mergeBias(res, Infinity, thr.gap) as MergeBiasRow[]).filter(hit).slice(0, 6);
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10, minHeight: 0 }}>
      <Thresholds ctx={ctx} thr={thr} />
      <div className="panel" style={{ overflow: 'auto', maxHeight: 520 }} data-testid="risk-near-critical">
        <div className="hd"><span className="lbl">{tr('risk.near_critical_activities')}</span><span className="cap">{tr('risk.index_from_with_positive_float', { v0: thr.nc })}</span></div>
        {nc.length ? nc.map(a => <div key={a.id} className="tr" style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 60px 110px', height: 22, padding: '0 14px' }}>
          <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{a.id} {a.name}</span><span className="mono">TF +{a.tf}</span>
          <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}><div className="trk" style={{ flexGrow: 1 }}><i style={{ width: a.ci * 100 + '%', background: ciColor(a.ci) }} /></div><b className="mono" style={{ fontSize: 11 }}>{pctS(a.ci)}</b></div></div>)
          : <div className="cap" style={{ padding: '8px 14px' }}>{tr('risk.none_every_activity_with_float_stayed')}</div>}
      </div>
      <div className="panel" style={{ overflow: 'hidden' }} data-testid="risk-merge-bias">
        <div className="hd"><span className="lbl">{tr('risk.merge_bias')}</span><span className="cap">{tr('risk.p80_start_later_than_the_deterministic')}</span></div>
        {mb.length ? mb.map(m => <div key={m.id} className="tr" style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 90px 90px 60px', height: 22, padding: '0 14px' }}>
          <span>{m.id} {m.name}</span><span className="mono">{tr('risk.det_2', { v0: fmtFinish(ctx.startDate, m.det + 1, 'd') })}</span><span className="mono">P80 {fmtFinish(ctx.startDate, m.p80 + 1, 'd')}</span><b className="mono" style={{ color: 'var(--bad-ink)' }}>+{m.gap} wd</b></div>)
          : <div className="cap" style={{ padding: '8px 14px' }}>{tr('risk.no_merge_point_starts_later_at_p80_than')}</div>}
      </div>
      <div className="cap" style={{ padding: '0 4px' }}>{tr('risk.project_wd_distinct_driving_paths', { v0: res.projSdWd.toFixed(1), length: res.paths.length, v2: res.rc ? tr('risk.resource_constrained_airl_placement') : tr('risk.cpm_resources_unconstrained'), v3: wdAt(res, res.finish[0].slice().sort((a, b) => a - b)[Math.ceil(0.8 * res.iterations) - 1]) })}</div>
    </div>
  );
}

export default function Paths({ ctx }: { ctx: RiskPathsCtx }): ReactElement {
  const st = riskState(ctx);
  const res = currentResult(ctx, st) as RiskPathsResult | null;
  const rcToggle = <label className="mono" style={{ fontSize: 11, color: 'var(--text-2)', display: 'inline-flex', alignItems: 'center', gap: 5 }} title={tr('risk.each_iteration_places_work_with_airl')}>
    <input type="checkbox" checked={st.rc} onChange={e => ctx.setAn('risk', { rc: e.target.checked })} />{tr('risk.resource_constrained')}</label>;
  return (
    <div className="rk rk-page" data-testid="risk-paths-screen">
      <RiskStyle />
      <RunBar ctx={ctx} note={st.rc ? tr('risk.airl_placement_per_iteration_whole') : tr('risk.cpm_on_native_calendars_whole_working')}>{rcToggle}<RunStamp ctx={ctx} res={res} /></RunBar>
      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 420px', gridTemplateRows: 'auto minmax(0, 1fr)', gap: 10, padding: '0 0 12px', flexGrow: 1 }}>
        {res || ctx.isDemo ? <PathsPanel ctx={ctx} res={res} top={8} /> : <div className="panel" style={{ padding: 14 }} data-testid="risk-paths"><span className="lbl">{tr('risk.driving_paths')}</span><div className="cap" style={{ marginTop: 6 }}>{tr('risk.no_run_yet_the_criticality_heuristic_on')}</div></div>}
        <Side ctx={ctx} st={st} res={res} />
        {res ? <div style={{ gridColumn: '1 / 3' }}><Gantt ctx={ctx} res={res} /></div> : null}
      </div>
    </div>
  );
}
Paths.caption = () => null;
Paths.tags = () => null;
