import React from 'react';
import { RiskStyle, RunBar, RunStamp, riskState, currentResult, unmodelledCount, fmtFinish, dayIndex, pctS, download } from './common.jsx';
import { percentiles, probBy, detRank, histogram, ssiTornado, crucialityTornado, pathTable, mergeBias, PLEVELS, wdAt } from '../../../analysis/risk/sensitivity.js';
import { DEMO_CONF, DEMO_EVENTS, DEMO_SSI, DEMO_PATHS, DEMO_RUN } from '../../../analysis/risk/demo.js';

// Risk · simulation results + paths (F24, F27–F28). Port of Risk.dc.html.
const G3 = { gridTemplateColumns: '58px repeat(3, minmax(0, 1fr))' };

export function riskTags(ctx) {
  const n = unmodelledCount(ctx);
  return <>
    <span className="tag warn"><span className="dot" />{n} unmodelled · deterministic</span>
    <button className="btn cream ghost sm" type="button" style={{ height: 26, borderColor: 'transparent', color: '#8A8264' }} onClick={() => ctx.go('risk', 'inputs')}>list ▸</button>
  </>;
}
export const riskCaption = ctx => <span className="mono" style={{ fontSize: 10.5, color: '#8A8264' }}>{ctx.meta.rev} · DD {ctx.meta.dataDate} · dates {String(ctx.meta.dataDate).slice(6, 10) || ''}</span>;

function Unit({ ctx, st }) {
  return <div className="seg cream" style={{ padding: 2 }}>{['d', 'h:mm', 'h:mm:ss'].map(u => <button key={u} type="button" style={{ height: 20 }} className={st.unit === u ? 'on' : ''} onClick={() => ctx.setAn('risk', { unit: u })}>{u}</button>)}</div>;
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
    contract = [c ? `${fmtFinish(ctx.startDate, cd + 1, 'd')} · LD ${fmtFinish(ctx.startDate, ld + 1, 'd')}` : 'set in Exposure', ...k.slice(1).map(() => '—')];
    meet = [[`${k[0]} contract`, c ? probBy(res, 0, cd) : null], [`${k[0]} LD date`, c ? probBy(res, 0, ld) : null], ...k.slice(1).map((id, i) => [`${id} CPM`, detRank(res, i + 1)])];
    note = c ? `dates from Contract/EoT register · EoT +${c.eotWd || 0} wd` : 'no Contract/EoT dates · enter them on Exposure';
  }
  const col = p => (p == null ? '#8A8264' : p < 0.3 ? '#B23A20' : p < 0.6 ? '#9A6E12' : '#2F6B4F');
  const bar = p => (p == null ? '#B3A88C' : p < 0.3 ? '#D9482B' : p < 0.6 ? '#C08A1E' : '#2F6B4F');
  const G = { gridTemplateColumns: `58px repeat(${cols.length}, minmax(0, 1fr))` };
  return (
    <div className="panel" style={{ display: 'flex', flexDirection: 'column', minHeight: 0, overflow: 'hidden' }} data-testid="risk-confidence">
      <div className="hd"><span className="lbl">Confidence dates</span><span className="cap">P10–P90</span><div style={{ flexGrow: 1 }} /><Unit ctx={ctx} st={st} /></div>
      <div className="th" style={G}><span className="lbl">P</span>{cols.map(c => <span key={c} className="lbl" style={{ overflow: 'hidden', whiteSpace: 'nowrap', textOverflow: 'ellipsis' }}>{c}</span>)}</div>
      {rows.map(r => {
        const hi = r[0] === 'P80', bold = r[0] === 'P50' || r[0] === 'P90';
        return <div key={r[0]} className="tr mono" style={{ ...G, ...(hi ? { fontWeight: 700, background: '#F3EAD8', boxShadow: 'inset 3px 0 0 #D9482B' } : bold ? { fontWeight: 600 } : {}) }} data-testid={'conf-' + r[0]}>
          <span style={hi || bold ? {} : { color: '#8A8264' }}>{r[0]}</span>{r.slice(1).map((x, i) => <span key={i}>{x}</span>)}</div>;
      })}
      <div className="tr mono" style={{ ...G, color: '#8A8264', borderTop: '1px solid #E0D6C2' }}><span>CPM</span>{cpm.map((x, i) => <span key={i}>{x}</span>)}</div>
      <div className="tr mono" style={{ ...G, color: '#B23A20' }}><span>Contract</span>{contract.map((x, i) => <span key={i}>{x}</span>)}</div>
      <div style={{ padding: '5px 14px 3px 14px', display: 'flex', alignItems: 'center', gap: 8 }}><span className="lbl">P(meet date)</span><div style={{ flexGrow: 1 }} /><span className="mono" style={{ fontSize: 9.5, color: '#8A8264' }}>{note || 'dates from Contract/EoT register · EoT +4 wd'}</span></div>
      <div style={{ padding: '2px 14px 6px 14px', display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 10 }}>
        {meet.slice(0, 4).map(([l, p]) => <div key={l} style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10.5 }}><span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{l}</span><b className="mono" style={{ color: col(p) }}>{pctS(p)}</b></div>
          <div className="trk"><i style={{ width: (p || 0) * 100 + '%', background: bar(p) }} /></div></div>)}
      </div>
    </div>
  );
}

