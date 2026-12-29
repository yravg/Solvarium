import React, { useState } from 'react';
import type { ChangeEvent, CSSProperties, ReactElement, ReactNode } from 'react';
import { scoreColor, riskScore, DEFAULT_THRESHOLDS } from '../../../io/acumenRisk.js';
import { acumenMitigation } from '../../../analysis/risk/acumen.ts';
import { SCENARIOS, driversOf } from '../../../analysis/risk/acumenState.ts';
import { tr } from '../../../i18n/index.js';
import { Select } from '../../../design/ui';
import { bestEffort } from '../../../util/safe.js';
import { keyActivate } from '../../../util/keyActivate.js';

// Acumen Risk workspace (ACC-RISK.2, ACC-FUSE.11): the S3 // Risk tab of Deltek Acumen 8.11 (Risk > Acumen Risk). Ribbon in Acumen's group
// order (Duration Time Unit, Risk Exposure at, Show Top, Run Risk Analysis and its options, Templates, Import / Publish), left panel = the key activities, right panel = one view:
// Risk Exposure (histogram + cumulative curve + metric grid), Risk Drivers (Schedule Contribution tornado, % Criticality,
// Activities / Risk Events), Risk Register (Risk / Current / Mitigation / Mitigated column groups, Mappings and Mitigation Steps),
// Uncertainty Factor Editor, Risk Matrix (Event Impact, Probability / Scoring Template, Color Thresholds), Mitigation Analysis,
// Executive Briefing. Layout and wording follow the help screenshots; colours are Acumen's defaults (orange hits, blue curve,
// red uncertainty segment, score thresholds from the matrix). Views are read-only: the Acumen files are the source.
export const HPD = 8; // ASSUMED hours per day when a contribution shows in days (acumen.js hoursPerDay)
export const day = (ms: number): string => new Date(ms).toISOString().slice(0, 10);
const dayN = (ms: number): number => Math.floor(ms / 86400000);
export const fmtDur = (min: number, unit: string): string => (unit === 'h' ? Math.round(min / 60) + 'h' : Math.round(min / 60 / HPD) + 'd');
const fmtUnits = (min: number, unit: string): string => tr(unit === 'h' ? 'ws.acr.u_h' : 'ws.acr.u_d', { n: unit === 'h' ? Math.round(min / 60) : Math.round(min / 60 / HPD) });
const SEG = ['#9BBB59', '#8064A2', '#4BACC6', '#F79646', '#2C4D75', '#772C2A', '#5F7530', '#4D3B62', '#276A7C', '#B65708'];
const UNC = '#C0504D', HEAD: CSSProperties = { background: '#46525F', color: '#fff', fontWeight: 600, fontSize: 11.5, padding: '4px 8px' };
const cell: CSSProperties = { border: '1px solid #D9DEE4', padding: '2px 6px', fontSize: 11, whiteSpace: 'nowrap' };
const th: CSSProperties = { ...cell, background: '#EEF1F5', fontWeight: 600, textAlign: 'left' };
const Sec = ({ title, children, testid }: { title: string; children?: ReactNode; testid?: string }): ReactElement => <div data-testid={testid} style={{ display: 'flex', flexDirection: 'column', minHeight: 0 }}><div style={HEAD}>{title}</div>{children}</div>;
const Empty = ({ text }: { text: string }): ReactElement => <div className="cap" style={{ padding: 12 }}>{text}</div>;
const shapeName = (s: string): string => (['tri', 'pert', 'uni', 'normal', 'trigen'].includes(s) ? tr('ws.acr.sh_' + s) : s);
const nice = (v: number): number => { const p = 10 ** Math.floor(Math.log10(Math.max(1, v))), f = v / p; return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * p; };

