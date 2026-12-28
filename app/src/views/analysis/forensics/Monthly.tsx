import React, { useEffect, useMemo, useState } from 'react';
import type { CSSProperties, ReactElement, ReactNode } from 'react';
import './forensics.css';
import { usePrepped, recordsFor } from './useRevisions.js';
import { UnitSeg, showInGantt, fxCaption } from './Compare.tsx';
import { runPeriod, drillRows, fillMonthlyTemplate, MONTHLY_TEMPLATE, storeRun, DASHBOARD_CHARTS, MIP_MONTHLY } from '../../../analysis/forensics/monthly.js';
import { writeXlsx, download } from '../../../analysis/forensics/xlsx.js';
import { dmy, dm, sta, fin } from '../../../analysis/forensics/rev.js';
import { MONTHLY } from '../../../analysis/forensics/demo.ts';
import { tr } from '../../../i18n/index.js';
import NeedVersions from './NeedVersions.tsx';

// F43 · Monthly report metrics, ported from Monthly.dc.html (Reports → Monthly).
const LOG = '52px 44px 108px 98px 30px minmax(60px, 1fr) 100px 98px 74px 100px';
const BLCOL: Record<string, string> = { Confirmed: '#2F6B4F', Probable: '#9A6E12', Unknown: '#6B6B6B' };
const DR = '50px minmax(0, 1fr) 70px 120px';
const OUT = '110px minmax(0, 1fr) 56px';
const RED = '#B23A20', OK = '#2F6B4F', MUT = '#6B6B6B';
const GROUPS: ReadonlyArray<readonly [number, string]> = [[1, '1 · Starts and finishes'], [2, '2 · Float'], [3, '3 · Critical path'], [4, '4 · Quality']];
const NINE_COLOR = ['#171717', '#C2410C', OK, '#171717', '#C08A1E', '#C08A1E', '#C2410C', '#171717', '#171717'];
const NINE: Array<[string, string, string]> = (DASHBOARD_CHARTS as Array<[string, string]>).map(([k, kind], i) => [k, kind, NINE_COLOR[i]]);

interface MonthlyMetric {
  key: string;
  label: string;
  group: number;
  kind: string;
  v: any;
  dv?: number | null;
  num?: number;
  den?: number;
  good?: number;
  result?: string;
  level?: string;
  preview?: boolean;
  def?: string;
  ids: string[];
}

