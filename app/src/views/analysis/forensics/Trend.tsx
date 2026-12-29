import React, { useMemo, useState } from 'react';
import type { ReactElement } from 'react';
import './forensics.css';
import { usePrepped, projectKey } from './useRevisions.js';
import { fxCaption, showInGantt } from './Compare.tsx';
import { trendSeries, trendMd, FLOAT_BANDS, sCurveLegend, usdM, SPIT_TREND, SPIT_PMR } from '../../../analysis/forensics/trend.ts';
import { MIP_WINDOW } from '../../../analysis/forensics/windows.ts';
import { loadRegister, contractSelector } from '../../../analysis/forensics/eot.ts';
import { finishActivity, dm, dmy, sgn } from '../../../analysis/forensics/rev.ts';
import { TREND } from '../../../analysis/forensics/demo.ts';
import { download } from '../../../analysis/forensics/xlsx.ts';
import { tr } from '../../../i18n/index.js';
import NeedVersions from './NeedVersions.tsx';
import { KpiBand, KpiTile } from '../../../design/ui';
import { keyActivate } from '../../../util/keyActivate.js';

// F17 · trend and forecasting across revisions. No artboard of its own: built from the Windows/Compare panel language.
const INK = 'var(--text)', MUT = 'var(--muted)', UP = 'var(--bad)', GRID = 'var(--line)', AMB = 'var(--warn-ink)';
const f2 = (v: number | null | undefined): string => (v == null ? '—' : v.toFixed(2));
const pct = (v: number | null | undefined): string => (v == null ? '—' : Math.round(v * 100) + '%');

interface ChartSeriesItem {
  name: string;
  v: (p: Record<string, any>) => number | null | undefined;
  c: string;
  dash?: string;
}

interface ChartProps {
  title: string;
  cap: string;
  series: ChartSeriesItem[];
  pts: Array<Record<string, any>>;
  sel: number;
  pick: (i: number) => void;
  refY?: number | null;
  bars?: boolean;
  fmt: (v: number) => string;
  testid: string;
  help?: string;
}

// one small chart over the revisions: lines (or bars) with a dashed reference and a data-date cursor
// explanation popover: native <details>, opens on click, closes on a second click
const Help = ({ text }: { text: string }): ReactElement => <details className="fx-help"><summary title={tr('forensics.help_what_is_this')}>?</summary><div className="fx-help-pop">{text}</div></details>;

function Chart({ title, cap, series, pts, sel, pick, refY, bars, fmt, testid, help }: ChartProps): ReactElement {
  const W = 440, H = 120, L = 34, R = 8, T = 10, B = 18, n = pts.length;
  const all = series.flatMap(s => pts.map(s.v)).concat(refY == null ? [] : [refY]).filter((v): v is number => v != null);
  let lo = Math.min(...all, bars ? 0 : Infinity), hi = Math.max(...all);
  if (!all.length) { lo = 0; hi = 1; }
  if (hi === lo) { hi += 1; lo -= bars ? 0 : 1; }
  const pad = (hi - lo) * 0.08; if (!bars) lo -= pad; hi += pad;
  const x = (i: number): number => L + (n <= 1 ? (W - L - R) / 2 : (i * (W - L - R)) / (n - 1));
  const y = (v: number): number => T + (H - T - B) * (1 - (v - lo) / (hi - lo));
  const bw = Math.max(4, Math.min(22, (W - L - R) / Math.max(1, n) - 6));
  return (
    <div className="panel fx-cell" data-testid={testid}>
      <div className="ph"><span className="lbl">{title}</span>{help ? <Help text={help} /> : null}<span className="cap">{cap}</span></div>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" style={{ display: 'block', fontFamily: 'var(--font-sans)', fontSize: 10 }}>
        {[lo, (lo + hi) / 2, hi].map((v, k) => <g key={k}><line x1={L} x2={W - R} y1={y(v)} y2={y(v)} stroke={GRID} /><text x={L - 4} y={y(v) + 3} textAnchor="end" fill={MUT}>{fmt(v)}</text></g>)}
        {refY != null && <line x1={L} x2={W - R} y1={y(refY)} y2={y(refY)} stroke={INK} strokeDasharray="4 3" strokeWidth="1" />}
        {n ? <line x1={x(sel)} x2={x(sel)} y1={T - 4} y2={H - B} stroke={UP} strokeWidth="1" /> : null}
        {pts.map((p, i) => <text key={i} x={x(i)} y={H - 5} textAnchor="middle" fill={i === sel ? INK : MUT} fontWeight={i === sel ? 600 : 400}>{p.label.replace(/^rev\s*/, 'r')}</text>)}
        {series.map((s, si) => {
          const xs = pts.map((p, i): [number, number | null | undefined] => [i, s.v(p)]).filter((pair): pair is [number, number] => pair[1] != null);
          if (bars) return xs.map(([i, v]) => <rect key={si + '-' + i} x={x(i) - bw / 2} width={bw} y={Math.min(y(v), y(0))} height={Math.max(1, Math.abs(y(0) - y(v)))} fill={i === sel ? UP : s.c} onClick={() => pick(i)} style={{ cursor: 'pointer' }}><title>{pts[i].label + ' · ' + dm(pts[i].dd) + ' · ' + fmt(v)}</title></rect>);
          return <g key={si}>
            <polyline points={xs.map(([i, v]) => x(i) + ',' + y(v)).join(' ')} fill="none" stroke={s.c} strokeWidth="1.8" strokeDasharray={s.dash} />
            {xs.map(([i, v]) => <circle key={i} cx={x(i)} cy={y(v)} r={i === sel ? 4 : 3} fill={i === sel ? UP : 'var(--surface)'} stroke={s.c} strokeWidth="1.5" onClick={() => pick(i)} style={{ cursor: 'pointer' }}><title>{pts[i].label + ' · ' + dm(pts[i].dd) + ' · ' + s.name + ' ' + fmt(v)}</title></circle>)}
          </g>;
        })}
      </svg>
      {series.length > 1 && <div className="foot">{series.map(s => <span key={s.name} style={{ color: s.c }}>{s.dash ? '╌' : '—'} {s.name}</span>)}</div>}
    </div>
  );
}

