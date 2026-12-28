import React from 'react';
import type { ReactElement, ReactNode } from 'react';
import { tr } from '../../../i18n/index.js';
import { keyActivate } from '../../../util/keyActivate.js';

export interface PortfolioDashRow {
  key: string;
  name: string;
  sub?: string;
  rev?: string;
  at?: string;
  score?: number | string | null;
  trend?: Array<number | null | undefined>;
  slip?: number | string | null;
  rag?: 'red' | 'amber' | 'green' | string;
  ms?: string;
  msSub?: string;
  p80?: string | null;
  exp?: { props?: { wd?: number | string | null } } | null;
  error?: string | null;
  onOpen?: () => void;
  onRetry?: () => void;
  onRun?: () => void;
}

export interface PortfolioDashSummary {
  count: number;
  bad: number;
  avg: number | null;
  down: number;
  worst: { n: number; name: string } | null;
  p80: string | null;
  simulated: number;
  ofN: number;
  exposure: number | null;
}

export interface PortfolioDashProps {
  rows: PortfolioDashRow[];
  shown: PortfolioDashRow[];
  real?: boolean;
  busy?: { done: number; total: number } | null;
  onRefresh?: () => void;
  onFull?: () => void;
  toggle?: ReactNode;
}

// Projects · Portfolio, Dashboard view (PortfolioBoard.dc.html, T-56-01): five summary tiles, one row per project, "Reading the row".
// Built from the rows Portfolio.tsx already computes (demo or real); the Full view keeps the submittal gate and progress collection.
const CHIP: Record<string, [string, string]> = { red: ['#FBE3DA', '#B63A20'], amber: ['#FBF1DC', '#8A6414'], green: ['#E3EEE6', '#2F6B4F'] };
const COLS = 'minmax(0, 1.25fr) 150px 84px 92px minmax(0, 1.35fr) 128px 120px';
const num = (v: unknown): number | null => { const n = parseFloat(String(v == null ? '' : v).replace('−', '-')); return isNaN(n) ? null : n; };
const dateOf = (dmy: string | null | undefined): number | null => { const m = /^(\d\d)\/(\d\d)\/(\d{4})/.exec(dmy || ''); return m ? Date.UTC(+m[3], +m[2] - 1, +m[1]) : null; };
const trendArrow = (t: Array<number | null | undefined> | undefined): [string, string, number] => {
  const v = (t || []).filter((x): x is number => x != null);
  if (v.length < 2) return ['→', 'var(--muted)', 0];
  const d = v[v.length - 1] - v[v.length - 2];
  return d > 0 ? ['↗', '#2F6B4F', 1] : d < 0 ? ['↘', '#B63A20', -1] : ['→', 'var(--muted)', 0];
};
const sign = (n: number): string => (n > 0 ? '+' : n < 0 ? '−' : '+') + Math.abs(n);

export function summarize(rows: PortfolioDashRow[]): PortfolioDashSummary {
  const ok = rows.filter(r => !r.error), bad = rows.length - ok.length;
  const scores = ok.map(r => num(r.score)).filter((x): x is number => x != null);
  const slips = ok.map(r => ({ n: num(r.slip), name: r.name })).filter((x): x is { n: number; name: string } => x.n != null);
  const p80 = ok.map(r => ({ t: dateOf(r.p80), d: r.p80 })).filter((x): x is { t: number; d: string } => x.t != null && x.d != null);
  const exp = ok.map(r => (r.exp && r.exp.props ? num(r.exp.props.wd) : null)).filter((x): x is number => x != null);
  const worst = slips.length ? slips.reduce((a, b) => (b.n > a.n ? b : a)) : null;
  return {
    count: rows.length, bad,
    avg: scores.length ? Math.round(scores.reduce((s, x) => s + x, 0) / scores.length) : null,
    down: ok.filter(r => trendArrow(r.trend)[2] < 0).length,
    worst, p80: p80.length ? p80.reduce((a, b) => (b.t > a.t ? b : a)).d : null, simulated: p80.length, ofN: ok.length,
    exposure: exp.length ? Math.round(exp.reduce((s, x) => s + x, 0) * 10) / 10 : null,
  };
}

const Tile = ({ label, v, sub, testid }: { label: string; v: ReactNode; sub: ReactNode; testid: string }): ReactElement => (
  <div className="kpi" data-testid={testid} style={{ minWidth: 0, flex: '1 1 0', height: 62 }}><span className="lbl">{label}</span><span className="v">{v}</span><span className="d" style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{sub}</span></div>
);