// float in working days → "9d 03:30" at 8 h/d (the unit seg picks d · h:mm · h:mm:ss)
function fdays(v: number | null | undefined, unit: string): string {
  if (v == null) return '—';
  if (unit === 'd') return (Math.round(v * 10) / 10).toFixed(1) + ' d';
  const neg = v < 0, m = Math.round(Math.abs(v) * 8 * 60), d = Math.floor(m / 480), r = m % 480;
  return (neg ? '−' : '') + d + 'd ' + String(Math.floor(r / 60)).padStart(2, '0') + ':' + String(r % 60).padStart(2, '0') + (unit === 'h:mm:ss' ? ':00' : '');
}
const P1 = (v: number): string => (v * 100).toFixed(1) + '%';
function val(m: MonthlyMetric, unit: string): ReactNode {
  if (m.v == null) return '—';
  switch (m.kind) {
    case 'ratio': return <>{m.num} / {m.den}<small> {Math.round(m.v * 100)}%</small></>;
    case 'pct': return <>{P1(m.v)}{m.result ? <small> {m.result}</small> : null}</>;
    case 'x2': return m.v.toFixed(2);
    case 'float': return fdays(m.v, unit);
    case 'score': return <>{m.v.toFixed(1)}{m.level ? <small> {m.level}</small> : null}</>;
    case 'date': return unit === 'd' ? dmy(m.v) : fin(m.v) + (unit === 'h:mm:ss' ? ':00' : '');
    default: return String(m.v);
  }
}
function lastTxt(m: MonthlyMetric | undefined, unit: string): string {
  if (!m || m.v == null) return 'last —';
  switch (m.kind) {
    case 'ratio': return `last ${m.num} / ${m.den}`;
    case 'pct': return 'last ' + P1(m.v);
    case 'x2': return 'last ' + m.v.toFixed(2);
    case 'float': return 'last ' + fdays(m.v, unit);
    case 'score': return 'last ' + m.v.toFixed(1);
    case 'date': return 'last ' + dm(m.v);
    default: return 'last ' + m.v;
  }
}
function delta(m: MonthlyMetric, l: MonthlyMetric | undefined, unit: string): ReactElement | null {
  let d: number, txt: string;
  if (m.kind === 'date') { if (m.dv == null) return null; d = m.dv; txt = Math.abs(d) + ' wd'; }
  else { if (!l || m.v == null || l.v == null) return null; d = m.v - l.v;
    txt = m.kind === 'ratio' ? Math.round(Math.abs(d) * 100) + ' pt' : m.kind === 'pct' ? (Math.abs(d) * 100).toFixed(1) + ' pt' : m.kind === 'x2' ? Math.abs(d).toFixed(2) : m.kind === 'float' ? fdays(Math.abs(d), unit) : m.kind === 'score' ? Math.abs(d).toFixed(1) : String(Math.abs(d)); }
  const z = Math.abs(d) < 1e-9, cls = z || !m.good ? 'nt' : d * m.good > 0 ? 'ok' : 'bad';
  return <span className={'dg ' + cls}>{z ? '▬' : d > 0 ? '▲' : '▼'} {z ? '0' : txt}</span>;
}
const alarm = (m: MonthlyMetric): boolean => (m.key === 'spit' && m.v != null && m.v < 0.95) || ((m.key === 'neg' || m.key === 'pneg') && m.v > 0);

function Spark({ pts, k, dashed, color = 'var(--text)', fmt }: { pts: Array<Record<string, any>>; k: string; dashed: number | null; color?: string; fmt: (v: number) => string }): ReactElement {
  const W = 390, H = 58, xs = pts.map((p, i): [number, number | null | undefined] => [20 + i * 31, p.vals ? p.vals[k] : p[k]]).filter((x): x is [number, number] => x[1] != null);
  const vs = xs.map(x => x[1]).concat(dashed != null ? [dashed] : []), mn = Math.min(...vs), mx = Math.max(...vs), pad = (mx - mn) * 0.15 || 1, lo = mn - pad, hi = mx + pad;
  const y = (v: number): number => 48 - ((v - lo) / (hi - lo)) * 38;
  const last = xs[xs.length - 1];
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" height="58" style={{ display: 'block', fontFamily: 'var(--font-mono)' }}>
      <line x1="14" y1="48" x2="386" y2="48" stroke="var(--line-2)" />
      {dashed != null && <line x1="14" y1={y(dashed)} x2="386" y2={y(dashed)} stroke="var(--line-2)" strokeDasharray="3 3" />}
      <polyline points={xs.map(([x, v]) => x + ',' + y(v)).join(' ')} fill="none" stroke={color} strokeWidth="1.6" />
      {xs.map(([x, v], i) => <circle key={i} cx={x} cy={y(v)} r={i === xs.length - 1 ? 3.2 : 2.5} fill={i === xs.length - 1 ? '#C2410C' : color} />)}
      {last && <text x={last[0] + 4} y={y(last[1]) + 3} fontSize="8.5" fill={RED}>{fmt(last[1])}</text>}
      <g fontSize="8" fill={MUT} textAnchor="middle">{Array.from({ length: 12 }, (_, i) => <text key={i} x={20 + i * 31} y="57">{(pts[i] ? pts[i].label : '').slice(0, 1) || '·'}</text>)}</g>
    </svg>
  );
}
function Mini({ pts, k, kind, color }: { pts: Array<Record<string, any>>; k: string; kind: string; color: string }): ReactElement {
  const vs = pts.map(p => (p.vals ? p.vals[k] : null)).filter((v): v is number => v != null), hi = Math.max(...vs, 1e-9), lo = Math.min(...vs, 0);
  const y = (v: number): number => 22 - ((v - lo) / (hi - lo || 1)) * 16, x = (i: number): number => 4 + i * (28 / Math.max(1, pts.length - 1));
  return (
    <svg viewBox="0 0 36 26" style={{ display: 'block', border: '1px solid var(--line)', borderRadius: 4, background: 'var(--surface)' }}>
      {kind === 'bar' ? pts.map((p, i) => { const v = p.vals ? p.vals[k] : null; if (v == null) return null; const bw = Math.min(5, 28 / pts.length); return <rect key={i} x={4 + i * (30 / pts.length)} y={y(v)} width={bw} height={Math.max(1, 22 - y(v))} fill={i === pts.length - 1 ? color : '#C4C4C4'} />; })
        : <polyline points={pts.map((p, i) => (p.vals && p.vals[k] != null ? x(i) + ',' + y(p.vals[k]) : null)).filter(Boolean).join(' ')} fill="none" stroke={color} strokeWidth="1.5" />}
    </svg>
  );
}