// ---------------------------------------------------------------- Risk Exposure
function Exposure({ row, res }: { row: Record<string, any>; res: Record<string, any> }): ReactElement {
  const h = row.hist, W = 620, H = 250, L = 46, R = 70, T = 10, B = 34, iw = W - L - R, ih = H - T - B;
  const top = nice(Math.max(1, ...h.hits)), n = h.hits.length, bw = iw / Math.max(1, n);
  const x = (ms: number): number => L + ((ms - h.x0) / (h.width * n)) * iw, y = (v: number): number => T + ih - (v / top) * ih, yc = (c: number): number => T + ih - c * ih;
  const pv = res.p, pAt = row.p[pv] ?? row.p[50], det = row.det;
  const cont = pAt - det, band = cont !== 0 ? [Math.min(x(det), x(pAt)), Math.abs(x(pAt) - x(det))] : null;
  const ticks = Array.from({ length: 5 }, (_, i) => (top / 4) * i), every = Math.max(1, Math.ceil(n / 8));
  const metrics: Array<[string, string]> = [[tr('ws.acr.m_det', { p: row.detP }), day(row.det)], [tr('ws.acr.m_mean', { p: row.meanP }), day(row.mean)], [tr('ws.acr.m_p0'), day(row.p0)],
    ...Object.keys(row.p).map(Number).filter(q => q > 0 && q < 100).sort((a, b) => a - b).map((q): [string, string] => [tr('ws.acr.m_p', { p: q }), day(row.p[q])]),
    [tr('ws.acr.m_cont', { p: row.meanP }), (dayN(row.mean) - dayN(row.det)) + 'd'], [tr('ws.acr.m_p100'), day(row.p100)],
    [tr('ws.acr.m_rrf'), Math.round(100 * row.rrf) + '%'], [tr('ws.acr.m_range'), row.rangeDays + 'd']];
  return (
    <div data-testid="acr-exposure" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <div style={{ textAlign: 'center', fontSize: 14 }}>{tr('ws.acr.sc_' + res.scenario)}</div>
      <div style={{ textAlign: 'center', fontSize: 13 }}>{tr('ws.acr.finish_of', { code: row.code, name: row.name })}</div>
      <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', maxWidth: W, alignSelf: 'center', background: '#fff' }} role="img" aria-label={tr('ws.acr.v_exposure')}>
        <rect x={L} y={T} width={iw} height={ih} fill="#F7F7F7" />
        {band ? <rect x={band[0]} y={T} width={band[1]} height={ih} fill={cont > 0 ? 'rgba(192,0,0,.12)' : 'rgba(0,128,0,.12)'} /> : null}
        {ticks.map(v => <g key={v}><line x1={L} x2={L + iw} y1={y(v)} y2={y(v)} stroke="#E2E2E2" /><text x={L - 6} y={y(v) + 4} fontSize="10" textAnchor="end" fill="#444">{Math.round(v)}</text></g>)}
        {[0, 0.2, 0.4, 0.6, 0.8, 1].map(c => <text key={c} x={L + iw + 6} y={yc(c) + 4} fontSize="10" fill="#444">{Math.round(c * 100) + '%'}</text>)}
        {h.hits.map((v: number, i: number) => <rect key={i} x={L + i * bw + bw * 0.15} y={y(v)} width={bw * 0.7} height={T + ih - y(v)} fill="#E46C0A" stroke="#A64B00" strokeWidth="0.5" />)}
        <polyline fill="none" stroke="#1F6FE5" strokeWidth="2" points={h.cum.map((c: number, i: number) => `${L + (i + 1) * bw},${yc(c)}`).join(' ')} />
        <line x1={x(det)} x2={x(det)} y1={T} y2={T + ih} stroke="#E6A800" strokeDasharray="3 2" />
        <line x1={x(pAt)} x2={x(pAt)} y1={T} y2={T + ih} stroke="#1F6FE5" />
        <line x1={x(pAt)} x2={L + iw} y1={yc(pv / 100)} y2={yc(pv / 100)} stroke="#1F6FE5" />
        {h.hits.map((_: unknown, i: number) => (i % every ? null : <text key={i} x={L + i * bw + bw / 2} y={T + ih + 14} fontSize="9.5" textAnchor="middle" fill="#444">{day(h.x0 + i * h.width).slice(5)}</text>))}
        <text x={12} y={T + ih / 2} fontSize="11" fill="#444" transform={`rotate(-90 12 ${T + ih / 2})`} textAnchor="middle">{tr('ws.acr.hits')}</text>
        <text x={W - 6} y={T + ih / 2} fontSize="11" fill="#444" transform={`rotate(90 ${W - 6} ${T + ih / 2})`} textAnchor="middle">{tr('ws.acr.cum_freq')}</text>
        <text x={L + iw / 2} y={H - 4} fontSize="11" fill="#444" textAnchor="middle">{tr('ws.acr.distribution')}</text>
      </svg>
      <table style={{ borderCollapse: 'collapse', width: '100%', maxWidth: W, alignSelf: 'center' }} data-testid="acr-exposure-grid">
        <thead><tr><th style={th}>{tr('ws.acr.metric')}</th><th style={{ ...th, textAlign: 'right' }}>{tr('ws.acr.finish')}</th></tr></thead>
        <tbody>{metrics.map(([k, v]) => <tr key={k}><td style={cell}>{k}</td><td className="mono" style={{ ...cell, textAlign: 'right' }}>{v}</td></tr>)}</tbody>
      </table>
      <span className="cap" style={{ textAlign: 'center' }}>{tr('risk.acu_ran', { n: res.n, u: res.unc, e: res.events, m: res.missing })}</span>
    </div>
  );
}

