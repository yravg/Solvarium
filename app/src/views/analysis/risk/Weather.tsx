import React, { useState } from 'react';
import type { CSSProperties, ChangeEvent } from 'react';
import { RiskStyle, riskState, dayDate, pctS, download } from './common.tsx';
import type { RiskContext } from './common.tsx';
import { riskCaption } from './Results.tsx';
import { parseHindcastSeries } from '../../../analysis/risk/exposure.ts';
import { weatherStore, monthlyWorkability, waitingTime, weatherDelays, weatherReportMd, hindcastSource, wxPerAct } from '../../../analysis/risk/weather.ts';
import { baseOf, records } from '../../../analysis/timecost/model.ts';
import { tr } from '../../../i18n/index.js';
import { fileStem } from '../../../util/fileStem.ts';

export interface WxStoreHandle {
  ws: ReturnType<typeof weatherStore>;
  key: string | number;
  commit: () => void;
}

export interface WxOpEntry {
  act: Record<string, any>;
  limit: Record<string, any>;
}

export interface WxSeries {
  rows: Array<Record<string, any>>;
  stepH: number;
}

export interface WxDowntime {
  p50: number;
  p90: number;
}

// Risk · Weather windows (F50): marine operations with Hs / Tp limits and alpha, a hindcast import with its
// summary, monthly workability per operation, P50/P90 waiting-time downtime for the planned start month, and
// the allowance and delay table. Records live in the Projects-store version (weather.js weatherStore); outside
// the store (demo, unsaved file) the same records live in the analysis bag for the session.
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const wCol = (w: number | null | undefined): string => (w == null ? '#F0F0F0' : w >= 0.65 ? '#F3E5C3' : w >= 0.5 ? '#F2CBBE' : '#E7A08C');
const DEFAULT_OP = { hs: 1.5, tpMin: null, tpMax: null, alpha: 0.8, hours: 12 };
const LIMIT_ERR: Record<string, string> = {
  'Hs limit must be above 0 m': 'risk.wx_err_hs', 'alpha must be above 0 and at most 1': 'risk.wx_err_alpha',
  'Tp minimum is above the maximum': 'risk.wx_err_tp', 'window length must be above 0 h': 'risk.wx_err_hours',
};
// ponytail: the raw series stays in memory for this session only (see the weather.js store note); the stored
// hindcast keeps monthly workability and waiting times, so figures survive a reload but a limit change after
// a reload needs the file again.
const SERIES = new Map<string | number, WxSeries>();
const warnText = (w: string, gaps: number): string => (/no Tp/.test(w) ? tr('risk.wx_no_tp') : /gap/.test(w) ? tr('risk.wx_gaps', { n: gaps }) : w);

// Store over the Projects-store version, or over ctx.an.risk.wxMem when no version is open.
export function wxStore(ctx: RiskContext): WxStoreHandle {
  const cid = ctx.isDemo || !ctx.project ? null : baseOf(ctx).cid;
  const r = ctx.an.risk || {}, mem: Record<string, Array<Record<string, any>>> = r.wxMem || {};
  const S = cid ? records() : {
    saveRecord(_c: unknown, k: string, rec: Record<string, any>) {
      const rows = (mem[k] = [...(mem[k] || [])]), id = rec.id ?? rows.reduce((m, x) => Math.max(m, +x.id || 0), 0) + 1;
      const row = { ...rec, id }, i = rows.findIndex(x => x.id === id);
      if (i >= 0) rows[i] = row; else rows.push(row);
      return row;
    },
    loadRecords: (_c: unknown, k: string) => mem[k] || [],
    deleteRecord(_c: unknown, k: string, id: unknown) { mem[k] = (mem[k] || []).filter(x => x.id !== id); return true; },
  };
  const key = cid || 'mem';
  return { ws: weatherStore(S as any, key as any), key, commit: () => ctx.setAn('risk', cid ? { wxRev: (r.wxRev || 0) + 1 } : { wxMem: { ...mem } }) };
}

// Operations: activities with a stored limit, plus the weather-exposed activities of the risk bag.
export function wxOps(ctx: RiskContext, ws: ReturnType<typeof weatherStore>): WxOpEntry[] {
  const byId = new Map<string, Record<string, any>>(((ctx.project && ctx.project.activities) || []).map((a: Record<string, any>) => [a.id, a]));
  const lim = ws.limits() as Array<Record<string, any>>, st = riskState(ctx);
  const ids = [...new Set([...lim.map(l => l.actId), ...((st.weather && st.weather.acts) || [])])].filter(id => byId.has(id));
  return ids.map(id => ({ act: byId.get(id)!, limit: lim.find(l => l.actId === id) || { actId: id, ...DEFAULT_OP, unsaved: true } }));
}

