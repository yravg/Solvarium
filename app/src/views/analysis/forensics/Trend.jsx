import React, { useMemo, useState } from 'react';
import './forensics.css';
import { usePrepped, projectKey } from './useRevisions.js';
import { fxCaption } from './Compare.jsx';
import { trendSeries } from '../../../analysis/forensics/trend.js';
import { MIP_WINDOW } from '../../../analysis/forensics/windows.js';
import { loadRegister } from '../../../analysis/forensics/eot.js';
import { finishActivity, dm, dmy, sgn } from '../../../analysis/forensics/rev.js';
import { TREND } from '../../../analysis/forensics/demo.js';

// F17 · trend and forecasting across revisions. No artboard of its own: built from the Windows/Compare panel language.
const INK = '#14332C', MUT = '#8A8264', UP = '#B4412A', GRID = '#EFE6D4', AMB = '#9A6B12';
const f2 = (v) => (v == null ? '—' : v.toFixed(2));
const pct = (v) => (v == null ? '—' : Math.round(v * 100) + '%');

// one small chart over the revisions: lines (or bars) with a dashed reference and a data-date cursor
function Chart({ title, cap, series, pts, sel, pick, refY, bars, fmt, testid }) {
  const W = 440, H = 120, L = 34, R = 8, T = 10, B = 18, n = pts.length;
  const all = series.flatMap(s => pts.map(s.v)).concat(refY == null ? [] : [refY]).filter(v => v != null);
  let lo = Math.min(...all, bars ? 0 : Infinity), hi = Math.max(...all);
  if (!all.length) { lo = 0; hi = 1; }
  if (hi === lo) { hi += 1; lo -= bars ? 0 : 1; }
  const pad = (hi - lo) * 0.08; if (!bars) lo -= pad; hi += pad;
  const x = (i) => L + (n <= 1 ? (W - L - R) / 2 : (i * (W - L - R)) / (n - 1));
  const y = (v) => T + (H - T - B) * (1 - (v - lo) / (hi - lo));
  const bw = Math.max(4, Math.min(22, (W - L - R) / Math.max(1, n) - 6));
  return (
    <div className="panel" style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }} data-testid={testid}>
      <div className="ph"><span className="lbl">{title}</span><span className="cap">{cap}</span></div>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" style={{ display: 'block', fontFamily: "'IBM Plex Mono', monospace", fontSize: 10 }}>
        {[lo, (lo + hi) / 2, hi].map((v, k) => <g key={k}><line x1={L} x2={W - R} y1={y(v)} y2={y(v)} stroke={GRID} /><text x={L - 4} y={y(v) + 3} textAnchor="end" fill={MUT}>{fmt(v)}</text></g>)}
        {refY != null && <line x1={L} x2={W - R} y1={y(refY)} y2={y(refY)} stroke={INK} strokeDasharray="4 3" strokeWidth="1" />}
        {n ? <line x1={x(sel)} x2={x(sel)} y1={T - 4} y2={H - B} stroke={UP} strokeWidth="1" /> : null}
        {pts.map((p, i) => <text key={i} x={x(i)} y={H - 5} textAnchor="middle" fill={i === sel ? INK : MUT} fontWeight={i === sel ? 600 : 400}>{p.label.replace(/^rev\s*/, 'r')}</text>)}
        {series.map((s, si) => {
          const xs = pts.map((p, i) => [i, s.v(p)]).filter(([, v]) => v != null);
          if (bars) return xs.map(([i, v]) => <rect key={si + '-' + i} x={x(i) - bw / 2} width={bw} y={Math.min(y(v), y(0))} height={Math.max(1, Math.abs(y(0) - y(v)))} fill={i === sel ? UP : s.c} onClick={() => pick(i)} style={{ cursor: 'pointer' }}><title>{pts[i].label + ' · ' + fmt(v)}</title></rect>);
          return <g key={si}>
            <polyline points={xs.map(([i, v]) => x(i) + ',' + y(v)).join(' ')} fill="none" stroke={s.c} strokeWidth="1.8" strokeDasharray={s.dash} />
            {xs.map(([i, v]) => <circle key={i} cx={x(i)} cy={y(v)} r={i === sel ? 4 : 3} fill={i === sel ? UP : '#FBF7EE'} stroke={s.c} strokeWidth="1.5" onClick={() => pick(i)} style={{ cursor: 'pointer' }}><title>{pts[i].label + ' · ' + s.name + ' ' + fmt(v)}</title></circle>)}
          </g>;
        })}
      </svg>
      {series.length > 1 && <div className="foot" style={{ paddingTop: 2 }}>{series.map(s => <span key={s.name} className="mono" style={{ fontSize: 9.5, color: s.c }}>{s.dash ? '╌' : '—'} {s.name}</span>)}</div>}
    </div>
  );
}