// S-curve over time: baseline planned curve, actual count at each data date, cursor at the selected data date
function SCurve({ t, sel, pick }: { t: Record<string, any>; sel: number; pick: (i: number) => void }): ReactElement {
  const [mode, setMode] = useState<'count' | 'cost'>('count'), cost = mode === 'cost' && t.hasCost; // T-35-03 · Count / Cost toggle
  const W = 440, H = 120, L = 34, R = 8, T = 10, B = 18, pts: Array<Record<string, any>> = t.points, top: number = cost ? t.totalCost : t.total;
  const cv = (c: { c: number; n: number }): number => (cost ? c.c : c.n), av = (p: Record<string, any>): number => (cost ? p.actualCost : p.actual), money = (v: number): string => (v / 1e6).toFixed(2); // US-ES01 · cost axis and tooltips in millions of the project currency (USD m)
  const lg = sCurveLegend(t as any);
  const tMax = Math.max(1, ...t.curve.map((c: { t: number }) => c.t), ...pts.map(p => p.at));
  const x = (d: number): number => L + (d * (W - L - R)) / tMax, y = (v: number): number => T + (H - T - B) * (1 - v / Math.max(1, top));
  const step: Array<[number, number]> = [[0, 0]]; t.curve.forEach((c: { t: number; c: number; n: number }) => { step.push([c.t, step[step.length - 1][1]], [c.t, cv(c)]); });
  const s = pts[sel], fmt = cost ? money : String;
  return (
    <div className="panel fx-cell" data-testid="fx-trend-scurve">
      <div className="ph"><span className="lbl">{tr('forensics.s_curve')}</span>
        <span className="seg" data-testid="fx-trend-scurve-mode" title={t.hasCost ? undefined : tr('forensics.no_cost_loading')}>
          <button type="button" className={'pill' + (!cost ? ' on' : '')} aria-pressed={!cost} onClick={() => setMode('count')}>{tr('forensics.scurve_count')}</button>
          <button type="button" className={'pill' + (cost ? ' on' : '')} style={t.hasCost ? undefined : { opacity: 0.45, cursor: 'not-allowed' }} aria-pressed={cost} disabled={!t.hasCost} onClick={() => setMode('cost')}>{tr('forensics.scurve_cost')}</button>
        </span>
        <span className="cap">{cost ? tr('forensics.earned_cost_baseline', { baseline: t.baseline }) : tr('forensics.completed_activities_baseline', { baseline: t.baseline })}</span></div>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" style={{ display: 'block', fontFamily: 'var(--font-sans)', fontSize: 10 }}>
        {[0, top / 2, top].map((v, k) => <g key={k}><line x1={L} x2={W - R} y1={y(v)} y2={y(v)} stroke={GRID} /><text x={L - 4} y={y(v) + 3} textAnchor="end" fill={MUT}>{fmt(cost ? v : Math.round(v))}</text></g>)}
        <polyline points={step.map(([a, b]) => x(a) + ',' + y(b)).join(' ')} fill="none" stroke={INK} strokeWidth="1.4" strokeDasharray="4 3" />
        <polyline points={pts.map(p => x(p.at) + ',' + y(av(p))).join(' ')} fill="none" stroke={AMB} strokeWidth="1.8" />
        {s && <line x1={x(s.at)} x2={x(s.at)} y1={T - 4} y2={H - B} stroke={UP} />}
        {pts.map((p, i) => <circle key={i} cx={x(p.at)} cy={y(av(p))} r={i === sel ? 4 : 3} fill={i === sel ? UP : 'var(--surface)'} stroke={AMB} strokeWidth="1.5" onClick={() => pick(i)} style={{ cursor: 'pointer' }}><title>{cost ? tr('forensics.dd_of_planned_cost', { label: p.label, v1: dm(p.dd), actual: usdM(p.actualCost, t.currency), planned: usdM(p.plannedCost, t.currency) }) : tr('forensics.dd_of_planned', { label: p.label, v1: dm(p.dd), actual: p.actual, planned: p.planned })}</title></circle>)}
        <text x={L} y={H - 5} fill={MUT}>{dm(t.blStart)}</text><text x={W - R} y={H - 5} textAnchor="end" fill={MUT}>{dm(t.blFin)}</text>
      </svg>
      <div className="foot" data-testid="fx-trend-scurve-legend">{cost
        ? <><span>╌ {lg.items[0].label}</span><span style={{ color: AMB }}>— {lg.items[1].label}</span><span>{tr('forensics.scurve_total', { v: lg.total })}</span></>
        : <><span>{tr('forensics.baseline_planned')}</span><span style={{ color: AMB }}>{tr('forensics.actual_2')}</span></>}</div>
    </div>
  );
}

