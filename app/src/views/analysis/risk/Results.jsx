import { fmtDate as fmtMoment } from '../../../analysis/parity/units.js';
import React from 'react';
import { RiskStyle, RunBar, RunStamp, isStale, storedRun, riskState, currentResult, unmodelledCount, fmtFinish, dayIndex, pctS, download, downloadPng, LOW_ITERATIONS } from './common.jsx';
import { percentiles, probBy, detRank, histogram, ssiTornado, crucialityTornado, costTornado, pathTable, mergeBias, PLEVELS, wdAt, confidenceResults, confidenceMd, magnitudeColor, CI_GRADIENT, TOP_CHOICES, topOf } from '../../../analysis/risk/sensitivity.js';
import { DEMO_CONF, DEMO_EVENTS, DEMO_SSI, DEMO_PATHS, DEMO_RUN } from '../../../analysis/risk/demo.js';
import { tr } from '../../../i18n/index.js';

// Risk · simulation results + paths (F24, F27–F28). Port of Risk.dc.html.
const G3 = { gridTemplateColumns: '58px repeat(3, minmax(0, 1fr))' };

export function riskTags(ctx) {
  const n = unmodelledCount(ctx);
  return <>
    <span className="tag warn"><span className="dot" />{tr('risk.unmodelled_deterministic_3', { n })}</span>
    <button className="btn cream ghost sm" type="button" style={{ height: 26, borderColor: 'transparent', color: 'var(--muted)' }} onClick={() => ctx.go('risk', 'inputs')}>{tr('risk.list')}</button>
  </>;
}
export const riskCaption = ctx => <span className="mono" style={{ fontSize: 10.5, color: 'var(--muted)' }}>{tr('risk.dd_dates', { rev: ctx.meta.rev, dataDate: ctx.meta.dataDate, v2: String(ctx.meta.dataDate).slice(6, 10) || '' })}</span>;

function Unit({ ctx, st }) {
  return <div className="seg cream" style={{ padding: 2 }}>{['d', 'h:mm', 'h:mm:ss'].map(u => <button key={u} type="button" style={{ height: 20 }} className={st.unit === u ? 'on' : ''} onClick={() => ctx.setAn('risk', { unit: u })}>{u}</button>)}</div>;
}

// T-45-07: the project finish from the hour-resolution CPM each iteration re-ran on native calendars.
function HourRow({ res }) {
  const s = res.hours.finish.filter(Number.isFinite).sort((a, b) => a - b);
  if (!s.length) return null;
  const q = p => fmtMoment(s[Math.min(s.length - 1, Math.floor(p * (s.length - 1)))], 'h:mm', { year4: true });
  return <div className="mono" style={{ padding: '4px 14px', fontSize: 10, color: 'var(--text-2)', borderTop: '1px dashed var(--line)' }} data-testid="risk-hours">
    {tr('risk.hour_cpm_row', { p10: q(0.1), p50: q(0.5), p90: q(0.9), det: fmtMoment(res.hours.det, 'h:mm', { year4: true }) })}</div>;
}

function Confidence({ ctx, st, res }) {
  let cols, rows, cpm, contract, meet, note;
  if (!res) ({ cols, rows, cpm, contract, meet } = DEMO_CONF);
  else {
    const k = res.tracked.slice(0, 3), P = k.map((_, i) => percentiles(res, i));
    const f = t => fmtFinish(ctx.startDate, t, st.unit);
    cols = k.map(id => `${id} ${res.names[id] || ''}`.trim());
    rows = PLEVELS.map(q => ['P' + q, ...P.map(p => f(p[q]))]);
    cpm = k.map(id => f(res.det.EF[id]));
    const c = st.contract;
    const cd = c && dayIndex(ctx.startDate, c.contractDate), ld = c && dayIndex(ctx.startDate, c.ldDate);
    contract = [c ? `${fmtFinish(ctx.startDate, cd + 1, 'd')} · LD ${fmtFinish(ctx.startDate, ld + 1, 'd')}` : tr('risk.set_in_exposure'), ...k.slice(1).map(() => '—')];
    meet = [[`${k[0]} contract`, c ? probBy(res, 0, cd) : null], [`${k[0]} LD date`, c ? probBy(res, 0, ld) : null], ...k.slice(1).map((id, i) => [`${id} CPM`, detRank(res, i + 1)])];
    note = c ? `dates from Contract/EoT register · EoT +${c.eotWd || 0} wd` : tr('risk.no_contract_eot_dates_enter_them_on');
  }
  const col = p => (p == null ? '#8A8264' : p < 0.3 ? '#B23A20' : p < 0.6 ? '#9A6E12' : '#2F6B4F');
  const bar = p => (p == null ? '#B3A88C' : p < 0.3 ? '#D9482B' : p < 0.6 ? '#C08A1E' : '#2F6B4F');
  const G = { gridTemplateColumns: `58px repeat(${cols.length}, minmax(0, 1fr))` };
  return (
    <div className="panel" style={{ display: 'flex', flexDirection: 'column', minHeight: 0, overflow: 'hidden' }} data-testid="risk-confidence">
      <div className="hd"><span className="lbl">{tr('risk.confidence_dates')}</span><span className="cap">P10–P90</span><div style={{ flexGrow: 1 }} />{res ? <button type="button" className="btn cream ghost sm" data-testid="risk-confidence-md" style={{ height: 20, padding: '0 4px' }} title={tr('risk.export_md_hint')} onClick={() => exportConfidenceMd(ctx, st, res)}>⤓ MD</button> : null}<Unit ctx={ctx} st={st} /></div>
      <div className="th" style={G}><span className="lbl">P</span>{cols.map(c => <span key={c} className="lbl" style={{ overflow: 'hidden', whiteSpace: 'nowrap', textOverflow: 'ellipsis' }}>{c}</span>)}</div>
      {rows.map(r => {
        const hi = r[0] === 'P80', bold = r[0] === 'P50' || r[0] === 'P90';
        return <div key={r[0]} className="tr mono" style={{ ...G, ...(hi ? { fontWeight: 700, background: 'var(--card)', boxShadow: 'inset 3px 0 0 #D9482B' } : bold ? { fontWeight: 600 } : {}) }} data-testid={'conf-' + r[0]}>
          <span style={hi || bold ? {} : { color: 'var(--muted)' }}>{r[0]}</span>{r.slice(1).map((x, i) => <span key={i}>{x}</span>)}</div>;
      })}
      <div className="tr mono" style={{ ...G, color: 'var(--muted)', borderTop: '1px solid var(--line)' }}><span>CPM</span>{cpm.map((x, i) => <span key={i}>{x}</span>)}</div>
      {res && res.hours ? <HourRow res={res} /> : null}
      <div className="tr mono" style={{ ...G, color: 'var(--bad-ink)' }}><span>{tr('risk.contract')}</span>{contract.map((x, i) => <span key={i}>{x}</span>)}</div>
      <div style={{ padding: '5px 14px 3px 14px', display: 'flex', alignItems: 'center', gap: 8 }}><span className="lbl">{tr('risk.p_meet_date')}</span><div style={{ flexGrow: 1 }} /><span className="mono" style={{ fontSize: 9.5, color: 'var(--muted)' }}>{note || tr('risk.dates_from_contract_eot_register_eot_4')}</span></div>
      <div style={{ padding: '2px 14px 6px 14px', display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 10 }}>
        {meet.slice(0, 4).map(([l, p]) => <div key={l} style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10.5 }}><span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{l}</span><b className="mono" style={{ color: col(p) }}>{pctS(p)}</b></div>
          <div className="trk"><i style={{ width: (p || 0) * 100 + '%', background: bar(p) }} /></div></div>)}
      </div>
    </div>
  );
}