// ---------------------------------------------------------------- Risk Drivers (tornado)
function Drivers({ row, A, set, unit }: { row: Record<string, any>; A: Record<string, any>; set: (patch: Record<string, unknown>) => void; unit: string }): ReactElement {
  const drv = row.drv, mode = A.drvMode || 'acts', crit = !!A.drvCrit, detail = A.drvDetail !== 'summary', topN = +A.topN || Infinity;
  const evColor = new Map<string, string>(drv.events.map((e: { id: string }, i: number) => [e.id, SEG[i % SEG.length]]));
  const bars: Array<{ key: string; label: string; total: number; segs: Array<{ v: number; c: string | undefined; id?: string }> }> = crit ? drv.crit.slice(0, topN).map((c: { code: string; name: string; crit: number }) => ({ key: c.code, label: `${c.code} - ${c.name}`, segs: [{ v: c.crit, c: '#4F81BD' }], total: c.crit }))
    : mode === 'events' ? drv.events.slice(0, topN).map((e: { id: string; name: string; total: number }) => ({ key: e.id, label: `${e.id}: ${e.name}`, segs: [{ v: e.total, c: evColor.get(e.id) }], total: e.total }))
      : drv.acts.slice(0, topN).map((a: { code: string; name: string; total: number; unc: number; events: Array<[string, number]> }) => ({ key: a.code, label: `${a.code} - ${a.name}`, total: a.total,
        segs: detail ? [{ v: a.unc, c: UNC, id: '' }, ...a.events.map(([id, v]) => ({ v, c: evColor.get(id), id }))] : [{ v: a.total, c: '#4BACC6' }] }));
  const max = Math.max(1e-9, ...bars.map(b => b.total)), fmt = (v: number): string => (crit ? Math.round(100 * v) + '%' : fmtDur(v, unit));
  const used = new Set(bars.flatMap(b => b.segs.map(s => s.id).filter(Boolean)));
  const act = `${row.code} - ${row.name}`, variance = (row.p[drv.p] ?? row.p[50]) - row.det;
  const Seg = ({ on, k, children }: { on: boolean; k: [string, unknown]; children?: ReactNode }): ReactElement => <button type="button" className={on ? 'on' : ''} onClick={() => set({ [k[0]]: k[1] })}>{children}</button>;
  return (
    <div data-testid="acr-drivers" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <div className="seg cream"><Seg on={crit} k={['drvCrit', true]}>{tr('ws.acr.criticality')}</Seg><Seg on={!crit} k={['drvCrit', false]}>{tr('ws.acr.contribution')}</Seg></div>
        {!crit ? <div className="seg cream"><Seg on={mode === 'acts'} k={['drvMode', 'acts']}>{tr('ws.acr.by_acts')}</Seg><Seg on={mode === 'events'} k={['drvMode', 'events']}>{tr('ws.acr.by_events')}</Seg></div> : null}
        {!crit && mode === 'acts' ? <label style={{ display: 'flex', gap: 4, alignItems: 'center' }}><span className="lbl">{tr('ws.acr.detail')}</span>
          <Select quiet aria-label={tr('ws.acr.detail')} value={detail ? 'detail' : 'summary'} onChange={(e: ChangeEvent<HTMLSelectElement>) => set({ drvDetail: e.target.value })}><option value="summary">{tr('ws.acr.d_summary')}</option><option value="detail">{tr('ws.acr.d_specified')}</option></Select></label> : null}
      </div>
      <div style={{ textAlign: 'center', fontSize: 14 }}>{tr(crit ? 'ws.acr.crit_title' : 'ws.acr.drv_title', { act })}</div>
      {!crit ? <div className="cap" style={{ textAlign: 'center' }}>{tr('ws.acr.drv_sub', { p: drv.p, v: fmtDur(variance / 60000, unit) })}</div> : null}
      {!bars.length ? <Empty text={tr('ws.acr.no_drivers')} /> : (
        <div role="list" style={{ display: 'flex', flexDirection: 'column', gap: 6, padding: '4px 8px' }}>
          {bars.map(b => (
            <div role="listitem" key={b.key} data-testid="acr-driver-bar" style={{ display: 'grid', gridTemplateColumns: '220px minmax(0, 1fr) 48px', alignItems: 'center', gap: 6 }}>
              <span title={b.label} style={{ fontSize: 10.5, color: '#1F4E79', textAlign: 'right', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{b.label}</span>
              <div style={{ display: 'flex', height: 22, width: (100 * b.total) / max + '%', minWidth: 2 }}>
                {b.segs.filter(s => s.v > 0).map((s, i) => <div key={i} title={(s.id || tr('ws.acr.uncertainty')) + ' ' + fmt(s.v)} style={{ flexGrow: s.v, background: s.c, color: '#fff', fontSize: 10, display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>{s.v / b.total > 0.12 ? fmt(s.v) : ''}</div>)}
              </div>
              <b className="mono" style={{ fontSize: 10.5 }}>{fmt(b.total)}</b>
            </div>))}
        </div>)}
      {!crit && bars.length ? (
        <div aria-label={tr('ws.acr.legend')} style={{ display: 'flex', flexWrap: 'wrap', gap: '4px 12px', border: '1px solid #D9DEE4', padding: 6, fontSize: 10.5 }}>
          {mode === 'acts' && detail ? <span><i style={{ display: 'inline-block', width: 10, height: 10, background: UNC, marginRight: 4 }} />{tr('ws.acr.uncertainty')}</span> : null}
          {drv.events.filter((e: { id: string }) => mode === 'events' ? bars.some(b => b.key === e.id) : used.has(e.id)).map((e: { id: string; name: string }) => <span key={e.id}><i style={{ display: 'inline-block', width: 10, height: 10, background: evColor.get(e.id), marginRight: 4 }} />{`${e.id}: ${e.name}`}</span>)}
        </div>) : null}
    </div>
  );
}

// ---------------------------------------------------------------- Risk Register
const yes = (v: unknown, k = 'c_enabled'): ReactElement => <input type="checkbox" checked={!!v} readOnly disabled aria-label={tr('ws.acr.' + k)} />;
function Register({ A, set }: { A: Record<string, any>; set: (patch: Record<string, unknown>) => void }): ReactElement {
  const reg = A.register, tpl = (A.matrix && A.matrix.tpl) || (reg && reg.template), thr = (tpl && tpl.thresholds) || DEFAULT_THRESHOLDS;
  if (!reg) return <Empty text={tr('ws.acr.no_register')} />;
  const sel = reg.events.find((e: { id: string }) => e.id === A.regSel) || null;
  const scoreOf = (s: number | null | undefined, prob: unknown, sched: unknown, cost: unknown): number | null => s ?? (tpl ? riskScore(tpl, prob, sched, cost) : null);
  const Score = ({ v }: { v: number | null | undefined }): ReactElement => <td className="mono" style={{ ...cell, textAlign: 'right', background: scoreColor(thr, v) || undefined }}>{v ?? ''}</td>;
  const durTxt = (v: unknown, u: unknown): string => (v ? String(v) + (u || '') : '');
  const G = (label: string, span: number): ReactElement => <th colSpan={span} style={{ ...th, textAlign: 'center', background: '#46525F', color: '#fff' }}>{label}</th>;
  return (
    <div data-testid="acr-register" style={{ display: 'flex', flexDirection: 'column', gap: 8, minHeight: 0 }}>
      <div style={{ overflow: 'auto', maxHeight: 360 }}>
        <table style={{ borderCollapse: 'collapse' }}>
          <thead>
            <tr>{G(tr('ws.acr.g_risk'), 6)}{G(tr('ws.acr.g_current'), 4)}{G(tr('ws.acr.g_mitigation'), 4)}{G(tr('ws.acr.g_mitigated'), 4)}</tr>
            <tr>{['c_enabled', 'c_absolute', 'c_id', 'c_type', 'c_name', 'c_shape', 'c_prob', 'c_sched', 'c_cost', 'c_score', 'c_enabled', 'c_desc', 'c_dur', 'c_cost', 'c_prob', 'c_sched', 'c_cost', 'c_score'].map((k, i) => <th key={i} style={th}>{tr('ws.acr.' + k)}</th>)}</tr>
          </thead>
          <tbody>
            {reg.events.map((e: Record<string, any>) => (
              <tr key={e.id} data-testid="acr-reg-row" onClick={() => set({ regSel: e.id })} style={{ cursor: 'pointer', background: e.id === A.regSel ? '#DCE6F2' : undefined }} aria-selected={e.id === A.regSel} tabIndex={0} onKeyDown={keyActivate(() => set({ regSel: e.id }))}>
                <td style={cell}>{yes(e.enabled)}</td><td style={cell}>{yes(e.absolute, 'c_absolute')}</td><td className="mono" style={cell}>{e.id}</td><td style={cell}>{e.type}</td>
                <td style={{ ...cell, maxWidth: 260, overflow: 'hidden', textOverflow: 'ellipsis' }} title={e.name}>{e.name}</td><td style={cell}>{shapeName(e.shape)}</td>
                <td style={cell}>{e.prob}</td><td style={cell}>{e.sched}</td><td style={cell}>{e.cost}</td><Score v={scoreOf(e.score, e.prob, e.sched, e.cost)} />
                <td style={cell}>{yes(e.mitigation.enabled)}</td><td style={{ ...cell, maxWidth: 200, overflow: 'hidden', textOverflow: 'ellipsis' }} title={e.mitigation.description}>{e.mitigation.description}</td>
                <td className="mono" style={cell}>{durTxt(e.mitigation.duration, e.mitigation.durationUnit)}</td><td className="mono" style={cell}>{e.mitigation.cost || ''}</td>
                <td style={cell}>{e.post.prob}</td><td style={cell}>{e.post.sched}</td><td style={cell}>{e.post.cost}</td><Score v={scoreOf(e.post.score, e.post.prob, e.post.sched, e.post.cost)} />
              </tr>))}
          </tbody>
        </table>
      </div>
      {!sel ? <span className="cap">{tr('ws.acr.pick_event')}</span> : (
        <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)', gap: 8 }}>
          <Sec title={tr('ws.acr.tab_mappings')} testid="acr-reg-mappings">
            <table style={{ borderCollapse: 'collapse' }}><thead><tr>{['c_activity', 'c_prob', 'c_min', 'c_ml', 'c_max'].map(k => <th key={k} style={th}>{tr('ws.acr.' + k)}</th>)}</tr></thead>
              <tbody>{reg.links.filter((l: { risk: string }) => l.risk === sel.id).map((l: Record<string, any>, i: number) => <tr key={i}><td className="mono" style={cell}>{l.act}</td><td className="mono" style={cell}>{l.cur.minProb != null ? `${Math.round(100 * l.cur.minProb)}-${Math.round(100 * (l.cur.maxProb ?? l.cur.minProb))}%` : ''}</td>
                <td className="mono" style={cell}>{l.cur.minDur ?? ''}</td><td className="mono" style={cell}>{l.cur.mlDur ?? ''}</td><td className="mono" style={cell}>{l.cur.maxDur ?? ''}</td></tr>)}</tbody></table>
          </Sec>
          <Sec title={tr('ws.acr.tab_steps')} testid="acr-reg-steps">
            <table style={{ borderCollapse: 'collapse' }}><thead><tr>{['c_enabled', 'c_step', 'c_desc', 'c_dur', 'c_cost', 'c_prob', 'c_sched', 'c_score'].map(k => <th key={k} style={th}>{tr('ws.acr.' + k)}</th>)}</tr></thead>
              <tbody>{(reg.steps || []).filter((s: { id: string }) => s.id === sel.id).map((s: Record<string, any>) => <tr key={s.step}><td style={cell}>{yes(s.enabled)}</td><td className="mono" style={cell}>{s.step}</td><td style={cell}>{s.description}</td>
                <td className="mono" style={cell}>{durTxt(s.duration, s.durationUnit)}</td><td className="mono" style={cell}>{s.cost || ''}</td><td style={cell}>{s.prob}</td><td style={cell}>{s.sched}</td><Score v={s.score} /></tr>)}</tbody></table>
            <button type="button" className="btn ink sm" style={{ alignSelf: 'flex-start', margin: 6 }} data-testid="acr-reg-mitigation" onClick={() => set({ view: 'mitigation' })}>{tr('ws.acr.v_mitigation')}</button>
          </Sec>
        </div>)}
    </div>
  );
}

// ---------------------------------------------------------------- Uncertainty Factor Editor
function Uncertainty({ A, set }: { A: Record<string, any>; set: (patch: Record<string, unknown>) => void }): ReactElement {
  const u = A.utpl;
  return (
    <div data-testid="acr-uncertainty" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      {A.unc ? <span className="cap">{tr('ws.acr.unc_rows', { n: A.unc.rows.filter((r: { shape?: unknown }) => r.shape).length })}</span> : null}
      {!u ? <Empty text={tr('ws.acr.no_utpl')} /> : (
        <Sec title={`${tr('ws.acr.v_uncertainty')} · ${u.name} · ${tr('ws.acr.size')} ${u.size}`}>
          <table style={{ borderCollapse: 'collapse' }}>
            <thead><tr>{['c_name', 'c_type', 'c_min', 'c_ml', 'c_max', 'c_mean', 'c_sd', 'apply'].map(k => <th key={k} style={th}>{tr('ws.acr.' + k)}</th>)}</tr></thead>
            <tbody>{u.items.map((it: Record<string, any>) => (
              <tr key={it.index} style={{ background: String(it.index) === String(A.utplPick) ? '#DCE6F2' : undefined }}>
                <td style={cell}>{it.name}</td><td style={cell}>{it.shape ? shapeName(it.shape) : it.type}</td>
                {[it.min, it.mode, it.max, it.mean, it.sd].map((v, i) => <td key={i} className="mono" style={{ ...cell, textAlign: 'right' }}>{v == null ? '' : v + '%'}</td>)}
                <td style={cell}><input type="radio" name="acr-utpl" checked={String(it.index) === String(A.utplPick)} aria-label={tr('ws.acr.apply') + ' ' + it.name} onChange={() => set({ utplPick: String(it.index) })} /></td>
              </tr>))}
              <tr><td style={cell} colSpan={7}>{tr('risk.acu_tpl_none')}</td><td style={cell}><input type="radio" name="acr-utpl" checked={!A.utplPick} aria-label={tr('risk.acu_tpl_none')} onChange={() => set({ utplPick: '' })} /></td></tr>
            </tbody>
          </table>
        </Sec>)}
    </div>
  );
}

// ---------------------------------------------------------------- Risk Matrix
function Matrix({ A }: { A: Record<string, any> }): ReactElement {
  const tpl = (A.matrix && A.matrix.tpl) || (A.register && A.register.template);
  if (!tpl) return <Empty text={tr('ws.acr.no_matrix')} />;
  const thr: Array<{ color: string; upTo?: number | null }> = tpl.thresholds || DEFAULT_THRESHOLDS, rng: string[] = tpl.ranges, pct = (v: number): string => Math.round(v * 100) + '%';
  return (
    <div data-testid="acr-matrix" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <Sec title={tr('ws.acr.impact_tpl')}>
        <table style={{ borderCollapse: 'collapse' }}>
          <thead><tr>{['c_name', 'c_type', 'pct_based', 'prefix', 'suffix'].map(k => <th key={k} style={th}>{tr('ws.acr.' + k)}</th>)}{rng.map(r => <th key={r} style={th}>{r}</th>)}</tr></thead>
          <tbody>{tpl.impacts.map((im: Record<string, any>) => (
            <tr key={im.name}><td style={cell}>{im.name}</td><td style={cell}>{tr(im.relative ? 'ws.acr.t_percent' : 'ws.acr.t_value')}</td><td style={cell}>{yes(im.relative, 'pct_based')}</td><td style={cell}>{im.prefix}</td><td style={cell}>{im.suffix}</td>
              {rng.map(r => { const c = im.cells.find((x: { name: string }) => x.name === r); return <td key={r} className="mono" style={{ ...cell, textAlign: 'right' }}>{c ? `<${im.prefix}${c.value}${im.relative ? '%' : im.suffix}` : ''}</td>; })}</tr>))}</tbody>
        </table>
      </Sec>
      <Sec title={tr('ws.acr.prob_tpl')}>
        <table style={{ borderCollapse: 'collapse' }}>
          <thead><tr><th style={th}>{tr('ws.acr.c_name')}</th><th style={th}>{tr('ws.acr.min_value')}</th>{rng.map(r => <th key={r} style={th}>{r}</th>)}</tr></thead>
          <tbody>{[...tpl.probs].sort((a: { min: number }, b: { min: number }) => b.min - a.min).map((p: Record<string, any>) => (
            <tr key={p.name}><td style={cell}>{p.name}</td><td className="mono" style={{ ...cell, textAlign: 'right' }}>{p.min > 0 ? '>' + pct(p.min) : '<=' + pct(p.max)}</td>
              {rng.map(r => <td key={r} className="mono" style={{ ...cell, textAlign: 'right', background: scoreColor(thr, p.scores[r]) || undefined }}>{p.scores[r] ?? ''}</td>)}</tr>))}</tbody>
        </table>
      </Sec>
      <Sec title={tr('ws.acr.thresholds')}>
        <table style={{ borderCollapse: 'collapse' }}>
          <thead><tr><th style={th}>{tr('ws.acr.color')}</th><th style={th}>{tr('ws.acr.value')}</th></tr></thead>
          <tbody>{thr.map((t, i) => <tr key={i}><td style={cell}><i style={{ display: 'inline-block', width: 12, height: 12, background: t.color, border: '1px solid #888', verticalAlign: 'middle', marginRight: 6 }} />{t.color}</td>
            <td className="mono" style={{ ...cell, textAlign: 'right' }}>{t.upTo != null ? '<=' + t.upTo : '>' + (thr[i - 1] ? thr[i - 1].upTo : 0)}</td></tr>)}</tbody>
        </table>
      </Sec>
    </div>
  );
}

// ---------------------------------------------------------------- Mitigation Analysis
function Mitigation({ A, live, k, unit, toast }: { A: Record<string, any>; live: Record<string, any> | null; k: number; unit: string; toast: (msg: string) => void }): ReactElement {
  const reg = A.register, sel = reg && reg.events.find((e: { id: string }) => e.id === A.regSel);
  const [res, setRes] = useState<Record<string, any> | null>(null), [busy, setBusy] = useState(false);
  if (!sel) return <Empty text={tr('ws.acr.pick_event')} />;
  const steps = (reg.steps || []).filter((s: { id: string; enabled?: boolean }) => s.id === sel.id && s.enabled);
  const tpl = (A.matrix && A.matrix.tpl) || reg.template, thr = (tpl && tpl.thresholds) || DEFAULT_THRESHOLDS;
  const go = (): void => { setBusy(true); setTimeout(() => { try { setRes(acumenMitigation(live!.net, live!.inputs, sel.id, { iterations: +A.iterations || 1000, seed: +A.seed || 1, p: +A.pValue || 50, k })); } catch (e) { toast(tr('risk.acu_run_failed', { error: e instanceof Error ? e.message : String(e) })); } setBusy(false); }, 0); };
  const r = res && res.id === sel.id ? res : null;
  const W = 600, H = 240, L = 40, T = 26, B = 30, iw = W - L - 10, ih = H - T - B, max = r ? nice(Math.max(1, ...r.bars.map((b: { contribution: number }) => b.contribution / 60 / (unit === 'h' ? 1 : HPD)))) : 1;
  return (
    <div data-testid="acr-mitigation" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <div style={{ textAlign: 'center', fontSize: 15 }}>{`${sel.id}: ${sel.name}`}</div>
      {!steps.length ? <Empty text={tr('ws.acr.mit_no_steps')} /> : null}
      {!live ? <Empty text={tr('ws.acr.no_run')} /> : null}
      <button type="button" className="btn ink sm" style={{ alignSelf: 'center' }} data-testid="acr-mit-run" disabled={!live || busy} onClick={go}>{busy ? tr('risk.acu_running') : tr('ws.acr.mit_run')}</button>
      {r ? <>
        {r.first ? <div style={{ textAlign: 'center', fontSize: 11.5, color: '#E46C0A' }}>{tr('ws.acr.mit_first', { act: `${live!.net.tasks[r.first.i].code}: ${live!.net.tasks[r.first.i].name}`, date: day(r.first.start), p: +A.pValue || 50 })}</div> : null}
        <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', maxWidth: W, alignSelf: 'center' }} role="img" aria-label={tr('ws.acr.v_mitigation')}>
          <rect x={L} y={T} width={iw} height={ih} fill="#F7F7F7" />
          {r.bars.map((b: Record<string, any>, i: number) => {
            const bw = iw / r.bars.length, v = b.contribution / 60 / (unit === 'h' ? 1 : HPD), y = T + ih - (v / max) * ih, x = L + i * bw + bw * 0.2;
            const score = b.step ? b.step.score : sel.score;
            return <g key={i}><rect x={x} y={y} width={bw * 0.6} height={T + ih - y} fill={scoreColor(thr, score) || '#C00000'} stroke="#555" strokeWidth="0.5" />
              {b.step ? <text x={x + bw * 0.3} y={y - 4} fontSize="10" textAnchor="middle">{fmtDur(b.cumDur, unit)}</text> : null}
              <text x={x + bw * 0.3} y={T + ih + 14} fontSize="10.5" textAnchor="middle">{b.step ? tr('ws.acr.mit_step', { n: b.step.step }) : tr('ws.acr.mit_none')}</text></g>;
          })}
          <text x={L - 6} y={T + 4} fontSize="10" textAnchor="end">{max}</text><text x={L - 6} y={T + ih} fontSize="10" textAnchor="end">0</text>
          <text x={12} y={T + ih / 2} fontSize="11" transform={`rotate(-90 12 ${T + ih / 2})`} textAnchor="middle">{tr('ws.acr.mit_axis')}</text>
          <text x={L + iw / 2} y={H - 2} fontSize="11" textAnchor="middle">{tr('ws.acr.mit_steps_axis')}</text>
        </svg>
        <table style={{ borderCollapse: 'collapse', alignSelf: 'center' }} data-testid="acr-mit-grid">
          <thead><tr><th style={th}>#</th><th style={th}>{tr('ws.acr.c_desc')}</th><th style={th}>{tr('ws.acr.mit_cum_dur')}</th><th style={th}>{tr('ws.acr.mit_cum_cost')}</th><th style={th}>{tr('ws.acr.mit_cum_red')}</th></tr></thead>
          <tbody>{r.bars.filter((b: { step?: unknown }) => b.step).map((b: Record<string, any>) => <tr key={b.step.step}><td className="mono" style={cell}>{b.step.step}</td><td style={cell}>{b.step.description}</td><td className="mono" style={{ ...cell, textAlign: 'right' }}>{fmtDur(b.cumDur, unit)}</td>
            <td className="mono" style={{ ...cell, textAlign: 'right' }}>{b.cumCost.toLocaleString()}</td><td className="mono" style={{ ...cell, textAlign: 'right' }}>{fmtDur(b.reduction, unit)}</td></tr>)}</tbody>
        </table>
      </> : null}
    </div>
  );
}

// ---------------------------------------------------------------- Executive Briefing
export function briefingText(res: Record<string, any>, unit: string, topN = 10): string {
  const out: string[] = [];
  for (const row of res.rows) {
    const d = row.drv, n = Math.min(topN || 10, Math.max(d.acts.filter((a: { risk: number }) => a.risk > 0).length, d.events.length));
    out.push(tr('ws.acr.b_summary', { act: `${row.code} - ${row.name}` }), tr('ws.acr.b_det', { p: row.detP, date: day(row.det) }), tr('ws.acr.b_mean', { p: row.meanP, date: day(row.mean) }),
      tr('ws.acr.b_p0', { date: day(row.p0) }), ...Object.keys(row.p).map(Number).filter(q => q > 0 && q < 100).sort((a, b) => a - b).map(q => tr('ws.acr.b_p', { p: q, date: day(row.p[q]) })),
      tr('ws.acr.b_p100', { date: day(row.p100) }), tr('ws.acr.b_rrf', { v: Math.round(100 * row.rrf) }), tr('ws.acr.b_range', { n: row.rangeDays }), tr('ws.acr.b_top', { n, p: d.p }));
    // the briefing lists event contributions only, smallest first (as the owner's briefings do)
    for (const a of d.acts.filter((x: { risk: number }) => x.risk > 0).slice(0, n).reverse()) out.push(tr('ws.acr.b_act', { act: `${a.code} - ${a.name}`, total: fmtUnits(a.risk, unit), n: a.events.length, upTo: fmtUnits(Math.max(...a.events.map((e: [string, number]) => e[1])), unit) }));
    for (const e of d.events.slice(0, n).reverse()) out.push(tr('ws.acr.b_event', { ev: `${e.id}: ${e.name}`, total: fmtUnits(e.total, unit), n: e.acts, upTo: fmtUnits(e.upTo, unit) }));
    out.push('');
  }
  return out.join('\n');
}
function Briefing({ res, unit, topN, toast }: { res: Record<string, any>; unit: string; topN: number; toast: (msg: string) => void }): ReactElement {
  const text = briefingText(res, unit, topN);
  const copy = (): void => { try { navigator.clipboard.writeText(text).then(() => toast(tr('ws.acr.brief_copied')), bestEffort('clipboard blocked: the briefing stays on screen')); } catch (e) { bestEffort('no clipboard: the briefing stays on screen')(e); } };
  return (
    <div data-testid="acr-briefing" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <button type="button" className="btn cream sm" style={{ alignSelf: 'flex-end' }} onClick={copy}>{tr('ws.acr.brief_copy')}</button>
      <div style={{ whiteSpace: 'pre-wrap', fontSize: 12, lineHeight: 1.6, background: '#fff', border: '1px solid #D9DEE4', padding: 12 }}>{text}</div>
    </div>
  );
}

// ---------------------------------------------------------------- the workspace
// Right Panel views (Acumen's Views > Right Panel order), then the Templates group's two editors and the Import / Publish group's briefing.
export const VIEWS = ['exposure', 'drivers', 'register', 'mitigation', 'uncertainty', 'matrix', 'briefing'] as const;
const PANEL = VIEWS.slice(0, 4), TEMPLATES = ['uncertainty', 'matrix'] as const;
const Grp = ({ name, children }: { name: string; children?: ReactNode }): ReactElement => (
  <div role="group" aria-label={name} style={{ display: 'flex', flexDirection: 'column', gap: 2, padding: '0 10px', borderRight: '1px solid #E3E8EE' }}>
    <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexGrow: 1 }}>{children}</div>
    <span style={{ fontSize: 9.5, color: '#6B7785', textAlign: 'center' }}>{name}</span>
  </div>);
const tabStyle = (on: boolean): CSSProperties => ({ border: '1px solid #C9D1DB', borderBottom: 0, background: on ? '#fff' : '#EEF1F5', fontSize: 11, padding: '3px 10px', borderRadius: '4px 4px 0 0', cursor: 'pointer' });

export interface AcumenWorkspaceProps {
  A: Record<string, any>;
  set: (patch: Record<string, unknown>) => void;
  run: () => void;
  busy: boolean;
  live: Record<string, any> | null;
  canRun: boolean;
  toast: (msg: string) => void;
  files: ReactNode;
  importBtn: ReactNode;
}

export default function AcumenWorkspace({ A, set, run, busy, live, canRun, toast, files, importBtn }: AcumenWorkspaceProps): ReactElement {
  const res = A.result, view = (VIEWS as readonly string[]).includes(A.view) ? A.view : 'exposure', unit = A.unit === 'h' ? 'h' : 'd';
  const k = res ? Math.min(res.rows.length - 1, Math.max(0, +A.sel || 0)) : 0, row = res && res.rows[k];
  const [opts, setOpts] = useState(false);
  // drivers at a new P-value come from the session's run; after a reload the stored P stays until the next run
  const setP = (p: number): void => {
    const patch: Record<string, unknown> = { pValue: p };
    if (res && live && live.result === res) {
      const rows = res.rows.map((r: Record<string, any>, j: number) => ({ ...r, drv: driversOf(live as any, j, p, A.register) }));
      const next = { ...res, rows, p };
      live.result = next; patch.result = next;
    }
    set(patch);
  };
  const needsRun = ['exposure', 'drivers', 'briefing'].includes(view) && !row;
  const btn = (v: string) => ({ type: 'button' as const, 'aria-pressed': v === view, 'data-testid': 'acr-view-' + v, className: 'btn sm' + (v === view ? ' cream' : ' ghost'), onClick: () => set({ view: v }) });
  // the S3 // Risk ribbon in Acumen's group order: Activities, Risk Exposure, Risk Drivers, Analysis, Templates, Import / Publish
  return (
    <div className="panel" role="region" data-testid="acr-workspace" aria-label={tr('ws.acr.title')} style={{ display: 'flex', flexDirection: 'column', overflow: 'hidden', background: '#F4F6F9', height: '100%', minHeight: 560 }}>
      <div style={{ display: 'flex', alignItems: 'stretch', flexWrap: 'wrap', rowGap: 6, padding: '6px 0', borderBottom: '1px solid #C9D1DB', background: '#fff', fontSize: 11 }}>
        <Grp name={tr('ws.acr.g_activities')}><label style={{ display: 'flex', gap: 4, alignItems: 'center' }}><span className="lbl">{tr('ws.acr.unit')}</span>
          <Select quiet data-testid="acr-unit" aria-label={tr('ws.acr.unit')} value={unit} onChange={(e: ChangeEvent<HTMLSelectElement>) => set({ unit: e.target.value })}><option value="d">{tr('ws.acr.days')}</option><option value="h">{tr('ws.acr.hours')}</option></Select></label></Grp>
        <Grp name={tr('ws.acr.v_exposure')}><label style={{ display: 'flex', gap: 4, alignItems: 'center' }}><span className="lbl">{tr('ws.acr.p_value')}</span>
          <Select quiet data-testid="acr-p" aria-label={tr('ws.acr.p_value')} value={A.pValue ?? 80} onChange={(e: ChangeEvent<HTMLSelectElement>) => setP(+e.target.value)}>{Array.from({ length: 19 }, (_, i) => 5 + 5 * i).map(p => <option key={p} value={p}>{'P' + p}</option>)}</Select></label></Grp>
        <Grp name={tr('ws.acr.v_drivers')}><label style={{ display: 'flex', gap: 4, alignItems: 'center' }}><span className="lbl">{tr('ws.acr.show_top')}</span>
          <Select quiet aria-label={tr('ws.acr.show_top')} value={A.topN ?? 10} onChange={(e: ChangeEvent<HTMLSelectElement>) => set({ topN: +e.target.value })}>{[3, 5, 10, 15, 20].map(n => <option key={n} value={n}>{n}</option>)}<option value={0}>{tr('ws.acr.all')}</option></Select></label></Grp>
        <Grp name={tr('ws.acr.g_analysis')}>
          <button type="button" className="btn ink sm" data-testid="acr-run" disabled={!canRun || busy} onClick={run}>{busy ? tr('risk.acu_running') : tr('ws.acr.run')}</button>
          <button type="button" className="btn cream ghost sm" aria-expanded={opts} data-testid="acr-options" onClick={() => setOpts(!opts)}>{tr('ws.acr.options')}</button></Grp>
        <Grp name={tr('ws.acr.g_templates')}>{TEMPLATES.map(v => <button key={v} {...btn(v)}>{tr('ws.acr.t_' + v)}</button>)}</Grp>
        <Grp name={tr('ws.acr.g_publish')}>{importBtn}<button {...btn('briefing')}>{tr('ws.acr.v_briefing')}</button></Grp>
      </div>
      {opts ? (
        <div data-testid="acr-options-pane" style={{ display: 'flex', gap: 24, flexWrap: 'wrap', padding: '8px 12px', background: '#fff', borderBottom: '1px solid #C9D1DB', fontSize: 11 }}>
          <fieldset style={{ border: 0, padding: 0 }}><legend className="lbl">{tr('ws.acr.simulation')}</legend>
            <label style={{ display: 'flex', gap: 4, alignItems: 'center' }}>{tr('ws.acr.iterations')}<input className="cell mono" style={{ width: 64 }} value={A.iterations ?? 1000} onChange={e => set({ iterations: e.target.value })} /></label></fieldset>
          <fieldset style={{ border: 0, padding: 0 }}><legend className="lbl">{tr('ws.acr.scenarios')}</legend>
            {SCENARIOS.map(s => <label key={s} style={{ display: 'flex', gap: 4 }}><input type="radio" name="acr-sc" data-testid={'acr-sc-' + s} checked={(A.scenario || 'none') === s} onChange={() => set({ scenario: s })} />{tr('ws.acr.sc_' + s)}</label>)}</fieldset>
          <fieldset style={{ border: 0, padding: 0 }}><legend className="lbl">{tr('ws.acr.repeat')}</legend>
            <label style={{ display: 'flex', gap: 4 }}><input type="checkbox" checked={A.fixedSeed !== false} onChange={e => set({ fixedSeed: e.target.checked })} />{tr('ws.acr.fixed_seed')}</label>
            <label style={{ display: 'flex', gap: 4, alignItems: 'center' }}>{tr('ws.acr.seed')}<input className="cell mono" style={{ width: 64 }} disabled={A.fixedSeed === false} value={A.seed ?? 1} onChange={e => set({ seed: e.target.value })} /></label></fieldset>
          <fieldset style={{ border: 0, padding: 0 }}><legend className="lbl">{tr('ws.acr.prob_mode')}</legend>
            {['bernoulli', 'multiply'].map(m => <label key={m} style={{ display: 'flex', gap: 4 }}><input type="radio" name="acr-pm" checked={(A.probMode || 'bernoulli') === m} onChange={() => set({ probMode: m })} />{tr('ws.acr.pm_' + m)}</label>)}</fieldset>
        </div>) : null}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 4, padding: '6px 10px', background: '#fff', borderBottom: '1px solid #C9D1DB', fontSize: 11 }}>{files}</div>
      <div style={{ display: 'grid', gridTemplateColumns: '240px minmax(0, 1fr)', flexGrow: 1, minHeight: 0 }}>
        <Sec title={tr('ws.acr.activities')} testid="acr-left">
          <div role="listbox" aria-label={tr('ws.acr.activities')} style={{ overflow: 'auto', background: '#fff', flexGrow: 1 }}>
            {res ? res.rows.map((r: { code: string; name: string }, j: number) => <div key={r.code} role="option" aria-selected={j === k} tabIndex={0} onClick={() => set({ sel: j })} onKeyDown={e => e.key === 'Enter' && set({ sel: j })}
              style={{ padding: '4px 8px', fontSize: 11, cursor: 'pointer', background: j === k ? '#DCE6F2' : undefined, borderBottom: '1px solid #EEF1F5' }}><b className="mono">{r.code}</b>{' ' + r.name}</div>) : <Empty text={tr('ws.acr.no_run')} />}
          </div>
        </Sec>
        <div style={{ display: 'flex', flexDirection: 'column', minHeight: 0 }}>
          <div role="tablist" aria-label={tr('ws.acr.views')} style={{ display: 'flex', gap: 2, padding: '4px 6px 0', background: '#E3E8EE', flexWrap: 'wrap' }}>
            {PANEL.map(v => <button key={v} type="button" role="tab" aria-selected={v === view} data-testid={'acr-view-' + v} onClick={() => set({ view: v })} style={tabStyle(v === view)}>{tr('ws.acr.v_' + v)}</button>)}
            {(PANEL as readonly string[]).includes(view) ? null : <span role="tab" aria-selected="true" style={tabStyle(true)}>{tr('ws.acr.v_' + view)}</span>}
          </div>
          <div role="tabpanel" style={{ flexGrow: 1, overflow: 'auto', padding: 10, background: '#fff' }}>
            {needsRun ? <Empty text={tr('ws.acr.no_run')} />
              : view === 'exposure' ? <Exposure row={row} res={res} />
                : view === 'drivers' ? <>{!(live && live.result === res) && res.p !== +(A.pValue ?? 80) ? <span className="cap">{tr('ws.acr.stale_p')}</span> : null}<Drivers row={row} A={A} set={set} unit={unit} /></>
                  : view === 'register' ? <Register A={A} set={set} />
                    : view === 'uncertainty' ? <Uncertainty A={A} set={set} />
                      : view === 'matrix' ? <Matrix A={A} />
                        : view === 'mitigation' ? <Mitigation A={A} live={live} k={k} unit={unit} toast={toast} />
                          : <Briefing res={res} unit={unit} topN={+A.topN || 10} toast={toast} />}
          </div>
        </div>
      </div>
    </div>);
}