// Monthly workability and 12 monthly waiting times for one operation from the in-memory series.
function derive(series: WxSeries, op: Record<string, any>) {
  return { monthly: monthlyWorkability(series.rows as any, op as any), wait: MONTHS.map((_m, k) => waitingTime(series.rows as any, series.stepH, op as any, k, { samples: 300, seed: 1 })) };
}
function saveDerived(ws: ReturnType<typeof weatherStore>, h: Record<string, any>, ops: Array<Record<string, any>>, series: WxSeries) {
  const monthly: Record<string, any> = { ...(h.monthly || {}) }, wait: Record<string, any> = { ...(h.wait || {}) };
  for (const o of ops) { const d = derive(series, o); monthly[o.actId] = d.monthly; wait[o.actId] = d.wait; }
  return ws.saveHindcast({ ...h, monthly, wait } as any);
}

// Planned start month (0–11) of an activity from the deterministic CPM.
const startMonth = (ctx: RiskContext, id: string): number | null => { const es = ctx.cpm && ctx.cpm.ES ? ctx.cpm.ES[id] : null; return es == null ? null : dayDate(ctx.startDate, es).getUTCMonth(); };
// Downtime in days at P50 / P90 for the planned start month, or null without a hindcast result.
export function downtimeOf(h: Record<string, any> | null | undefined, id: string, month: number | null): WxDowntime | null {
  const w = h && h.wait && h.wait[id] && month != null ? h.wait[id][month] : null;
  return w && w.p50 != null ? { p50: Math.round(w.p50 / 24 * 10) / 10, p90: Math.round(w.p90 / 24 * 10) / 10 } : null;
}

function ImportDialog({ ctx, W, ops, onClose }: { ctx: RiskContext; W: WxStoreHandle; ops: WxOpEntry[]; onClose: () => void }) {
  const [p, setP] = useState<Record<string, any> | null>(null);
  const read = async (e: ChangeEvent<HTMLInputElement>): Promise<void> => {
    const f = e.target.files && e.target.files[0]; if (!f) return;
    const r = parseHindcastSeries(await f.text());
    setP({ ...r, name: f.name });
    e.target.value = '';
  };
  const use = (): void => {
    if (!p) return;
    SERIES.set(W.key, { rows: p.rows, stepH: p.stepH });
    const prev = W.ws.hindcast() as Record<string, any> | null, h = { ...(prev && prev.source ? { source: prev.source } : {}), name: p.name, importedAt: new Date().toISOString().slice(0, 10), stepH: p.stepH, spanDays: Math.round(p.spanDays), from: new Date(p.rows[0].t).toISOString().slice(0, 10), to: new Date(p.rows[p.rows.length - 1].t).toISOString().slice(0, 10), gaps: p.gaps.length, warnings: p.warnings, monthly: {}, wait: {} };
    saveDerived(W.ws, h, ops.map(o => o.limit), SERIES.get(W.key)!);
    W.commit(); ctx.toast(tr('risk.wx_hindcast_saved', { name: p.name })); onClose();
  };
  return (
    <div className="panel" style={{ padding: '10px 14px', display: 'flex', flexDirection: 'column', gap: 8, fontSize: 12 }} data-testid="wx-import-dialog">
      <span className="lbl">{tr('risk.wx_import_hindcast')}</span>
      <span className="cap">{tr('risk.wx_import_help')}</span>
      <input type="file" accept=".csv,text/csv" aria-label={tr('risk.wx_hindcast_file')} onChange={read} />
      {p && p.error ? <div style={{ color: 'var(--bad-ink)' }} data-testid="wx-import-refused">{tr('risk.wx_refused', { error: p.error })}</div> : null}
      {p && !p.error ? <div className="mono" style={{ fontSize: 11 }} data-testid="wx-import-preview">
        {tr('risk.wx_preview', { rows: p.rows.length.toLocaleString('en-GB'), days: Math.round(p.spanDays), step: p.stepH })}
        {(p.warnings as string[]).map(w => <div key={w} style={{ color: 'var(--warn-ink)' }}>{warnText(w, p.gaps.length)}</div>)}
      </div> : null}
      <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
        <button type="button" className="btn cream sm" onClick={onClose}>{tr('risk.cancel')}</button>
        <button type="button" className="btn ink sm" disabled={!p || !!p.error} onClick={use}>{tr('risk.wx_use_hindcast')}</button>
      </div>
    </div>
  );
}