// Histogram + cumulative curve with contract, LD, deterministic and P-markers (F27 task 2).
export function exportConfidenceMd(ctx, st, res) {
  const c = st.contract, cd = c && dayIndex(ctx.startDate, c.contractDate);
  const md = confidenceMd(confidenceResults(res, { targets: c ? { 0: cd } : {} }), { fmt: t => fmtFinish(ctx.startDate, t, 'd'), title: `${tr('risk.confidence_dates')} · ${ctx.meta.name} · ${ctx.meta.rev}` });
  download(`confidence-seed${res.seed}-${res.iterations}it.md`, md, 'text/markdown');
}
function Distribution({ ctx, st, res }) {
  const k = Math.min(st.distK || 0, res ? res.tracked.length - 1 : 2);
  const tabs = res ? res.tracked.slice(0, 3) : ['M060', 'M040', 'M050'];
  const seg = <div className="seg cream">{tabs.map((t, i) => <button key={t} type="button" className={i === k ? 'on' : ''} onClick={() => ctx.setAn('risk', { distK: i })}>{t}</button>)}</div>;
  const head = n => <div className="hd"><span className="lbl">{tr('risk.distribution', { v0: tabs[k] })}</span><span className="cap">{tr('risk.histogram_cumulative_iterations', { v0: n.toLocaleString('en-GB') })}</span><div style={{ flexGrow: 1 }} />{seg}</div>;
  if (!res) return <DemoDistribution head={head(DEMO_RUN.iterations)} />;
  const h = histogram(res, k, 24), n = res.iterations;
  const x0 = 36, x1 = 510, lo = h[0].from, hi = h[h.length - 1].to + 1;
  const X = t => x0 + (t - lo) / Math.max(1, hi - lo) * (x1 - x0);
  const maxN = Math.max(...h.map(b => b.n)), Y = c => 170 - c / maxN * 150;
  const c = st.contract, ld = c && k === 0 ? dayIndex(ctx.startDate, c.ldDate) : null, cd = c && k === 0 ? dayIndex(ctx.startDate, c.contractDate) : null;
  const P = percentiles(res, k), det = res.det.EF[res.tracked[k]];
  let cum = 0;
  const pts = [`${x0},170`, ...h.map(b => { cum += b.n; return `${X(b.to + 1).toFixed(1)},${(170 - cum / n * 150).toFixed(1)}`; })].join(' ');
  const bw = (x1 - x0) / h.length - 2;
  const f = t => fmtFinish(ctx.startDate, t, 'd');
  const mk = (t, label, color, y, opts = {}) => (t == null ? null : <g key={label}><line x1={X(t)} y1={y} x2={X(t)} y2="170" stroke={color} strokeDasharray={opts.solid ? undefined : opts.dash || '3 3'} strokeWidth={opts.w || 1} /><text x={X(t) + (opts.left ? -3 : 3)} y={y + 6} fontSize={opts.fs || 9} fill={color} fontWeight={opts.fw || 600} textAnchor={opts.left ? 'end' : 'start'}>{label}</text></g>);
  const ticks = [0, 0.25, 0.5, 0.75, 1].map(q => Math.round(lo + q * (hi - lo)));
  const late = ld != null ? (1 - probBy(res, 0, ld)) : null;
  const mb = mergeBias(res, 2);
  return (
    <div className="panel" style={{ display: 'flex', flexDirection: 'column', minHeight: 0, overflow: 'hidden' }} data-testid="risk-distribution">
      {head(n)}
      <div style={{ padding: '6px 12px 0px 8px' }}>
        <svg viewBox="0 0 520 188" width="100%" style={{ display: 'block', fontFamily: "var(--font-mono)" }}>
          <line x1="34" y1="170" x2="510" y2="170" stroke="var(--line-2)" /><line x1="34" y1="95" x2="510" y2="95" stroke="var(--card-2)" /><line x1="34" y1="20" x2="510" y2="20" stroke="var(--card-2)" />
          <text x="30" y="173" fontSize="8.5" fill="var(--dim)" textAnchor="end">0</text><text x="30" y="98" fontSize="8.5" fill="var(--dim)" textAnchor="end">{Math.round(maxN / 2)}</text><text x="30" y="23" fontSize="8.5" fill="var(--dim)" textAnchor="end">{maxN}</text>
          <text x="514" y="173" fontSize="8.5" fill="var(--dim)">0</text><text x="514" y="98" fontSize="8.5" fill="var(--dim)">50</text><text x="514" y="23" fontSize="8.5" fill="var(--dim)">100%</text>
          {h.map(b => <rect key={b.from} x={(X(b.from) + 1).toFixed(1)} y={Y(b.n).toFixed(1)} width={bw.toFixed(1)} height={(170 - Y(b.n)).toFixed(1)} fill={ld != null && b.to + 1 > ld + 1 ? '#EDB8A9' : '#B7CFC0'} />)}
          <polyline points={pts} fill="none" stroke="var(--ink)" strokeWidth="1.8" />
          {mk(cd != null ? cd + 1 : null, `contract ${f(cd + 1)} · ${pctS(probBy(res, 0, cd))}`, '#B23A20', 30, { left: true, dash: '1 2', fs: 8.5, fw: 400 })}
          {mk(P[10], `P10 ${f(P[10])}`, '#8A8264', 44, { left: true, dash: '2 3', fs: 8.5, fw: 400 })}
          {mk(ld != null ? ld + 1 : null, `LD date ${f(ld + 1)} · ${pctS(probBy(res, 0, ld))}`, '#D9482B', 18, { left: true, solid: true, w: 1.6 })}
          {mk(det, `det. ${fmtFinish(ctx.startDate, det)} · P${Math.round(detRank(res, k) * 100)}`, '#8A8264', 6, { left: true, dash: '2 3', fs: 8.5, fw: 400 })}
          {mk(P[50], `P50 ${f(P[50])}`, '#14332C', 6)}
          {mk(P[80], `P80 ${f(P[80])}`, '#14332C', 58, { fw: 700 })}
          {mk(P[90], `P90 ${f(P[90])}`, '#14332C', 78)}
          <circle cx={X(P[80])} cy={170 - 0.8 * 150} r="3" fill="var(--bad)" />
          {ticks.map(t => <text key={t} x={X(t)} y="184" fontSize="8.5" fill="var(--dim)" textAnchor="middle">{f(t)}</text>)}
        </svg>
      </div>
      <Legend />
      <div style={{ margin: '0px 14px 10px 14px', padding: '7px 10px', borderRadius: 8, background: 'var(--card)', fontSize: 11, lineHeight: 1.5, color: 'var(--text-2)' }}>
        <b>{tr('risk.merge_bias_2')}</b>{' '}{tr('risk.the_deterministic_finish_sits_at_p_p50', { v0: fmtFinish(ctx.startDate, det), v1: Math.round(detRank(res, k) * 100), v2: wdAt(res, P[50]) - wdAt(res, det) >= 0 ? '+' : '', v3: wdAt(res, P[50]) - wdAt(res, det), v4: wdAt(res, P[80]) - wdAt(res, det) >= 0 ? '+' : '', v5: wdAt(res, P[80]) - wdAt(res, det), v6: mb.length ? `: paths merge at ${mb.map(m => tr('risk.wd_at_p80', { id: m.id, name: m.name, gap: m.gap })).join(', ')}` : '', v7: late != null ? '' : '' })}
      </div>
    </div>
  );
}
function Legend() {
  return <div style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '4px 14px 6px 14px', fontSize: 10.5, color: 'var(--muted)' }} className="mono">
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}><i style={{ width: 10, height: 10, background: 'var(--line-2)', display: 'inline-block' }} />{tr('risk.on_or_before_ld_date')}</span>
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}><i style={{ width: 10, height: 10, background: 'var(--bad-soft)', display: 'inline-block' }} />{tr('risk.after_ld_date')}</span>
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}><i style={{ width: 14, height: 2, background: 'var(--ink)', display: 'inline-block' }} />{tr('risk.cumulative')}</span>
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}><i style={{ width: 2, height: 10, background: 'var(--bad)', display: 'inline-block' }} />{tr('risk.ld_date_register')}</span><span style={{ marginLeft: 'auto', color: 'var(--muted)' }}>{tr('risk.x_finish_day_working_days')}</span>
  </div>;
}
function DemoDistribution({ head }) {
  const g = [[36.0, 160.6], [56.6, 155.9], [77.2, 155.9], [97.8, 151.2], [118.4, 151.2], [139.0, 155.9], [159.6, 155.9], [180.2, 113.8], [200.8, 104.4]];
  const r = [[221.4, 57.5], [242.0, 20.0], [262.6, 76.2], [283.2, 85.6], [303.8, 76.2], [324.4, 132.5], [345.0, 141.9], [365.6, 141.9], [386.2, 141.9], [406.8, 151.2], [427.4, 155.9], [448.0, 160.6], [468.6, 162.5], [489.2, 163.4]];
  return (
    <div className="panel" style={{ display: 'flex', flexDirection: 'column', minHeight: 0, overflow: 'hidden' }} data-testid="risk-distribution">
      {head}
      <div style={{ padding: '6px 12px 0px 8px' }}>
        <svg viewBox="0 0 520 188" width="100%" style={{ display: 'block', fontFamily: "var(--font-mono)" }}>
          <line x1="34" y1="170" x2="510" y2="170" stroke="var(--line-2)" /><line x1="34" y1="95" x2="510" y2="95" stroke="var(--card-2)" /><line x1="34" y1="20" x2="510" y2="20" stroke="var(--card-2)" />
          <text x="30" y="173" fontSize="8.5" fill="var(--dim)" textAnchor="end">0</text><text x="30" y="98" fontSize="8.5" fill="var(--dim)" textAnchor="end">400</text><text x="30" y="23" fontSize="8.5" fill="var(--dim)" textAnchor="end">800</text>
          <text x="514" y="173" fontSize="8.5" fill="var(--dim)">0</text><text x="514" y="98" fontSize="8.5" fill="var(--dim)">50</text><text x="514" y="23" fontSize="8.5" fill="var(--dim)">100%</text>
          <g fill="var(--line-2)">{g.map(([x, y]) => <rect key={x} x={x} y={y} width="18.6" height={(170 - y).toFixed(1)} />)}</g>
          <g fill="var(--bad-soft)">{r.map(([x, y]) => <rect key={x} x={x} y={y} width="18.6" height={(170 - y).toFixed(1)} />)}</g>
          <polyline points="34,170 56.6,168.5 77.2,166.2 97.8,164.0 118.4,161.0 139.0,158.0 159.6,155.8 180.2,153.5 200.8,144.5 221.4,134.0 242.0,116.0 262.6,92.0 283.2,77.0 303.8,63.5 324.4,48.5 345.0,42.5 365.6,38.0 386.2,33.5 406.8,29.0 427.4,26.0 448.0,23.8 468.6,22.2 489.2,21.1 509.8,20.0" fill="none" stroke="var(--ink)" strokeWidth="1.8" />
          <line x1="139" y1="30" x2="139" y2="170" stroke="var(--bad)" strokeDasharray="1 2" /><text x="136" y="38" fontSize="8.5" fill="var(--bad)" textAnchor="end">{tr('risk.contract_29_11_8')}</text>
          <line x1="166.5" y1="44" x2="166.5" y2="170" stroke="var(--dim)" strokeDasharray="2 3" /><text x="163" y="52" fontSize="8.5" fill="var(--dim)" textAnchor="end">P10 03/12</text>
          <line x1="221.4" y1="18" x2="221.4" y2="170" stroke="var(--bad)" strokeWidth="1.6" /><text x="218" y="25" fontSize="9" fill="var(--bad)" fontWeight="600" textAnchor="end">{tr('risk.ld_date_05_12_24')}</text>
          <line x1="242" y1="6" x2="242" y2="170" stroke="var(--dim)" strokeDasharray="2 3" /><text x="239" y="12" fontSize="8.5" fill="var(--dim)" textAnchor="end">{tr('risk.det_06_12_17_00_p36')}</text>
          <line x1="260" y1="6" x2="260" y2="170" stroke="var(--ink)" strokeDasharray="3 3" /><text x="263" y="12" fontSize="9" fill="var(--ink)" fontWeight="600">P50 09/12</text>
          <line x1="322.3" y1="50" x2="322.3" y2="170" stroke="var(--ink)" strokeDasharray="3 3" /><text x="326" y="64" fontSize="9" fill="var(--ink)" fontWeight="700">P80 12/12</text>
          <line x1="379.3" y1="36" x2="379.3" y2="170" stroke="var(--ink)" strokeDasharray="3 3" /><text x="383" y="84" fontSize="9" fill="var(--ink)" fontWeight="600">P90 17/12</text>
          <circle cx="322.3" cy="50" r="3" fill="var(--bad)" />
          {[[46.3, '25/11'], [149.3, '02/12'], [252.3, '09/12'], [355.3, '16/12'], [458.3, '23/12']].map(([x, t]) => <text key={t} x={x} y="184" fontSize="8.5" fill="var(--dim)" textAnchor="middle">{t}</text>)}
        </svg>
      </div>
      <Legend />
      <div style={{ margin: '0px 14px 10px 14px', padding: '7px 10px', borderRadius: 8, background: 'var(--card)', fontSize: 11, lineHeight: 1.5, color: 'var(--text-2)' }}><b>{tr('risk.merge_bias_2')}</b>{' '}{tr('risk.the_deterministic_finish_06_12_17_00')}</div>
    </div>
  );
}