// T-35-05 · open activities by total-float band per revision (stacked bar), and the float losers of the selected revision
const BAND_C = ['var(--bad)', 'var(--warn)', 'color-mix(in srgb, var(--warn) 50%, var(--surface))', 'var(--line-2)', 'color-mix(in srgb, var(--ok) 45%, var(--surface))', 'var(--ok-ink)'];
function FloatBands({ P, sel, pick }: { P: Array<Record<string, any>>; sel: number; pick: (i: number) => void }): ReactElement {
  return (
    <div className="panel fx-cell" data-testid="fx-trend-bands">
      <div className="ph"><span className="lbl">{tr('forensics.float_bands')}</span><Help text={tr('forensics.help_float_bands')} /><span className="cap">{tr('forensics.float_bands_cap')}</span></div>
      <div style={{ padding: '6px 10px', display: 'flex', flexDirection: 'column', gap: 4 }}>
        {P.map((p, i) => { const n = p.bands.reduce((a: number, b: number) => a + b, 0) || 1; return (
          <div key={p.label + i} onClick={() => pick(i)} style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontWeight: i === sel ? 600 : 400 }} role="button" tabIndex={0} onKeyDown={keyActivate(() => pick(i))}>
            <span style={{ fontSize: 11, width: 56, color: i === sel ? INK : MUT }}>{p.label}</span>
            <div style={{ display: 'flex', flexGrow: 1, height: 12, outline: i === sel ? '1px solid ' + UP : 'none' }}>
              {p.bands.map((c: number, k: number) => c ? <div key={k} style={{ width: (c * 100) / n + '%', background: BAND_C[k] }} title={p.label + ' · TF ' + FLOAT_BANDS[k].label + ' wd · ' + c} /> : null)}
            </div>
            <span style={{ fontSize: 11, width: 28, textAlign: 'right', color: p.bands[0] ? UP : MUT }} title={tr('forensics.float_negative_count')}>{p.bands[0]}</span>
          </div>); })}
      </div>
      <div className="foot">{FLOAT_BANDS.map((b, k) => <span key={b.key}><span style={{ color: BAND_C[k] }}>■</span> {b.label}</span>)}</div>
    </div>
  );
}
function FloatLosers({ P, sel, ctx }: { P: Array<Record<string, any>>; sel: number; ctx: Record<string, any> }): ReactElement {
  const s = P[sel], prev = P[sel - 1], L: Array<{ id: string; name: string; from: number; to: number; loss: number }> = s.losers || [], LG = '64px minmax(0,1fr) 56px 56px 52px';
  return (
    <div className="panel fx-cell" data-testid="fx-trend-losers">
      <div className="ph"><span className="lbl">{tr('forensics.float_losers')}</span><span className="cap">{prev ? tr('forensics.float_losers_cap', { label: s.label, prev: prev.label }) : ''}</span><div style={{ flexGrow: 1 }} />
        <button className="btn ghost sm" type="button" disabled={!prev || !L.length} onClick={() => showInGantt(ctx, L.map(x => x.id), tr('forensics.float_losers'))} data-testid="fx-trend-losers-gantt">{tr('forensics.show_in_gantt')}</button></div>
      {!prev ? <div className="r"><span className="cap">{tr('forensics.float_losers_baseline')}</span></div>
        : !L.length ? <div className="r"><span className="cap">{tr('forensics.float_losers_none', { prev: prev.label })}</span></div>
        : <>
          <div className="r h" style={{ gridTemplateColumns: LG }}><span>ID</span><span>{tr('forensics.activity')}</span><span style={{ textAlign: 'right' }}>{tr('forensics.tf_before')}</span><span style={{ textAlign: 'right' }}>{tr('forensics.tf_after')}</span><span style={{ textAlign: 'right' }}>{tr('forensics.tf_loss')}</span></div>
          {L.map(x => <div key={x.id} className="r click" title={tr('forensics.select_in_gantt')} onClick={() => showInGantt(ctx, [x.id], x.id)} style={{ gridTemplateColumns: LG }} role="button" tabIndex={0} onKeyDown={keyActivate(() => showInGantt(ctx, [x.id], x.id))}><span>{x.id}</span><span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{x.name}</span>
            <span className="num" style={{ textAlign: 'right' }}>{sgn(x.from)}</span><span className={'num' + (x.to < 0 ? ' up' : '')} style={{ textAlign: 'right' }}>{sgn(x.to)}</span><span className="num up" style={{ textAlign: 'right' }}>−{x.loss}</span></div>)}
        </>}
    </div>
  );
}

