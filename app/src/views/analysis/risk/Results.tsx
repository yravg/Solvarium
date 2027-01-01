import { engineApi } from '../../../engine/engineApi.js';
import { fmtDate as fmtMoment } from '../../../analysis/parity/units.ts';
import React from 'react';
import type { ReactNode } from 'react';
import { RiskStyle, RunBar, ConvTile, riskCaption, riskTags, isStale, storedRun, riskState, currentResult, fmtFinish, dayIndex, pctS, download, downloadPng, LOW_ITERATIONS } from './common.tsx';
import type { RiskContext, RiskStateData } from './common.tsx';
import { percentiles, probBy, detRank, histogram, ssiTornado, crucialityTornado, costTornado, pathTable, mergeBias, PLEVELS, wdAt, confidenceResults, confidenceMd, magnitudeColor, CI_GRADIENT, TOP_CHOICES, topOf } from '../../../analysis/risk/sensitivity.ts';
import { driverTornado } from '../../../analysis/risk/contingency.ts';
import { ContingencyPanel } from './ContingencyPanel.tsx';
import { DEMO_CONF, DEMO_EVENTS, DEMO_SSI, DEMO_PATHS, DEMO_RUN } from '../../../analysis/risk/demo.ts';
import { tr } from '../../../i18n/index.js';
import { EmptyState, KpiBand, KpiTile, Meter, Section, Segmented, Select, StatusPill, Table, Th } from '../../../design/ui';

// Risk · simulation results + paths (F24, F27–F28). Port of Risk.dc.html; layout from RiskResults.dc.html.
export { riskCaption, riskTags };

export interface ConfData {
  cols: string[];
  rows: string[][];
  cpm: string[];
  detP: number;
  contract: string[];
  meet: Array<[string, number | null]>;
  note: string | null;
}

export interface TornadoRow {
  label: string;
  sub: string;
  idx: number;
  color?: string;
  onClick?: () => void;
}

export interface PathThresholds {
  nc: number;
  hidden: number;
  gap: number;
  q: string;
}

function Unit({ ctx, st }: { ctx: RiskContext; st: RiskStateData }) {
  return <Segmented label={tr('ws.rk.date_precision')} value={st.unit} onChange={(unit: string) => ctx.setAn('risk', { unit })} items={['d', 'h:mm', 'h:mm:ss'].map(u => ({ value: u, label: u }))} />;
}

// T-45-07: the project finish from the hour-resolution CPM each iteration re-ran on native calendars.
function HourRow({ res, cols }: { res: Record<string, any>; cols: number }) {
  const s = (res.hours.finish as number[]).filter(Number.isFinite).sort((a, b) => a - b);
  if (!s.length) return null;
  const q = (p: number): string => fmtMoment(s[Math.min(s.length - 1, Math.floor(p * (s.length - 1)))], 'h:mm', { year4: true });
  return <tr data-testid="risk-hours"><td colSpan={cols} style={{ color: 'var(--text-2)', whiteSpace: 'normal' }}>{tr('risk.hour_cpm_row', { p10: q(0.1), p50: q(0.5), p90: q(0.9), det: fmtMoment(res.hours.det, 'h:mm', { year4: true }) })}</td></tr>;
}

// The figures the tiles and the confidence table share.
function confData(ctx: RiskContext, st: RiskStateData, res: Record<string, any> | null): ConfData {
  if (!res) return { ...(DEMO_CONF as unknown as ConfData), note: null };
  const k = (res.tracked as string[]).slice(0, 3), P = k.map((_, i) => percentiles(res, i) as Record<number, number>);
  const f = (t: number): string => fmtFinish(ctx.startDate, t, st.unit);
  const c = st.contract;
  const cd = c ? dayIndex(ctx.startDate, c.contractDate) : null, ld = c ? dayIndex(ctx.startDate, c.ldDate) : null;
  return {
    cols: k.map(id => `${id} ${res.names[id] || ''}`.trim()),
    rows: (PLEVELS as number[]).map(q => ['P' + q, ...P.map(p => f(p[q]))]),
    cpm: k.map(id => f(res.det.EF[id])),
    detP: Math.round(detRank(res, 0) * 100),
    contract: [c ? `${fmtFinish(ctx.startDate, (cd ?? 0) + 1, 'd')} · LD ${fmtFinish(ctx.startDate, (ld ?? 0) + 1, 'd')}` : tr('risk.set_in_exposure'), ...k.slice(1).map(() => '—')],
    meet: [[`${k[0]} contract`, c ? probBy(res, 0, cd) : null], [`${k[0]} LD date`, c ? probBy(res, 0, ld) : null], ...k.slice(1).map((id, i): [string, number | null] => [`${id} CPM`, detRank(res, i + 1)])],
    note: c ? `dates from Contract/EoT register · EoT +${c.eotWd || 0} wd` : tr('risk.no_contract_eot_dates_enter_them_on'),
  };
}