// S-curve over time: baseline planned curve, actual count at each data date, cursor at the selected data date
function SCurve({ t, sel, pick }) {
  const W = 440, H = 120, L = 34, R = 8, T = 10, B = 18, pts = t.points;
  const tMax = Math.max(1, ...t.curve.map(c => c.t), ...pts.map(p => p.at));
  const x = (d) => L + (d * (W - L - R)) / tMax, y = (v) => T + (H - T - B) * (1 - v / Math.max(1, t.total));
  const step = [[0, 0]]; t.curve.forEach(c => { step.push([c.t, step[step.length - 1][1]], [c.t, c.n]); });
  const s = pts[sel];
  return (
    <div className="panel" style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }} data-testid="fx-trend-scurve">
      <div className="ph"><span className="lbl">S-curve</span><span className="tag sm">{t.basis}</span><span className="cap">completed activities · baseline {t.baseline}</span></div>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" style={{ display: 'block', fontFamily: "'IBM Plex Mono', monospace", fontSize: 10 }}>
        {[0, Math.round(t.total / 2), t.total].map((v, k) => <g key={k}><line x1={L} x2={W - R} y1={y(v)} y2={y(v)} stroke={GRID} /><text x={L - 4} y={y(v) + 3} textAnchor="end" fill={MUT}>{v}</text></g>)}
        <polyline points={step.map(([a, b]) => x(a) + ',' + y(b)).join(' ')} fill="none" stroke={INK} strokeWidth="1.4" strokeDasharray="4 3" />
        <polyline points={pts.map(p => x(p.at) + ',' + y(p.actual)).join(' ')} fill="none" stroke={AMB} strokeWidth="1.8" />
        {s && <line x1={x(s.at)} x2={x(s.at)} y1={T - 4} y2={H - B} stroke={UP} />}
        {pts.map((p, i) => <circle key={i} cx={x(p.at)} cy={y(p.actual)} r={i === sel ? 4 : 3} fill={i === sel ? UP : '#FBF7EE'} stroke={AMB} strokeWidth="1.5" onClick={() => pick(i)} style={{ cursor: 'pointer' }}><title>{p.label + ' · DD ' + dm(p.dd) + ' · ' + p.actual + ' of ' + p.planned + ' planned'}</title></circle>)}
        <text x={L} y={H - 5} fill={MUT}>{dm(t.blStart)}</text><text x={W - R} y={H - 5} textAnchor="end" fill={MUT}>{dm(t.blFin)}</text>
      </svg>
      <div className="foot" style={{ paddingTop: 2 }}><span className="mono" style={{ fontSize: 9.5, color: INK }}>╌ baseline planned</span><span className="mono" style={{ fontSize: 9.5, color: AMB }}>— actual</span></div>
    </div>
  );
}

