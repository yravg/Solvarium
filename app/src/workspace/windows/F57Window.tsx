// F57 Resource periods: availability and cost periods with recurrence and derived percentages, seasonal productivity, overtime rules with the pay-tier card,
// production events (by date or anchored to an activity) and the consumption check. The histogram's available line follows the periods and events.
// Logic and every number: workspace/logic/periods.js, overtime.js. What reaches an engine: zero-quantity periods become Spider calendar exceptions, seasonal
// productivity writes stretched durations (with Undo), the overtime tiers scale assignment cost; the rest is displayed and reported (F14) and says so.
import React from 'react';
import { tr } from '../../i18n/index.js';
import * as RM from '../logic/resModel.js';
import * as PR from '../logic/periods.js';
import * as OT from '../logic/overtime.js';
import * as OB from '../logic/overtimeObjects.js';
import * as CB from '../logic/calendarBook.js';
import { usageOf, planContext } from '../logic/plan.js';
import { fmtDay, monthYear } from '../../i18n/format.js';
import { S, mono, useLive, Btn, Pill, Tabs, Check, Sel, n0, n1, n2, saveProject } from './c05ui.tsx';
import type { WinWindowProps } from './winApi.ts';

const DAY: any = 86400000;
const MON: any = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const DOW: any = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
const dateIn: any = { ...S.input, width: 128 };

export default function F57Window({ api, props }: WinWindowProps) {
  const bump: any = useLive(api);
  const t: any = api.t, p: any = api.project(), app: any = api.app;
  const embedded: any = !!(props && props.embedded); // shown inside F17 instead of as its own floating window: no title bar then
  const [tab, setTab] = React.useState((props && props.tab) || 'avail');
  React.useEffect(() => { if (props && props.tab) setTab(props.tab); }, [props && props.tab]); // an embedding host that switches sub-views: follow it
  const R: any = React.useMemo(() => RM.readResources(p), [p]);
  const [rid, setRid] = React.useState((props && props.id) || (R[0] && R[0].id) || '');
  const [msg, setMsg] = React.useState<any>(null);
  const res: any = R.find((r: any) => r.id === rid) || R[0] || null;
  const U: any = usageOf(app, 'unleveled');
  const day0: any = (U && U.day0) || (app && app.startUTC ? app.startUTC() : 0);
  const save: any = (project: any, label: any) => { const r = saveProject(api, api.project(), project, label); bump(); if (r && r.ok === false) { setMsg({ tone: 'bad', text: r.error || t('ws.f57.err_commit') }); return false; } setMsg(null); return true; };
  const err: any = (e: any) => setMsg({ tone: 'bad', text: t('ws.f57.err_' + String(e).replace(/[A-Z]/g, (c: any) => '_' + c.toLowerCase()).replace(/-/g, '_')) });
  const ctx: any = { api, p, t, R, res, U, day0, save, err, bump, setMsg, app };
  const items: any = [{ id: 'avail', label: t('ws.f57.tab_avail') }, { id: 'prod', label: t('ws.f57.tab_prod') }, { id: 'overtime', label: t('ws.f57.tab_overtime') }, { id: 'production', label: t('ws.f57.tab_production') }];
  return (
    <div style={S.root} data-testid="f57-root" data-embedded={embedded ? '1' : undefined}>
      {!embedded ? (
        <div style={S.bar}><span style={S.title}>{t('ws.f57.title')}</span><span style={S.sub}>{t('ws.f57.sub')}</span></div>
      ) : null}
      <div style={{ ...S.bar, padding: '5px 14px' }}><Tabs items={items} value={tab} onChange={setTab} testid="f57-tab" /></div>
      {msg ? <div style={{ ...(msg.tone === 'bad' ? S.bad : S.warn), margin: '8px 14px 0' }} data-testid="f57-msg">{msg.text}</div> : null}
      <div style={{ flex: 1, minHeight: 0, display: 'flex', gap: 12, padding: '10px 14px' }}>
        {tab !== 'overtime' ? (
          <div style={{ ...S.card, width: 210, flexShrink: 0, padding: 8, overflow: 'auto', display: 'flex', flexDirection: 'column', gap: 3 }} data-testid="f57-res">
            <div style={S.lbl}>{t('ws.f57.resources')}</div>
            {R.map((r: any) => <button key={r.id} type="button" onClick={() => setRid(r.id)} data-testid={'f57-res-' + r.id} style={{ display: 'flex', gap: 6, alignItems: 'center', textAlign: 'left', font: 'inherit', color: 'var(--text)', border: '1px solid ' + (res && res.id === r.id ? 'var(--accent)' : 'transparent'), background: res && res.id === r.id ? 'var(--accent-soft)' : 'transparent', borderRadius: 6, padding: '4px 7px', cursor: 'pointer' }}><span style={{ width: 9, height: 9, borderRadius: 2, background: r.color }} /><b style={{ fontFamily: mono, fontSize: 11 }}>{r.id}</b><span style={{ flex: 1, color: 'var(--muted)', fontSize: 11.5 }}>{r.name}</span><span style={{ fontFamily: mono, fontSize: 11 }}>{n2(r.cap)}</span></button>)}
          </div>
        ) : null}
        <div style={{ flex: 1, minWidth: 0, overflow: 'auto', display: 'flex', flexDirection: 'column', gap: 10 }}>
          {tab === 'avail' && res ? <Avail {...ctx} key={'a' + res.id} /> : null}
          {tab === 'prod' && res ? <Prod {...ctx} key={'p' + res.id} /> : null}
          {tab === 'overtime' ? <Overtime {...ctx} /> : null}
          {tab === 'production' && res ? <Production {...ctx} key={'e' + res.id} /> : null}
        </div>
      </div>
    </div>
  );
}

// ---- a bars-and-steps chart: demand per day against a stepped available line; red where demand is above that day's availability
function StepChart({ series, avail, day0, h = 130, ppd = 5, color = '#3E7CB1', testid }: any) {
  const n: any = series.length, w: any = n * ppd, vmax: any = Math.max(1, ...series, ...avail), sc: any = (h - 18) / vmax;
  const path: any = [];
  for (let t = 0; t < n; t++) { const y = (h - avail[t] * sc).toFixed(1); path.push((t === 0 || avail[t] !== avail[t - 1] ? (t === 0 ? 'M' : 'L' + (t * ppd) + ',' + (h - avail[t - 1] * sc).toFixed(1) + ' L') : 'L') + (t * ppd) + ',' + y); }
  const months: any = []; for (let d = 0; d < n;) { const dt = new Date(day0 + d * DAY), nx = Math.round((Date.UTC(dt.getUTCFullYear(), dt.getUTCMonth() + 1, 1) - day0) / DAY); months.push({ x: d * ppd, label: monthYear(day0 + d * DAY), w: (Math.min(nx, n) - d) * ppd }); d = nx; }
  return (
    <svg width={w} height={h + 16} style={{ display: 'block' }} data-testid={testid}>
      {Array.from(series).map((v: any, t: any) => (v > 0 ? <g key={t}><rect x={t * ppd} y={h - Math.min(v, avail[t]) * sc} width={ppd - 0.6} height={Math.min(v, avail[t]) * sc} fill={color} opacity={0.7} />{v > avail[t] + 1e-9 ? <rect x={t * ppd} y={h - v * sc} width={ppd - 0.6} height={(v - avail[t]) * sc} fill="var(--bad)" data-over="1" /> : null}</g> : null))}
      <path d={path.join(' ')} fill="none" stroke="var(--ink)" strokeWidth={1.4} />
      {months.map((m: any, i: any) => <text key={i} x={m.x + 2} y={h + 12} fontSize={9.5} fill="var(--muted)" fontFamily={mono}>{m.w > 40 ? m.label : ''}</text>)}
    </svg>
  );
}