const meetTone = (p: number | null): 'bad' | 'warn' | 'ok' | undefined => (p == null ? undefined : p < 0.3 ? 'bad' : p < 0.6 ? 'warn' : 'ok');
// The headline of the run. Three figures repeat the confidence table on purpose, the P80 first.
function Tiles({ ctx, res, d }: { ctx: RiskContext; res: Record<string, any> | null; d: ConfData }) {
  const at = (q: string): string => (d.rows.find(r => r[0] === q) || ['', '—'])[1];
  return (
    <div className="rk-kpis seven"><KpiBand cols={7} label={tr('ws.rk.key_figures')} testid="risk-tiles">
      <KpiTile hero testid="risk-tile-p80" label={tr('ws.rk.p80_of', { v0: d.cols[0] })} value={at('P80')} note={tr('ws.rk.p50_p90_short', { a: at('P50').slice(0, 5), b: at('P90').slice(0, 5) })} />
      <KpiTile label={tr('ws.rk.deterministic_short')} value={d.cpm[0]} note={tr('ws.rk.sits_at_p', { n: d.detP })} />
      {d.meet.slice(0, 4).map(([l, p]) => <KpiTile key={l} label={tr('ws.rk.p_meet_of', { v0: l })} title={l} value={pctS(p)} note={<Meter value={(p || 0) * 100} label={l} tone={meetTone(p)} />} />)}
      <ConvTile ctx={ctx} res={res} />
    </KpiBand></div>
  );
}

function Confidence({ ctx, st, res, d }: { ctx: RiskContext; st: RiskStateData; res: Record<string, any> | null; d: ConfData }) {
  const { cols, rows, cpm, contract, note } = d, n = cols.length + 1;
  return (
    <Section testid="risk-confidence" title={tr('risk.confidence_dates')} meta="P10–P90" actions={<>{res ? <button type="button" className="btn cream ghost sm" data-testid="risk-confidence-md" title={tr('risk.export_md_hint')} onClick={() => exportConfidenceMd(ctx, st, res)}>⤓ MD</button> : null}<Unit ctx={ctx} st={st} /></>}>
      <Table label={tr('risk.confidence_dates')}>
        <colgroup><col style={{ width: 70 }} /><col style={{ width: 140 }} />{cols.slice(1).map(c => <col key={c} />)}</colgroup>
        <thead><tr><Th>P</Th>{cols.map(c => <Th key={c} title={c}>{c}</Th>)}</tr></thead>
        <tbody>
          {rows.map(r => <tr key={r[0]} className={r[0] === 'P80' ? 'rk-p80' : r[0] === 'P50' || r[0] === 'P90' ? 'b' : undefined} data-testid={'conf-' + r[0]}><td style={{ color: 'var(--muted)' }}>{r[0]}</td>{r.slice(1).map((x, i) => <td key={i}>{x}</td>)}</tr>)}
          <tr style={{ color: 'var(--muted)' }}><td>CPM</td>{cpm.map((x, i) => <td key={i}>{x}</td>)}</tr>
          {res && res.hours ? <HourRow res={res} cols={n} /> : null}
          <tr style={{ color: 'var(--bad-ink)' }}><td>{tr('risk.contract')}</td>{contract.map((x, i) => <td key={i}>{x}</td>)}</tr>
        </tbody>
      </Table>
      <p className="cap" style={{ margin: '7px 12px 8px' }}>{tr('risk.p_meet_date')}: {note || tr('risk.dates_from_contract_eot_register_eot_4')}</p>
    </Section>
  );
}

// Histogram + cumulative curve with contract, LD, deterministic and P-markers (F27 task 2).
export function exportConfidenceMd(ctx: RiskContext, st: RiskStateData, res: Record<string, any>): void {
  const c = st.contract, cd = c ? dayIndex(ctx.startDate, c.contractDate) : null;
  const md = confidenceMd(confidenceResults(res, { targets: c ? { 0: cd } : {} } as any), { fmt: (t: number) => fmtFinish(ctx.startDate, t, 'd'), title: `${tr('risk.confidence_dates')} · ${ctx.meta.name} · ${ctx.meta.rev}` });
  download(`confidence-seed${res.seed}-${res.iterations}it.md`, md, 'text/markdown');
}
const SVG_TEXT = 7.7; // 11 px at the width the board draws
const AXIS = { fontSize: SVG_TEXT, fill: 'var(--muted)' };
const ChartAxes = ({ maxN, mid }: { maxN: number; mid: number }) => <>
  <line x1="34" y1="170" x2="510" y2="170" stroke="var(--line-2)" /><line x1="34" y1="95" x2="510" y2="95" stroke="var(--line)" /><line x1="34" y1="20" x2="510" y2="20" stroke="var(--line)" />
  <text x="30" y="173" textAnchor="end" {...AXIS}>0</text><text x="30" y="98" textAnchor="end" {...AXIS}>{mid}</text><text x="30" y="23" textAnchor="end" {...AXIS}>{maxN}</text>
  <text x="514" y="173" {...AXIS}>0</text><text x="514" y="98" {...AXIS}>50</text><text x="514" y="23" {...AXIS}>100%</text>