function Summary({ h, series, onImport }: { h: Record<string, any>; series: WxSeries | null; onImport: () => void }) {
  return (
    <div className="panel" style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '8px 14px', flexWrap: 'wrap', fontSize: 11 }} data-testid="wx-summary">
      <span className="lbl">{tr('risk.wx_hindcast')}</span>
      <b>{h.name}</b>
      <span className="mono">{h.from} → {h.to} · {tr('risk.wx_span', { days: h.spanDays, step: h.stepH })}</span>
      {h.gaps ? <span className="tag warn sm" data-testid="wx-gaps"><span className="dot" />{tr('risk.wx_gaps', { n: h.gaps })}</span> : <span className="tag ok sm"><span className="dot" />{tr('risk.wx_no_gaps')}</span>}
      {((h.warnings || []) as string[]).filter(w => !/gap/.test(w)).map(w => <span key={w} className="tag warn sm">{warnText(w, 0)}</span>)}
      {series ? null : <span className="cap">{tr('risk.wx_reimport_to_edit')}</span>}
      <div style={{ flexGrow: 1 }} />
      <button type="button" className="btn cream sm" onClick={onImport}>{tr('risk.wx_replace_hindcast')}</button>
    </div>
  );
}

// Hindcast source (US-WW01): dataset, location / grid point, years of record, resolution and whether the series is synthetic, kept with the
// version's hindcast record. The first two are required before the source counts as complete; the rest default to what the file says.
function SourceCard({ ctx, W, h }: { ctx: RiskContext; W: WxStoreHandle; h: Record<string, any> }) {
  const src = hindcastSource(h as any), [d, setD] = useState<Record<string, any>>({ dataset: src.dataset, location: src.location, years: src.years ?? '', resolution: src.resolution, synthetic: src.synthetic });
  const [err, setErr] = useState<string | null>(null);
  const set = (patch: Record<string, unknown>): void => setD({ ...d, ...patch });
  const save = (): void => {
    const r = W.ws.saveSource(d as any);
    setErr(r.error || null);
    if (!r.error) { W.commit(); ctx.toast(tr('risk.wx_source_saved')); }
  };
  const F = (k: string, w: number, ph: string) => <label className="mono" style={{ fontSize: 11 }}>{tr('risk.wx_src_' + k)}<br /><input className={'cell mono' + (err === k ? ' err' : '')} style={{ width: w }} aria-label={tr('risk.wx_src_' + k)} placeholder={ph} value={d[k]} onChange={e => set({ [k]: e.target.value })} data-testid={'wx-src-' + k} /></label>;
  return (
    <div className="panel" style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'flex-end', padding: '8px 14px' }} data-testid="wx-source">
      <span className="lbl" style={{ width: '100%' }}>{tr('risk.wx_source_title')}</span>
      {F('dataset', 150, 'ERA5')}{F('location', 150, '12.5N 100.2E')}{F('years', 54, '30')}{F('resolution', 90, '3-hourly')}
      <label className="mono" style={{ fontSize: 11, display: 'flex', alignItems: 'center', gap: 4 }}><input type="checkbox" checked={!!d.synthetic} onChange={e => set({ synthetic: e.target.checked })} data-testid="wx-src-synthetic" />{tr('risk.wx_src_synthetic')}</label>
      <button type="button" className="btn cream sm" onClick={save} data-testid="wx-src-save">{tr('risk.save')}</button>
      {src.synthetic ? <span className="tag warn sm" data-testid="wx-synthetic-tag"><span className="dot" />{tr('risk.wx_synthetic_tag')}</span> : null}
      {!src.complete ? <span className="tag warn sm" data-testid="wx-source-incomplete"><span className="dot" />{tr('risk.wx_source_incomplete', { missing: src.missing.map(f => tr('risk.wx_src_' + f)).join(', ') })}</span> : <span className="tag ok sm"><span className="dot" />{tr('risk.wx_source_complete')}</span>}
      {err ? <span style={{ color: 'var(--bad-ink)', fontSize: 11 }} data-testid="wx-src-error">{tr('risk.wx_src_err_' + err)}</span> : null}
    </div>
  );
}