function Avail({ api, p, t, res, U, day0, save, err, bump, setMsg }: any) {
  const saved: any = ((RM.extOf(p, 'F57') || {}).avail || {})[res.id] || [];
  const mk: any = (list: any) => list.map((x: any, i: any) => ({ id: x.id || 'p' + (i + 1), start: x.start, finish: x.finish, qty: String(x.qty), cost: x.cost == null ? '' : String(x.cost), repeat: x.repeat || 'none', use: x.use !== false, note: x.note || '' }));
  const [d, setD] = React.useState(() => mk(saved));
  const base: any = PR.baseOf(p, res.id), cur: any = p.currency || '';
  const parsed: any = d.map((x: any) => ({ id: x.id, start: x.start, finish: x.finish, qty: parseFloat(String(x.qty).replace(',', '.')), cost: x.cost === '' ? null : parseFloat(String(x.cost).replace(',', '.')), repeat: x.repeat, use: x.use, note: x.note }));
  const problems: any = parsed.map(PR.checkPeriod);
  const dirty: any = JSON.stringify(mk(saved)) !== JSON.stringify(d);
  const derived: any = new Map(PR.periodRows(base.qty, base.cost, parsed.filter((_: any, i: any) => !problems[i])).map((r: any) => [r.id, r]));
  const set: any = (i: any, patch: any) => setD((x: any) => x.map((r: any, j: any) => (j === i ? { ...r, ...patch } : r)));
  const add: any = () => { const last: any = parsed[parsed.length - 1], d0 = new Date(day0).toISOString().slice(0, 10); setD((x: any) => [...x, { id: 'p' + (x.length + 1) + '_' + Date.now() % 100000, start: last && last.finish ? new Date((PR.parseDay(last.finish) as any) + DAY).toISOString().slice(0, 10) : d0, finish: last && last.finish ? new Date((PR.parseDay(last.finish) as any) + 7 * DAY).toISOString().slice(0, 10) : d0, qty: String(base.qty), cost: String(Math.round(base.cost)), repeat: 'none', use: true, note: '' }]); };
  const apply: any = () => { const r = PR.savePeriods(api.project(), res.id, parsed); if (r.error) return err(r.error); if (save(r.project, t('ws.f57.avail_label', { id: res.id }))) setD((x: any) => x); };
  // the chart: demand of the unleveled plan against the availability the draft gives
  const draftProject: any = !problems.some(Boolean) ? (PR.setPeriods(p, res.id, parsed).project || p) : p;
  const fn: any = PR.availabilityFn(draftProject, day0, U), span: any = U ? Math.min(U.makespan + 2, 400) : 0;
  const series: any = U ? Array.from({ length: span }, (_: any, i: any) => (U.usage[res.id] || [])[i] || 0) : [], av: any = Array.from({ length: span }, (_: any, i: any) => (fn ? fn(res, i) : res.cap));
  const over: any = series.reduce((s: any, v: any, i: any) => s + (v > av[i] + 1e-9 ? 1 : 0), 0), overBase: any = series.reduce((s: any, v: any) => s + (v > res.cap + 1e-9 ? 1 : 0), 0);
  const zero: any = PR.zeroPeriods(draftProject, res.id), src: any = RM.srcOf(p);
  const doZero: any = () => { const r = PR.applyUnavailability(api.project(), res.id); if (r.error) return err(r.error); save(r.project, t('ws.f57.zero_label', { id: res.id })); };
  const REP: any = [{ value: 'none', label: t('ws.f57.rep_none') }, { value: 'weekly', label: t('ws.f57.rep_weekly') }, { value: 'monthly', label: t('ws.f57.rep_monthly') }, { value: 'yearly', label: t('ws.f57.rep_yearly') }];
  return (
    <>
      <div style={{ ...S.card, padding: 12 }} data-testid="f57-avail">
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}><span style={S.lbl}>{t('ws.f57.avail_title')}</span><b>{res.id}</b><span style={S.sub}>{t('ws.f57.n_periods', { n: d.length })}</span></div>
        <table style={{ borderCollapse: 'collapse', fontSize: 12, marginTop: 6 }}>
          <thead><tr>{['start', 'finish', 'qty', 'cost', 'repeat', 'qtypct', 'costpct', 'use', 'note'].map((k: any, i: any) => <th key={k} style={{ ...S.th, textAlign: i >= 2 && i !== 4 && i < 7 ? 'right' : 'left' }}>{t('ws.f57.th_' + k, { cur })}</th>)}<th aria-label={tr('ws.au.col_actions')} /></tr></thead>
          <tbody>
            <tr style={{ color: 'var(--muted)' }} data-testid="f57-base-row"><td style={S.td} colSpan={2}>{t('ws.f57.base')}</td><td style={{ ...S.td, ...S.num }}>{n2(base.qty)}</td><td style={{ ...S.td, ...S.num }}>{n0(base.cost)}</td><td colSpan={6} /></tr>
            {d.map((x: any, i: any) => {
              const dv: any = derived.get(x.id), bad: any = problems[i];
              return (
                <tr key={x.id} data-testid={'f57-period-' + i} style={{ borderTop: '1px solid var(--track)' }}>
                  <td style={S.td}><input type="date" value={x.start} onChange={(e: any) => set(i, { start: e.target.value })} style={dateIn} data-testid={'f57-p-start-' + i} aria-invalid={bad ? 'true' : undefined} /></td>
                  <td style={S.td}><input type="date" value={x.finish} onChange={(e: any) => set(i, { finish: e.target.value })} style={dateIn} data-testid={'f57-p-finish-' + i} aria-invalid={bad ? 'true' : undefined} /></td>
                  <td style={{ ...S.td, ...S.num }}><input value={x.qty} onChange={(e: any) => set(i, { qty: e.target.value })} style={{ ...S.input, ...S.num, width: 52 }} data-testid={'f57-p-qty-' + i} /></td>
                  <td style={{ ...S.td, ...S.num }}><input value={x.cost} onChange={(e: any) => set(i, { cost: e.target.value })} style={{ ...S.input, ...S.num, width: 64 }} data-testid={'f57-p-cost-' + i} placeholder="—" /></td>
                  <td style={S.td}><Sel value={x.repeat} onChange={(v: any) => set(i, { repeat: v })} options={REP} width={96} testid={'f57-p-repeat-' + i} /></td>
                  <td style={{ ...S.td, ...S.num }} data-testid={'f57-p-qpct-' + i}>{dv && dv.qtyPct != null ? (dv.qtyPct > 0 ? '+' : '') + n1(dv.qtyPct) + ' %' : '—'}</td>
                  <td style={{ ...S.td, ...S.num }}>{dv && dv.costPct != null ? (dv.costPct > 0 ? '+' : '') + n1(dv.costPct) + ' %' : '—'}</td>
                  <td style={S.td}><input type="checkbox" checked={x.use} onChange={(e: any) => set(i, { use: e.target.checked })} aria-label={t('ws.f57.th_use')} data-testid={'f57-p-use-' + i} /></td>
                  <td style={S.td}><input value={x.note} onChange={(e: any) => set(i, { note: e.target.value })} style={{ ...S.input, width: 110 }} aria-label={t('ws.f57.th_note')} data-testid={'f57-p-note-' + i} /></td>
                  <td><button type="button" onClick={() => setD((r: any) => r.filter((_: any, j: any) => j !== i))} data-testid={'f57-p-del-' + i} style={{ border: 0, background: 'transparent', color: 'var(--muted)', cursor: 'pointer' }}>{'×'}</button></td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {problems.some(Boolean) ? <div style={{ ...S.bad, marginTop: 6 }} data-testid="f57-p-problem">{t('ws.f57.p_problem_' + problems.find(Boolean))}</div> : null}
        <div style={{ display: 'flex', gap: 6, marginTop: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <Btn onClick={add} testid="f57-p-add">{t('ws.f57.p_add')}</Btn>
          <Btn kind="primary" disabled={!dirty || problems.some(Boolean)} onClick={apply} testid="f57-p-apply">{t('ws.f57.apply')}</Btn>
          <Btn disabled={!dirty} onClick={() => setD(mk(saved))} testid="f57-p-cancel">{t('ws.f57.cancel')}</Btn>
          <span style={S.sub}>{t('ws.f57.p_note')}</span>
        </div>
      </div>
      <div style={{ ...S.card, padding: 12 }} data-testid="f57-chart">
        <div style={S.lbl}>{t('ws.f57.chart_title', { name: res.name, id: res.id })}</div>
        {U ? <><div style={{ overflowX: 'auto', marginTop: 6 }}><StepChart series={series} avail={av} day0={day0} color={res.color} testid="f57-chart-svg" /></div>
          <div style={{ ...S.sub, marginTop: 4 }} data-testid="f57-chart-caption">{t('ws.f57.chart_caption', { n: over, base: overBase })}</div>
          <div style={S.sub}>{t('ws.f57.chart_legend')}</div></> : <div style={S.warn}>{t('ws.f57.no_plan')}</div>}
      </div>
      <div style={{ ...S.warn }} data-testid="f57-engine-note">{t('ws.f57.engine_note')}
        {zero.length ? <div style={{ marginTop: 6 }}>{src ? <><span>{t('ws.f57.zero_note', { n: zero.length })} </span><Btn onClick={doZero} testid="f57-zero-apply">{t('ws.f57.zero_apply')}</Btn></> : <span>{t('ws.f57.zero_day')}</span>}</div> : null}
      </div>
    </>
  );
}

function Prod({ api, p, t, res, U, day0, save, err, bump, setMsg, app }: any) {
  const E: any = app.E;
  const saved: any = PR.seasonOf(p, res.id);
  const [months, setMonths] = React.useState(saved.months.map(String));
  const mkD: any = (list: any) => list.map((x: any) => ({ ...x, pct: String(x.pct), repeat: x.repeat || 'none' }));
  const [dated, setDated] = React.useState(mkD(saved.dated));
  React.useEffect(() => { setMonths(saved.months.map(String)); setDated(mkD(saved.dated)); }, [p]);
  const REP: any = ['none', 'weekly', 'monthly', 'yearly'].map((v: any) => ({ value: v, label: t('ws.f57.rep_' + v) }));
  const season: any = { months: months.map((m: any) => parseFloat(String(m).replace(',', '.'))), dated: dated.map((x: any) => ({ start: x.start, finish: x.finish, pct: parseFloat(String(x.pct).replace(',', '.')), repeat: x.repeat })) };
  const check: any = PR.setSeason(p, res.id, season);
  const draftP: any = check.project || p;
  const dirty: any = JSON.stringify(saved.months.map(String)) !== JSON.stringify(months) || JSON.stringify(mkD(saved.dated)) !== JSON.stringify(dated);
  const driven: any = PR.drivenBy(p, res.id);
  const seasonKey: any = JSON.stringify(season);
  const prev: any = React.useMemo(() => (U && E && !check.error && driven.length ? PR.seasonalEffect(draftP, res.id, { S: U.S }, day0, E) : null), [p, seasonKey, U && U.S, day0]);
  const appliedHere: any = Object.entries(((RM.extOf(p, 'F57') || {}).prodApplied) || {}).filter(([, b]: any) => b.res === res.id);
  const apply: any = () => { const s = PR.setSeason(api.project(), res.id, season); if (s.error) return err(s.error); const a = PR.applySeasonal(s.project, res.id, { S: U.S }, day0, E); if (a.error) return err(a.error); save(a.project, t('ws.f57.prod_label', { id: res.id })); };
  const remove: any = () => { const a = PR.applySeasonal(api.project(), res.id, { S: U.S }, day0, E, { remove: true }); save(a.project, t('ws.f57.prod_removed', { id: res.id })); };
  const keep: any = () => { const s = PR.setSeason(api.project(), res.id, season); if (s.error) return err(s.error); save(s.project, t('ws.f57.prod_label', { id: res.id })); };
  return (
    <>
      <div style={{ ...S.card, padding: 12 }} data-testid="f57-prod">
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}><span style={S.lbl}>{t('ws.f57.prod_title')}</span><b>{res.id}</b></div>
        <div style={{ display: 'flex', gap: 5, marginTop: 8, flexWrap: 'wrap' }} data-testid="f57-season">
          {MON.map((m: any, i: any) => (
            <label key={m} style={{ ...S.card, padding: '4px 6px', textAlign: 'center', fontSize: 10.5, color: 'var(--muted)' }}>{t('ws.f57.m_' + m)}<br />
              <input value={months[i]} onChange={(e: any) => setMonths((x: any) => x.map((v: any, j: any) => (j === i ? e.target.value : v)))} data-testid={'f57-month-' + i} style={{ ...S.input, ...S.num, width: 42, marginTop: 2 }} /></label>
          ))}
        </div>
        <div style={{ ...S.sub, marginTop: 6 }}>{t('ws.f57.prod_sub')}</div>
        <div style={{ marginTop: 8 }}>
          <div style={S.lbl}>{t('ws.f57.dated')}</div>
          {dated.map((x: any, i: any) => (
            <div key={i} style={{ display: 'flex', gap: 6, alignItems: 'center', marginTop: 4 }} data-testid={'f57-dated-' + i}>
              <input type="date" value={x.start} onChange={(e: any) => setDated((d: any) => d.map((r: any, j: any) => (j === i ? { ...r, start: e.target.value } : r)))} style={dateIn} /><input type="date" value={x.finish} onChange={(e: any) => setDated((d: any) => d.map((r: any, j: any) => (j === i ? { ...r, finish: e.target.value } : r)))} style={dateIn} />
              <Sel value={x.repeat} onChange={(v: any) => setDated((d: any) => d.map((r: any, j: any) => (j === i ? { ...r, repeat: v } : r)))} options={REP} width={96} testid={'f57-dated-repeat-' + i} />
              <input value={x.pct} onChange={(e: any) => setDated((d: any) => d.map((r: any, j: any) => (j === i ? { ...r, pct: e.target.value } : r)))} style={{ ...S.input, ...S.num, width: 52 }} /> %
              <button type="button" onClick={() => setDated((d: any) => d.filter((_: any, j: any) => j !== i))} style={{ border: 0, background: 'transparent', color: 'var(--muted)', cursor: 'pointer' }}>{'×'}</button>
            </div>
          ))}
          <Btn onClick={() => setDated((d: any) => [...d, { start: new Date(day0).toISOString().slice(0, 10), finish: new Date(day0 + 6 * DAY).toISOString().slice(0, 10), pct: '80', repeat: 'none' }])} testid="f57-dated-add">{t('ws.f57.dated_add')}</Btn>
        </div>
        {check.error ? <div style={{ ...S.bad, marginTop: 6 }} data-testid="f57-season-problem">{t('ws.f57.s_problem_' + check.error)}</div> : null}
      </div>
      <div style={{ ...S.card, padding: 12 }} data-testid="f57-prod-preview">
        <div style={S.lbl}>{t('ws.f57.preview_title')}</div>
        {driven.length === 0 ? <div style={S.warn} data-testid="f57-prod-none">{t('ws.f57.prod_none')}</div> : prev ? (
          <>
            {prev.rows.map((r: any) => (
              <div key={r.act} style={{ fontSize: 12.5, marginTop: 4 }} data-testid={'f57-prev-' + r.act}>
                <b style={{ fontFamily: mono }}>{r.act}</b> {r.name}, {res.id}: {r.base} {t('ws.f57.wd')} {'→'} <b style={{ color: r.dur > r.base ? 'var(--bad-ink)' : 'var(--text)' }}>{r.dur} {t('ws.f57.wd')}</b>{r.tfBefore != null ? <span style={{ color: 'var(--muted)' }}> ({t('ws.f57.float')} {r.tfBefore} {'→'} {r.tfAfter}{r.tfAfter != null && r.tfAfter <= 0 && r.tfBefore > 0 ? ', ' + t('ws.f57.float_used') : ''})</span> : null}
              </div>
            ))}
            <div style={{ ...S.sub, marginTop: 6 }} data-testid="f57-prev-finish">{t('ws.f57.finish_line', { a: prev.finishBefore, b: prev.finishAfter })}</div>
          </>
        ) : <div style={S.sub}>{t('ws.f57.no_plan')}</div>}
        <div style={{ display: 'flex', gap: 6, marginTop: 8, flexWrap: 'wrap' }}>
          <Btn kind="primary" disabled={!!check.error || !driven.length} onClick={apply} testid="f57-prod-apply">{t('ws.f57.apply_durations')}</Btn>
          <Btn disabled={!dirty || !!check.error} onClick={keep} testid="f57-prod-save">{t('ws.f57.save_season')}</Btn>
          <Btn disabled={!appliedHere.length} onClick={remove} testid="f57-prod-remove">{t('ws.f57.remove_durations', { n: appliedHere.length })}</Btn>
        </div>
        <div style={{ ...S.sub, marginTop: 6 }}>{t('ws.f57.prod_note')}</div>
      </div>
    </>
  );
}

function Overtime({ api, p, t, save, err, bump, setMsg }: any) {
  const saved: any = OT.normalizeRule((RM.extOf(p, 'F57') || {}).ot || PR.OT_PRESET), has: any = !!((RM.extOf(p, 'F57') || {}).ot);
  const [d, setD] = React.useState(() => ({ tiers: saved.tiers.map((x: any) => ({ ...x, pct: String(x.pct) })), regular: String(saved.weekly.regular), wpct: String(saved.weekly.pct), applies: saved.applies }));
  const [rate, setRate] = React.useState('100'), [comp, setComp] = React.useState('*');
  const rule: any = { tiers: d.tiers.map((x: any) => ({ ...x, pct: parseFloat(String(x.pct).replace(',', '.')) })), weekly: { regular: parseFloat(d.regular), pct: parseFloat(d.wpct) || 0 }, applies: d.applies };
  const bad: any = rule.tiers.map(OT.checkTier).find(Boolean) || (!(rule.weekly.regular > 0) ? 'weekly' : null);
  const comps: any = [...new Set(RM.readResources(p).flatMap((r: any) => r.costs.map((c: any) => c.comp)))];
  const R0: any = parseFloat(String(rate).replace(',', '.')) || 0;
  const cases: any = PR.OT_CASES.map((c: any) => ({ ...c, pay: OT.payBreakdown(c.segments, R0, rule, comp) }));
  const draftP: any = !bad ? PR.setOvertime(p, rule).project : p, eff: any = PR.overtimeEffect(draftP), cur: any = p.currency || '';
  const apply: any = () => { const r = PR.setOvertime(api.project(), rule); if (r.error) return err('ot_' + r.error); save(r.project, t('ws.f57.ot_label')); };
  const clear: any = () => { const r = PR.setOvertime(api.project(), null); save(r.project, t('ws.f57.ot_removed')); };
  const tEff: any = PR.overtimeTimeEffect(p), shortened: any = Object.keys((RM.extOf(p, 'F57') || {}).otApplied || {}).length;
  const applyTime: any = () => { const r = PR.applyOvertimeTime(api.project()); if (r.error) return err(r.error); save(r.project, t('ws.f57.ot_time_label', { n: (r as any).rows.length })); };
  const removeTime: any = () => { const r = PR.applyOvertimeTime(api.project(), { remove: true }); save(r.project, t('ws.f57.ot_time_removed')); };
  const setTier: any = (i: any, patch: any) => setD((x: any) => ({ ...x, tiers: x.tiers.map((r: any, j: any) => (j === i ? { ...r, ...patch } : r)) }));
  const toggleDay: any = (i: any, day: any) => setTier(i, { days: d.tiers[i].days.includes(day) ? d.tiers[i].days.filter((x: any) => x !== day) : [...d.tiers[i].days, day].sort() });
  const dirty: any = JSON.stringify(OT.normalizeRule(rule)) !== JSON.stringify(has ? saved : OT.normalizeRule({ tiers: [], weekly: { regular: 40, pct: 0 } }));
  const tag: any = { weekend: t('ws.f57.case_weekend'), weekdays: t('ws.f57.case_weekdays'), to18: t('ws.f57.case_to18') };
  return (
    <>
      <OtObjects api={api} p={p} t={t} save={save} setMsg={setMsg} />
      <div style={{ ...S.card, padding: 12 }} data-testid="f57-ot">
        <div style={S.lbl}>{t('ws.f57.ot_title')}</div>
        <div style={{ display: 'flex', gap: 14, alignItems: 'center', flexWrap: 'wrap', margin: '8px 0' }}>
          <label style={S.sub}>{t('ws.f57.ot_regular')} <input value={d.regular} onChange={(e: any) => setD({ ...d, regular: e.target.value })} data-testid="f57-ot-regular" style={{ ...S.input, ...S.num, width: 52 }} /> h</label>
          <label style={S.sub}>{t('ws.f57.ot_weekly_pct')} <input value={d.wpct} onChange={(e: any) => setD({ ...d, wpct: e.target.value })} data-testid="f57-ot-wpct" style={{ ...S.input, ...S.num, width: 52 }} /> %</label>
          <span style={S.sub}>{t('ws.f57.ot_weekly_tip')}</span>
        </div>
        <table style={{ borderCollapse: 'collapse', fontSize: 12 }}>
          <thead><tr>{['comp', 'window', 'days', 'pct'].map((k: any) => <th key={k} style={{ ...S.th, textAlign: 'left' }}>{t('ws.f57.ot_th_' + k)}</th>)}<th aria-label={tr('ws.au.col_actions')} /></tr></thead>
          <tbody>{d.tiers.map((x: any, i: any) => (
            <tr key={i} data-testid={'f57-tier-' + i} style={{ borderTop: '1px solid var(--track)' }}>
              <td style={S.td}><Sel value={x.comp} onChange={(v: any) => setTier(i, { comp: v })} width={130} testid={'f57-tier-comp-' + i} options={[{ value: '*', label: t('ws.f57.all_comps') }, ...comps.map((c: any) => ({ value: c, label: c }))]} /></td>
              <td style={S.td}><input value={x.from} onChange={(e: any) => setTier(i, { from: e.target.value })} style={{ ...S.input, width: 56 }} data-testid={'f57-tier-from-' + i} /> {'–'} <input value={x.to} onChange={(e: any) => setTier(i, { to: e.target.value })} style={{ ...S.input, width: 56 }} data-testid={'f57-tier-to-' + i} /></td>
              <td style={S.td}>{DOW.map((dw: any, di: any) => <label key={dw} style={{ fontSize: 10.5, marginRight: 4 }}><input type="checkbox" checked={x.days.includes(di)} onChange={() => toggleDay(i, di)} data-testid={'f57-tier-day-' + i + '-' + di} />{t('ws.f57.d_' + dw)}</label>)}</td>
              <td style={{ ...S.td, ...S.num }}>+<input value={x.pct} onChange={(e: any) => setTier(i, { pct: e.target.value })} style={{ ...S.input, ...S.num, width: 50 }} data-testid={'f57-tier-pct-' + i} /> %</td>
              <td><button type="button" onClick={() => setD((r: any) => ({ ...r, tiers: r.tiers.filter((_: any, j: any) => j !== i) }))} style={{ border: 0, background: 'transparent', color: 'var(--muted)', cursor: 'pointer' }}>{'×'}</button></td>
            </tr>))}</tbody>
        </table>
        <div style={{ display: 'flex', gap: 6, marginTop: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <Btn onClick={() => setD((r: any) => ({ ...r, tiers: [...r.tiers, { comp: '*', from: '16:00', to: '22:00', days: [0, 1, 2, 3, 4, 5, 6], pct: '20' }] }))} testid="f57-tier-add">{t('ws.f57.tier_add')}</Btn>
          <Btn onClick={() => setD((r: any) => ({ ...r, tiers: PR.OT_PRESET.tiers.map((x: any) => ({ ...x, pct: String(x.pct) })) }))} testid="f57-tier-preset">{t('ws.f57.tier_preset')}</Btn>
          <span style={S.sub}>{t('ws.f57.tier_note')}</span>
        </div>
        <div style={{ display: 'flex', gap: 12, alignItems: 'center', marginTop: 8, flexWrap: 'wrap' }}>
          <span style={S.lbl}>{t('ws.f57.applies')}</span>
          {['cost', 'cost-time'].map((v: any) => <label key={v} style={{ fontSize: 12 }}><input type="radio" name="otapplies" checked={d.applies === v} onChange={() => setD({ ...d, applies: v })} data-testid={'f57-applies-' + v} /> {t('ws.f57.applies_' + v.replace('-', '_'))}</label>)}
        </div>
        {d.applies === 'cost-time' ? <div style={{ ...S.sub, marginTop: 6 }} data-testid="f57-applies-warn">{t('ws.f57.applies_warn')}</div> : null}
        {bad ? <div style={{ ...S.bad, marginTop: 6 }} data-testid="f57-ot-problem">{t('ws.f57.ot_problem_' + bad)}</div> : null}
        <div style={{ display: 'flex', gap: 6, marginTop: 8 }}>
          <Btn kind="primary" disabled={!!bad || !dirty} onClick={apply} testid="f57-ot-apply">{t('ws.f57.apply')}</Btn>
          <Btn disabled={!has} onClick={clear} testid="f57-ot-clear">{t('ws.f57.ot_clear')}</Btn>
        </div>
        {saved.applies === 'cost-time' && has || shortened ? (
          <div style={{ display: 'flex', gap: 6, marginTop: 8, alignItems: 'center', flexWrap: 'wrap' }} data-testid="f57-ot-time">
            <span style={S.sub}>{t('ws.f57.ot_time_note', { n: tEff.rows.length, m: shortened })}</span>
            <Btn disabled={dirty || !tEff.rows.length} onClick={applyTime} testid="f57-ot-time-apply">{t('ws.f57.ot_time_apply')}</Btn>
            <Btn disabled={!shortened} onClick={removeTime} testid="f57-ot-time-remove">{t('ws.f57.ot_time_remove')}</Btn>
          </div>) : null}
      </div>
      <div style={{ ...S.card, padding: 12 }} data-testid="f57-card">
        <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
          <span style={S.lbl}>{t('ws.f57.card_title')}</span>
          <label style={S.sub}>{t('ws.f57.card_rate')} <input value={rate} onChange={(e: any) => setRate(e.target.value)} data-testid="f57-card-rate" style={{ ...S.input, ...S.num, width: 62 }} /> / h</label>
          <Sel value={comp} onChange={setComp} width={130} testid="f57-card-comp" options={[{ value: '*', label: t('ws.f57.all_comps') }, ...comps.map((c: any) => ({ value: c, label: c }))]} />
          <span style={S.sub} data-testid="f57-card-tiers">{rule.tiers.map((x: any) => x.from + '-' + x.to + ' +' + x.pct + ' %').join(' · ')}</span>
        </div>
        <table style={{ borderCollapse: 'collapse', fontSize: 12, marginTop: 8 }}>
          <thead><tr>{['case', 'base', 'surcharge', 'total'].map((k: any, i: any) => <th key={k} style={{ ...S.th, textAlign: i ? 'right' : 'left' }}>{t('ws.f57.card_th_' + k)}</th>)}<th aria-label={tr('ws.au.col_actions')} /></tr></thead>
          <tbody>{cases.map((c: any) => (
            <tr key={c.id} data-testid={'f57-case-' + c.id} style={{ borderTop: '1px solid var(--track)' }}>
              <td style={S.td}>{tag[c.id]}</td><td style={{ ...S.td, ...S.num }}>{fmt2(c.pay.base)}</td><td style={{ ...S.td, ...S.num }}>{fmt2(c.pay.surcharge)}</td><td style={{ ...S.td, ...S.num, fontWeight: 700 }} data-testid={'f57-case-total-' + c.id}>{cur}{fmt2(c.pay.total)}</td>
              <td style={S.td}><Pill title={t('ws.f57.assumed_tip')}>{c.computed ? t('ws.f57.computed') : t('ws.f57.assumed')}</Pill></td>
            </tr>))}</tbody>
        </table>
        <div style={{ ...S.sub, marginTop: 6 }} data-testid="f57-card-note">{t('ws.f57.card_note')}</div>
      </div>
      <div style={{ ...S.card, padding: 12 }} data-testid="f57-ot-effect">
        <div style={S.lbl}>{t('ws.f57.effect_title')}</div>
        {eff.byRes.length === 0 ? <div style={S.sub}>{t('ws.f57.effect_none')}</div> : (
          <>
            <div style={{ fontFamily: mono, fontSize: 12, marginTop: 4 }} data-testid="f57-effect-total">{t('ws.f57.effect_total', { cur, a: n0(eff.base), b: n0(eff.withRule), pct: n2(eff.base ? eff.delta / eff.base * 100 : 0) })}</div>
            <table style={{ borderCollapse: 'collapse', fontSize: 12, marginTop: 4 }}><tbody>{eff.byRes.map((r: any) => <tr key={r.id}><td style={S.td}><b style={{ fontFamily: mono }}>{r.id}</b></td><td style={{ ...S.td, ...S.num }}>x {r.factor.toFixed(4)}</td><td style={{ ...S.td, ...S.num }}>{cur}{n0(r.base)} {'→'} {cur}{n0(r.cost)}</td></tr>)}</tbody></table>
          </>
        )}
        <div style={{ ...S.sub, marginTop: 6 }}>{t('ws.f57.effect_note')}</div>
      </div>
    </>
  );
}
// Overtime objects (Spider Overtime table / properties / group) on overtimeObjects.js: they price the assigned resources' cost (resModel.otFactor) like the tier rule below.
function OtObjects({ api, p, t, save, setMsg }: any) {
  const list: any = OB.readOt(p), cals: any = CB.readBook(p).calendars;
  const blank: any = { code: '', name: '', calendar: '', comps: '', resources: '', notes: '' };
  const [d, setD] = React.useState<any>(null), [sel, setSel] = React.useState<any[]>([]), [gc, setGc] = React.useState(''), [gp, setGp] = React.useState('');
  const fail: any = (e: any) => setMsg({ tone: 'bad', text: t('ws.f57.obj_err_' + e) });
  const edit: any = (o: any) => setD({ ...o, comps: OB.compsText(o.comps), resources: o.resources.join(', '), old: o.code });
  const apply: any = () => {
    const comps: any = OB.parseComps(d.comps); if (!comps) return fail('comp_syntax');
    const o: any = { code: d.code.trim(), name: d.name, calendar: d.calendar, notes: d.notes, comps, resources: d.resources.split(/[;,\s]+/).filter(Boolean) };
    if (d.old && d.old !== o.code && list.some((x: any) => x.code === o.code)) return fail('code');
    const r: any = OB.setOt(api.project(), o); if (r.error) return fail(r.error);
    const q: any = d.old && d.old !== o.code ? OB.removeOt(r.project, d.old).project : r.project;
    if (save(q, t('ws.f57.obj_label', { code: o.code }))) setD(null);
  };
  const remove: any = (code: any) => { const r = OB.removeOt(api.project(), code); if (r.error) return fail(r.error); setSel((s: any) => s.filter((x: any) => x !== code)); save(r.project, t('ws.f57.obj_removed', { code })); };
  const group: any = () => { const r: any = OB.setOtGroup(api.project(), sel, { comps: { [gc]: Number(String(gp).replace(',', '.')) } }); if (r.error) return fail(r.error); save(r.project, t('ws.f57.obj_group_label', { n: sel.length })); };
  const compOpts: any = [...new Set(list.flatMap((o: any) => Object.keys(o.comps)))];
  const field: any = (k: any, w: any) => <input value={d[k]} onChange={(e: any) => setD({ ...d, [k]: e.target.value })} data-testid={'f57-obj-' + k} style={{ ...S.input, width: w }} />;
  return (
    <div style={{ ...S.card, padding: 12 }} data-testid="f57-obj">
      <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}><span style={S.lbl}>{t('ws.f57.obj_title')}</span></div>
      <div style={{ ...S.sub, margin: '4px 0 6px' }}>{t('ws.f57.obj_note')}</div>
      {list.length ? (
        <table style={{ borderCollapse: 'collapse', fontSize: 12 }}>
          <thead><tr><th aria-label={t('ws.f57.obj_select')} />{['code', 'name', 'calendar', 'comps', 'resources'].map((k: any) => <th key={k} style={{ ...S.th, textAlign: 'left' }}>{t('ws.f57.obj_th_' + k)}</th>)}<th aria-label={tr('ws.au.col_actions')} /></tr></thead>
          <tbody>{list.map((o: any) => (
            <tr key={o.code} data-testid={'f57-obj-row-' + o.code} style={{ borderTop: '1px solid var(--track)' }}>
              <td style={S.td}><input type="checkbox" aria-label={t('ws.f57.obj_select')} checked={sel.includes(o.code)} onChange={() => setSel((s: any) => (s.includes(o.code) ? s.filter((x: any) => x !== o.code) : [...s, o.code]))} data-testid={'f57-obj-sel-' + o.code} /></td>
              <td style={S.td}><b style={{ fontFamily: mono }}>{o.code}</b></td><td style={S.td}>{o.name}</td><td style={S.td}>{o.calendar}</td>
              <td style={S.td}>{OB.compsText(o.comps).replace(/=/g, ' +') + (Object.keys(o.comps).length ? ' %' : '')}</td><td style={S.td}>{o.resources.join(', ')}</td>
              <td style={S.td}><Btn onClick={() => edit(o)} testid={'f57-obj-edit-' + o.code}>{t('ws.f57.obj_edit')}</Btn> <Btn onClick={() => remove(o.code)} testid={'f57-obj-del-' + o.code}>{t('ws.f57.obj_delete')}</Btn></td>
            </tr>))}</tbody>
        </table>) : <div style={S.sub}>{t('ws.f57.obj_none')}</div>}
      {d ? (
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', marginTop: 8 }} data-testid="f57-obj-form">
          <label style={S.sub}>{t('ws.f57.obj_th_code')} {field('code', 70)}</label><label style={S.sub}>{t('ws.f57.obj_th_name')} {field('name', 130)}</label>
          <label style={S.sub}>{t('ws.f57.obj_th_calendar')} <Sel value={d.calendar} onChange={(v: any) => setD({ ...d, calendar: v })} width={120} testid="f57-obj-calendar" options={[{ value: '', label: '-' }, ...cals.map((c: any) => ({ value: c.code, label: c.code }))]} /></label>
          <label style={S.sub}>{t('ws.f57.obj_th_comps')} {field('comps', 150)}</label><label style={S.sub}>{t('ws.f57.obj_th_resources')} {field('resources', 120)}</label><label style={S.sub}>{t('ws.f57.obj_th_notes')} {field('notes', 150)}</label>
          <Btn kind="primary" onClick={apply} testid="f57-obj-apply">{t('ws.f57.apply')}</Btn><Btn onClick={() => setD(null)} testid="f57-obj-cancel">{t('ws.f57.obj_cancel')}</Btn>
          <span style={S.sub}>{t('ws.f57.obj_comps_tip')}</span>
        </div>) : <div style={{ marginTop: 8 }}><Btn onClick={() => setD(blank)} testid="f57-obj-add">{t('ws.f57.obj_add')}</Btn></div>}
      {sel.length ? (
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', marginTop: 8 }} data-testid="f57-obj-group">
          <span style={S.lbl}>{t('ws.f57.obj_group', { n: sel.length })}</span>
          <input value={gc} onChange={(e: any) => setGc(e.target.value)} placeholder={t('ws.f57.obj_th_comps')} list="f57-obj-comps" data-testid="f57-obj-gc" style={{ ...S.input, width: 90 }} /><datalist id="f57-obj-comps">{compOpts.map((c: any) => <option key={c} value={c} />)}</datalist>
          <input value={gp} onChange={(e: any) => setGp(e.target.value)} data-testid="f57-obj-gp" style={{ ...S.input, ...S.num, width: 56 }} /> %
          <Btn disabled={!gc || gp === ''} onClick={group} testid="f57-obj-group-apply">{t('ws.f57.apply')}</Btn>
        </div>) : null}
    </div>
  );
}
const fmt2: any = (x: any) => (Math.round(x * 100) / 100).toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function Production({ api, p, t, res, U, day0, save, err, bump, setMsg }: any) {
  const x57: any = RM.extOf(p, 'F57') || {}, saved: any = (x57.events || {})[res.id] || [], zeroSaved: any = !!(x57.zeroBase && x57.zeroBase[res.id]);
  const mk: any = (list: any) => list.map((e: any, i: any) => ({ id: e.id || 'e' + (i + 1), kind: e.kind, date: e.date || '', act: e.act || '', offset: String(e.offset || 0), delta: String(e.delta) }));
  const [d, setD] = React.useState(() => mk(saved)), [zero, setZero] = React.useState(zeroSaved);
  const parsed: any = d.map((e: any) => ({ id: e.id, kind: e.kind, date: e.date, act: e.act, offset: parseFloat(e.offset) || 0, delta: parseFloat(String(e.delta).replace(',', '.')) }));
  const probs: any = parsed.map(PR.checkEvent), dirty: any = JSON.stringify(mk(saved)) !== JSON.stringify(d) || zero !== zeroSaved;
  const set: any = (i: any, patch: any) => setD((x: any) => x.map((r: any, j: any) => (j === i ? { ...r, ...patch } : r)));
  const apply: any = () => { const r = PR.setEvents(api.project(), res.id, parsed, { zeroBase: zero }); if (r.error) return err(r.error); save(r.project, t('ws.f57.events_label', { id: res.id })); };
  const draftP: any = !probs.some(Boolean) ? PR.setEvents(p, res.id, parsed, { zeroBase: zero }).project : p;
  const span: any = Math.max(60, U ? U.makespan + 2 : 120), plan: any = U ? { S: U.S, F: U.F } : { S: {}, F: {} };
  const steps: any = PR.eventSteps(draftP, res.id, plan, day0, span);
  const acts: any = p.activities.filter((a: any) => a.dur > 0);
  const [cons, setCons] = React.useState((((x57.consume || {})[res.id]) || []).map((c: any) => ({ unit: c.unit, perHour: String(c.perHour) })));
  const saveCons: any = () => { const r = PR.setConsumables(api.project(), res.id, cons.map((c: any) => ({ unit: c.unit, perHour: parseFloat(String(c.perHour).replace(',', '.')) }))); if (r.error) return err(r.error); save(r.project, t('ws.f57.consume_label', { id: res.id })); };
  const cc: any = PR.consumption(p, res.id), actIds: any = Object.keys(cc.byAct);
  const [ca, setCa] = React.useState(actIds[0] || '');
  const sel: any = cc.byAct[ca || actIds[0]];
  const W: any = 760, H: any = 110, maxQ: any = Math.max(1, ...steps.map((s: any) => s.qty)), sc: any = (H - 22) / maxQ;
  const path: any = steps.map((s: any, i: any) => (i ? 'L' + ((s.d / span) * W).toFixed(1) + ',' + (H - 6 - steps[i - 1].qty * sc).toFixed(1) + ' ' : 'M0,' + (H - 6 - s.qty * sc).toFixed(1) + ' ') + 'L' + ((s.d / span) * W).toFixed(1) + ',' + (H - 6 - s.qty * sc).toFixed(1)).join(' ') + ' L' + W + ',' + (H - 6 - steps[steps.length - 1].qty * sc).toFixed(1);
  return (
    <>
      <div style={{ ...S.card, padding: 12 }} data-testid="f57-events">
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, flexWrap: 'wrap' }}><span style={S.lbl}>{t('ws.f57.events_title')}</span><b>{res.id}</b>
          <label style={{ fontSize: 12, marginLeft: 12 }}><Check checked={zero} onChange={setZero} testid="f57-zerobase" /> {t('ws.f57.zero_base')}</label></div>
        <table style={{ borderCollapse: 'collapse', fontSize: 12, marginTop: 6 }}>
          <thead><tr>{['when', 'anchor', 'delta', 'available'].map((k: any, i: any) => <th key={k} style={{ ...S.th, textAlign: i > 1 ? 'right' : 'left' }}>{t('ws.f57.ev_th_' + k)}</th>)}<th aria-label={tr('ws.au.col_actions')} /></tr></thead>
          <tbody>{d.map((e: any, i: any) => {
            const day: any = PR.eventDay(parsed[i], plan, day0), after: any = day == null ? null : (steps.filter((s: any) => s.d <= Math.max(0, day)).pop() || steps[0]).qty;
            return (
              <tr key={e.id} data-testid={'f57-event-' + i} style={{ borderTop: '1px solid var(--track)' }}>
                <td style={S.td}>{e.kind === 'date' ? <input type="date" value={e.date} onChange={(ev: any) => set(i, { date: ev.target.value })} style={dateIn} data-testid={'f57-ev-date-' + i} /> : <span style={{ display: 'inline-flex', gap: 4, alignItems: 'center' }}><Sel value={e.act} onChange={(v: any) => set(i, { act: v })} width={170} testid={'f57-ev-act-' + i} options={[{ value: '', label: t('ws.f57.pick_act') }, ...acts.map((a: any) => ({ value: a.id, label: a.id + ' ' + a.name }))]} />+<input value={e.offset} onChange={(ev: any) => set(i, { offset: ev.target.value })} style={{ ...S.input, ...S.num, width: 40 }} title={t('ws.f57.ev_offset')} /> {t('ws.f57.d')}</span>}</td>
                <td style={S.td}><Sel value={e.kind} onChange={(v: any) => set(i, { kind: v })} width={130} testid={'f57-ev-kind-' + i} options={[{ value: 'date', label: t('ws.f57.k_date') }, { value: 'start', label: t('ws.f57.k_start') }, { value: 'finish', label: t('ws.f57.k_finish') }]} />{e.kind !== 'date' ? <Pill title={t('ws.f57.anchored_tip')}>{t('ws.f57.anchored')}</Pill> : null}</td>
                <td style={{ ...S.td, ...S.num }}><input value={e.delta} onChange={(ev: any) => set(i, { delta: ev.target.value })} style={{ ...S.input, ...S.num, width: 52 }} data-testid={'f57-ev-delta-' + i} /></td>
                <td style={{ ...S.td, ...S.num }} data-testid={'f57-ev-after-' + i}>{after == null ? '—' : n1(after)}</td>
                <td><button type="button" onClick={() => setD((x: any) => x.filter((_: any, j: any) => j !== i))} style={{ border: 0, background: 'transparent', color: 'var(--muted)', cursor: 'pointer' }}>{'×'}</button></td>
              </tr>);
          })}</tbody>
        </table>
        {probs.some(Boolean) ? <div style={{ ...S.bad, marginTop: 6 }} data-testid="f57-ev-problem">{t('ws.f57.ev_problem_' + probs.find(Boolean))}</div> : null}
        <div style={{ display: 'flex', gap: 6, marginTop: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <Btn onClick={() => setD((x: any) => [...x, { id: 'e' + (x.length + 1) + '_' + Date.now() % 100000, kind: 'date', date: new Date(day0).toISOString().slice(0, 10), act: '', offset: '0', delta: '1' }])} testid="f57-ev-add">{t('ws.f57.ev_add')}</Btn>
          <Btn kind="primary" disabled={!dirty || probs.some(Boolean)} onClick={apply} testid="f57-ev-apply">{t('ws.f57.apply')}</Btn>
          <Btn disabled={!dirty} onClick={() => { setD(mk(saved)); setZero(zeroSaved); }}>{t('ws.f57.cancel')}</Btn>
        </div>
        <div style={{ marginTop: 8, overflowX: 'auto' }}>
          <svg width={W} height={H} style={{ display: 'block' }} data-testid="f57-steps-svg"><path d={path} fill="none" stroke="var(--ink)" strokeWidth={1.6} />
            {steps.map((s: any) => <text key={s.d} x={Math.min(W - 14, (s.d / span) * W + 3)} y={H - 10 - s.qty * sc} fontSize={10} fill="var(--text)" fontFamily={mono}>{n1(s.qty)}</text>)}</svg>
        </div>
        <div style={S.sub} data-testid="f57-steps-caption">{t('ws.f57.steps_caption', { s: steps.map((s: any) => n1(s.qty)).join(' → ') })}</div>
        <div style={{ ...S.warn, marginTop: 6 }}>{t('ws.f57.events_note')}</div>
      </div>
      <div style={{ ...S.card, padding: 12 }} data-testid="f57-consume">
        <div style={S.lbl}>{t('ws.f57.consume_title', { id: res.id })}</div>
        {cons.map((c: any, i: any) => (
          <div key={i} style={{ display: 'flex', gap: 6, marginTop: 4, alignItems: 'center' }} data-testid={'f57-cons-' + i}>
            <input value={c.unit} onChange={(e: any) => setCons((x: any) => x.map((r: any, j: any) => (j === i ? { ...r, unit: e.target.value } : r)))} style={{ ...S.input, width: 70 }} placeholder="L" data-testid={'f57-cons-unit-' + i} />
            <input value={c.perHour} onChange={(e: any) => setCons((x: any) => x.map((r: any, j: any) => (j === i ? { ...r, perHour: e.target.value } : r)))} style={{ ...S.input, ...S.num, width: 62 }} data-testid={'f57-cons-rate-' + i} /> <span style={S.sub}>{t('ws.f57.per_rh')}</span>
            <button type="button" onClick={() => setCons((x: any) => x.filter((_: any, j: any) => j !== i))} style={{ border: 0, background: 'transparent', color: 'var(--muted)', cursor: 'pointer' }}>{'×'}</button>
          </div>
        ))}
        <div style={{ display: 'flex', gap: 6, marginTop: 6 }}><Btn onClick={() => setCons((x: any) => [...x, { unit: '', perHour: '1' }])} testid="f57-cons-add">{t('ws.f57.consume_add')}</Btn><Btn kind="primary" onClick={saveCons} testid="f57-cons-save">{t('ws.f57.apply')}</Btn></div>
        {actIds.length ? (
          <div style={{ marginTop: 10 }} data-testid="f57-cons-check">
            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}><span style={S.lbl}>{t('ws.f57.consume_check')}</span>
              <Sel value={ca || actIds[0]} onChange={setCa} width={220} testid="f57-cons-act" options={actIds.map((a: any) => ({ value: a, label: a + ' ' + ((p.activities.find((x: any) => x.id === a) || {}).name || '') }))} /></div>
            {sel ? <div style={{ display: 'flex', gap: 10, marginTop: 6, flexWrap: 'wrap', alignItems: 'center' }}>
              <span style={{ fontFamily: mono, fontSize: 12 }}>{ca || actIds[0]} · {res.id} · {n1(sel.hours)} {t('ws.f57.rh')}</span>
              {Object.entries(sel.units).map(([u, v]: any) => <span key={u} style={{ ...S.card, padding: '4px 12px', fontFamily: mono, fontWeight: 700 }} data-testid={'f57-cons-out-' + u}>{n1(v)} {u}</span>)}
            </div> : null}
            <div style={{ ...S.sub, marginTop: 4 }} data-testid="f57-cons-total">{t('ws.f57.consume_total', { s: Object.entries(cc.total).map(([u, v]: any) => n1(v) + ' ' + u).join(', ') || '—' })}</div>
          </div>
        ) : <div style={{ ...S.sub, marginTop: 6 }}>{t('ws.f57.consume_none')}</div>}
      </div>
    </>
  );
}