</>;
const LATE = 'color-mix(in srgb, var(--bad) 28%, var(--surface))';
function DistSection({ tabs, k, ctx, n, aria, svg, note }: { tabs: string[]; k: number; ctx: RiskContext; n: number; aria: string; svg: ReactNode; note: string }) {
  return (
    <Section testid="risk-distribution" title={tr('risk.distribution', { v0: tabs[k] })} meta={tr('risk.histogram_cumulative_iterations', { v0: n.toLocaleString('en-GB') })}
      actions={<Segmented label={tr('ws.rk.milestone')} value={k} onChange={(distK: number) => ctx.setAn('risk', { distK })} items={tabs.map((t, i) => ({ value: i, label: t }))} />}>
      <div style={{ padding: '0 12px' }}><svg viewBox="0 0 534 188" width="100%" role="img" aria-label={aria} style={{ display: 'block' }}>{svg}</svg></div>
      <Legend />
      <p className="rk-note"><b style={{ fontWeight: 600 }}>{tr('risk.merge_bias_2')}</b>{' '}{note}</p>
    </Section>
  );
}
function Distribution({ ctx, st, res }: { ctx: RiskContext; st: RiskStateData; res: Record<string, any> | null }) {
  const k = Math.min(st.distK || 0, res ? res.tracked.length - 1 : 2);
  const tabs: string[] = res ? res.tracked.slice(0, 3) : ['M060', 'M040', 'M050'];
  if (!res) return <DemoDistribution tabs={tabs} k={k} ctx={ctx} />;
  const h = histogram(res, k, 24) as Array<{ from: number; to: number; n: number }>, n: number = res.iterations;
  if (!h.length || !n) return null;
  const x0 = 36, x1 = 510, lo = h[0].from, hi = h[h.length - 1].to + 1;
  const X = (t: number): number => x0 + (t - lo) / Math.max(1, hi - lo) * (x1 - x0);
  const maxN = Math.max(...h.map(b => b.n)), Y = (c: number): number => 170 - c / maxN * 150;
  const c = st.contract, ld = c && k === 0 ? dayIndex(ctx.startDate, c.ldDate) : null, cd = c && k === 0 ? dayIndex(ctx.startDate, c.contractDate) : null;
  const P = percentiles(res, k) as Record<number, number>, det: number = res.det.EF[res.tracked[k]];
  let cum = 0;
  const pts = [`${x0},170`, ...h.map(b => { cum += b.n; return `${X(b.to + 1).toFixed(1)},${(170 - cum / n * 150).toFixed(1)}`; })].join(' ');
  const bw = (x1 - x0) / h.length - 2;
  const f = (t: number): string => fmtFinish(ctx.startDate, t, 'd');
  const mk = (t: number | null, label: string, color: string, y: number, opts: { solid?: boolean; dash?: string; w?: number; left?: boolean; fw?: number } = {}) => (t == null ? null : <g key={label}><line x1={X(t)} y1={y} x2={X(t)} y2="170" stroke={color} strokeDasharray={opts.solid ? undefined : opts.dash || '3 3'} strokeWidth={opts.w || 1} /><text x={X(t) + (opts.left ? -3 : 3)} y={y + 6} fontSize={SVG_TEXT} fill={color} fontWeight={opts.fw || 600} textAnchor={opts.left ? 'end' : 'start'}>{label}</text></g>);
  const ticks = [0, 0.25, 0.5, 0.75, 1].map(q => Math.round(lo + q * (hi - lo)));
  const mb = mergeBias(res, 2) as Array<{ id: string; name: string; gap: number }>;
  return <DistSection tabs={tabs} k={k} ctx={ctx} n={n} aria={`${tabs[k]} P50 ${f(P[50])}, P80 ${f(P[80])}, P90 ${f(P[90])}`}
    note={tr('risk.the_deterministic_finish_sits_at_p_p50', { v0: fmtFinish(ctx.startDate, det), v1: Math.round(detRank(res, k) * 100), v2: wdAt(res, P[50]) - wdAt(res, det) >= 0 ? '+' : '', v3: wdAt(res, P[50]) - wdAt(res, det), v4: wdAt(res, P[80]) - wdAt(res, det) >= 0 ? '+' : '', v5: wdAt(res, P[80]) - wdAt(res, det), v6: mb.length ? `: paths merge at ${mb.map(m => tr('risk.wd_at_p80', { id: m.id, name: m.name, gap: m.gap })).join(', ')}` : '', v7: '' })}
    svg={<>
      <ChartAxes maxN={maxN} mid={Math.round(maxN / 2)} />
      {h.map(b => <rect key={b.from} x={(X(b.from) + 1).toFixed(1)} y={Y(b.n).toFixed(1)} width={bw.toFixed(1)} height={(170 - Y(b.n)).toFixed(1)} fill={ld != null && b.to + 1 > ld + 1 ? LATE : 'var(--line-2)'} />)}
      <polyline points={pts} fill="none" stroke="var(--text)" strokeWidth="1.5" />
      {mk(cd != null ? cd + 1 : null, `contract ${f((cd ?? 0) + 1)} · ${pctS(probBy(res, 0, cd))}`, 'var(--bad)', 30, { left: true, dash: '1 2', fw: 400 })}
      {mk(P[10], `P10 ${f(P[10])}`, 'var(--muted)', 44, { left: true, dash: '2 3', fw: 400 })}
      {mk(ld != null ? ld + 1 : null, `LD date ${f((ld ?? 0) + 1)} · ${pctS(probBy(res, 0, ld))}`, 'var(--bad)', 18, { left: true, solid: true, w: 1.6 })}
      {mk(det, `det. ${fmtFinish(ctx.startDate, det)} · P${Math.round(detRank(res, k) * 100)}`, 'var(--muted)', 6, { left: true, dash: '2 3', fw: 400 })}
      {mk(P[50], `P50 ${f(P[50])}`, 'var(--text)', 6)}
      {mk(P[80], `P80 ${f(P[80])}`, 'var(--text)', 58, { fw: 700 })}
      {mk(P[90], `P90 ${f(P[90])}`, 'var(--text)', 78)}
      <circle cx={X(P[80])} cy={170 - 0.8 * 150} r="3" fill="var(--bad)" />
      {ticks.map(t => <text key={t} x={X(t)} y="184" textAnchor="middle" {...AXIS}>{f(t)}</text>)}
    </>} />;
}
function Legend() {
  const box = (bg: string) => <i style={{ width: 9, height: 9, background: bg, display: 'inline-block' }} />, rule = (bg: string) => <i style={{ width: 12, height: 2, background: bg, display: 'inline-block' }} />;
  return <div className="rk-legend">
    <span>{box('var(--line-2)')}{tr('risk.on_or_before_ld_date')}</span>
    <span>{box(LATE)}{tr('risk.after_ld_date')}</span>
    <span>{rule('var(--text)')}{tr('risk.cumulative')}</span>
    <span>{rule('var(--bad)')}{tr('risk.ld_date_register')}</span>
    <span>{tr('risk.x_finish_day_working_days')}</span>
  </div>;
}
function DemoDistribution({ tabs, k, ctx }: { tabs: string[]; k: number; ctx: RiskContext }) {
  const g: Array<[number, number]> = [[36.0, 160.6], [56.6, 155.9], [77.2, 155.9], [97.8, 151.2], [118.4, 151.2], [139.0, 155.9], [159.6, 155.9], [180.2, 113.8], [200.8, 104.4]];
  const r: Array<[number, number]> = [[221.4, 57.5], [242.0, 20.0], [262.6, 76.2], [283.2, 85.6], [303.8, 76.2], [324.4, 132.5], [345.0, 141.9], [365.6, 141.9], [386.2, 141.9], [406.8, 151.2], [427.4, 155.9], [448.0, 160.6], [468.6, 162.5], [489.2, 163.4]];
  const T = { fontSize: SVG_TEXT };
  return <DistSection tabs={tabs} k={k} ctx={ctx} n={DEMO_RUN.iterations} aria={`${tabs[k]} P50 09/12, P80 12/12, P90 17/12`} note={tr('risk.the_deterministic_finish_06_12_17_00')}
    svg={<>
      <ChartAxes maxN={800} mid={400} />
      <g fill="var(--line-2)">{g.map(([x, y]) => <rect key={x} x={x} y={y} width="18.6" height={(170 - y).toFixed(1)} />)}</g>
      <g fill={LATE}>{r.map(([x, y]) => <rect key={x} x={x} y={y} width="18.6" height={(170 - y).toFixed(1)} />)}</g>
      <polyline points="34,170 56.6,168.5 77.2,166.2 97.8,164.0 118.4,161.0 139.0,158.0 159.6,155.8 180.2,153.5 200.8,144.5 221.4,134.0 242.0,116.0 262.6,92.0 283.2,77.0 303.8,63.5 324.4,48.5 345.0,42.5 365.6,38.0 386.2,33.5 406.8,29.0 427.4,26.0 448.0,23.8 468.6,22.2 489.2,21.1 509.8,20.0" fill="none" stroke="var(--text)" strokeWidth="1.5" />
      <line x1="139" y1="30" x2="139" y2="170" stroke="var(--bad)" strokeDasharray="1 2" /><text x="136" y="38" {...T} fill="var(--bad)" textAnchor="end">{tr('risk.contract_29_11_8')}</text>
      <line x1="166.5" y1="44" x2="166.5" y2="170" stroke="var(--muted)" strokeDasharray="2 3" /><text x="163" y="52" {...T} fill="var(--muted)" textAnchor="end">P10 03/12</text>
      <line x1="221.4" y1="18" x2="221.4" y2="170" stroke="var(--bad)" strokeWidth="1.6" /><text x="218" y="25" {...T} fill="var(--bad)" fontWeight="600" textAnchor="end">{tr('risk.ld_date_05_12_24')}</text>
      <line x1="242" y1="6" x2="242" y2="170" stroke="var(--muted)" strokeDasharray="2 3" /><text x="239" y="12" {...T} fill="var(--muted)" textAnchor="end">{tr('risk.det_06_12_17_00_p36')}</text>
      <line x1="260" y1="6" x2="260" y2="170" stroke="var(--text)" strokeDasharray="3 3" /><text x="263" y="12" {...T} fill="var(--text)" fontWeight="600">P50 09/12</text>
      <line x1="322.3" y1="50" x2="322.3" y2="170" stroke="var(--text)" strokeDasharray="3 3" /><text x="326" y="64" {...T} fill="var(--text)" fontWeight="700">P80 12/12</text>
      <line x1="379.3" y1="36" x2="379.3" y2="170" stroke="var(--text)" strokeDasharray="3 3" /><text x="383" y="84" {...T} fill="var(--text)" fontWeight="600">P90 17/12</text>
      <circle cx="322.3" cy="50" r="3" fill="var(--bad)" />
      {([[46.3, '25/11'], [149.3, '02/12'], [252.3, '09/12'], [355.3, '16/12'], [458.3, '23/12']] as Array<[number, string]>).map(([x, t]) => <text key={t} x={x} y="184" textAnchor="middle" {...AXIS}>{t}</text>)}
    </>} />;
}