const G = '64px 52px 60px 60px 52px 52px 52px 58px 64px 50px 54px';
export default function Trend({ ctx }) {
  const { revs, loading } = usePrepped(ctx);
  const key = projectKey(ctx);
  const t = useMemo(() => {
    if (ctx.isDemo) return TREND;
    if (!revs.length) return null;
    const reg = loadRegister(key), fid = finishActivity(revs[revs.length - 1]);
    const m = reg && reg.milestones.find(x => x.act === fid && x.contract);
    try { return trendSeries(revs, m ? m.contract : null); } catch { return null; }
  }, [ctx.isDemo, revs, key]);
  const [pick, setPick] = useState(null);
  if (!ctx.isDemo && loading) return <div className="fx"><div className="panel" style={{ padding: 14 }}><span className="cap">Loading revisions…</span></div></div>;
  if (!t || t.points.length < 2) return <div className="fx" data-testid="fx-trend"><div className="panel" style={{ padding: 14 }}><span className="cap">Save at least two versions of this project to see trends across revisions.</span></div></div>;
  const P = t.points, sel = pick == null || pick >= P.length ? P.length - 1 : pick, s = P[sel];
  const charts = [
    { title: 'SPI(t) and BEI', cap: 'earned schedule · 1.00 = on plan', refY: 1, fmt: f2, series: [{ name: 'SPI(t)', v: p => p.spit, c: INK }, { name: 'BEI', v: p => p.bei, c: AMB, dash: '5 3' }] },
    { title: 'CPLI', cap: '(CPL + TF) ÷ CPL · 1.00 = on the contract date', refY: 1, fmt: f2, series: [{ name: 'CPLI', v: p => p.cpli, c: INK }] },
    { title: 'TF on the finish', cap: `${t.finishId} vs contract ${dm(t.contract)} · wd`, refY: 0, fmt: v => sgn(Math.round(v)), series: [{ name: 'TF', v: p => p.tf, c: INK }] },
    { title: 'Forecast finish Δ', cap: `vs baseline ${dm(t.blFin)} · wd`, refY: 0, fmt: v => sgn(Math.round(v)), series: [{ name: 'Δ', v: p => p.dFinish, c: UP }] },
    { title: 'Critical path volatility', cap: 'entered + left ÷ critical in either', fmt: pct, bars: true, series: [{ name: 'volatility', v: p => p.volatility, c: '#C9BFA6' }] },
  ];
  return (
    <div className="fx" data-testid="fx-trend">
      <div className="panel" style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '9px 12px' }}>
        <span className="lbl">Trend and forecasting</span><span className="tag sm ink">{MIP_WINDOW}</span>
        <span className="cap">{P.length} revisions · baseline {t.baseline} · contract {dmy(t.contract)} {t.contractFromRegister ? '(EoT register)' : '(no register entry for ' + t.finishId + ' · baseline finish used)'}</span>
        <div style={{ flexGrow: 1 }} />
        <span className="mono" style={{ fontSize: 10, color: MUT }}>click any point to move the data-date cursor</span>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 10 }}>
        <SCurve t={t} sel={sel} pick={setPick} />
        {charts.map(c => <Chart key={c.title} {...c} pts={P} sel={sel} pick={setPick} testid={'fx-trend-' + c.title.split(' ')[0].toLowerCase()} />)}
      </div>
      <div className="panel" style={{ display: 'flex', flexDirection: 'column', minHeight: 0, overflow: 'hidden' }}>
        <div className="ph"><span className="lbl">Per revision</span><span className="cap">selected {s.label} · DD {dmy(s.dd)} · finish {dmy(s.finish)}</span><div style={{ flexGrow: 1 }} />
          <button className="btn ghost sm" type="button" onClick={() => ctx.go('forensics', 'compare')}>Compare revisions →</button>
          <button className="btn ghost sm" type="button" onClick={() => ctx.go('forensics', 'windows')}>Update windows →</button></div>
        <div className="r h" style={{ gridTemplateColumns: G }}><span>Revision</span><span>DD</span><span style={{ textAlign: 'right' }}>Planned</span><span style={{ textAlign: 'right' }}>Actual</span><span style={{ textAlign: 'right' }}>BEI</span><span style={{ textAlign: 'right' }}>SPI(t)</span><span style={{ textAlign: 'right' }}>CPLI</span><span style={{ textAlign: 'right' }}>TF</span><span style={{ textAlign: 'right' }}>Finish Δ</span><span style={{ textAlign: 'right' }}>Crit.</span><span style={{ textAlign: 'right' }}>Volat.</span></div>
        <div style={{ overflow: 'auto' }}>
          {P.map((p, i) => (
            <div key={p.label + i} className="r click" onClick={() => setPick(i)} style={{ gridTemplateColumns: G, background: i === sel ? '#EFE6D4' : undefined, fontWeight: i === sel ? 600 : undefined }}>
              <span>{p.label}</span><span className="num">{dm(p.dd)}</span>
              <span className="num" style={{ textAlign: 'right' }}>{p.planned}</span><span className="num" style={{ textAlign: 'right' }}>{p.actual}</span>
              <span className="num" style={{ textAlign: 'right' }}>{f2(p.bei)}</span><span className="num" style={{ textAlign: 'right' }}>{f2(p.spit)}</span><span className="num" style={{ textAlign: 'right' }}>{f2(p.cpli)}</span>
              <span className={'num' + (p.tf < 0 ? ' up' : '')} style={{ textAlign: 'right' }}>{sgn(p.tf)}</span><span className={'num' + (p.dFinish > 0 ? ' up' : '')} style={{ textAlign: 'right' }}>{sgn(p.dFinish)}</span>
              <span className="num" style={{ textAlign: 'right' }}>{p.critical}</span><span className="num" style={{ textAlign: 'right' }}>{pct(p.volatility)}</span>
            </div>
          ))}
        </div>
        <div className="foot"><span>{t.basis} · planned = baseline finishes before the data date · SPI(t) = ES ÷ AT · TF and Δ in working days, never money</span></div>
      </div>
    </div>
  );
}
Trend.caption = fxCaption;