export default function PortfolioDash({ rows, shown, real, busy, onRefresh, onFull, toggle }: PortfolioDashProps): ReactElement {
  const S = summarize(rows);
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10, padding: '10px 14px 12px', minHeight: '100%', boxSizing: 'border-box' }} data-testid="portfolio-dash">
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        {toggle}
        <div style={{ flexGrow: 1 }} />
        {busy ? <span className="cap" data-testid="portfolio-progress">{tr('projects.refreshing_n_of_m', { done: busy.done, total: busy.total })}</span> : null}
        {real ? <button className="btn sm" type="button" disabled={!!busy} onClick={onRefresh}>↻ {tr('projects.refresh')}</button> : null}
      </div>
      <div style={{ display: 'flex', gap: 10 }} data-testid="portfolio-tiles">
        <Tile testid="pd-projects" label={tr('projects.projects')} v={S.count} sub={S.bad ? tr('projects.pd_could_not_read', { n: S.bad }) : tr('projects.pd_all_read')} />
        <Tile testid="pd-health" label={tr('projects.pd_average_health')} v={S.avg == null ? '—' : S.avg} sub={S.avg == null ? '—' : S.down ? '↘ ' + tr('projects.pd_down_on_previous', { n: S.down }) : tr('projects.pd_none_down')} />
        <Tile testid="pd-slip" label={tr('projects.pd_worst_slip')} v={S.worst ? sign(S.worst.n) + ' working days' : '—'} sub={S.worst ? S.worst.name : '—'} />
        <Tile testid="pd-p80" label={tr('projects.pd_latest_p80')} v={S.p80 || '—'} sub={tr('projects.pd_simulated_of', { k: S.simulated, n: S.ofN })} />
        <Tile testid="pd-exposure" label={tr('projects.pd_total_exposure')} v={S.exposure == null ? '—' : S.exposure + ' working days'} sub={tr('projects.pd_simulated_only')} />
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 360px', gap: 10, alignItems: 'start' }}>
        <div className="panel" style={{ display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
          <div className="ph"><span className="lbl">{tr('projects.portfolio')}</span><span style={{ fontSize: 11.5, color: 'var(--muted)' }}>{tr('projects.pd_caption')}</span></div>
          <div style={{ display: 'grid', gridTemplateColumns: COLS, gap: 10, alignItems: 'center', height: 28, padding: '0 14px', background: 'var(--card)' }}>
            {['project', 'pd_latest_version', 'pd_health', 'pd_slip', 'pd_next_milestone', 'pd_p80', 'pd_exposure'].map(k => <span key={k} className="mono" style={{ fontSize: 9.5, letterSpacing: '.1em', textTransform: 'uppercase', color: 'var(--muted)' }}>{tr('projects.' + k)}</span>)}
          </div>
          {shown.map((r) => r.error ? (
            <div key={r.key} data-testid="portfolio-row-failed" style={{ display: 'flex', alignItems: 'center', gap: 10, minHeight: 44, padding: '0 14px', background: 'var(--bad-soft)', borderTop: '1px solid var(--line)' }}>
              <div style={{ width: 210 }}><div style={{ fontSize: 12.5, fontWeight: 700 }}>{r.name}</div><div className="mono" style={{ fontSize: 9.5, color: 'var(--muted)' }}>{r.sub}</div></div>
              <span className="tag" style={{ background: '#FBE3DA', borderColor: 'var(--bad)', color: 'var(--bad-ink)' }}><span className="dot" style={{ background: 'var(--bad)' }} />{tr('projects.could_not_read_project')}</span>
              <span style={{ fontSize: 11, color: 'var(--muted)', flexGrow: 1, minWidth: 0 }}>{r.error}</span>
              {r.onRetry ? <button className="btn sm" type="button" onClick={r.onRetry}>{tr('projects.retry')}</button> : null}
            </div>
          ) : (() => {
            const [arr, col] = trendArrow(r.trend), [bg, fg] = CHIP[r.rag || ''] || CHIP.green;
            return (
              <div key={r.key} data-testid="portfolio-row" onClick={r.onOpen} style={{ display: 'grid', gridTemplateColumns: COLS, gap: 10, alignItems: 'center', minHeight: 44, padding: '0 14px', borderTop: '1px solid var(--line)', cursor: 'pointer' }} tabIndex={0} onKeyDown={keyActivate(r.onOpen)}>
                <div style={{ minWidth: 0 }}><div style={{ fontSize: 12.5, fontWeight: 700, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{r.name}</div><div className="mono" style={{ fontSize: 9.5, color: 'var(--muted)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{r.sub}</div></div>
                <span className="mono" style={{ fontSize: 11.5 }}>{r.rev} · {String(r.at || '').split(' ')[0]}</span>
                <span><b className="mono" style={{ fontSize: 14 }}>{r.score}</b> <span style={{ color: col, fontSize: 12 }} title={tr('projects.tip_score', { score: r.score ?? '—', trend: (r.trend || []).filter(x => x != null).join(' → ') })}>{arr}</span></span>
                <span><span className="mono" style={{ display: 'inline-block', background: bg, color: fg, borderRadius: 5, padding: '2px 8px', fontSize: 11, fontWeight: 700 }}>{r.slip}</span></span>
                <span style={{ fontSize: 11.5, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={r.ms + ' · ' + r.msSub}>{r.ms}{r.msSub ? ' · ' + String(r.msSub).split(' · ')[0] : ''}</span>
                {r.p80 ? <span className="mono" style={{ fontSize: 11.5 }}>{r.p80}</span> : <span style={{ fontSize: 11, color: 'var(--muted)' }}>{tr('projects.no_simulation')} · <button type="button" data-testid="run-simulation" onClick={e => { e.stopPropagation(); r.onRun && r.onRun(); }} style={{ padding: 0, border: 0, background: 'none', color: 'var(--ok-ink)', fontWeight: 700, textDecoration: 'underline', cursor: 'pointer', fontSize: 11 }}>{tr('projects.pd_run_simulation')}</button></span>}
                <span className="mono" style={{ fontSize: 11.5 }}>{r.p80 && r.exp && r.exp.props ? r.exp.props.wd : ''}</span>
              </div>);
          })())}
        </div>
        <div className="panel" style={{ display: 'flex', flexDirection: 'column' }}>
          <div className="ph"><span className="lbl">{tr('projects.pd_reading_the_row')}</span></div>
          <div style={{ padding: '9px 14px 12px', fontSize: 11.5, lineHeight: 1.45, color: 'var(--text-2)', display: 'flex', flexDirection: 'column', gap: 10 }}>
            <span>{tr('projects.pd_reading_text')}</span>
            <button type="button" className="btn ghost sm" style={{ alignSelf: 'flex-start', paddingLeft: 0, textDecoration: 'underline' }} onClick={onFull} data-testid="pd-open-gate">{tr('projects.pd_open_gate')}</button>
          </div>
        </div>
      </div>
    </div>);
}