// Histogram + cumulative curve with contract, LD, deterministic and P-markers (F27 task 2).
function Distribution({ ctx, st, res }) {
  const k = Math.min(st.distK || 0, res ? res.tracked.length - 1 : 2);
  const tabs = res ? res.tracked.slice(0, 3) : ['M060', 'M040', 'M050'];
  const seg = <div className="seg cream">{tabs.map((t, i) => <button key={t} type="button" className={i === k ? 'on' : ''} onClick={() => ctx.setAn('risk', { distK: i })}>{t}</button>)}</div>;
  const head = n => <div className="hd"><span className="lbl">{tabs[k]} distribution</span><span className="cap">histogram + cumulative · {n.toLocaleString('en-GB')} iterations</span><div style={{ flexGrow: 1 }} />{seg}</div>;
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
        <svg viewBox="0 0 520 188" width="100%" style={{ display: 'block', fontFamily: "'IBM Plex Mono', monospace" }}>
          <line x1="34" y1="170" x2="510" y2="170" stroke="#C9BDA3" /><line x1="34" y1="95" x2="510" y2="95" stroke="#EFE6D4" /><line x1="34" y1="20" x2="510" y2="20" stroke="#EFE6D4" />
          <text x="30" y="173" fontSize="8.5" fill="#8A8264" textAnchor="end">0</text><text x="30" y="98" fontSize="8.5" fill="#8A8264" textAnchor="end">{Math.round(maxN / 2)}</text><text x="30" y="23" fontSize="8.5" fill="#8A8264" textAnchor="end">{maxN}</text>
          <text x="514" y="173" fontSize="8.5" fill="#8A8264">0</text><text x="514" y="98" fontSize="8.5" fill="#8A8264">50</text><text x="514" y="23" fontSize="8.5" fill="#8A8264">100%</text>
          {h.map(b => <rect key={b.from} x={(X(b.from) + 1).toFixed(1)} y={Y(b.n).toFixed(1)} width={bw.toFixed(1)} height={(170 - Y(b.n)).toFixed(1)} fill={ld != null && b.to + 1 > ld + 1 ? '#EDB8A9' : '#B7CFC0'} />)}
          <polyline points={pts} fill="none" stroke="#14332C" strokeWidth="1.8" />
          {mk(cd != null ? cd + 1 : null, `contract ${f(cd + 1)} · ${pctS(probBy(res, 0, cd))}`, '#B23A20', 30, { left: true, dash: '1 2', fs: 8.5, fw: 400 })}
          {mk(P[10], `P10 ${f(P[10])}`, '#8A8264', 44, { left: true, dash: '2 3', fs: 8.5, fw: 400 })}
          {mk(ld != null ? ld + 1 : null, `LD date ${f(ld + 1)} · ${pctS(probBy(res, 0, ld))}`, '#D9482B', 18, { left: true, solid: true, w: 1.6 })}
          {mk(det, `det. ${fmtFinish(ctx.startDate, det)} · P${Math.round(detRank(res, k) * 100)}`, '#8A8264', 6, { left: true, dash: '2 3', fs: 8.5, fw: 400 })}
          {mk(P[50], `P50 ${f(P[50])}`, '#14332C', 6)}
          {mk(P[80], `P80 ${f(P[80])}`, '#14332C', 58, { fw: 700 })}
          {mk(P[90], `P90 ${f(P[90])}`, '#14332C', 78)}
          <circle cx={X(P[80])} cy={170 - 0.8 * 150} r="3" fill="#D9482B" />
          {ticks.map(t => <text key={t} x={X(t)} y="184" fontSize="8.5" fill="#8A8264" textAnchor="middle">{f(t)}</text>)}
        </svg>
      </div>
      <Legend />
      <div style={{ margin: '0px 14px 10px 14px', padding: '7px 10px', borderRadius: 8, background: '#F3EAD8', fontSize: 11, lineHeight: 1.5, color: '#3E4B41' }}>
        <b>Merge bias.</b> The deterministic finish {fmtFinish(ctx.startDate, det)} sits at P{Math.round(detRank(res, k) * 100)}. P50 lands {wdAt(res, P[50]) - wdAt(res, det) >= 0 ? '+' : ''}{wdAt(res, P[50]) - wdAt(res, det)} wd later and P80 {wdAt(res, P[80]) - wdAt(res, det) >= 0 ? '+' : ''}{wdAt(res, P[80]) - wdAt(res, det)} wd{mb.length ? `: paths merge at ${mb.map(m => `${m.id} ${m.name} (+${m.gap} wd at P80)`).join(', ')}` : ''}.{late != null ? '' : ''}
      </div>
    </div>
  );
}
function Legend() {
  return <div style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '4px 14px 6px 14px', fontSize: 10.5, color: '#5C6B60' }} className="mono">
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}><i style={{ width: 10, height: 10, background: '#B7CFC0', display: 'inline-block' }} />on or before LD date</span>
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}><i style={{ width: 10, height: 10, background: '#EDB8A9', display: 'inline-block' }} />after LD date</span>
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}><i style={{ width: 14, height: 2, background: '#14332C', display: 'inline-block' }} />cumulative</span>
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}><i style={{ width: 2, height: 10, background: '#D9482B', display: 'inline-block' }} />LD date · register</span><span style={{ marginLeft: 'auto', color: '#8A8264' }}>x = finish day · working days</span>
  </div>;
}
function DemoDistribution({ head }) {
  const g = [[36.0, 160.6], [56.6, 155.9], [77.2, 155.9], [97.8, 151.2], [118.4, 151.2], [139.0, 155.9], [159.6, 155.9], [180.2, 113.8], [200.8, 104.4]];
  const r = [[221.4, 57.5], [242.0, 20.0], [262.6, 76.2], [283.2, 85.6], [303.8, 76.2], [324.4, 132.5], [345.0, 141.9], [365.6, 141.9], [386.2, 141.9], [406.8, 151.2], [427.4, 155.9], [448.0, 160.6], [468.6, 162.5], [489.2, 163.4]];
  return (
    <div className="panel" style={{ display: 'flex', flexDirection: 'column', minHeight: 0, overflow: 'hidden' }} data-testid="risk-distribution">
      {head}
      <div style={{ padding: '6px 12px 0px 8px' }}>
        <svg viewBox="0 0 520 188" width="100%" style={{ display: 'block', fontFamily: "'IBM Plex Mono', monospace" }}>
          <line x1="34" y1="170" x2="510" y2="170" stroke="#C9BDA3" /><line x1="34" y1="95" x2="510" y2="95" stroke="#EFE6D4" /><line x1="34" y1="20" x2="510" y2="20" stroke="#EFE6D4" />
          <text x="30" y="173" fontSize="8.5" fill="#8A8264" textAnchor="end">0</text><text x="30" y="98" fontSize="8.5" fill="#8A8264" textAnchor="end">400</text><text x="30" y="23" fontSize="8.5" fill="#8A8264" textAnchor="end">800</text>
          <text x="514" y="173" fontSize="8.5" fill="#8A8264">0</text><text x="514" y="98" fontSize="8.5" fill="#8A8264">50</text><text x="514" y="23" fontSize="8.5" fill="#8A8264">100%</text>
          <g fill="#B7CFC0">{g.map(([x, y]) => <rect key={x} x={x} y={y} width="18.6" height={(170 - y).toFixed(1)} />)}</g>
          <g fill="#EDB8A9">{r.map(([x, y]) => <rect key={x} x={x} y={y} width="18.6" height={(170 - y).toFixed(1)} />)}</g>
          <polyline points="34,170 56.6,168.5 77.2,166.2 97.8,164.0 118.4,161.0 139.0,158.0 159.6,155.8 180.2,153.5 200.8,144.5 221.4,134.0 242.0,116.0 262.6,92.0 283.2,77.0 303.8,63.5 324.4,48.5 345.0,42.5 365.6,38.0 386.2,33.5 406.8,29.0 427.4,26.0 448.0,23.8 468.6,22.2 489.2,21.1 509.8,20.0" fill="none" stroke="#14332C" strokeWidth="1.8" />
          <line x1="139" y1="30" x2="139" y2="170" stroke="#B23A20" strokeDasharray="1 2" /><text x="136" y="38" fontSize="8.5" fill="#B23A20" textAnchor="end">contract 29/11 · 8%</text>
          <line x1="166.5" y1="44" x2="166.5" y2="170" stroke="#8A8264" strokeDasharray="2 3" /><text x="163" y="52" fontSize="8.5" fill="#8A8264" textAnchor="end">P10 03/12</text>
          <line x1="221.4" y1="18" x2="221.4" y2="170" stroke="#D9482B" strokeWidth="1.6" /><text x="218" y="25" fontSize="9" fill="#B23A20" fontWeight="600" textAnchor="end">LD date 05/12 · 24%</text>
          <line x1="242" y1="6" x2="242" y2="170" stroke="#8A8264" strokeDasharray="2 3" /><text x="239" y="12" fontSize="8.5" fill="#8A8264" textAnchor="end">det. 06/12 17:00 · P36</text>
          <line x1="260" y1="6" x2="260" y2="170" stroke="#14332C" strokeDasharray="3 3" /><text x="263" y="12" fontSize="9" fill="#14332C" fontWeight="600">P50 09/12</text>
          <line x1="322.3" y1="50" x2="322.3" y2="170" stroke="#14332C" strokeDasharray="3 3" /><text x="326" y="64" fontSize="9" fill="#14332C" fontWeight="700">P80 12/12</text>
          <line x1="379.3" y1="36" x2="379.3" y2="170" stroke="#14332C" strokeDasharray="3 3" /><text x="383" y="84" fontSize="9" fill="#14332C" fontWeight="600">P90 17/12</text>
          <circle cx="322.3" cy="50" r="3" fill="#D9482B" />
          {[[46.3, '25/11'], [149.3, '02/12'], [252.3, '09/12'], [355.3, '16/12'], [458.3, '23/12']].map(([x, t]) => <text key={t} x={x} y="184" fontSize="8.5" fill="#8A8264" textAnchor="middle">{t}</text>)}
        </svg>
      </div>
      <Legend />
      <div style={{ margin: '0px 14px 10px 14px', padding: '7px 10px', borderRadius: 8, background: '#F3EAD8', fontSize: 11, lineHeight: 1.5, color: '#3E4B41' }}><b>Merge bias.</b> The deterministic finish 06/12 17:00 sits at P36. P50 lands +1 wd later and P80 +4 wd: three paths merge at A1270 Snagging, two more at A1300 Handover.</div>
    </div>
  );
}