// What the Monte Carlo takes from this screen: per operation its own workable share by month (its Hs / Tp limits and alpha) and allowance;
// the month of each operation is the month of ITS START in each iteration. An operation without a limit or a full hindcast row is left out and named.
function McUse({ W }: { W: WxStoreHandle }) {
  const per = wxPerAct(W.ws), n = Object.keys(per.perAct).length;
  return (
    <div className="panel" style={{ padding: '8px 14px', fontSize: 11, display: 'flex', flexDirection: 'column', gap: 4 }} data-testid="wx-mc-use">
      <span className="lbl">{tr('risk.wx_mc_title')}</span>
      <span data-testid="wx-mc-count">{n ? tr('risk.wx_mc_ops', { n, ids: Object.keys(per.perAct).join(', ') }) : tr('risk.wx_mc_none')}</span>
      {per.skipped.length ? <span style={{ color: 'var(--warn-ink)' }} data-testid="wx-mc-skipped">{tr('risk.wx_mc_skipped', { list: per.skipped.map(x => x.id + ' (' + tr('risk.wx_mc_reason_' + x.reason.replace('-', '_')) + ')').join(', ') })}</span> : null}
      <span className="cap">{tr('risk.wx_mc_rule')}</span>
    </div>
  );
}

function Limits({ W, ops, h, series }: { ctx: RiskContext; W: WxStoreHandle; ops: WxOpEntry[]; h: Record<string, any> | null; series: WxSeries | null }) {
  const [draft, setDraft] = useState<Record<string, Record<string, any>>>({});
  const [err, setErr] = useState<Record<string, string | null>>({});
  const val = (o: WxOpEntry, k: string) => (draft[o.act.id] && k in draft[o.act.id] ? draft[o.act.id][k] : o.limit[k] ?? '');
  const edit = (o: WxOpEntry, k: string, v: string): void => {
    const d = { ...o.limit, ...(draft[o.act.id] || {}), [k]: v === '' ? (k === 'tpMin' || k === 'tpMax' ? null : '') : +v };
    setDraft({ ...draft, [o.act.id]: d });
    const r = W.ws.saveLimit(d as any);
    setErr({ ...err, [o.act.id]: r.error || null });
    if (r.error) return;
    if (series && h && r.row) saveDerived(W.ws, h, [r.row], series);
    W.commit();
  };
  const cell = (o: WxOpEntry, k: string, w = 44) => <input className={'cell mono' + (err[o.act.id] ? ' err' : '')} style={{ width: w }} aria-label={`${o.act.id} ${k}`} value={val(o, k) ?? ''} onChange={e => edit(o, k, e.target.value)} />;
  const G: CSSProperties = { display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 56px 104px 50px 56px 76px 280px', columnGap: 8, alignItems: 'center', padding: '0 14px' };
  return (
    <div className="panel" style={{ overflow: 'hidden', flexShrink: 0 }} data-testid="wx-limits">
      <div className="hd"><span className="lbl">{tr('risk.wx_operation_limits')}</span><span className="cap">{tr('risk.wx_limits_caption')}</span></div>
      <div className="th" style={G}><span className="lbl">{tr('risk.wx_operation')}</span><span className="lbl">{tr('risk.wx_hs_m')}</span><span className="lbl">{tr('risk.wx_tp_s')}</span><span className="lbl">{tr('risk.wx_alpha')}</span><span className="lbl">{tr('risk.wx_window_h')}</span><span className="lbl">{tr('risk.wx_working_limit')}</span><span className="lbl">{tr('risk.wx_workable_by_month')}</span></div>
      {ops.map(o => {
        const l = { ...o.limit, ...(draft[o.act.id] || {}) }, m = h && h.monthly && h.monthly[o.act.id];
        return <React.Fragment key={o.act.id}>
          <div className="tr" style={{ ...G, height: 28 }} data-testid="wx-limit-row">
            <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{o.act.id} {o.act.name}{o.limit.unsaved ? <span className="cap">{' · '}{tr('risk.wx_default_limits')}</span> : null}</span>
            {cell(o, 'hs')}<span style={{ display: 'flex', gap: 3, alignItems: 'center' }}>{cell(o, 'tpMin', 40)}–{cell(o, 'tpMax', 40)}</span>{cell(o, 'alpha', 42)}{cell(o, 'hours')}
            <b className="mono" data-testid="wx-working-limit">{+l.hs > 0 && +l.alpha > 0 ? (l.hs * l.alpha).toFixed(2) + ' m' : '—'}</b>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(12, minmax(0, 1fr))', gap: 1 }} data-testid="wx-strip">{MONTHS.map((mo, k) => <span key={mo} className="mono" title={`${mo} ${m ? pctS(m[k]) : ''}`} style={{ fontSize: 11, textAlign: 'center', lineHeight: '16px', borderRadius: 2, background: wCol(m ? m[k] : null) }}>{m && m[k] != null ? Math.round(m[k] * 100) : '·'}</span>)}</div>
          </div>
          {err[o.act.id] ? <div className="cap" style={{ padding: '2px 14px', color: 'var(--bad-ink)' }} data-testid="wx-limit-error">{tr(LIMIT_ERR[err[o.act.id]!] || 'risk.wx_err_other', { error: err[o.act.id] })}</div> : null}
        </React.Fragment>;
      })}
    </div>
  );
}

// Agent proposal for one weather delay row (weatherDelays output): lag_before edits, pending until Accept.
export const delayProposal = (x: { summary: string; edits: unknown }) => ({ summary: x.summary, edits: x.edits, kind: 'weather_lag', scenarioName: x.summary });

function Delays({ ctx, W, ops, h }: { ctx: RiskContext; W: WxStoreHandle; ops: WxOpEntry[]; h: Record<string, any> }) {
  const basis = (ctx.an.risk || {}).wxBasis === 'p50' ? 'p50' : 'p90';
  const al = W.ws.allowances() as Array<{ actId: string; allowanceD: number }>;
  const rows = ops.map(o => {
    const month = startMonth(ctx, o.act.id), down = downtimeOf(h, o.act.id, month), a = al.find(x => x.actId === o.act.id);
    return { o, month, down, allowanceD: a ? a.allowanceD : 0 };
  });
  const d = weatherDelays(ctx.project, rows.filter(r => r.down).map(r => ({ actId: r.o.act.id, allowanceD: r.allowanceD, downtimeD: r.down! })), basis);
  const setAllowance = (id: string, v: string): void => { const r = W.ws.saveAllowance({ actId: id, allowanceD: v === '' ? 0 : +v, basis }); if (r.error) ctx.toast(tr('risk.wx_err_allowance')); else W.commit(); };
  const report = (): void => download('weather-report-' + fileStem(ctx.meta.name) + '.md', weatherReportMd({
    name: ctx.meta.name, rev: ctx.meta.rev, dataDate: ctx.meta.dataDate, hindcast: h as any, basis,
    rows: rows.map(r => { const x = d.find(y => y.actId === r.o.act.id); return { id: r.o.act.id, name: r.o.act.name, month: r.month == null ? null : MONTHS[r.month], p50: r.down && r.down.p50, p90: r.down && r.down.p90, allowance: r.allowanceD, delay: x ? x.delay : null }; }),
  } as any), 'text/markdown');
  const G: CSSProperties = { display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 48px 64px 64px 70px minmax(150px, 190px) 110px', columnGap: 8, alignItems: 'center', padding: '0 14px' };
  return (
    <div className="panel" style={{ overflow: 'hidden', flexShrink: 0 }} data-testid="wx-delays">
      <div className="hd"><span className="lbl">{tr('risk.wx_allowance_and_delay')}</span><span className="cap">{tr('risk.wx_delay_caption')}</span><div style={{ flexGrow: 1 }} />
        <button type="button" className="btn ghost sm" onClick={report} data-testid="wx-report-md">{tr('risk.wx_report_md')}</button>
        <div className="seg cream" data-testid="wx-basis"><button type="button" className={basis === 'p50' ? 'on' : ''} onClick={() => ctx.setAn('risk', { wxBasis: 'p50' })}>P50</button><button type="button" className={basis === 'p90' ? 'on' : ''} onClick={() => ctx.setAn('risk', { wxBasis: 'p90' })}>P90</button></div></div>
      <div className="th" style={G}><span className="lbl">{tr('risk.wx_operation')}</span><span className="lbl">{tr('risk.wx_start')}</span><span className="lbl">{tr('risk.wx_down_p50')}</span><span className="lbl">{tr('risk.wx_down_p90')}</span><span className="lbl">{tr('risk.wx_allowance_d')}</span><span className="lbl">{tr('risk.wx_delay', { basis: basis.toUpperCase() })}</span><span /></div>
      {rows.map(r => {
        const x = d.find(y => y.actId === r.o.act.id);
        return <div key={r.o.act.id} className="tr" style={{ ...G, height: 28 }} data-testid="wx-delay-row">
          <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{r.o.act.id} {r.o.act.name}</span>
          <span className="mono">{r.month == null ? '—' : MONTHS[r.month]}</span>
          <span className="mono" style={basis === 'p50' ? { fontWeight: 700 } : undefined}>{r.down ? r.down.p50 + ' d' : '—'}</span>
          <span className="mono" style={basis === 'p90' ? { fontWeight: 700 } : undefined}>{r.down ? r.down.p90 + ' d' : '—'}</span>
          <input className="cell mono" style={{ width: 56 }} aria-label={`${r.o.act.id} ${tr('risk.wx_allowance_d')}`} defaultValue={r.allowanceD} onBlur={e => setAllowance(r.o.act.id, e.target.value)} />
          {!x ? <span className="cap">{tr('risk.wx_no_downtime')}</span> : x.within ? <b className="mono" style={{ color: 'var(--ok-ink)' }} data-testid="wx-within">{tr('risk.wx_within_allowance')}</b> : <b className="mono" style={{ color: 'var(--bad-ink)' }} data-testid="wx-delay-days">{x.delay} d</b>}
          <button type="button" className="btn cream sm" data-testid="wx-propose" disabled={!x || x.within || !ctx.proposeEdits}
            title={!x || x.within ? tr('risk.wx_nothing_to_propose') : !ctx.proposeEdits ? tr('risk.wx_propose_unavailable') : x.summary}
            onClick={() => { if (x && ctx.proposeEdits && !ctx.proposeEdits(delayProposal(x))) ctx.toast(tr('risk.wx_propose_unavailable')); }}>{tr('risk.wx_propose_delay')}</button>
        </div>;
      })}
    </div>
  );
}

export default function Weather({ ctx }: { ctx: RiskContext }) {
  const [importing, setImporting] = useState(false);
  const W = wxStore(ctx), ops = wxOps(ctx, W.ws), h = W.ws.hindcast() as Record<string, any> | null, series = SERIES.get(W.key) || null;
  const [addId, setAddId] = useState('');
  const add = (): void => {
    const a = ctx.project && (ctx.project.activities as Array<Record<string, any>>).find(x => x.id === addId.trim());
    if (!a) { ctx.toast(tr('risk.wx_unknown_activity', { id: addId })); return; }
    const r = W.ws.saveLimit({ actId: a.id, ...DEFAULT_OP } as any);
    if (series && h && r.row) saveDerived(W.ws, h, [r.row], series);
    W.commit(); setAddId('');
  };
  return (
    <div className="rk rk-page" data-testid="risk-weather-windows">
      <RiskStyle />
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10, padding: '10px 14px 12px 14px', flexGrow: 1, minHeight: 0, overflow: 'auto' }}>
        {importing ? <ImportDialog ctx={ctx} W={W} ops={ops} onClose={() => setImporting(false)} /> : null}
        {!h ? <div className="panel" style={{ padding: 14, display: 'flex', alignItems: 'center', gap: 12, fontSize: 12 }} data-testid="wx-empty">
          <span>{tr('risk.wx_empty')}</span><button type="button" className="btn ink sm" onClick={() => setImporting(true)}>{tr('risk.wx_import')}</button></div>
          : <><Summary h={h} series={series} onImport={() => setImporting(true)} /><SourceCard ctx={ctx} W={W} h={h} key={h.importedAt + h.name + JSON.stringify(h.source || null)} /></>}
        {!ctx.project ? <div className="panel cap" style={{ padding: 14 }}>{tr('risk.wx_no_project')}</div> : <>
          {ops.length ? <Limits ctx={ctx} W={W} ops={ops} h={h} series={series} /> : <div className="panel cap" style={{ padding: 14 }} data-testid="wx-no-ops">{tr('risk.wx_no_operations')}</div>}
          <div style={{ display: 'flex', gap: 6, alignItems: 'center', fontSize: 11 }}>
            <input className="cell mono" style={{ width: 90 }} aria-label={tr('risk.wx_add_operation')} placeholder={tr('risk.wx_activity_id')} value={addId} onChange={e => setAddId(e.target.value)} />
            <button type="button" className="btn cream sm" onClick={add} disabled={!addId.trim()}>{tr('risk.wx_add_operation')}</button>
          </div>
          {h && ops.length ? <McUse W={W} /> : null}
          {h && ops.length ? <Delays ctx={ctx} W={W} ops={ops} h={h} /> : null}
        </>}
      </div>
    </div>
  );
}
Weather.caption = riskCaption;