// Tornado panel (both kinds). rows: [{ label, sub, idx, onClick }]
export function tornadoSvg(title, method, rows, scale = 200) {
  const h = 30 + rows.length * 22, esc = t => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;');
  const body = rows.map((r, i) => `<text x="4" y="${34 + i * 22}" font-size="11">${esc(r.label)}</text><rect x="220" y="${24 + i * 22}" width="${Math.min(100, Math.abs(r.idx) * scale) * 2.4}" height="10" fill="${r.color}"/><text x="470" y="${34 + i * 22}" font-size="11" text-anchor="end">${r.idx.toFixed(2)}</text>`).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="480" height="${h}" font-family="var(--font-mono)"><text x="4" y="14" font-size="11" font-weight="700">${esc(title)} · ranked by ${esc(method)}</text>${body}</svg>`;
}
// Bars take their colour from their magnitude against the largest bar (green low → red high, the criticality scale).
const colourRows = rows => { const max = Math.max(0, ...rows.map(r => Math.abs(r.idx))); return rows.map(r => ({ ...r, color: magnitudeColor(r.idx, max) })); };
function Tornado({ title, cap, method, tagCls, tagStyle, head, rows: rows0, foot, top, onTop, switcher, scale = 200, empty }) {
  const rows = colourRows(rows0);
  return (
    <div className="panel" style={{ display: 'flex', flexDirection: 'column', minHeight: 0, overflow: 'hidden' }} data-testid={'tornado-' + method}>
      <div className="hd" style={{ flex: 'none', minWidth: 0, flexWrap: 'wrap', rowGap: 4 }}><span className="lbl" style={{ flex: 'none', whiteSpace: 'nowrap' }}>{title}</span><span className="cap" style={{ flex: 'none', whiteSpace: 'nowrap' }}>{cap}</span><div style={{ flexGrow: 1 }} />
        {switcher}
        {onTop ? <label className="mono" style={{ display: 'inline-flex', alignItems: 'center', gap: 3, fontSize: 10 }} title={tr('risk.top_n')}>{tr('risk.top_n')}
          <select aria-label={tr('risk.top_n')} data-testid={'tornado-top-' + method} value={top} onChange={e => onTop(+e.target.value)} style={{ height: 20, fontSize: 10.5 }}>{TOP_CHOICES.map(n => <option key={n} value={n}>{n}</option>)}</select></label> : null}
        {onTop ? <button type="button" className="btn cream ghost sm" style={{ height: 20, padding: '0 4px' }} onClick={() => download(`tornado-${method}.svg`, tornadoSvg(title, method, rows, scale), 'image/svg+xml')}>⤓ SVG</button> : null}
        {onTop ? <button type="button" className="btn cream ghost sm" style={{ height: 20, padding: '0 4px' }} onClick={() => downloadPng(`tornado-${method}.png`, tornadoSvg(title, method, rows, scale))}>⤓ PNG</button> : null}
        <span className={'tag sm ' + (tagCls || '')} style={{ flex: 'none', whiteSpace: 'nowrap', ...tagStyle }}>{tr('risk.ranked_by', { method })}</span></div>
      <div style={{ padding: '6px 14px 2px 14px', display: 'grid', gridTemplateColumns: '170px minmax(0, 1fr) 36px', gap: '0px 8px' }}><span className="lbl">{head}</span><span className="lbl">{method}</span><span className="lbl" style={{ textAlign: 'right' }}>{tr('risk.idx')}</span></div>
      <div style={{ padding: '0px 14px', display: 'flex', flexDirection: 'column' }}>
        {rows.length ? rows.map((r, i) => <div key={r.label} className={r.onClick ? 'click' : ''} onClick={r.onClick} style={{ display: 'grid', gridTemplateColumns: '170px minmax(0, 1fr) 36px', gap: 8, alignItems: 'center', height: 31, borderBottom: i < rows.length - 1 ? '1px solid var(--line)' : 0 }}>
          <div style={{ display: 'flex', flexDirection: 'column', lineHeight: 1.2, minWidth: 0 }}><span style={{ fontSize: 11.5, fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{r.label}</span><span className="mono" style={{ fontSize: 9.5, color: 'var(--muted)' }}>{r.sub}</span></div>
          <div className="trk"><i style={{ width: Math.min(100, Math.abs(r.idx) * scale) + '%', background: r.color }} /></div><span className="mono" style={{ fontSize: 11, textAlign: 'right' }}>{r.idx.toFixed(2)}</span></div>)
          : <div className="cap" style={{ padding: '10px 0' }}>{empty || tr('risk.nothing_to_rank_yet')}</div>}
      </div>
      <div style={{ flexGrow: 1 }} />
      {rows.length ? <div className="mono" data-testid="tornado-scale" style={{ padding: '6px 14px 0 14px', display: 'flex', alignItems: 'center', gap: 6, fontSize: 9.5, color: 'var(--muted)' }}>{tr('risk.rr_low')}<i style={{ width: 60, height: 6, borderRadius: 3, background: CI_GRADIENT, display: 'inline-block' }} />{tr('risk.rr_high')}<span>· {tr('risk.rr_bar_colour')}</span></div> : null}
      <div style={{ padding: '6px 14px 10px 14px', fontSize: 10.5, lineHeight: 1.45, color: 'var(--muted)' }} className="mono">{foot}</div>
    </div>
  );
}

// Activity bar click (T-48-11): select the activity and open it in the Gantt; without a Gantt hook, the inputs row.
export function ganttPick(ctx, id) {
  ctx.setAn('risk', { focus: id });
  if (ctx.select) ctx.select(id);
  if (ctx.showInGantt) ctx.showInGantt([id], id); else ctx.go('risk', 'inputs');
}
export function EventTornado({ ctx, st, res }) {
  const top = topOf(st.topN);
  const onTop = n => ctx.setAn('risk', { topN: topOf(n) });
  if (!res) return <Tornado title={tr('risk.risk_events')} cap={tr('risk.schedule_tornado')} method="cruciality" tagCls="fl" head={tr('risk.event_mapped_to')} top={top} onTop={onTop}
    rows={DEMO_EVENTS.map(([l, s, x]) => ({ label: l, sub: s, idx: x, onClick: () => ctx.go('risk', 'register') }))}
    foot={tr('risk.cruciality_share_of_iterations_in_which')} />;
  const reg = new Map(st.register.map(r => [r.id, r]));
  const rows = crucialityTornado(res, top).map(e => ({ label: `${e.id} ${(reg.get(e.id) || {}).title || ''}`, sub: `${e.acts[0]} ${res.names[e.acts[0]] || ''} · p ${Math.round(e.prob * 100)}%`, idx: e.cruciality, onClick: () => { ctx.setAn('risk', { focus: e.id }); ctx.go('risk', 'register'); } }));
  return <Tornado title={tr('risk.risk_events')} cap={tr('risk.schedule_tornado')} method="cruciality" tagCls="fl" head={tr('risk.event_mapped_to')} rows={rows} top={top} onTop={onTop}
    foot={tr('risk.cruciality_share_of_iterations_in_which_2', { length: rows.length, length_: res.events.length })} />;
}
export function SsiTornado({ ctx, st, res }) {
  const top = topOf(st.topN);
  const onTop = n => ctx.setAn('risk', { topN: topOf(n) });
  const kind = (ctx.an.risk && ctx.an.risk.tornado) || 'time';
  const switcher = res ? <div className="seg cream" data-testid="tornado-switch">{[['time', tr('risk.time')], ['cost', tr('risk.cost')]].map(([k, l]) => <button key={k} type="button" className={kind === k ? 'on' : ''} onClick={() => ctx.setAn('risk', { tornado: k })}>{l}</button>)}</div> : null;
  if (res && kind === 'cost') {
    const rows = costTornado(res, top).map(t => ({ label: `${t.id} ${t.kind === 'event' ? ((st.register.find(r => r.id === t.id) || {}).title || '') : t.name || ''}`, sub: t.kind, idx: t.r, onClick: () => (t.kind === 'event' ? (ctx.setAn('risk', { focus: t.id }), ctx.go('risk', 'register')) : ganttPick(ctx, t.id)) }));
    return <Tornado title={tr('risk.cost_drivers')} cap={tr('risk.cost_tornado')} method="|r|" tagStyle={{ color: 'var(--bad-ink)', borderColor: '#E8B9AC' }} head={tr('risk.activity')} rows={rows} top={top} onTop={onTop} switcher={switcher} scale={100}
      empty={res.hasCost ? null : tr('risk.cost_tornado_no_cost')} foot={tr('risk.cost_tornado_foot', { n: res.iterations.toLocaleString('en-GB') })} />;
  }
  if (!res) return <Tornado title={tr('risk.duration_uncertainty')} cap={tr('risk.schedule_tornado')} method="SSI" tagStyle={{ color: 'var(--text)', borderColor: 'var(--line-2)' }} head={tr('risk.activity_o_ml_p_wd')} top={top} onTop={onTop}
    rows={DEMO_SSI.map(([l, s, x]) => ({ label: l, sub: s, idx: x, onClick: () => ctx.go('risk', 'inputs') }))}
    foot={tr('risk.ssi_criticality_index_activity_project')} />;
  const rows = ssiTornado(res, top).map(t => { const i = st.inputs[t.id] || {}; return { label: `${t.id} ${t.name}`, sub: `${i.o} / ${i.ml} / ${i.p} · CI ${pctS(t.ci)}`, idx: t.ssi, onClick: () => ganttPick(ctx, t.id) }; });
  return <Tornado title={tr('risk.duration_uncertainty')} cap={tr('risk.schedule_tornado')} method="SSI" tagStyle={{ color: 'var(--text)', borderColor: 'var(--line-2)' }} head={tr('risk.activity_o_ml_p_wd')} rows={rows} top={top} onTop={onTop} switcher={switcher}
    foot={tr('risk.ssi_criticality_index_activity_project_2', { length: (res.unmodelled || []).length })} />;
}

// Driving paths with criticality index and hidden-critical flags (F28). Before a run: heuristic only.
const PG = { gridTemplateColumns: '34px minmax(0, 1fr) 150px 70px 70px 170px 120px' };
// Thresholds and text filter for the criticality tables (Risk › Paths), kept in the analysis bag.
export const pathThresholds = ctx => ({ nc: 10, hidden: 10, gap: 1, q: '', ...((ctx.an.risk || {}).thr || {}) });

export function PathsPanel({ ctx, res, style, top = 4 }) {
  const n = res ? res.iterations : DEMO_RUN.iterations;
  let rows, other, hidden;
  if (!res) { rows = DEMO_PATHS; other = { count: 3, index: 0.01 }; hidden = DEMO_PATHS[1]; }
  else {
    const thr = pathThresholds(ctx), q = thr.q.trim().toLowerCase();
    const t = pathTable(res, top, thr.hidden / 100);
    if (q) t.rows = t.rows.filter(p => p.acts.some(id => (id + ' ' + (res.names[id] || '')).toLowerCase().includes(q)));
    rows = t.rows.map(p => ({ ...p, path: p.acts.join(' › '), terminal: `${p.terminal} ${res.names[p.terminal] || ''}`, flag: p.hidden ? 'hidden' : p.critical ? 'critical' : null }));
    other = t.other; hidden = rows.find(r => r.flag === 'hidden');
  }
  return (
    <div className="panel" style={{ display: 'flex', flexDirection: 'column', minHeight: 0, overflow: 'hidden', ...style }} data-testid="risk-paths">
      <div className="hd"><span className="lbl">{tr('risk.driving_paths')}</span><span className="cap">{tr('risk.criticality_index_iterations_remaining', { v0: n.toLocaleString('en-GB'), v1: String(ctx.meta.dataDate).slice(0, 5) })}</span><div style={{ flexGrow: 1 }} /><span className="tag sm">{tr('risk.near_critical_10_wd_tf')}</span><button className="btn cream ghost sm" type="button" onClick={() => { ctx.go('risk', 'paths'); }}>{tr('risk.colour_gantt_by_index')}</button></div>
      <div className="th" style={PG}><span className="lbl">#</span><span className="lbl">{tr('risk.path_predecessor_successor')}</span><span className="lbl">{tr('risk.terminal')}</span><span className="lbl">{tr('risk.remaining')}</span><span className="lbl">{tr('risk.det_tf')}</span><span className="lbl">{tr('risk.criticality_index')}</span><span className="lbl">{tr('risk.flag')}</span></div>
      {rows.map(r => {
        const hid = r.flag === 'hidden';
        return <div key={r.n} className="tr" style={{ ...PG, height: 26, ...(hid ? { background: 'var(--bad-soft)', boxShadow: 'inset 3px 0 0 #D9482B' } : {}) }} data-testid={hid ? 'path-hidden' : undefined}>
          <span className="mono" style={{ color: hid ? 'var(--bad-ink)' : 'var(--muted)' }}>{r.n}</span><button type="button" className="lnk mono" style={{ fontSize: 10.5, textAlign: 'left', padding: 0, border: 0, background: 'none', cursor: 'pointer', color: 'inherit' }} title={tr('forensics.show_in_gantt')} data-testid="risk-path-gantt" onClick={() => ctx.showInGantt && ctx.showInGantt(r.acts || r.path.split(' › '), '#' + r.n + ' ' + r.terminal)}>{r.path}</button><span>{r.terminal}</span><span className="mono">{r.remaining} wd</span>
          {hid ? <b className="mono" style={{ color: 'var(--bad-ink)' }}>+{r.tf}</b> : <span className="mono">{r.tf > 0 ? '+' + r.tf : r.tf}</span>}
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}><div className="trk" style={{ flexGrow: 1 }}><i style={{ width: r.index * 100 + '%', background: hid ? '#D9482B' : r.flag === 'critical' ? '#14332C' : '#8A8264' }} /></div><b className="mono" style={{ fontSize: 11, width: 32, textAlign: 'right', ...(hid ? { color: '#B23A20' } : {}) }}>{pctS(r.index)}</b></div>
          <span>{hid ? <span className="tag fl sm"><span className="dot" />{tr('risk.hidden_critical')}</span> : r.flag === 'critical' ? <span className="tag sm" style={{ color: '#16261F' }}>{tr('risk.critical')}</span> : <span className="mono" style={{ color: '#B3A88C' }}>—</span>}</span></div>;
      })}
      {!rows.length ? <div className="cap" style={{ padding: '8px 14px' }} data-testid="risk-paths-empty">{tr('risk.no_path_matches_the_filter')}</div> : null}
      {other.count ? <div className="tr" style={{ ...PG, height: 26, color: 'var(--muted)' }}><span className="mono">…</span><span>{tr('risk.other_paths', { count: other.count })}</span><span /><span /><span /><div style={{ display: 'flex', alignItems: 'center', gap: 8 }}><div className="trk" style={{ flexGrow: 1 }}><i style={{ width: Math.max(1, other.index * 100) + '%', background: 'var(--line-2)' }} /></div><b className="mono" style={{ fontSize: 11, width: 32, textAlign: 'right' }}>{pctS(other.index)}</b></div><span /></div> : null}
      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)', gap: 10, padding: '10px 14px 10px 14px' }}>
        {hidden ? <div style={{ border: '1px solid var(--bad-line)', borderRadius: 8, padding: '8px 12px', background: '#FBF1EC', fontSize: 11.5, lineHeight: 1.5, color: 'var(--text-2)' }}><span className="lbl" style={{ color: 'var(--bad-ink)' }}>{tr('risk.hidden_critical_path', { n: hidden.n })}</span><br />{tr('risk.deterministic_float')}{' '}<b>+{hidden.tf} wd</b>{tr('risk.yet_it_drove_completion_in')}{' '}<b>{pctS(hidden.index)}</b>{' '}{tr('risk.of_iterations_of', { v0: Math.round(hidden.index * n).toLocaleString('en-GB'), v1: n.toLocaleString('en-GB'), v2: res ? '' : tr('risk.wet_weather_on_a1200_cladding_and_the') })}</div>
          : <div style={{ border: '1px solid var(--line)', borderRadius: 8, padding: '8px 12px', background: 'var(--card)', fontSize: 11.5, lineHeight: 1.5, color: 'var(--text-2)' }}><span className="lbl">{tr('risk.hidden_critical_2')}</span><br />{tr('risk.no_path_with_positive_float_drove')}</div>}
        <div style={{ border: '1px solid var(--line)', borderRadius: 8, padding: '8px 12px', background: 'var(--card)', fontSize: 11.5, lineHeight: 1.5, color: 'var(--text-2)' }}><span className="lbl">{tr('risk.index_vs_heuristic')}</span><br />{tr('risk.these_indices_come_only_from_iterations')}{' '}<b>{tr('risk.criticality_heuristic_2')}</b>{' '}{tr('risk.per_wbs_chain_labelled_as_such')}</div>
      </div>
    </div>
  );
}

// The low-iteration warning uses mcPool.js's LOW_ITERATIONS (10,000, the default count), the same floor the run bar warns at.
// After a reload the session run is gone; the results store still holds the version's last run (confidence
// records only). Show those P-values, flagged out of date when the schedule changed; rerun for the charts.
export function SavedRun({ ctx, st, row }) {
  const f = t => fmtFinish(ctx.startDate, t, st.unit), c = row.confidence || { rows: [] };
  const G = { gridTemplateColumns: 'minmax(0, 1.4fr) repeat(4, minmax(0, 1fr)) 70px' };
  return <div style={{ padding: '10px 14px', display: 'flex', flexDirection: 'column', gap: 10 }}>
    {isStale(ctx, row) ? <div className="panel" style={{ padding: '8px 14px', fontSize: 11.5, borderColor: '#D9B868', background: 'var(--panel)' }} data-testid="risk-out-of-date">{tr('risk.results_out_of_date')}</div> : null}
    <div className="panel" style={{ overflow: 'hidden' }} data-testid="risk-saved-run">
      <div className="hd"><span className="lbl">{tr('risk.saved_run')}</span><span className="cap">{tr('risk.saved_run_cap', { at: String(row.at || '').slice(0, 16).replace('T', ' '), n: (c.iterations || 0).toLocaleString('en-GB'), seed: c.seed ?? '—' })}</span></div>
      <div className="th" style={G}><span className="lbl">{tr('risk.finish')}</span>{[10, 50, 80, 90].map(q => <span key={q} className="lbl">P{q}</span>)}<span className="lbl">{tr('risk.p_meet_date')}</span></div>
      {c.rows.map(r => <div key={r.id} className="tr mono" style={G} data-testid={'saved-' + r.id}><span style={{ overflow: 'hidden', whiteSpace: 'nowrap', textOverflow: 'ellipsis' }}>{r.name}</span>{[10, 50, 80, 90].map(q => <span key={q}>{f(r.p[q])}</span>)}<span>{pctS(r.probTarget)}</span></div>)}
      <div className="cap" style={{ padding: '6px 14px 8px' }}>{tr('risk.saved_run_note')}</div>
    </div>
  </div>;
}


export default function Results({ ctx }) {
  const st = riskState(ctx), res = currentResult(ctx, st), saved = res || ctx.isDemo ? null : storedRun(ctx, st.mode);
  return (
    <div className="rk" style={{ display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0 }} data-testid="risk-results">
      <RiskStyle />
      <RunBar ctx={ctx} note={tr('risk.cpm_on_native_calendars_whole_working')}><RunStamp ctx={ctx} res={res} /></RunBar>
      {!res && !ctx.isDemo && saved ? <SavedRun ctx={ctx} st={st} row={saved} /> : null}
      {!res && !ctx.isDemo && !saved ? <div className="panel" style={{ margin: '10px 14px' , padding: 14 }}><span className="lbl">{tr('risk.no_run_yet_2')}</span><div className="cap" style={{ marginTop: 6 }}>{tr('risk.enter_o_ml_p_on_inputs_or_apply_a', { v0: ctx.parity.state !== 'passed' ? tr('risk.parity_has_not_passed_for_this_revision') : '' })}</div></div> : null}
      {res && isStale(ctx, res) ? <div className="panel" style={{ margin: '10px 14px 0', padding: '8px 14px', fontSize: 11.5, borderColor: '#D9B868', background: 'var(--panel)' }} data-testid="risk-out-of-date">{tr('risk.results_out_of_date')}</div> : null}
      {res && res.iterations < LOW_ITERATIONS ? <div className="panel" style={{ margin: '10px 14px 0', padding: '8px 14px', fontSize: 11.5, borderColor: '#D9B868', background: 'var(--panel)' }} data-testid="risk-low-iterations">{tr('risk.low_iterations', { n: res.iterations.toLocaleString('en-GB'), min: LOW_ITERATIONS.toLocaleString('en-GB') })}</div> : null}
      {res || ctx.isDemo ? <div style={{ display: 'grid', gridTemplateColumns: '430px minmax(0, 1fr) 400px', gridTemplateRows: 'minmax(0, 1fr) minmax(0, 1fr)', gap: 10, padding: '10px 14px 12px 14px', flexGrow: 1, minHeight: 0 }}>
        <Confidence ctx={ctx} st={st} res={res} />
        <Distribution ctx={ctx} st={st} res={res} />
        <EventTornado ctx={ctx} st={st} res={res} />
        <PathsPanel ctx={ctx} res={res} style={{ gridColumn: '1 / 3' }} />
        <SsiTornado ctx={ctx} st={st} res={res} />
      </div> : null}
    </div>
  );
}
Results.caption = riskCaption;
Results.tags = riskTags;