// US-ES01 · by WBS phase (first WBS level): each phase's own baseline curve, completed baseline members, ES and SPI(t) at the selected revision
const PG = 'minmax(0,1fr) 54px 54px 54px 60px 60px';
function Phases({ t, s }: { t: Record<string, any>; s: Record<string, any> }): ReactElement {
  const rows: Array<{ phase: string; planned: number; total: number; actual: number; es: number; spit: number | null; spitCost: number | null }> = s.phases || [];
  return (
    <div className="panel fx-cell" data-testid="fx-trend-phases">
      <div className="ph"><span className="lbl">{tr('forensics.by_wbs_phase')}</span><span className="cap">{tr('forensics.by_wbs_phase_cap', { label: s.label })}</span></div>
      <div className="r h" style={{ gridTemplateColumns: PG }}><span>{tr('forensics.wbs_phase')}</span><span style={{ textAlign: 'right' }}>{tr('forensics.planned')}</span><span style={{ textAlign: 'right' }}>{tr('forensics.actual_3')}</span><span style={{ textAlign: 'right' }}>ES (d)</span><span style={{ textAlign: 'right' }}>SPI(t)</span><span style={{ textAlign: 'right' }}>{tr('forensics.spit_cost_short')}</span></div>
      {rows.map(p => <div key={p.phase} className="r" style={{ gridTemplateColumns: PG }}><span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.phase}</span>
        <span className="num" style={{ textAlign: 'right' }}>{p.planned}/{p.total}</span><span className="num" style={{ textAlign: 'right' }}>{p.actual}</span><span className="num" style={{ textAlign: 'right' }}>{p.es}</span>
        <span className={'num' + (p.spit != null && p.spit < 0.9 ? ' up' : '')} style={{ textAlign: 'right' }}>{f2(p.spit)}</span><span className="num" style={{ textAlign: 'right' }}>{t.hasCost ? f2(p.spitCost) : '—'}</span></div>)}
      {!rows.length ? <div className="r"><span className="cap">{tr('forensics.no_activities')}</span></div> : null}
    </div>
  );
}