// Tornado panel (both kinds). rows: [{ label, sub, idx, onClick }]
export function tornadoSvg(title: string, method: string, rows: TornadoRow[], scale = 200): string {
  const h = Math.max(48, 30 + rows.length * 22), esc = (t: unknown): string => String(t ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;');
  const body = rows.map((r, i) => {
    const v = Number.isFinite(r.idx) ? r.idx : 0;
    const w = Math.min(100, Math.abs(v) * scale) * 2.4;
    return `<text x="4" y="${34 + i * 22}" font-size="11">${esc(r.label)}</text><rect x="220" y="${24 + i * 22}" width="${w.toFixed(1)}" height="10" fill="${r.color || 'var(--accent)'}"/><text x="470" y="${34 + i * 22}" font-size="11" text-anchor="end">${v.toFixed(2)}</text>`;
  }).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="480" height="${h}" font-family="var(--font-mono)"><text x="4" y="14" font-size="11" font-weight="700">${esc(title)} · ranked by ${esc(method)}</text>${body}</svg>`;
}
// Bars take their colour from their magnitude against the largest bar (green low → red high, the criticality scale).
const colourRows = (rows: TornadoRow[]): Array<TornadoRow & { color: string }> => { const max = Math.max(0, ...rows.map(r => Math.abs(r.idx))); return rows.map(r => ({ ...r, color: magnitudeColor(r.idx, max) })); };
function Tornado({ title, cap, method, head, rows: rows0, foot, top, onTop, switcher, scale = 200, empty }: { title: string; cap: string; method: string; head: string; rows: TornadoRow[]; foot: string; top: number; onTop?: (n: number) => void; switcher?: ReactNode; scale?: number; empty?: string | null }) {
  const rows = colourRows(rows0);
  return (
    <Section testid={'tornado-' + method} title={title} meta={cap} actions={switcher}>
      <div className="rk-tor-tools">
        {onTop ? <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>{tr('risk.top_n')}
          <span style={{ width: 56 }}><Select aria-label={tr('risk.top_n')} data-testid={'tornado-top-' + method} value={top} onChange={(e: React.ChangeEvent<HTMLSelectElement>) => onTop(+e.target.value)} options={TOP_CHOICES} /></span></label> : null}
        {onTop ? <button type="button" className="btn cream ghost sm" onClick={() => download(`tornado-${method}.svg`, tornadoSvg(title, method, rows, scale), 'image/svg+xml')}>⤓ SVG</button> : null}
        {onTop ? <button type="button" className="btn cream ghost sm" onClick={() => downloadPng(`tornado-${method}.png`, tornadoSvg(title, method, rows, scale))}>⤓ PNG</button> : null}
        <span className="rk-grow" />
        <StatusPill dot={false}>{tr('risk.ranked_by', { method })}</StatusPill>
      </div>
      <div className="rk-tor-head"><span>{head}</span><span className="rk-grow">{method}</span><span>{tr('risk.idx')}</span></div>
      {rows.length ? rows.map(r => {
        const Tag = r.onClick ? 'button' : 'div';
        return <Tag key={r.label} type={r.onClick ? 'button' : undefined} className="rk-tor-row" onClick={r.onClick}>
          <span><b title={r.label}>{r.label}</b><small title={r.sub}>{r.sub}</small></span>
          <span className="rk-tor-bar"><i style={{ width: Math.min(100, Math.abs(r.idx) * scale) + '%', background: r.color }} /></span><span className="rk-tor-idx">{r.idx.toFixed(2)}</span></Tag>;
      }) : <div className="cap" style={{ padding: '10px 12px' }}>{empty || tr('risk.nothing_to_rank_yet')}</div>}
      {rows.length ? <div className="rk-tor-foot" data-testid="tornado-scale" style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 2 }}>{tr('risk.rr_low')}<i style={{ width: 60, height: 6, borderRadius: 3, background: CI_GRADIENT, display: 'inline-block' }} />{tr('risk.rr_high')}<span>· {tr('risk.rr_bar_colour')}</span></div> : null}
      <p className="rk-tor-foot" style={{ marginTop: 0 }}>{foot}</p>
    </Section>
  );
}

// Activity bar click (T-48-11): select the activity and open it in the Gantt; without a Gantt hook, the inputs row.
export function ganttPick(ctx: RiskContext, id: string): void {
  ctx.setAn('risk', { focus: id });
  if (ctx.select) ctx.select(id);
  if (ctx.showInGantt) ctx.showInGantt([id], id); else ctx.go('risk', 'inputs');
}
export function EventTornado({ ctx, st, res }: { ctx: RiskContext; st: RiskStateData; res: Record<string, any> | null }) {
  const top = topOf(st.topN);
  const onTop = (n: number): void => ctx.setAn('risk', { topN: topOf(n) });
  if (!res) return <Tornado title={tr('risk.risk_events')} cap={tr('risk.schedule_tornado')} method="cruciality" head={tr('risk.event_mapped_to')} top={top} onTop={onTop}
    rows={DEMO_EVENTS.map(([l, s, x]) => ({ label: l, sub: s, idx: x, onClick: () => ctx.go('risk', 'register') }))}
    foot={tr('risk.cruciality_share_of_iterations_in_which')} />;
  const reg = new Map<string, Record<string, any>>(st.register.map(r => [r.id, r]));
  const rows: TornadoRow[] = (crucialityTornado(res, top) as Array<Record<string, any>>).map(e => ({ label: `${e.id} ${(reg.get(e.id) || {}).title || ''}`, sub: `${e.acts[0]} ${res.names[e.acts[0]] || ''} · p ${Math.round(e.prob * 100)}%`, idx: e.cruciality, onClick: () => { ctx.setAn('risk', { focus: e.id }); ctx.go('risk', 'register'); } }));
  return <Tornado title={tr('risk.risk_events')} cap={tr('risk.schedule_tornado')} method="cruciality" head={tr('risk.event_mapped_to')} rows={rows} top={top} onTop={onTop}
    foot={tr('risk.cruciality_share_of_iterations_in_which_2', { length: rows.length, length_: res.events.length })} />;
}
export function SsiTornado({ ctx, st, res }: { ctx: RiskContext; st: RiskStateData; res: Record<string, any> | null }) {
  const top = topOf(st.topN);
  const onTop = (n: number): void => ctx.setAn('risk', { topN: topOf(n) });
  const kind: string = (ctx.an.risk && ctx.an.risk.tornado) || 'time';
  const switcher = res ? <Segmented testid="tornado-switch" label={tr('risk.cost_tornado')} value={kind} onChange={(tornado: string) => ctx.setAn('risk', { tornado })} items={[{ value: 'time', label: tr('risk.time') }, { value: 'corr', label: tr('ws.rk.tornado_corr') }, { value: 'swing', label: tr('ws.rk.tornado_swing') }, { value: 'cost', label: tr('risk.cost') }]} /> : null;
  if (res && kind === 'corr') {
    const rows: TornadoRow[] = driverTornado(res, 'correlation', top, st.inputs).map(t => ({ label: `${t.id} ${t.name}`, sub: `CI ${pctS(t.ci)} · swing ${t.swingWd >= 0 ? '+' : ''}${t.swingWd.toFixed(1)} wd`, idx: t.r, onClick: () => ganttPick(ctx, t.id) }));
    return <Tornado title={tr('ws.rk.corr_drivers')} cap={tr('risk.schedule_tornado')} method="r" head={tr('risk.activity')} rows={rows} top={top} onTop={onTop} switcher={switcher} scale={100}
      foot={tr('ws.rk.corr_foot', { n: res.iterations.toLocaleString('en-GB') })} />;
  }
  if (res && kind === 'swing') {
    const list = driverTornado(res, 'swing', top, st.inputs);
    const maxSw = Math.max(1, ...list.map(t => Math.abs(t.swingWd)));
    const rows: TornadoRow[] = list.map(t => ({ label: `${t.id} ${t.name}`, sub: `r ${t.r.toFixed(2)} · CI ${pctS(t.ci)}`, idx: t.swingWd, onClick: () => ganttPick(ctx, t.id) }));
    return <Tornado title={tr('ws.rk.swing_drivers')} cap={tr('risk.schedule_tornado')} method="wd" head={tr('risk.activity')} rows={rows} top={top} onTop={onTop} switcher={switcher} scale={100 / maxSw}
      foot={tr('ws.rk.swing_foot', { n: res.iterations.toLocaleString('en-GB') })} />;
  }
  if (res && kind === 'cost') {
    const rows: TornadoRow[] = (costTornado(res, top) as Array<Record<string, any>>).map(t => ({ label: `${t.id} ${t.kind === 'event' ? ((st.register.find(r => r.id === t.id) || {}).title || '') : t.name || ''}`, sub: t.kind, idx: t.r, onClick: () => (t.kind === 'event' ? (ctx.setAn('risk', { focus: t.id }), ctx.go('risk', 'register')) : ganttPick(ctx, t.id)) }));
    return <Tornado title={tr('risk.cost_drivers')} cap={tr('risk.cost_tornado')} method="|r|" head={tr('risk.activity')} rows={rows} top={top} onTop={onTop} switcher={switcher} scale={100}
      empty={res.hasCost ? null : tr('risk.cost_tornado_no_cost')} foot={tr('risk.cost_tornado_foot', { n: res.iterations.toLocaleString('en-GB') })} />;
  }
  if (!res) return <Tornado title={tr('risk.duration_uncertainty')} cap={tr('risk.schedule_tornado')} method="SSI" head={tr('risk.activity_o_ml_p_wd')} top={top} onTop={onTop}
    rows={DEMO_SSI.map(([l, s, x]) => ({ label: l, sub: s, idx: x, onClick: () => ctx.go('risk', 'inputs') }))}
    foot={tr('risk.ssi_criticality_index_activity_project')} />;
  const rows: TornadoRow[] = (ssiTornado(res, top) as Array<Record<string, any>>).map(t => { const i = st.inputs[t.id] || {}; return { label: `${t.id} ${t.name}`, sub: `${i.o} / ${i.ml} / ${i.p} · CI ${pctS(t.ci)}`, idx: t.ssi, onClick: () => ganttPick(ctx, t.id) }; });
  return <Tornado title={tr('risk.duration_uncertainty')} cap={tr('risk.schedule_tornado')} method="SSI" head={tr('risk.activity_o_ml_p_wd')} rows={rows} top={top} onTop={onTop} switcher={switcher}
    foot={tr('risk.ssi_criticality_index_activity_project_2', { length: (res.unmodelled || []).length })} />;
}

// Driving paths with criticality index and hidden-critical flags (F28). Before a run: heuristic only.
// Thresholds and text filter for the criticality tables (Risk › Paths), kept in the analysis bag.
export const pathThresholds = (ctx: RiskContext): PathThresholds => ({ nc: 10, hidden: 10, gap: 1, q: '', ...((ctx.an.risk || {}).thr || {}) });

export function PathsPanel({ ctx, res, top = 4 }: { ctx: RiskContext; res: Record<string, any> | null; top?: number }) {
  const n: number = res ? res.iterations : DEMO_RUN.iterations;
  let rows: Array<Record<string, any>>, other: { count: number; index: number }, hidden: Record<string, any> | undefined;
  if (!res) { rows = DEMO_PATHS as unknown as Array<Record<string, any>>; other = { count: 3, index: 0.01 }; hidden = DEMO_PATHS[1] as unknown as Record<string, any>; }
  else {
    const thr = pathThresholds(ctx), q = thr.q.trim().toLowerCase();
    const t = pathTable(res, top, thr.hidden / 100);
    if (q) t.rows = t.rows.filter((p: Record<string, any>) => p.acts.some((id: string) => (id + ' ' + (res.names[id] || '')).toLowerCase().includes(q)));
    rows = t.rows.map((p: Record<string, any>) => ({ ...p, path: p.acts.join(' › '), terminal: `${p.terminal} ${res.names[p.terminal] || ''}`, flag: p.hidden ? 'hidden' : p.critical ? 'critical' : null }));
    other = t.other; hidden = rows.find(r => r.flag === 'hidden');
  }
  const index = (v: number, tone?: 'bad') => <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}><span className="rk-grow"><Meter value={v * 100} label={tr('risk.criticality_index')} tone={tone} /></span><span className="cap" style={{ width: 26, textAlign: 'end' }}>{pctS(v)}</span></span>;
  return (
    <Section testid="risk-paths" title={tr('risk.driving_paths')} meta={tr('risk.criticality_index_iterations_remaining', { v0: n.toLocaleString('en-GB'), v1: String(ctx.meta.dataDate).slice(0, 5) })}
      actions={<><span className="tag sm">{tr('risk.near_critical_10_wd_tf')}</span><button className="lnk" type="button" onClick={() => { ctx.go('risk', 'paths'); }}>{tr('risk.colour_gantt_by_index')}</button></>}>
      <Table label={tr('risk.driving_paths')} className="rk-small">
        <colgroup><col style={{ width: 26 }} /><col /><col style={{ width: 104 }} /><col style={{ width: 56 }} /><col style={{ width: 40 }} /><col style={{ width: 78 }} /><col style={{ width: 106 }} /></colgroup>
        <thead><tr><Th>#</Th><Th title={tr('risk.path_predecessor_successor')}>{tr('risk.path_predecessor_successor')}</Th><Th>{tr('risk.terminal')}</Th><Th num title={tr('risk.remaining')}>{tr('risk.remaining')}</Th><Th num title={tr('risk.det_tf')}>{tr('risk.det_tf')}</Th><Th title={tr('risk.criticality_index')}>{tr('risk.criticality_index')}</Th><Th>{tr('risk.flag')}</Th></tr></thead>
        <tbody>
          {rows.map(r => {
            const hid = r.flag === 'hidden';
            return <tr key={r.n} className={hid ? 'rk-bad' : undefined} data-testid={hid ? 'path-hidden' : undefined}>
              <td style={{ color: hid ? 'var(--bad-ink)' : 'var(--muted)' }}>{r.n}</td>
              <td title={r.path}><button type="button" className="lnk" style={{ fontSize: 11, color: 'var(--text)', maxWidth: '100%', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', textAlign: 'start' }} title={tr('forensics.show_in_gantt')} data-testid="risk-path-gantt" onClick={() => ctx.showInGantt && ctx.showInGantt(r.acts || r.path.split(' › '), '#' + r.n + ' ' + r.terminal)}>{r.path}</button></td>
              <td title={r.terminal}>{r.terminal}</td><td className="num">{r.remaining} wd</td>
              <td className="num">{hid ? <b style={{ color: 'var(--bad-ink)' }}>+{r.tf}</b> : r.tf > 0 ? '+' + r.tf : r.tf}</td>
              <td>{index(r.index, hid ? 'bad' : undefined)}</td>
              <td>{hid ? <StatusPill tone="bad">{tr('risk.hidden_critical')}</StatusPill> : r.flag === 'critical' ? <StatusPill dot={false}>{tr('risk.critical')}</StatusPill> : <span style={{ color: 'var(--muted)' }}>—</span>}</td></tr>;
          })}
          {other.count ? <tr style={{ color: 'var(--muted)' }}><td>…</td><td>{tr('risk.other_paths', { count: other.count })}</td><td /><td /><td /><td>{index(Math.max(0.01, other.index))}</td><td /></tr> : null}
        </tbody>
      </Table>
      {!rows.length ? <div className="cap" style={{ padding: '8px 12px' }} data-testid="risk-paths-empty">{tr('risk.no_path_matches_the_filter')}</div> : null}
      <div className="rk-notes">
        {hidden ? <div className="hot"><b>{tr('risk.hidden_critical_path', { n: hidden.n })}</b>{tr('risk.deterministic_float')}{' '}<strong>+{hidden.tf} wd</strong>{tr('risk.yet_it_drove_completion_in')}{' '}<strong>{pctS(hidden.index)}</strong>{' '}{tr('risk.of_iterations_of', { v0: Math.round(hidden.index * n).toLocaleString('en-GB'), v1: n.toLocaleString('en-GB'), v2: res ? '' : tr('risk.wet_weather_on_a1200_cladding_and_the') })}</div>
          : <div><b>{tr('risk.hidden_critical_2')}</b>{tr('risk.no_path_with_positive_float_drove')}</div>}
        <div><b>{tr('risk.index_vs_heuristic')}</b>{tr('risk.these_indices_come_only_from_iterations')}{' '}<strong>{tr('risk.criticality_heuristic_2')}</strong>{' '}{tr('risk.per_wbs_chain_labelled_as_such')}</div>
      </div>
    </Section>
  );
}

// The low-iteration warning uses mcPool.js's LOW_ITERATIONS (10,000, the default count), the same floor the run bar warns at.
// After a reload the session run is gone; the results store still holds the version's last run (confidence
// records only). Show those P-values, flagged out of date when the schedule changed; rerun for the charts.
export function SavedRun({ ctx, st, row }: { ctx: RiskContext; st: RiskStateData; row: Record<string, any> }) {
  const f = (t: number): string => fmtFinish(ctx.startDate, t, st.unit), c = row.confidence || { rows: [] };
  return <>
    {isStale(ctx, row) ? <Warn testid="risk-out-of-date">{tr('risk.results_out_of_date')}</Warn> : null}
    <Section testid="risk-saved-run" title={tr('risk.saved_run')} meta={tr('risk.saved_run_cap', { at: String(row.at || '').slice(0, 16).replace('T', ' '), n: (c.iterations || 0).toLocaleString('en-GB'), seed: c.seed ?? '—' })}>
      <Table label={tr('risk.saved_run')}>
        <thead><tr><Th>{tr('risk.finish')}</Th>{[10, 50, 80, 90].map(q => <Th key={q}>P{q}</Th>)}<Th>{tr('risk.p_meet_date')}</Th></tr></thead>
        <tbody>{(c.rows as Array<Record<string, any>>).map(r => <tr key={r.id} data-testid={'saved-' + r.id}><td title={r.name}>{r.name}</td>{[10, 50, 80, 90].map(q => <td key={q}>{f(r.p[q])}</td>)}<td>{pctS(r.probTarget)}</td></tr>)}</tbody>
      </Table>
      <p className="cap" style={{ margin: '6px 12px 8px' }}>{tr('risk.saved_run_note')}</p>
    </Section>
  </>;
}
const Warn = ({ testid, children }: { testid: string; children: ReactNode }) => <div data-testid={testid} style={{ padding: '6px 12px', borderBottom: '1px solid var(--line)', background: 'var(--card)', color: 'var(--warn-ink)' }}>{children}</div>;

export default function Results({ ctx }: { ctx: RiskContext }) {
  const [, setEngineReady] = React.useState(false);
  React.useEffect(() => { void engineApi.load().then(() => setEngineReady(true)); }, []);
  const st = riskState(ctx), res = currentResult(ctx, st), saved = res || ctx.isDemo ? null : storedRun(ctx, st.mode);
  const d = res || ctx.isDemo ? confData(ctx, st, res) : null;
  return (
    <div className="rk rk-page" data-testid="risk-results">
      <RiskStyle />
      <RunBar ctx={ctx} note={tr('risk.cpm_on_native_calendars_whole_working')} showConv={false} />
      {!res && !ctx.isDemo && saved ? <SavedRun ctx={ctx} st={st} row={saved} /> : null}
      {!res && !ctx.isDemo && !saved ? <EmptyState title={tr('risk.no_run_yet_2')} body={tr('risk.enter_o_ml_p_on_inputs_or_apply_a', { v0: ctx.parity.state !== 'passed' ? tr('risk.parity_has_not_passed_for_this_revision') : '' })} /> : null}
      {res && isStale(ctx, res) ? <Warn testid="risk-out-of-date">{tr('risk.results_out_of_date')}</Warn> : null}
      {res && res.iterations < LOW_ITERATIONS ? <Warn testid="risk-low-iterations">{tr('risk.low_iterations', { n: res.iterations.toLocaleString('en-GB'), min: LOW_ITERATIONS.toLocaleString('en-GB') })}</Warn> : null}
      {d ? <>
        <Tiles ctx={ctx} res={res} d={d} />
        <div className="rk-band rk-a"><Distribution ctx={ctx} st={st} res={res} /><Confidence ctx={ctx} st={st} res={res} d={d} /></div>
        {res ? <ContingencyPanel ctx={ctx} st={st} res={res} onPickActivity={(id: string) => ganttPick(ctx, id)} /> : null}
        <div className="rk-band rk-b"><PathsPanel ctx={ctx} res={res} /><EventTornado ctx={ctx} st={st} res={res} /><SsiTornado ctx={ctx} st={st} res={res} /></div>
      </> : null}
    </div>
  );
}
Results.caption = () => null;
Results.tags = () => null;