// Tornado panel (both kinds). rows: [{ label, sub, idx, onClick }]
function tornadoSvg(title, method, rows) {
  const h = 30 + rows.length * 22;
  const body = rows.map((r, i) => `<text x="4" y="${34 + i * 22}" font-size="11">${r.label.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</text><rect x="220" y="${24 + i * 22}" width="${Math.min(100, r.idx * 200) * 2.4}" height="10" fill="${r.color}"/><text x="470" y="${34 + i * 22}" font-size="11" text-anchor="end">${r.idx.toFixed(2)}</text>`).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="480" height="${h}" font-family="IBM Plex Mono, monospace"><text x="4" y="14" font-size="11" font-weight="700">${title} · ranked by ${method}</text>${body}</svg>`;
}
function Tornado({ title, cap, method, tagCls, tagStyle, head, rows, foot, top, onTop }) {
  const color = method === 'SSI' ? '#14332C' : '#D9482B';
  return (
    <div className="panel" style={{ display: 'flex', flexDirection: 'column', minHeight: 0, overflow: 'hidden' }} data-testid={'tornado-' + method}>
      <div className="hd"><span className="lbl">{title}</span><span className="cap">{cap}</span><div style={{ flexGrow: 1 }} />
        {onTop ? <button type="button" className="btn cream ghost sm" style={{ height: 20, padding: '0 4px' }} onClick={onTop} title="top N">top {top}</button> : null}
        {onTop ? <button type="button" className="btn cream ghost sm" style={{ height: 20, padding: '0 4px' }} onClick={() => download(`tornado-${method}.svg`, tornadoSvg(title, method, rows.map(r => ({ ...r, color }))), 'image/svg+xml')}>⤓ SVG</button> : null}
        <span className={'tag sm ' + (tagCls || '')} style={tagStyle}>ranked by {method}</span></div>
      <div style={{ padding: '6px 14px 2px 14px', display: 'grid', gridTemplateColumns: '170px minmax(0, 1fr) 36px', gap: '0px 8px' }}><span className="lbl">{head}</span><span className="lbl">{method}</span><span className="lbl" style={{ textAlign: 'right' }}>idx</span></div>
      <div style={{ padding: '0px 14px', display: 'flex', flexDirection: 'column' }}>
        {rows.length ? rows.map((r, i) => <div key={r.label} className={r.onClick ? 'click' : ''} onClick={r.onClick} style={{ display: 'grid', gridTemplateColumns: '170px minmax(0, 1fr) 36px', gap: 8, alignItems: 'center', height: 31, borderBottom: i < rows.length - 1 ? '1px solid #EFE6D4' : 0 }}>
          <div style={{ display: 'flex', flexDirection: 'column', lineHeight: 1.2, minWidth: 0 }}><span style={{ fontSize: 11.5, fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{r.label}</span><span className="mono" style={{ fontSize: 9.5, color: '#8A8264' }}>{r.sub}</span></div>
          <div className="trk"><i style={{ width: Math.min(100, r.idx * 200) + '%', background: color }} /></div><span className="mono" style={{ fontSize: 11, textAlign: 'right' }}>{r.idx.toFixed(2)}</span></div>)
          : <div className="cap" style={{ padding: '10px 0' }}>Nothing to rank yet.</div>}
      </div>
      <div style={{ flexGrow: 1 }} />
      <div style={{ padding: '6px 14px 10px 14px', fontSize: 10.5, lineHeight: 1.45, color: '#8A8264' }} className="mono">{foot}</div>
    </div>
  );
}

export function EventTornado({ ctx, st, res }) {
  const top = st.topN || 6;
  const onTop = () => ctx.setAn('risk', { topN: top === 6 ? 10 : top === 10 ? 15 : 6 });
  if (!res) return <Tornado title="Risk events" cap="schedule tornado" method="cruciality" tagCls="fl" head="Event · mapped to" top={top} onTop={onTop}
    rows={DEMO_EVENTS.map(([l, s, x]) => ({ label: l, sub: s, idx: x, onClick: () => ctx.go('risk', 'register') }))}
    foot="Cruciality = share of iterations in which the event fired and drove completion. Top 6 of 7 accepted · click a bar to open the risk." />;
  const reg = new Map(st.register.map(r => [r.id, r]));
  const rows = crucialityTornado(res, top).map(e => ({ label: `${e.id} ${(reg.get(e.id) || {}).title || ''}`, sub: `${e.acts[0]} ${res.names[e.acts[0]] || ''} · p ${Math.round(e.prob * 100)}%`, idx: e.cruciality, onClick: () => { ctx.setAn('risk', { focus: e.id }); ctx.go('risk', 'register'); } }));
  return <Tornado title="Risk events" cap="schedule tornado" method="cruciality" tagCls="fl" head="Event · mapped to" rows={rows} top={top} onTop={onTop}
    foot={`Cruciality = share of iterations in which the event fired and drove completion. Top ${rows.length} of ${res.events.length} accepted · click a bar to open the risk.`} />;
}
export function SsiTornado({ ctx, st, res }) {
  const top = st.topN || 6;
  const onTop = () => ctx.setAn('risk', { topN: top === 6 ? 10 : top === 10 ? 15 : 6 });
  if (!res) return <Tornado title="Duration uncertainty" cap="schedule tornado" method="SSI" tagStyle={{ color: '#14332C', borderColor: '#B7CFC0' }} head="Activity · O/ML/P wd" top={top} onTop={onTop}
    rows={DEMO_SSI.map(([l, s, x]) => ({ label: l, sub: s, idx: x, onClick: () => ctx.go('risk', 'inputs') }))}
    foot="SSI = criticality index × σ activity ÷ σ project. Unmodelled activities (12) stay deterministic and are left out." />;
  const rows = ssiTornado(res, top).map(t => { const i = st.inputs[t.id] || {}; return { label: `${t.id} ${t.name}`, sub: `${i.o} / ${i.ml} / ${i.p} · CI ${pctS(t.ci)}`, idx: t.ssi, onClick: () => { ctx.setAn('risk', { focus: t.id }); ctx.go('risk', 'inputs'); } }; });
  return <Tornado title="Duration uncertainty" cap="schedule tornado" method="SSI" tagStyle={{ color: '#14332C', borderColor: '#B7CFC0' }} head="Activity · O/ML/P wd" rows={rows} top={top} onTop={onTop}
    foot={`SSI = criticality index × σ activity ÷ σ project. Unmodelled activities (${(res.unmodelled || []).length}) stay deterministic and are left out.`} />;
}

// Driving paths with criticality index and hidden-critical flags (F28). Before a run: heuristic only.
const PG = { gridTemplateColumns: '34px minmax(0, 1fr) 150px 70px 70px 170px 120px' };
export function PathsPanel({ ctx, res, style, top = 4 }) {
  const n = res ? res.iterations : DEMO_RUN.iterations;
  let rows, other, hidden;
  if (!res) { rows = DEMO_PATHS; other = { count: 3, index: 0.01 }; hidden = DEMO_PATHS[1]; }
  else {
    const t = pathTable(res, top);
    rows = t.rows.map(p => ({ ...p, path: p.acts.join(' › '), terminal: `${p.terminal} ${res.names[p.terminal] || ''}`, flag: p.hidden ? 'hidden' : p.critical ? 'critical' : null }));
    other = t.other; hidden = rows.find(r => r.flag === 'hidden');
  }
  return (
    <div className="panel" style={{ display: 'flex', flexDirection: 'column', minHeight: 0, overflow: 'hidden', ...style }} data-testid="risk-paths">
      <div className="hd"><span className="lbl">Driving paths</span><span className="cap">criticality index · {n.toLocaleString('en-GB')} iterations · remaining work from {String(ctx.meta.dataDate).slice(0, 5)}</span><div style={{ flexGrow: 1 }} /><span className="tag sm">near-critical ≤ 10 wd TF</span><button className="btn cream ghost sm" type="button" onClick={() => { ctx.setAn('risk', { ganttByIndex: true }); ctx.go('risk', 'paths'); }}>Colour Gantt by index ▸</button></div>
      <div className="th" style={PG}><span className="lbl">#</span><span className="lbl">Path (predecessor › successor)</span><span className="lbl">Terminal</span><span className="lbl">Remaining</span><span className="lbl">Det. TF</span><span className="lbl">Criticality index</span><span className="lbl">Flag</span></div>
      {rows.map(r => {
        const hid = r.flag === 'hidden';
        return <div key={r.n} className="tr" style={{ ...PG, height: 26, ...(hid ? { background: '#FBE9E3', boxShadow: 'inset 3px 0 0 #D9482B' } : {}) }} data-testid={hid ? 'path-hidden' : undefined}>
          <span className="mono" style={{ color: hid ? '#B23A20' : '#8A8264' }}>{r.n}</span><span className="mono" style={{ fontSize: 10.5 }}>{r.path}</span><span>{r.terminal}</span><span className="mono">{r.remaining} wd</span>
          {hid ? <b className="mono" style={{ color: '#B23A20' }}>+{r.tf}</b> : <span className="mono">{r.tf > 0 ? '+' + r.tf : r.tf}</span>}
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}><div className="trk" style={{ flexGrow: 1 }}><i style={{ width: r.index * 100 + '%', background: hid ? '#D9482B' : r.flag === 'critical' ? '#14332C' : '#8A8264' }} /></div><b className="mono" style={{ fontSize: 11, width: 32, textAlign: 'right', ...(hid ? { color: '#B23A20' } : {}) }}>{pctS(r.index)}</b></div>
          <span>{hid ? <span className="tag fl sm"><span className="dot" />hidden critical</span> : r.flag === 'critical' ? <span className="tag sm" style={{ color: '#16261F' }}>critical</span> : <span className="mono" style={{ color: '#B3A88C' }}>—</span>}</span></div>;
      })}
      {other.count ? <div className="tr" style={{ ...PG, height: 26, color: '#8A8264' }}><span className="mono">…</span><span>{other.count} other paths</span><span /><span /><span /><div style={{ display: 'flex', alignItems: 'center', gap: 8 }}><div className="trk" style={{ flexGrow: 1 }}><i style={{ width: Math.max(1, other.index * 100) + '%', background: '#B3A88C' }} /></div><b className="mono" style={{ fontSize: 11, width: 32, textAlign: 'right' }}>{pctS(other.index)}</b></div><span /></div> : null}
      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)', gap: 10, padding: '10px 14px 10px 14px' }}>
        {hidden ? <div style={{ border: '1px solid #EDB8A9', borderRadius: 8, padding: '8px 12px', background: '#FBF1EC', fontSize: 11.5, lineHeight: 1.5, color: '#3E4B41' }}><span className="lbl" style={{ color: '#B23A20' }}>Hidden critical · path {hidden.n}</span><br />Deterministic float <b>+{hidden.tf} wd</b>, yet it drove completion in <b>{pctS(hidden.index)}</b> of iterations ({Math.round(hidden.index * n).toLocaleString('en-GB')} of {n.toLocaleString('en-GB')}).{res ? '' : ' Wet weather on A1200 Cladding and the spread on A1240 External works close the float.'}</div>
          : <div style={{ border: '1px solid #E0D6C2', borderRadius: 8, padding: '8px 12px', background: '#F6F0E2', fontSize: 11.5, lineHeight: 1.5, color: '#3E4B41' }}><span className="lbl">Hidden critical</span><br />No path with positive float drove completion in 5% or more of iterations.</div>}
        <div style={{ border: '1px solid #E0D6C2', borderRadius: 8, padding: '8px 12px', background: '#F6F0E2', fontSize: 11.5, lineHeight: 1.5, color: '#3E4B41' }}><span className="lbl">Index vs heuristic</span><br />These indices come only from iterations. Before a run this panel shows a <b>criticality heuristic</b> per WBS chain, labelled as such.</div>
      </div>
    </div>
  );
}

export default function Results({ ctx }) {
  const st = riskState(ctx), res = currentResult(ctx, st);
  return (
    <div className="rk" style={{ display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0 }} data-testid="risk-results">
      <RiskStyle />
      <RunBar ctx={ctx} note="CPM on native calendars · whole working days"><RunStamp ctx={ctx} res={res} /></RunBar>
      {!res && !ctx.isDemo ? <div className="panel" style={{ margin: '10px 14px' , padding: 14 }}><span className="lbl">No run yet</span><div className="cap" style={{ marginTop: 6 }}>Enter O/ML/P on Inputs (or apply a template), then Run. {ctx.parity.state !== 'passed' ? 'Parity has not passed for this revision: the run carries a visible "parity not passed" warning.' : ''}</div></div> : null}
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