export default function Monthly({ ctx }: { ctx: Record<string, any> }): ReactElement {
  const demo = !!ctx.isDemo;
  const { revs, loading } = usePrepped(ctx as any);
  const [pend, setPend] = useState<{ k: number | null; b: number | null }>({ k: null, b: null });
  const [applied, setApplied] = useState<{ k: number | null; b: number | null }>({ k: null, b: null });
  const [unit, setUnit] = useState<string>('h:mm');
  const [pick, setPick] = useState('neg');
  const run = useMemo<Record<string, any> | null>(() => {
    if (demo) return MONTHLY as unknown as Record<string, any>;
    if (revs.length < 2) return null;
    try { return runPeriod(revs, applied.k, applied.b); } catch (e) { return { error: e instanceof Error ? e.message : String(e) }; }
  }, [demo, revs, applied]);
  // T-38-09 · every real run is kept as its month's period record on the open version
  const [saved, setSaved] = useState<{ n?: number; err?: string } | null>(null);
  useEffect(() => {
    if (demo || !run || run.error) return;
    const at = recordsFor(ctx as any);
    setSaved(at ? storeRun(at.store, at.cid, run) : null);
  }, [demo, run]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!demo && loading) return <div className="fx"><div className="panel" style={{ padding: 14 }}><span className="cap">{tr('forensics.loading_revisions')}</span></div></div>;
  if (!run || run.error) return <div className="fx" data-testid="fx-monthly"><div className="panel" style={{ padding: run ? 14 : 0 }}>{run ? <span className="cap">{tr('forensics.could_not_measure_this_period', { error: run.error })}</span> : <NeedVersions ctx={ctx} text={tr('forensics.save_at_least_two_versions_of_this_2')} revs={revs} />}</div></div>;

  const T = run.this, L = run.last, lastBy = new Map<string, MonthlyMetric>((L ? L.metrics : []).map((m: MonthlyMetric) => [m.key, m]));
  const period = run.periods[run.at], prevP = run.periods[run.at - 1];
  const sel: MonthlyMetric = T.metrics.find((m: MonthlyMetric) => m.key === pick) || T.metrics[0];
  const rows: Array<{ id: string; name: string; tf: number | null; finish: string }> = demo ? sel.ids.map(id => ({ id, name: (MONTHLY.drill as Record<string, any>)[id][0], tf: (MONTHLY.drill as Record<string, any>)[id][1], finish: (MONTHLY.drill as Record<string, any>)[id][2] })) : drillRows(run.cur, sel.ids);
  const measuredLbl = run.log.filter((x: { measured?: boolean }) => x.measured).map((x: { period: string; rev: string }) => x.period + ' ' + x.rev).join(' · ');
  const span = run.log.length ? run.log[0].period + '–' + run.log[run.log.length - 1].period + ' ' + run.log[run.log.length - 1].ym.slice(0, 4) : '';
  const fileName = (ctx.meta.name || 'project').replace(/[^\w]+/g, '_').toLowerCase() + '_' + period.ym + '_monthly.xlsx';
  const fmtCell = (m: MonthlyMetric): string | number => (m.v == null ? '' : m.kind === 'date' ? m.v : m.kind === 'float' ? +m.v.toFixed(3) : m.kind === 'ratio' ? m.num + ' / ' + m.den : +(+m.v).toFixed(4));
  const exportWb = (): void => {
    if (demo) { ctx.toast(tr('forensics.demo_data_open_a_project_to_export_its')); return; }
    // T-38-10 · fill SchedMate's monthly template; a missing template stops the export with a message, no file
    let sheets: Array<{ name: string; rows: unknown[][] }>;
    try { sheets = fillMonthlyTemplate(MONTHLY_TEMPLATE, run, fmtCell); } catch (e: any) { ctx.toast(e && e.code === 'template-missing' ? tr('forensics.monthly_template_missing', { sheets: e.missing.join(', ') }) : (e instanceof Error ? e.message : String(e))); return; }
    download(fileName, writeXlsx(sheets), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  };
  const tile = (m: MonthlyMetric): ReactElement => {
    const l = lastBy.get(m.key), bad = alarm(m);
    return (
      <button type="button" key={m.key} className={'mt' + (bad ? ' bad' : '') + (m.key === pick ? ' sel' : '')} onClick={() => setPick(m.key)}
        title={m.def} style={{ ...(m.key === 'neg' && bad ? { boxShadow: 'inset 3px 0 0 #C2410C' + (m.key === pick ? ', 0 0 0 1.5px #171717' : '') } : null), ...(m.key === 'score' && m.v != null ? { borderColor: '#CFCFCF' } : null) }}>
        <span className="n">{m.label}</span>{delta(m, l, unit) || <span className="dg nt">—</span>}
        <span className="v" style={{ ...(m.kind === 'date' ? { fontSize: 13 } : null), ...(m.result === 'fail' ? { color: RED } : null) }}>{val(m, unit)}{m.preview ? <span className="prev" style={{ marginLeft: 6 }}>{tr('forensics.preview')}</span> : null}</span>
        <span className="l">{m.kind === 'date' && L ? 'last ' + dm(l && l.v) : lastTxt(l, unit)}</span>
      </button>
    );
  };
  const group = (g: number, name: string, span2: boolean): ReactElement => {
    const ms: MonthlyMetric[] = T.metrics.filter((m: MonthlyMetric) => m.group === g);
    return (
      <div key={g} style={{ ...(span2 ? { gridRow: 'span 2' } : null), display: 'flex', flexDirection: 'column', gap: 5 }}>
        <div className="gh"><span className="lbl" style={{ color: 'var(--text)' }}>{name}</span><span className="mono">{ms.length}</span></div>
        {ms.map(tile)}
        {g === 1 && <div className="mono" style={{ fontSize: 9.5, color: MUT, lineHeight: 1.45 }}>{tr('forensics.spi_t_bl_duration_actual_remaining', { bl: T.spit.bl, cur: T.spit.cur })}</div>}
      </div>
    );
  };

  return (
    <div className="fx" data-testid="fx-monthly">
      <div className="panel" style={{ display: 'flex', alignItems: 'center', gap: 12, height: 44, padding: '0 10px 0 14px' }}>
        <span className="lbl">{tr('forensics.period')}</span>
        {demo ? <span className="inp" style={{ width: 'auto', height: 28, fontSize: 12.5, fontWeight: 700 }}>{period.label} <span style={{ color: MUT, fontSize: 10 }}>▾</span></span>
          : <select className="inp" style={{ width: 110, height: 28, fontSize: 12.5, fontWeight: 700 }} value={pend.k ?? run.at} onChange={e => setPend({ k: +e.target.value, b: null })} data-testid="fx-monthly-period">
            {run.periods.map((p: { ym: string; label: string }, i: number) => <option key={p.ym} value={i}>{p.label}</option>)}</select>}
        <span className="mono" style={{ fontSize: 11, color: 'var(--text-2)', whiteSpace: 'nowrap' }}><b style={{ color: 'var(--text)' }}>{T.cur}</b> {sta(T.to)} <span style={{ color: MUT }}>{tr('forensics.measured_against')}</span>{' '}
          {demo ? <b style={{ color: 'var(--text)' }}>{T.base}</b> : <select className="inp cellin" style={{ width: 'auto', display: 'inline-flex' }} value={pend.b ?? run.baseIdx} onChange={e => setPend({ ...pend, k: pend.k ?? run.at, b: +e.target.value })} title={tr('forensics.baseline_the_previous_month_end')}>
            {run.log.filter((x: { i: number }) => x.i < run.periods[pend.k ?? run.at].idx).map((x: { i: number; rev: string }) => <option key={x.i} value={x.i}>{x.rev}</option>)}</select>} {sta(T.from)}</span>
        <div style={{ width: 1, height: 22, background: 'var(--track)' }} />
        <span className="lbl">{tr('forensics.scheme')}</span><span style={{ fontSize: 12, fontWeight: 600, whiteSpace: 'nowrap' }}>{tr('forensics.monthly_18_metrics')}</span><span className="tag sm ink" data-testid="fx-monthly-mip">{MIP_MONTHLY}</span>
        <div style={{ flexGrow: 1 }} />
        {saved && (saved.err ? <span className="tag sm" style={{ color: RED }} data-testid="fx-monthly-saved" title={saved.err}>{tr('forensics.period_not_saved')}</span>
          : <span className="tag ok sm" data-testid="fx-monthly-saved">{tr('forensics.periods_saved', { n: saved.n })}</span>)}
        <span className="mono" style={{ fontSize: 9.5, color: MUT, whiteSpace: 'nowrap' }}>{tr('forensics.cpm_to_the_minute_seconds_optional')}</span>
        <UnitSeg unit={unit} set={setUnit} />
        <button className="btn ink sm" type="button" onClick={() => (demo ? ctx.toast(tr('forensics.demo_data_oct_2024_is_already_measured')) : setApplied({ ...pend }))} data-testid="fx-monthly-run">{tr('forensics.run_period')}</button>
      </div>

      {!L && <div className="panel cap" style={{ padding: '6px 14px' }} data-testid="fx-monthly-nolast">{tr('forensics.no_previous_month_end')}</div>}
      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 420px', gap: 10, flexGrow: 1, minHeight: 0 }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, minHeight: 0, minWidth: 0 }}>
          <div className="panel" style={{ display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
            <div className="hd"><span className="lbl">{tr('forensics.control_log_2')}</span><span className="cap">{tr('forensics.one_row_per_revision_rolling_marks_the', { span })}</span><div style={{ flexGrow: 1 }} /><span className="tag sm">{tr('forensics.revisions_3', { length: run.log.length })}</span></div>
            <div className="th" style={{ gridTemplateColumns: LOG, gap: 8 }}>{[tr('forensics.period'), 'Rev', tr('forensics.schedule_file'), tr('forensics.data_date_2'), tr('forensics.act'), tr('forensics.scheduling_options_identical'), tr('forensics.baseline_file'), tr('forensics.baseline_dd'), tr('forensics.baseline_status'), tr('forensics.parity')].map(h => <span key={h} className="lbl">{h}</span>)}</div>
            <div style={{ maxHeight: 180, overflow: 'auto' }}>
              {run.log.map((x: Record<string, any>, i: number) => {
                const isCur = demo ? i === run.log.length - 1 : x.i === run.periods[run.at].idx, diff = x.same === false || (typeof x.same === 'string' && /^no/.test(x.same));
                const st: CSSProperties = { gridTemplateColumns: LOG, gap: 8, height: 20, fontSize: 10.5, ...(!x.measured ? { color: MUT } : null), ...(diff ? { background: 'var(--bad-soft)', boxShadow: 'inset 3px 0 0 #C2410C' } : null), ...(isCur ? { fontWeight: 600, background: 'var(--card)', boxShadow: 'inset 3px 0 0 #171717' } : null) };
                const same = x.same === null ? <span style={{ color: MUT }}>{tr('forensics.reference_run')}</span> : x.same === true ? <span>{tr('forensics.yes')}</span> : <span style={diff ? { color: RED, fontWeight: 600 } : { color: MUT }}>{x.same === false ? 'no' : x.same}</span>;
                return (
                  <div key={x.rev + i} className="tr2 mono" style={st}>
                    <span style={x.measured ? { fontWeight: 600 } : undefined}>{diff ? <span style={{ color: RED }} title={tr('forensics.options_differ')}>⚠ </span> : x.measured ? '▸ ' : ''}{x.period}</span>{x.measured ? <b>{x.rev}</b> : <span>{x.rev}</span>}<span>{x.file}</span><span>{sta(x.dd)}</span><span>{x.acts}</span>{same}<span title={x.blFile || ''}>{x.blRev || '—'}</span><span>{x.blDd ? sta(x.blDd) : '—'}</span><span style={{ color: BLCOL[x.blStatus] || MUT, fontWeight: x.blStatus === 'Confirmed' ? 600 : undefined }} title={tr('forensics.baseline_status_title')}>{x.blStatus || '—'}</span>
                    <span style={{ color: x.pcls === 'ok' ? OK : x.pcls === 'bad' ? RED : x.pcls === 'warn' ? '#9A6E12' : MUT }}>{x.parity || tr('forensics.run_parity')}</span>
                  </div>
                );
              })}
            </div>
            <div className="mono" style={{ padding: '6px 14px 8px', fontSize: 9.5, color: MUT, borderTop: '1px solid var(--line)' }}>{demo ? MONTHLY.note : tr('forensics.periods_each_measured_on_its_month_end', { length: run.periods.length })}</div>
          </div>

          <div className="panel" style={{ display: 'flex', flexDirection: 'column', flexGrow: 1, minHeight: 0, overflow: 'hidden' }}>
            <div className="hd"><span className="lbl">{tr('forensics.ribbon', { label: period.label })}</span><span className="cap">{tr('forensics.this_last_change_tf_converted_with_each', { v0: prevP ? prevP.label.slice(0, 3) + ', ' + (L ? L.cur : '—') : 'none' })}</span></div>
            <div style={{ padding: '8px 12px 10px', display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gridTemplateRows: 'auto minmax(0, 1fr)', gap: 8, flexGrow: 1, minHeight: 0 }}>
              {GROUPS.map(([g, name]) => group(g, name, g <= 2))}
              <div style={{ gridColumn: '3 / 5', border: '1px solid var(--line)', borderRadius: 8, background: 'var(--surface)', display: 'flex', flexDirection: 'column', minHeight: 0, overflow: 'hidden' }} data-testid="fx-monthly-drill">
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 10px', borderBottom: '1px solid var(--line)' }}><span className="lbl">{tr('forensics.drill_down')}</span><span style={{ fontSize: 11.5, fontWeight: 700, whiteSpace: 'nowrap' }}>{sel.label} · {sel.ids.length}</span><div style={{ flexGrow: 1 }} /><span className="mono" style={{ fontSize: 9.5, color: MUT }}>{tr('forensics.own_calendar', { cur: T.cur })}</span></div>
                <div className="th" style={{ gridTemplateColumns: DR, gap: 8, padding: '0 10px', height: 20 }}><span className="lbl">ID</span><span className="lbl">{tr('forensics.activity')}</span><span className="lbl">TF</span><span className="lbl">{tr('forensics.finish_2')}</span></div>
                <div style={{ overflow: 'auto', minHeight: 0 }}>
                  {rows.map(r => (
                    <div key={r.id} className="tr2 mono" style={{ gridTemplateColumns: DR, gap: 8, padding: '0 10px', height: 20 }}><b>{r.id}</b><span style={{ fontFamily: 'var(--font-sans)' }}>{r.name}</span><span style={r.tf != null && r.tf < 0 ? { color: RED } : undefined}>{r.tf == null ? '—' : fdays(r.tf, unit)}</span><span>{unit === 'd' ? dmy(r.finish) : fin(r.finish)}</span></div>
                  ))}
                  {!rows.length && <div className="mono" style={{ padding: '6px 10px', fontSize: 10, color: MUT }}>{sel.kind === 'float' && sel.key === 'avgf' ? tr('forensics.an_average_over_every_incomplete') : tr('forensics.no_activities')}</div>}
                </div>
                <div style={{ flexGrow: 1 }} />
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '4px 10px 6px' }}><span className="mono" style={{ fontSize: 9.5, color: MUT }}>{tr('forensics.click_any_tile_to_list_its_activities')}</span><div style={{ flexGrow: 1 }} /><button className="btn ghost sm" type="button" disabled={!sel.ids.length} onClick={() => showInGantt(ctx, sel.ids, sel.label)}>{tr('forensics.show_in_gantt')}</button></div>
              </div>
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, minHeight: 0 }}>
          <div className="panel" style={{ display: 'flex', flexDirection: 'column' }}>
            <div className="hd"><span className="lbl">{tr('forensics.trends')}</span><span className="cap">{tr('forensics.rolling_12_periods', { v0: run.trends.length ? run.trends[0].label + ' onward' : '—' })}</span></div>
            <div style={{ padding: '6px 14px 8px', display: 'flex', flexDirection: 'column', gap: 4 }}>
              {([['spit', 'SPI(t)', tr('forensics.dashed_1_00'), 1, (v: number) => v.toFixed(2), '#171717'], ['neg', tr('forensics.negative_float_count'), ((T.metrics.find((m: MonthlyMetric) => m.key === 'neg') || { ids: [] }).ids.slice(0, 3).join(' · ')) || 'none', null, (v: number) => String(v), '#C2410C'], ['score', tr('forensics.score'), run.trends.map((t: { score?: number | null }) => (t.score == null ? '—' : t.score.toFixed(1))).slice(-4).join(' → '), null, (v: number) => v.toFixed(1), OK]] as Array<[string, string, string, number | null, (v: number) => string, string]>).map(([k, name, cap, dashed, f, c]) => {
                const lastV = run.trends.length ? run.trends[run.trends.length - 1][k] : null;
                return (
                  <React.Fragment key={k}>
                    <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}><span style={{ fontSize: 11.5, fontWeight: 600 }}>{name}</span><span className="mono" style={{ fontSize: 9.5, color: MUT, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{cap}</span><div style={{ flexGrow: 1 }} /><b className="mono" style={{ fontSize: 11, color: RED }}>{lastV == null ? '—' : f(lastV)}</b></div>
                    <Spark pts={run.trends} k={k} dashed={dashed} color={c} fmt={f} />
                  </React.Fragment>
                );
              })}
              <span className="mono" style={{ fontSize: 9.5, color: MUT }}>{demo ? tr('forensics.jul_rev_01_aug_rev_04_sep_rev_06_oct') : measuredLbl}</span>
            </div>
          </div>

          <div className="panel" style={{ display: 'flex', flexDirection: 'column', flexGrow: 1, minHeight: 0, overflow: 'hidden' }}>
            <div className="hd"><span className="lbl">{tr('forensics.output')}</span><span className="cap">{tr('forensics.fill_monthly_slide_workbook')}</span><div style={{ flexGrow: 1 }} />{demo ? <span className="tag ok sm"><span className="dot" />{tr('forensics.matches_reference_aug_2024')}</span> : <span className="prev">{tr('forensics.reference_match_open')}</span>}</div>
            <div style={{ padding: '8px 14px 0', display: 'flex', flexDirection: 'column', gap: 4 }}>
              <div className="th" style={{ gridTemplateColumns: OUT, gap: 8, padding: 0, height: 20 }}><span className="lbl">{tr('forensics.sheet')}</span><span className="lbl">{tr('forensics.filled_with')}</span><span className="lbl" style={{ textAlign: 'right' }}>{tr('forensics.status')}</span></div>
              {([[tr('forensics.control_log'), tr('forensics.revision_rows', { length: run.log.length, span }), 'ready'], [tr('forensics.ribbon_input'), tr('forensics.18_metrics_this_and_last_period'), L ? 'ready' : tr('forensics.this_only')], [tr('forensics.tables'), tr('forensics.drill_down_activity_lists_per_metric'), 'ready'], [tr('forensics.dashboard'), tr('forensics.9_charts_rolling_periods', { v0: Math.min(12, run.trends.length) }), demo ? 'ready' : 'data']] as Array<[string, string, string]>).map(([s, w, st], i) => (
                <div key={s} className="tr2" style={{ gridTemplateColumns: OUT, gap: 8, padding: 0, height: 21, ...(i === 3 ? { borderBottom: 0 } : null) }}><b className="mono" style={{ fontSize: 10.5 }}>{s}</b><span style={{ color: '#404040' }}>{w}</span><span className="mono" style={{ textAlign: 'right', color: st === 'ready' ? OK : '#9A6E12' }}>{st}</span></div>
              ))}
            </div>
            <div style={{ padding: '6px 14px 0', display: 'grid', gridTemplateColumns: 'repeat(9, minmax(0, 1fr))', gap: 4 }}>
              {NINE.map(([k, kind, c]) => <Mini key={k} pts={run.trends} k={k} kind={kind} color={c} />)}
            </div>
            <div style={{ padding: '8px 14px 0', display: 'grid', gridTemplateColumns: '70px minmax(0, 1fr)', gap: '4px 8px', fontSize: 11, alignItems: 'baseline' }}>
              <span className="lbl">{tr('forensics.file')}</span><span className="mono" style={{ fontSize: 10.5 }}>{demo ? 'riverside30_2024-10_monthly.xlsx' : fileName}</span>
              <span className="lbl">{tr('forensics.check')}</span><span style={{ color: 'var(--text-2)' }}>{demo ? tr('forensics.aug_2024_rev_04_reproduces_the') : tr('forensics.reference_workbook_match_needs_a_local')}</span>
              <span className="lbl">{tr('forensics.stamp')}</span><span className="mono" style={{ fontSize: 10.5 }}>{T.cur} · DD {sta(T.to)}{demo ? tr('forensics.parity_passed') : ''}</span>
            </div>
            <div style={{ flexGrow: 1 }} />
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '8px 14px 10px' }}>
              <span className="mono" style={{ fontSize: 9.5, color: MUT, whiteSpace: 'nowrap' }}>{tr('forensics.slides_read_the_dashboard_sheet')}</span><div style={{ flexGrow: 1 }} />
              <button className="btn primary sm" type="button" onClick={exportWb} data-testid="fx-monthly-export">{tr('forensics.export_workbook')}</button>
              <button className="btn ghost sm" type="button" onClick={() => ctx.go('reports', 'reports')}>{tr('forensics.save_to_report_pack')}</button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
Monthly.caption = fxCaption;