const G = 'minmax(64px,1fr) minmax(52px,1fr) repeat(9, minmax(48px,1fr))';
export default function Trend({ ctx }: { ctx: Record<string, any> }): ReactElement {
  const { revs, loading } = usePrepped(ctx as any);
  const key = projectKey(ctx as any);
  const t = useMemo<Record<string, any> | null>(() => {
    if (ctx.isDemo) return TREND as unknown as Record<string, any>;
    if (!revs.length) return null;
    const c = contractSelector(loadRegister(key, ctx.project, ctx.startDate), finishActivity(revs[revs.length - 1]));
    // no contract date → CPLI and TF are not computed (never against an assumed date)
    try { const trd = trendSeries(revs as any, c.cpliDate); if (!trd) return null; return c.cpliDate ? trd : { ...trd, contract: null, points: trd.points.map(p => ({ ...p, cpli: null, tf: null })) }; } catch { return null; }
  }, [ctx.isDemo, revs, key]); // eslint-disable-line react-hooks/exhaustive-deps
  const [pick, setPick] = useState<number | null>(null);
  if (!ctx.isDemo && loading) return <div className="fx fx-b1"><div className="panel fx-pad"><span className="cap">{tr('forensics.loading_revisions')}</span></div></div>;
  if (!t || !t.points.length) return <div className="fx fx-b1" data-testid="fx-trend"><div className="panel"><NeedVersions ctx={ctx} text={tr('forensics.save_at_least_two_versions_of_this_3')} revs={revs} /></div></div>;
  // T-35-12 · one version: its single-point S-curve, and the trend charts give way to a message (never drawn empty)
  if (t.points.length < 2) return (
    <div className="fx fx-b1" data-testid="fx-trend">
      <div className="fx-grid3"><SCurve t={t} sel={0} pick={() => {}} /></div>
      <div className="panel" data-testid="fx-trend-one"><NeedVersions ctx={ctx} text={tr('forensics.save_another_version_trends')} revs={revs} /></div>
    </div>);
  const P: Array<Record<string, any>> = t.points, sel = pick == null || pick >= P.length ? P.length - 1 : pick, s = P[sel];
  // T-35-12 · index tiles: two decimals, an arrow against the previous version, amber below 0.95 and red below 0.90
  const tone = (v: number | null | undefined): 'bad' | 'warn' | undefined => (v == null ? undefined : v < 0.9 ? 'bad' : v < 0.95 ? 'warn' : undefined);
  const arrow = (k: string): string => { const a = s[k], b = sel > 0 ? P[sel - 1][k] : null; if (a == null || b == null) return ''; const d = Math.round(a * 100) - Math.round(b * 100); return d > 0 ? ' ▲' : d < 0 ? ' ▼' : ' ▬'; };
  const charts: Array<Omit<ChartProps, 'pts' | 'sel' | 'pick' | 'testid'>> = [
    { title: tr('forensics.spi_t_and_bei'), cap: tr('forensics.earned_schedule_1_00_on_plan'), refY: 1, fmt: f2, help: tr('forensics.help_spit_bei'), series: ([{ name: 'SPI(t) ES÷AT', v: (p: Record<string, any>) => p.spit, c: INK }, { name: 'BEI', v: (p: Record<string, any>) => p.bei, c: AMB, dash: '5 3' }] as ChartSeriesItem[]).concat(t.hasCost ? [{ name: tr('forensics.spit_cost_series'), v: (p: Record<string, any>) => p.spitCost, c: UP, dash: '2 3' }] : []) },
    { title: 'CPLI', cap: tr('forensics.cpl_tf_cpl_1_00_on_the_contract_date'), refY: 1, fmt: f2, help: tr('forensics.help_cpli'), series: [{ name: 'CPLI', v: p => p.cpli, c: INK }] },
    { title: tr('forensics.tf_on_the_finish'), cap: `${t.finishId} vs contract ${dm(t.contract)} · wd`, refY: 0, fmt: v => sgn(Math.round(v)), help: tr('forensics.help_tf'), series: [{ name: 'TF', v: p => p.tf, c: INK }] },
    { title: tr('forensics.forecast_finish'), cap: `vs baseline ${dm(t.blFin)} · wd`, refY: 0, fmt: v => sgn(Math.round(v)), help: tr('forensics.help_forecast'), series: [{ name: 'Δ', v: p => p.dFinish, c: UP }] },
    { title: tr('forensics.critical_path_volatility'), cap: tr('forensics.entered_left_critical_in_either'), fmt: pct, bars: true, help: tr('forensics.help_volatility'), series: [{ name: 'volatility', v: p => p.volatility, c: 'color-mix(in srgb, var(--dim) 75%, var(--surface))' }] },
  ];
  return (
    <div className="fx fx-b1" data-testid="fx-trend">
      <div className="fx-h">
        <span className="lbl">{tr('forensics.trend_and_forecasting')}</span><span className="tag sm ink">{MIP_WINDOW}</span>
        <span className="cap">{tr('forensics.revisions_baseline_contract', { length: P.length, baseline: t.baseline, v2: dmy(t.contract), v3: t.contractFromRegister ? tr('forensics.eot_register') : tr('forensics.no_register_entry_for_baseline_finish', { finishId: t.finishId }) })}</span>
        <div style={{ flexGrow: 1 }} />
        <span className="cap">{tr('forensics.click_any_point_to_move_the_data_date')}</span>
        <button className="btn ghost sm" type="button" data-testid="fx-trend-md" onClick={() => { const nm = (ctx.meta && ctx.meta.name) || 'project'; download(nm.replace(/[^\w-]+/g, '_') + '_trend.md', trendMd(t as any, 'Trend report · ' + nm), 'text/markdown'); }}>{tr('forensics.save_md')}</button>
      </div>
      <KpiBand cols={5} label={tr('forensics.trend_and_forecasting')} testid="fx-trend-tiles">
        <KpiTile label={tr('forensics.tile_spit_trend')} value={f2(s.spit) + arrow('spit')} tone={tone(s.spit)} testid="fx-trend-tile-spit" note={sel > 0 && s.spit != null && P[sel - 1].spit != null ? tr('forensics.tile_vs_prev', { v: sgn(Math.round((s.spit - P[sel - 1].spit) * 100) / 100) }) : tr('forensics.earned_schedule_1_00_on_plan')} />
        <KpiTile label="BEI" value={f2(s.bei) + arrow('bei')} tone={tone(s.bei)} testid="fx-trend-tile-bei" note={tr('forensics.tile_actual_of_planned', { a: s.actual, p: s.planned })} />
        <KpiTile label="CPLI" value={f2(s.cpli) + arrow('cpli')} tone={tone(s.cpli)} testid="fx-trend-tile-cpli" note={t.contract ? tr('forensics.tile_contract', { d: dm(t.contract) }) : tr('forensics.contract_date_not_set')} />
        <KpiTile label={tr('forensics.forecast_finish')} value={dm(s.finish)} tone={s.dFinish > 0 ? 'bad' : undefined} note={tr('forensics.tile_vs_baseline', { v: sgn(s.dFinish) })} />
        <KpiTile label={tr('forensics.tile_critical')} value={String(s.critical)} note={tr('forensics.tile_volatility', { v: pct(s.volatility) })} />
      </KpiBand>
      <div className="fx-grid3">
        <SCurve t={t} sel={sel} pick={setPick} />
        {charts.map(c => <Chart key={c.title} {...c} pts={P} sel={sel} pick={setPick} testid={'fx-trend-' + c.title.split(' ')[0].toLowerCase()} />)}
      </div>
      <div className="fx-grid2">
        <Phases t={t} s={s} />
        <div className="panel fx-cell" data-testid="fx-trend-spit-defs"><div className="ph"><span className="lbl">{tr('forensics.spit_definitions')}</span></div>
          <div className="fx-pad fx-stack"><span>{SPIT_TREND}</span><span>{SPIT_PMR}</span>
          {t.hasCost ? <span>{tr('forensics.spit_cost_def')}</span> : <span className="cap">{tr('forensics.spit_cost_not_loaded')}</span>}</div></div>
      </div>
      {s.bands ? <div className="fx-grid2">
        <FloatBands P={P} sel={sel} pick={setPick} /><FloatLosers P={P} sel={sel} ctx={ctx} />
      </div> : null}
      <div className="panel">
        <div className="ph"><span className="lbl">{tr('forensics.per_revision')}</span><span className="cap">{tr('forensics.selected_dd_finish', { label: s.label, v1: dmy(s.dd), v2: dmy(s.finish) })}</span><div style={{ flexGrow: 1 }} />
          <button className="btn ghost sm" type="button" onClick={() => ctx.go('forensics', 'compare')}>{tr('forensics.compare_revisions')}</button>
          <button className="btn ghost sm" type="button" onClick={() => ctx.go('forensics', 'windows')}>{tr('forensics.update_windows')}</button></div>
        <div className="r h" style={{ gridTemplateColumns: G }}><span>{tr('forensics.revision')}</span><span>DD</span><span style={{ textAlign: 'right' }}>{tr('forensics.planned')}</span><span style={{ textAlign: 'right' }}>{tr('forensics.actual_3')}</span><span style={{ textAlign: 'right' }}>BEI</span><span style={{ textAlign: 'right' }}>SPI(t)</span><span style={{ textAlign: 'right' }}>CPLI</span><span style={{ textAlign: 'right' }}>TF</span><span style={{ textAlign: 'right' }}>{tr('forensics.finish_3')}</span><span style={{ textAlign: 'right' }}>{tr('forensics.crit')}</span><span style={{ textAlign: 'right' }}>{tr('forensics.volat')}</span></div>
        <div style={{ overflow: 'auto' }}>
          {P.map((p, i) => (
            <div key={p.label + i} className="r click" onClick={() => setPick(i)} style={{ gridTemplateColumns: G, background: i === sel ? 'var(--card)' : undefined, fontWeight: i === sel ? 600 : undefined }} role="button" tabIndex={0} onKeyDown={keyActivate(() => setPick(i))}>
              <span>{p.label}</span><span className="num">{dm(p.dd)}</span>
              <span className="num" style={{ textAlign: 'right' }}>{p.planned}</span><span className="num" style={{ textAlign: 'right' }}>{p.actual}</span>
              <span className="num" style={{ textAlign: 'right' }}>{f2(p.bei)}</span><span className="num" style={{ textAlign: 'right' }}>{f2(p.spit)}</span><span className="num" style={{ textAlign: 'right' }}>{f2(p.cpli)}</span>
              <span className={'num' + (p.tf < 0 ? ' up' : '')} style={{ textAlign: 'right' }}>{sgn(p.tf)}</span><span className={'num' + (p.dFinish > 0 ? ' up' : '')} style={{ textAlign: 'right' }}>{sgn(p.dFinish)}</span>
              <span className="num" style={{ textAlign: 'right' }}>{p.critical}</span><span className="num" style={{ textAlign: 'right' }}>{pct(p.volatility)}</span>
            </div>
          ))}
        </div>
        {s.entered && sel > 0 ? <div className="r" style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'baseline', padding: '5px 10px', borderTop: '1px solid var(--line)' }} data-testid="fx-trend-cp-changes">
          <span className="lbl">{tr('forensics.cp_changes_since', { label: s.label, prev: P[sel - 1].label })}</span>
          {!s.entered.length && !s.left.length ? <span className="cap">{tr('forensics.cp_no_change')}</span> : null}
          {s.entered.map((x: { id: string; name: string }) => <span key={'e' + x.id} className="tag sm bad" title={x.name}>+ {x.id}</span>)}
          {s.left.map((x: { id: string; name: string }) => <span key={'l' + x.id} className="tag sm ok" title={x.name}>− {x.id}</span>)}
          {s.entered.length || s.left.length ? <span className="cap">{tr('forensics.cp_entered_left', { e: s.entered.length, l: s.left.length })}</span> : null}
          {s.entered.length || s.left.length ? <button className="btn ghost sm" type="button" onClick={() => showInGantt(ctx, [...s.entered, ...s.left].map((x: { id: string }) => x.id), tr('forensics.cp_changes_since', { label: s.label, prev: P[sel - 1].label }))} data-testid="fx-trend-cp-gantt">{tr('forensics.show_in_gantt')}</button> : null}
        </div> : null}
        <div className="foot"><span>{tr('forensics.planned_baseline_finishes_before_the', { basis: t.basis })}</span></div>
      </div>
    </div>
  );
}
Trend.caption = fxCaption;
