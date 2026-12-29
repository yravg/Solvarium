// F14 Resource loading: peaks (Ctrl+F8), the red overload strip and the overload window, a resource Gantt with required-vs-available histograms in
// day / week / month buckets, centre and department roll-ups, histogram types (resource, cost, material, user field), the peak table, the package
// roll-up and the Markdown overload report for the unlevelled and the levelled plan. Numbers: workspace/logic/loading.js over the usage arrays the app
// already computed (workspace/logic/plan.js usageOf: day-grid CPM / AIRL, or the Spider minute CPM / RSC plan).
import React from 'react';
import { pressable } from '../logic/gridA11y.js';
import * as RM from '../logic/resModel.js';
import * as LD from '../logic/loading.js';
import { planContext, usageOf, bookingsOf, spiderOn } from '../logic/plan.js';
import { availabilityFn } from '../logic/periods.js';
import * as MT from '../logic/materials.js';
import { makeCtx } from '../logic/ctx.js';
import { fmtDay, monthYear } from '../../i18n/format.js';
import AreaTab from './F14AreaTab.tsx';
import { S, mono, useLive, Btn, Pill, Tabs, Sel, Check, n0, n1, n2, saveProject } from './c05ui.tsx';
import NotCalculated from './NotCalculated.tsx';
import { deptTreeRows, rowMenu, EditDialog, EditBar, makeRun } from './F14Edit.tsx';
import * as PK from '../logic/propsKit.js';
import * as OB from '../../analysis/gantt/overloadBar.ts';
import { keyActivate } from '../../util/keyActivate.ts';
import F14StackedHist from './F14StackedHist.tsx';
import { computeWorkdayMask } from '../logic/parityResCal.ts';
import type { WinWindowProps } from './winApi.ts';

const DAY: any = 86400000;
const PPD: any = { day: 14, week: 6, month: 2.2 };
const LABW: any = 290;

export default function F14Window({ api, props }: WinWindowProps) {
  const bump: any = useLive(api);
  const t: any = api.t, p: any = api.project(), app: any = api.app;
  const [tab, setTab] = React.useState((props && props.tab) || 'gantt');
  const [view, setView] = React.useState((props && props.view) || 'unleveled');
  React.useEffect(() => { if (props && props.tab) setTab(props.tab); if (props && props.view) setView(props.view); if (props && props.range) setRange(props.range); }, [props]); // Calculation > Workloads opens this window again on another tab
  const [mode, setMode] = React.useState('units');
  const [bucket, setBucket] = React.useState('week');
  const [group, setGroup] = React.useState('resource');
  const [htype, setHtype] = React.useState('resource');
  const [onlyActs, setOnlyActs] = React.useState(false);
  const [resFilter, setResFilter] = React.useState('');
  const [range, setRange] = React.useState<any>(null); // [from, to] day range picked on the overload strip
  const [open, setOpen] = React.useState<any>({});
  const [hsel, setHsel] = React.useState('');
  const [note, setNote] = React.useState('');
  const [dlg, setDlg] = React.useState<any>(null); // F14Edit dialogs (new resource / department, enclose, Replace assignments)
  const [sel, setSel] = React.useState<any[]>([]); // selected row ids of the Gantt
  const [rview, setRview] = React.useState<any>({ hidden: new Set(), only: null, over: false });
  const pc: any = planContext(app);
  const hasMatF: any = MT.normalizeMaterials(p.ext && p.ext.F59).materials.length > 0;

  const R: any = React.useMemo(() => RM.readResources(p), [p]);
  const uP: any = usageOf(app, 'leveled') || usageOf(app, 'unleveled'); // the plan on screen prices the resource cost periods
  const A: any = React.useMemo(() => RM.readAssignments(p, { assigned: pc.assigned, plan: uP }), [p, pc.run, uP && uP.S]);
  const bk: any = React.useMemo(() => bookingsOf(A.rows), [A]);
  const uU: any = usageOf(app, 'unleveled'), uL: any = usageOf(app, 'leveled');
  const build: any = (u: any) => (u ? LD.loadingModel({ project: p, resources: R, usage: u.usage, S: u.S, F: u.F, makespan: u.makespan, bookings: bk, day0: u.day0, avail: availabilityFn(p, u.day0, u) }) : null);
  const mU: any = React.useMemo(() => build(uU), [p, uU && uU.usage, uU && uU.makespan, R]);
  const mL: any = React.useMemo(() => build(uL), [p, uL && uL.usage, uL && uL.makespan, R]);
  const cur: any = view === 'leveled' ? mL : mU, curU: any = view === 'leveled' ? uL : uU;
  const day0: any = (curU && curU.day0) || (app && app.startUTC ? app.startUTC() : 0);
  const hpd: any = RM.hoursPerDay(p, p.defaultCal);
  const centres: any = ((RM.extOf(p, 'F17') || {}).centres || []).filter((c: any) => c && c.members && c.members.length);
  const label: any = view === 'leveled' ? t('ws.f14.view_leveled') : t('ws.f14.view_unleveled');
  const engineTag: any = curU ? t('ws.f14.engine_' + curU.engine.replace('-', '_')) : '';
  const df: any = (d: any) => fmtDay(day0 + d * DAY);

  const level: any = () => { if (spiderOn(app) && app.spiderLevelRun) app.spiderLevelRun({}); else app.runLevel(false); setView('leveled'); bump(); };
  const [optOpen, setOptOpen] = React.useState(false);
  const calcAsk: any = () => { if ((api.ext('F14') || {}).peakOptShow) setOptOpen(true); else calc(); };
  const calc: any = () => { bump(); const m = mU; setNote(t('ws.f14.calculated', { w: m ? m.totals.windows : 0, d: m ? m.totals.resDays : 0 })); };
  React.useEffect(() => { if (props && props.calc) calc(); }, []);
  // Ctrl+F8 inside the window calculates the peaks too (the shell binds the same key to open it)
  React.useEffect(() => { const h = (e: any) => { if (e.ctrlKey && e.key === 'F8') { e.preventDefault(); calcAsk(); } }; document.addEventListener('keydown', h); return () => document.removeEventListener('keydown', h); });

  // ---- rows of the Gantt tab by group
  const rowsBy: any = () => {
    if (!cur) return [];
    if (group === 'centre') return centres.map((c: any) => { const rs = cur.res.filter((r: any) => c.members.includes(r.id)); const g = LD.sumGroup(rs, c.mode === 'sum' && c.limit != null ? c.limit : null); return { id: 'c:' + c.id, name: c.name || c.id, sub: c.members.join('+'), color: '#7D5BA6', cap: g.cap, deficit: g.deficit, peak: g.peak, over: g.overDays, series: g.series, avail: g.avail, group: true }; });
    if (group === 'department' && PK.deptRows(p).length) return deptTreeRows(p, cur, t);
    if (group === 'department') return LD.departmentsOf(R).map((d: any) => { const rs = cur.res.filter((r: any) => d.ids.includes(r.id)); const g = LD.sumGroup(rs); return { id: 'd:' + d.name, name: ['labour', 'nonlabour', 'material'].includes(d.name) ? t('ws.f14.dept_' + d.name) : d.name, sub: d.ids.join('+'), color: '#171717', cap: g.cap, deficit: g.deficit, peak: g.peak, over: g.overDays, series: g.series, avail: g.avail, group: true }; });
    return cur.res.map((r: any) => ({ id: r.id, name: r.name, sub: r.id, color: r.color, cap: r.capAtPeak, deficit: r.counted ? r.deficit : 0, peak: r.peak, over: r.counted ? r.overDays : 0, series: r.series, avail: r.avail, counted: r.counted, res: r }));
  };
  const rows: any = rowsBy().filter((r: any) => !rview.hidden.has(r.id) && (!rview.only || rview.only.has(r.id)) && (!rview.over || r.over > 0));
  const run: any = makeRun(api, t, setDlg, bump);
  const onRowMenu: any = (e: any, row: any) => { e.preventDefault(); if (!sel.includes(row.id)) setSel([row.id]); api.contextMenu({ x: e.clientX, y: e.clientY, items: rowMenu({ api, t, p, row, sel, view: rview, setView: setRview, setDlg, run, bump }) }); };
  const selDept: any = (rows.find((r: any) => sel.includes(r.id) && r.dept) || {}).dept || null;
  const strip: any = React.useMemo(() => {
    if (!cur) return [];
    return OB.stripSegments(cur);
  }, [cur]);
  const wins: any = (cur ? cur.windows : []).filter((w: any) => (!resFilter || w.res === resFilter) && (!range || (w.to >= range[0] && w.from <= range[1])));
  const actSet: any = new Set((cur ? cur.windows : []).flatMap((w: any) => w.acts));

  const tabs: any = [
    { id: 'gantt', label: t('ws.f14.tab_gantt') }, { id: 'over', label: t('ws.f14.tab_over'), count: cur ? cur.totals.windows : 0 },
    { id: 'peaks', label: t('ws.f14.tab_peaks') }, { id: 'hist', label: t('ws.f14.tab_hist') }, { id: 'pkg', label: t('ws.f14.tab_pkg') }, { id: 'area', label: t('ws.f14.tab_area') }, { id: 'report', label: t('ws.f14.tab_report') },
  ];
  const kpi: any = (lab: any, val: any, tone: any, tid: any) => <div style={{ ...S.card, padding: '6px 12px', minWidth: 118 }}><div style={S.lbl}>{lab}</div><div style={{ fontFamily: mono, fontSize: 18, fontWeight: 700, color: tone === 'bad' ? 'var(--bad-ink)' : tone === 'ok' ? 'var(--ok-ink)' : 'var(--text)' }} data-testid={tid}>{val}</div></div>;
  const mUt: any = mU ? mU.totals : null, mLt: any = mL ? mL.totals : null;

  return (
    <div style={S.root} data-testid="f14-root">
      <div style={S.bar}>
        <span style={S.title}>{t('ws.f14.title')}</span>
        <span style={S.sub}>{t('ws.f14.sub')}</span>
        <span style={{ flex: 1 }} />
        <Pill tone={curU && curU.engine === 'spider' || curU && curU.engine === 'spider-rsc' ? 'ok' : undefined} title={t('ws.f14.engine_tip')} testid="f14-engine">{engineTag}</Pill>
        <Btn onClick={() => setOptOpen(true)} testid="f14-peakopt">{t('ws.wc.ov_peakopt_btn')}</Btn>
        <Btn kind="primary" onClick={calcAsk} title="Ctrl+F8" testid="f14-calc">{t('ws.f14.calc')} <span style={{ fontFamily: mono, opacity: .7 }}>Ctrl+F8</span></Btn>
      </div>
      {optOpen ? <PeakOptions api={api} p={p} t={t} bump={bump} onClose={() => setOptOpen(false)} onCalc={() => { setOptOpen(false); calc(); }} /> : null}
      <div style={{ ...S.bar, gap: 8, padding: '6px 14px' }}>
        <Seg label={t('ws.f14.show')} value={view} onChange={setView} testid="f14-view" items={[{ id: 'unleveled', label: t('ws.f14.view_unleveled') }, { id: 'leveled', label: t('ws.f14.view_leveled'), disabled: !mL }]} />
        <Seg label={t('ws.f14.units')} value={mode} onChange={setMode} testid="f14-mode" items={[{ id: 'units', label: t('ws.f14.units_units') }, { id: 'hours', label: t('ws.f14.units_hours') }]} />
        <Seg label={t('ws.f14.bucket')} value={bucket} onChange={setBucket} testid="f14-bucket" items={[{ id: 'day', label: t('ws.f14.b_day') }, { id: 'week', label: t('ws.f14.b_week') }, { id: 'month', label: t('ws.f14.b_month') }]} />
        <Seg label={t('ws.f14.group')} value={group} onChange={setGroup} testid="f14-group" items={[{ id: 'resource', label: t('ws.f14.g_resource') }, { id: 'centre', label: t('ws.f14.g_centre'), disabled: !centres.length }, { id: 'department', label: t('ws.f14.g_dept') }]} />
        <span style={{ flex: 1 }} />
        {!mL ? <Btn onClick={level} testid="f14-level">{t('ws.f14.level_now')}</Btn> : null}
      </div>
      <div style={{ display: 'flex', gap: 10, padding: '4px 14px 8px', flexWrap: 'wrap' }} data-testid="f14-kpis">
        {kpi(t('ws.f14.kpi_resdays'), mUt ? mUt.resDays : '—', mUt && mUt.resDays ? 'bad' : 'ok', 'f14-kpi-resdays')}
        {kpi(t('ws.f14.kpi_after'), mLt ? mLt.resDays : '—', mLt ? (mLt.resDays ? 'bad' : 'ok') : undefined, 'f14-kpi-after')}
        {kpi(t('ws.f14.kpi_deficit'), mUt ? n1(mUt.maxDeficit) : '—', mUt && mUt.maxDeficit ? 'bad' : 'ok', 'f14-kpi-deficit')}
        {kpi(t('ws.f14.kpi_flag'), mUt ? mUt.counted + ' / ' + (mU ? mU.res.length : 0) : '—', undefined, 'f14-kpi-flag')}
        {note ? <span style={{ ...S.sub, alignSelf: 'center' }} data-testid="f14-note">{note}</span> : null}
      </div>
      <div style={{ padding: '0 14px 6px', display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}><Tabs items={tabs} value={tab} onChange={setTab} testid="f14-tab" />
        {tab === 'gantt' ? <span style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }} data-testid="f14-htypechips">
          <span style={S.sub}>{t('ws.f14.strip_hist')}</span>
          {[['resource', 'h_resource', false], ['material', 'h_material', !hasMatF], ['cost', 'h_cost', false], ['user', 'h_user', !LD.userFieldKeys(p).length]].map(([id, k, off]: any) => (
            <button key={id} type="button" disabled={off} onClick={() => { setHtype(id); setTab('hist'); }} data-testid={'f14-htypechip-' + id} style={{ font: 'inherit', fontSize: 11, padding: '1px 9px', borderRadius: 12, border: '1px solid var(--line-2)', background: 'transparent', color: 'var(--text)', cursor: off ? 'default' : 'pointer', opacity: off ? .45 : 1 }}>{t('ws.f14.' + k)}</button>))}
        </span> : null}
      </div>
      <div style={{ flex: 1, minHeight: 0, overflow: 'auto', padding: '0 14px 12px' }}>
        {!cur && view === 'leveled' ? <div style={S.warn} data-testid="f14-nolevel">{t('ws.f14.no_level')} <Btn onClick={level} testid="f14-level2">{t('ws.f14.level_now')}</Btn></div> : null}
        {!cur && view !== 'leveled' ? <NotCalculated api={api} /> : null}
        {tab === 'gantt' ? <EditBar {...{ t, setDlg, view: rview, setView: setRview, selDept, nSel: sel.length }} /> : null}
        {tab === 'gantt' ? <EditDialog {...{ api, t, p, dlg, setDlg, run, selActs: (api.selection ? api.selection() : []) }} /> : null}
        {cur && tab === 'gantt' ? <GanttTab {...{ sel, setSel, onRowMenu, t, p, cur, rows, strip, bucket, mode, hpd, day0, df, open, setOpen, onStrip: (s: any) => { setRange(s); setTab('over'); }, curU, A, onSelect: (id: any) => { api.select([id]); } }} /> : null}
        {cur && tab === 'over' ? <OverTab {...{ t, p, cur, wins, resFilter, setResFilter, range, setRange, onlyActs, setOnlyActs, actSet, df, label, api, R, A, bump }} /> : null}
        {cur && tab === 'peaks' ? <PeaksTab {...{ t, mU, mL, R, hpd }} /> : null}
        {cur && tab === 'hist' ? <HistTab {...{ api, t, p, cur, curU, htype, setHtype, hsel, setHsel, bucket, mode, hpd, day0, A, R, rows, group, onFilterOverloads: (rg: any, rid: any) => { setRange(rg); if (rid != null) setResFilter(rid); setTab('over'); } }} /> : null}
        {tab === 'area' ? <AreaTab {...{ t, p, api, cur: curU, df, bump }} /> : null}
        {cur && tab === 'pkg' ? <PkgTab {...{ t, p, api, A, bump }} /> : null}
        {cur && tab === 'report' ? <ReportTab {...{ t, p, api, mU, mL, view, setView, df, A, bump }} /> : null}
      </div>
    </div>
  );
}

function Seg({ label, value, onChange, items, testid }: any) {
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }} data-testid={testid}>
      <span style={S.lbl}>{label}</span>
      <span style={{ display: 'inline-flex', border: '1px solid var(--line-2)', borderRadius: 8, overflow: 'hidden' }}>
        {items.map((it: any) => (
          <button key={it.id} type="button" disabled={it.disabled} data-testid={testid + '-' + it.id} aria-pressed={value === it.id} onClick={() => onChange(it.id)}
            style={{ font: 'inherit', fontSize: 11.5, fontWeight: 600, padding: '3px 9px', border: 0, borderRight: '1px solid var(--line-2)', background: value === it.id ? 'var(--accent-soft)' : 'transparent', color: it.disabled ? 'var(--dim)' : 'var(--text)', cursor: it.disabled ? 'default' : 'pointer' }}>{it.label}</button>
        ))}
      </span>
    </span>
  );
}

// the monthly header and the red strip share the day -> x mapping of the chart
function Axis({ span, ppd, day0, strip, onStrip, t }: any) {
  const w: any = (span + 1) * ppd, months: any = [];
  for (let d = 0; d <= span;) { const dt = new Date(day0 + d * DAY), nxt = Math.round((Date.UTC(dt.getUTCFullYear(), dt.getUTCMonth() + 1, 1) - day0) / DAY); months.push({ d, x: d * ppd, w: Math.max(1, (Math.min(nxt, span + 1) - d) * ppd), label: monthYear(day0 + d * DAY) }); d = nxt; }
  return (
    <svg width={w} height={46} style={{ display: 'block' }} data-testid="f14-axis">
      {months.map((m: any, i: any) => <g key={i}><rect x={m.x} y={0} width={m.w} height={20} fill={i % 2 ? 'var(--card-2)' : 'var(--card)'} /><text x={m.x + 4} y={14} fontSize={10.5} fill="var(--text)" fontFamily={mono}>{m.w > 46 ? m.label : ''}</text></g>)}
      <text x={2} y={40} fontSize={9} fill="var(--muted)" fontFamily={mono}>{t('ws.f14.strip')}</text>
      <rect x={0} y={25} width={w} height={14} fill="var(--card-2)" opacity={0.6} />
      {strip.map(([a, b]: any, i: any) => (
        <rect key={i} x={a * ppd} y={25} width={Math.max(3, (b - a + 1) * ppd)} height={14} fill="var(--bad)" rx={2} style={{ cursor: 'pointer' }} data-testid={'f14-strip-' + i} data-from={a} data-to={b} {...pressable(() => onStrip([a, b]), null, 'button')}><title>{t('ws.f14.strip_tip')}</title></rect>
      ))}
    </svg>
  );
}

function HistSvg({ series, avail, bucket, mode, hpd, day0, h = 44, ppd, vmaxIn, color, workday = null }: any) {
  const bk: any = LD.bucketSeries(series, avail, bucket, day0, mode, hpd, workday);
  const vmax: any = vmaxIn || Math.max(1e-6, ...bk.map((b: any) => Math.max(b.v, b.avail)));
  const sc: any = (h - 4) / vmax, w: any = series.length * ppd;
  const bars: any = [], av: any = [];
  bk.forEach((b: any, i: any) => {
    const x: any = b.t0 * ppd, bw: any = Math.max(1, (b.t1 - b.t0) * ppd - 0.5), base: any = Math.min(b.v, b.avail), ov: any = b.v - base;
    if (b.v > 0) bars.push(<rect key={'b' + i} x={x} y={h - base * sc} width={bw} height={Math.max(0, base * sc)} fill={color} opacity={0.62} />);
    if (ov > 1e-9) bars.push(<rect key={'o' + i} x={x} y={h - b.v * sc} width={bw} height={ov * sc} fill="var(--bad)" />);
    av.push((i ? 'L' : 'M') + x.toFixed(1) + ',' + (h - b.avail * sc).toFixed(1) + ' L' + (b.t1 * ppd).toFixed(1) + ',' + (h - b.avail * sc).toFixed(1));
  });
  return <svg width={w} height={h} style={{ display: 'block' }}>{bars}<path d={av.join(' ')} fill="none" stroke="var(--ink)" strokeWidth={1.2} strokeDasharray="3 2" /></svg>;
}

function GanttTab({ sel, setSel, onRowMenu, t, p, cur, rows, strip, bucket, mode, hpd, day0, df, open, setOpen, onStrip, curU, A, onSelect }: any) {
  const ppd: any = (PPD as any)[bucket], span: any = cur.span, w: any = (span + 1) * ppd;
  const gridCols: any = LABW + 'px 1fr';
  const lanes: any = (rid: any) => {
    const items: any = A.rows.filter((r: any) => (r.code === rid || (r.members && r.members.some((m: any) => m.res === rid))) && curU.S[r.act] !== undefined && p.activities.find((a: any) => a.id === r.act).dur > 0)
      .map((r: any) => ({ r, S: curU.S[r.act], F: curU.F[r.act] })).sort((a: any, b: any) => a.S - b.S || a.F - b.F);
    const laneEnd: any = [], placed: any = [];
    for (const it of items) { let li = laneEnd.findIndex((e: any) => e <= it.S); if (li === -1) { li = laneEnd.length; laneEnd.push(it.F); } else laneEnd[li] = it.F; placed.push({ ...it, lane: li }); }
    return { placed, n: laneEnd.length };
  };
  return (
    <div style={{ ...S.card, overflow: 'auto', maxHeight: '100%' }} data-testid="f14-gantt">
      <div style={{ display: 'grid', gridTemplateColumns: gridCols, minWidth: LABW + w }}>
        <div style={{ position: 'sticky', left: 0, background: 'var(--card)', zIndex: 3, borderRight: '1px solid var(--line)', padding: '24px 8px 0', display: 'grid', gridTemplateColumns: '1fr 38px 38px 44px', fontFamily: mono, fontSize: 9.5, color: 'var(--muted)', letterSpacing: '.08em', alignItems: 'center' }}>
          <span>{t('ws.f14.col_resource')}</span><span style={{ textAlign: 'right' }}>{t('ws.f14.col_cap')}</span><span style={{ textAlign: 'right' }}>{t('ws.f14.col_peak')}</span><span style={{ textAlign: 'right' }}>{t('ws.f14.col_deficit')}</span>
        </div>
        <Axis span={span} ppd={ppd} day0={day0} strip={strip} onStrip={onStrip} t={t} />
        {rows.map((r: any) => {
          const isOpen: any = !!open[r.id] && !r.group, L: any = isOpen ? lanes(r.id) : { placed: [], n: 0 };
          const deficit: any = r.deficit;
          return (
            <React.Fragment key={r.id}>
              <div style={{ position: 'sticky', left: 0, background: r.over ? 'rgba(217,72,43,.07)' : 'var(--card)', zIndex: 2, borderRight: '1px solid var(--line)', borderTop: '1px solid var(--track)', padding: '6px 8px 6px ' + (8 + (r.depth || 0) * 14) + 'px', display: 'grid', gridTemplateColumns: '1fr 38px 38px 44px', alignItems: 'center', fontSize: 12, outline: sel.includes(r.id) ? '2px solid var(--accent)' : undefined, outlineOffset: -2 }} data-testid={'f14-row-' + r.id} onContextMenu={(e: any) => onRowMenu(e, r)} onClick={(e: any) => setSel(e.ctrlKey || e.metaKey ? (sel.includes(r.id) ? sel.filter((x: any) => x !== r.id) : [...sel, r.id]) : [r.id])} tabIndex={0} onKeyDown={keyActivate((e: any) => setSel(e.ctrlKey || e.metaKey ? (sel.includes(r.id) ? sel.filter((x: any) => x !== r.id) : [...sel, r.id]) : [r.id]))}>
                <span style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
                  {!r.group ? <button type="button" onClick={() => setOpen((o: any) => ({ ...o, [r.id]: !o[r.id] }))} data-testid={'f14-expand-' + r.id} style={{ border: 0, background: 'transparent', cursor: 'pointer', color: 'var(--muted)', padding: 0 }}>{isOpen ? '▾' : '▸'}</button> : null}
                  <span style={{ width: 9, height: 9, borderRadius: 2, background: r.color, flexShrink: 0 }} />
                  <b style={{ fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{r.name}</b><span style={{ color: 'var(--muted)', fontFamily: mono, fontSize: 10 }}>{r.sub}</span>
                  {r.counted === false ? <Pill title={t('ws.f14.peak_off_tip')}>{t('ws.f14.peak_off')}</Pill> : null}
                </span>
                <span style={{ ...S.num, color: 'var(--muted)' }}>{n1(r.cap)}</span>
                <span style={{ ...S.num, color: r.peak > r.cap + 1e-9 ? 'var(--bad-ink)' : 'var(--text)' }} data-testid={'f14-peak-' + r.id}>{n1(r.peak)}</span>
                <span style={{ ...S.num, color: deficit ? 'var(--bad-ink)' : 'var(--muted)' }} data-testid={'f14-def-' + r.id}>{n1(deficit)}</span>
              </div>
              <div style={{ borderTop: '1px solid var(--track)', padding: '4px 0 2px', position: 'relative' }}>
                <HistSvg series={r.series} avail={r.avail} bucket={bucket} mode={mode} hpd={hpd} day0={day0} ppd={ppd} color={r.color} workday={computeWorkdayMask(p, p.defaultCal)} />
                {isOpen ? (
                  <div style={{ position: 'relative', height: L.n * 14 + 4, width: w }}>
                    {L.placed.map((it: any) => <div key={it.r.key} onClick={() => onSelect(it.r.act)} title={it.r.act + ' ' + it.r.actName + ' - ' + n1(it.r.number) + ' x ' + it.r.code + ' - ' + df(it.S) + ' > ' + df(Math.max(it.S, it.F - 1))} data-testid={'f14-lane-' + r.id + '-' + it.r.act} role="button" tabIndex={0} onKeyDown={keyActivate(() => onSelect(it.r.act))}
                      style={{ position: 'absolute', left: it.S * ppd, width: Math.max(3, (it.F - it.S) * ppd), top: 2 + it.lane * 14, height: 11, background: r.color, borderRadius: 2, opacity: .85, cursor: 'pointer', fontSize: 9, color: '#fff', overflow: 'hidden', whiteSpace: 'nowrap', paddingLeft: 2 }}>{(it.F - it.S) * ppd > 24 ? it.r.act : ''}</div>)}
                  </div>
                ) : null}
              </div>
            </React.Fragment>
          );
        })}
      </div>
      <div style={{ padding: '6px 10px', borderTop: '1px solid var(--line)', color: 'var(--muted)', fontSize: 11 }}>{t('ws.f14.legend')}</div>
    </div>
  );
}

function OverTab({ t, p, cur, wins, resFilter, setResFilter, range, setRange, onlyActs, setOnlyActs, actSet, df, label, api, R, A, bump }: any) {
  const all: any = [...actSet];
  const actName: any = (id: any) => (p.activities.find((a: any) => a.id === id) || {}).name || id;
  return (
    <div style={{ ...S.card, padding: 0 }} data-testid="f14-over">
      <div style={{ display: 'flex', gap: 10, alignItems: 'center', padding: '8px 12px', borderBottom: '1px solid var(--line)', flexWrap: 'wrap' }}>
        <b>{t('ws.f14.over_title')}</b><Pill testid="f14-over-label">{label}</Pill>
        <label style={{ display: 'flex', gap: 5, alignItems: 'center' }}><input type="checkbox" checked={onlyActs} onChange={(e: any) => setOnlyActs(e.target.checked)} data-testid="f14-only-acts" />{t('ws.f14.only_acts')}</label>
        <Sel value={resFilter} onChange={setResFilter} width={150} testid="f14-over-res" options={[{ value: '', label: t('ws.f14.all_res') }, ...R.map((r: any) => ({ value: r.id, label: r.name }))]} />
        {range ? <Btn onClick={() => setRange(null)} testid="f14-range-clear">{t('ws.f14.range_clear', { a: df(range[0]), b: df(range[1]) })}</Btn> : null}
        <span style={{ flex: 1 }} />
        <span style={S.sub}>{t('ws.f14.over_count', { w: wins.length, d: wins.reduce((s: any, w: any) => s + w.wd, 0) })}</span>
      </div>
      {wins.length === 0 ? <div style={{ padding: 14, color: 'var(--ok-ink)' }} data-testid="f14-over-none">{t('ws.f14.none')}</div> : (
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
          <thead><tr>{['resource', 'from', 'to', 'wd', 'peak', 'cap', 'deficit', 'acts'].map((k: any, i: any) => <th key={k} style={{ ...S.th, textAlign: i > 0 && i < 7 ? 'right' : 'left' }}>{t('ws.f14.oc_' + k)}</th>)}</tr></thead>
          <tbody>
            {wins.map((w: any, i: any) => (
              <tr key={i} data-testid={'f14-win-' + i} style={{ borderTop: '1px solid var(--track)' }}>
                <td style={S.td}><b>{(R.find((r: any) => r.id === w.res) || {}).name}</b> <span style={{ color: 'var(--muted)', fontFamily: mono, fontSize: 10 }}>{w.res}</span></td>
                <td style={{ ...S.td, ...S.num }}>{df(w.from)}</td><td style={{ ...S.td, ...S.num }}>{df(w.to)}</td>
                <td style={{ ...S.td, ...S.num }}>{w.wd}</td><td style={{ ...S.td, ...S.num }}>{n1(w.peak)}</td><td style={{ ...S.td, ...S.num }}>{n1(w.cap)}</td>
                <td style={{ ...S.td, ...S.num, color: 'var(--bad-ink)', fontWeight: 700 }}>{n1(w.deficit)}</td>
                <td style={S.td}>{w.acts.map((a: any) => <button key={a} type="button" title={actName(a)} onClick={() => { api.select([a]); api.goTab('gantt'); }} style={{ border: 0, background: 'transparent', color: 'var(--accent-ink)', cursor: 'pointer', fontFamily: mono, fontSize: 11, padding: '0 4px 0 0' }}>{a}</button>)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <div style={{ display: 'flex', gap: 10, alignItems: 'center', padding: '8px 12px', borderTop: '1px solid var(--line)', flexWrap: 'wrap' }}>
        <span style={S.sub} data-testid="f14-over-total">{t('ws.f14.over_total', { d: cur.totals.resDays, m: n1(cur.totals.maxDeficit), a: all.length })}</span>
        <span style={{ flex: 1 }} />
        <Btn onClick={() => { api.select(all); api.goTab('gantt'); }} disabled={!all.length} testid="f14-show-acts">{t('ws.f14.show_acts', { n: all.length })}</Btn>
      </div>
      {onlyActs && all.length ? (
        <div style={{ padding: '0 12px 10px' }} data-testid="f14-acts-list">
          {all.map((id: any) => <div key={id} style={{ fontSize: 12 }}><b style={{ fontFamily: mono }}>{id}</b> {actName(id)} <span style={{ color: 'var(--muted)' }}>{(A.byAct.get(id) || []).map((r: any) => n1(r.number) + ' ' + r.code).join(', ')}</span></div>)}
        </div>
      ) : null}
    </div>
  );
}

function PeaksTab({ t, mU, mL, R }: any) {
  const rows: any = LD.peakTable(mU, mL);
  const over: any = rows.filter((r: any) => r.deficit > 0).length;
  return (
    <div style={S.card} data-testid="f14-peaks">
      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
        <thead><tr>{['resource', 'avail', 'peak', 'def', 'lpeak', 'ldef', 'resd'].map((k: any, i: any) => <th key={k} style={{ ...S.th, textAlign: i ? 'right' : 'left' }}>{t('ws.f14.pk_' + k)}</th>)}</tr></thead>
        <tbody>{rows.map((r: any) => (
          <tr key={r.id} style={{ borderTop: '1px solid var(--track)' }} data-testid={'f14-pk-' + r.id}>
            <td style={S.td}><b>{r.name}</b> <span style={{ color: 'var(--muted)', fontFamily: mono, fontSize: 10 }}>{r.id}</span></td>
            <td style={{ ...S.td, ...S.num }}>{n1(r.cap)}</td>
            <td style={{ ...S.td, ...S.num, color: r.deficit ? 'var(--bad-ink)' : 'var(--text)' }}>{n1(r.peak)}{r.deficit ? ' > ' + n1(r.cap) : ''}</td>
            <td style={{ ...S.td, ...S.num }}>{n1(r.deficit)}</td>
            <td style={{ ...S.td, ...S.num }}>{r.levPeak == null ? '—' : n1(r.levPeak) + ' / ' + n1(r.cap)}</td>
            <td style={{ ...S.td, ...S.num }}>{r.levDeficit == null ? '—' : n1(r.levDeficit)}</td>
            <td style={{ ...S.td, ...S.num }}>{r.resDays}{r.levResDays != null ? ' → ' + r.levResDays : ''}</td>
          </tr>
        ))}</tbody>
      </table>
      <div style={{ padding: '8px 12px', borderTop: '1px solid var(--line)', fontFamily: mono, fontSize: 11.5 }} data-testid="f14-pk-total">{t('ws.f14.pk_total', { n: over, of: rows.length, max: n1(Math.max(0, ...rows.map((r: any) => r.deficit))), a: mU.totals.resDays, b: mL ? mL.totals.resDays : '—' })}</div>
    </div>
  );
}

function HistTab({ api, t, p, cur, curU, htype, setHtype, hsel, setHsel, bucket, mode, hpd, day0, A, R, rows, group, onFilterOverloads }: any) {
  const ppd: any = Math.max((PPD as any)[bucket], 3), cap: any = cur.span + 1;
  const ufs: any = LD.userFieldKeys(p), uf: any = ufs.find((x: any) => x.key === hsel) || ufs[0];
  // Material histogram (SP-11-13): enabled once F59 holds materials; the numbers are logic/materials.js on the schedule this view shows
  const [msel, setMsel] = React.useState('');
  const mats: any = MT.normalizeMaterials(p.ext && p.ext.F59), hasMat: any = mats.materials.length > 0;
  const types: any = [{ id: 'resource', label: t('ws.f14.h_resource') }, { id: 'cost', label: t('ws.f14.h_cost') }, { id: 'material', label: t('ws.f14.h_material'), disabled: !hasMat }, { id: 'user', label: t('ws.f14.h_user'), disabled: !ufs.length }];
  let body: any = null;
  if (htype === 'resource' && rows.length) {
    body = (
      <F14StackedHist
        project={p}
        rows={rows}
        SMap={curU.S || {}}
        FMap={curU.F || {}}
        span={cur.span}
        bucket={bucket}
        mode={mode}
        hpd={hpd}
        day0={day0}
        ppd={ppd}
        hsel={hsel || '__all__'}
        setHsel={setHsel}
        onSelectActivities={(ids: any) => { if (api && api.select) api.select(ids); }}
        onFilterOverloads={onFilterOverloads}
      />
    );
  } else if (htype === 'cost') {
    const cs: any = LD.costSeries(p, A.rows, curU.S, cur.span, null, curU.pieces), z: any = new Float32Array(cs.length);
    const bk: any = LD.bucketSeries(cs, z, bucket, day0, 'hours', 1);
    const cum: any = []; let s = 0; for (const b of bk) { s += b.v; cum.push(s); }
    const total: any = s, vmax: any = Math.max(1, ...bk.map((b: any) => b.v)), h: any = 150, sc: any = (h - 6) / vmax;
    const pk: any = bk.reduce((m: any, b: any) => (b.v > m.v ? b : m), { v: -1, t0: 0 });
    body = (<div>
      <svg width={cs.length * ppd} height={h} style={{ display: 'block' }} data-testid="f14-cost-svg">
        {bk.map((b: any, i: any) => <rect key={i} x={b.t0 * ppd} y={h - b.v * sc} width={Math.max(1, (b.t1 - b.t0) * ppd - 0.5)} height={b.v * sc} fill="#3E7CB1" opacity={0.7} />)}
        <path d={cum.map((c: any, i: any) => (i ? 'L' : 'M') + (bk[i].t1 * ppd).toFixed(1) + ',' + (h - 3 - (c / Math.max(1, total)) * (h - 8)).toFixed(1)).join(' ')} fill="none" stroke="var(--bad)" strokeWidth={1.6} />
      </svg>
      <div style={{ ...S.sub, marginTop: 6 }} data-testid="f14-cost-caption">{t('ws.f14.cost_caption', { total: n0(total), cur: p.currency || '', peak: n0(pk.v) })}</div>
    </div>);
  } else if (htype === 'material' && hasMat) {
    const iso: any = new Date(day0).toISOString().slice(0, 10), mctx: any = makeCtx(p, { S: curU.S, F: curU.F, makespan: curU.makespan }, iso);
    const mid: any = mats.materials.some((x: any) => x.id === msel) ? msel : '', mat: any = mats.materials.find((x: any) => x.id === mid), n: any = cur.span + 1;
    const ser: any = MT.materialSeries(mats, mctx, mid || null, n), z: any = new Float32Array(n);
    const bk: any = LD.bucketSeries(Float32Array.from(ser.cons), z, bucket, day0, 'hours', 1), sk: any = LD.bucketSeries(Float32Array.from(ser.sup), z, bucket, day0, 'hours', 1);
    const h: any = 150, vmax: any = Math.max(1e-6, ...bk.map((b: any) => b.v), ...sk.map((b: any) => b.v)), sc: any = (h - 6) / vmax;
    const bmin: any = Math.min(0, ...ser.bal), bmax: any = Math.max(1e-6, ...ser.bal), by: any = (v: any) => 4 + (bmax - v) / (bmax - bmin || 1) * (h - 8);
    const path: any = ser.bal.map((v: any, i: any) => (i ? 'L' : 'M') + ((i + 1) * ppd).toFixed(1) + ',' + by(v).toFixed(1)).join(' '), neg: any = ser.bal.some((v: any) => v < -1e-9);
    const tot: any = ser.cons.reduce((s2: any, v: any) => s2 + v, 0), sup: any = ser.sup.reduce((s2: any, v: any) => s2 + v, 0), unit: any = mat ? mat.unit : '';
    body = (<div>
      <svg width={n * ppd} height={h} style={{ display: 'block' }} data-testid="f14-mat-svg">
        {bk.map((b: any, i: any) => <rect key={'c' + i} x={b.t0 * ppd} y={h - b.v * sc} width={Math.max(1, (b.t1 - b.t0) * ppd - 0.5)} height={b.v * sc} fill="#B4793A" opacity={0.7} />)}
        {sk.map((b: any, i: any) => (b.v > 0 ? <rect key={'s' + i} x={b.t0 * ppd} y={h - b.v * sc} width={Math.max(2, (b.t1 - b.t0) * ppd - 0.5)} height={Math.min(3, b.v * sc)} fill="var(--ok)" /> : null))}
        <line x1={0} x2={n * ppd} y1={by(0)} y2={by(0)} stroke="var(--dim)" strokeDasharray="2 3" strokeWidth={0.8} />
        <path d={path} fill="none" stroke={neg ? 'var(--bad)' : 'var(--ink)'} strokeWidth={1.4} />
      </svg>
      <div style={{ ...S.sub, marginTop: 6 }} data-testid="f14-mat-caption">{t('ws.f14.mat_caption', { name: mat ? mat.name : t('ws.f14.mat_all'), use: n1(tot), sup: n1(sup), unit, min: n1(Math.min(...ser.bal)) })}</div>
    </div>);
  } else if (htype === 'user' && uf) {
    const us: any = LD.userFieldSeries(p, uf.key, curU.S, cur.span, curU.pieces), z: any = new Float32Array(us.length), bk: any = LD.bucketSeries(us, z, bucket, day0, 'hours', 1);
    const vmax: any = Math.max(1e-6, ...bk.map((b: any) => b.v)), h: any = 150, sc: any = (h - 6) / vmax, tot: any = bk.reduce((s: any, b: any) => s + b.v, 0);
    body = (<div>
      <svg width={us.length * ppd} height={h} style={{ display: 'block' }} data-testid="f14-uf-svg">{bk.map((b: any, i: any) => <rect key={i} x={b.t0 * ppd} y={h - b.v * sc} width={Math.max(1, (b.t1 - b.t0) * ppd - 0.5)} height={b.v * sc} fill="#7D5BA6" opacity={0.7} />)}</svg>
      <div style={{ ...S.sub, marginTop: 6 }} data-testid="f14-uf-caption">{t('ws.f14.uf_caption', { key: uf.key, total: n1(tot) })}</div>
    </div>);
  } else body = <div style={S.warn}>{t(htype === 'material' ? 'ws.f14.h_material_off' : 'ws.f14.h_user_off')}</div>;
  return (
    <div style={{ ...S.card, padding: 12 }} data-testid="f14-hist">
      <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginBottom: 10, flexWrap: 'wrap' }}>
        <Tabs items={types} value={htype} onChange={(v: any) => { setHtype(v); }} testid="f14-htype" />
        {htype === 'material' && hasMat ? <Sel value={mats.materials.some((x: any) => x.id === msel) ? msel : ''} onChange={setMsel} width={220} testid="f14-msel" options={[{ value: '', label: t('ws.f14.mat_all') }, ...mats.materials.map((x: any) => ({ value: x.id, label: x.code + ' ' + x.name }))]} /> : null}
        {htype === 'user' && ufs.length ? <Sel value={uf ? uf.key : ''} onChange={setHsel} width={200} testid="f14-ufsel" options={ufs.map((x: any) => ({ value: x.key, label: x.key }))} /> : null}
      </div>
      {hasMat && ufs.length ? null : <div style={{ ...S.sub, marginBottom: 6 }}>{t('ws.f14.h_off_note')}</div>}
      {body}
    </div>
  );
}

function PkgTab({ t, p, api, A, bump }: any) {
  const ro: any = RM.rollup(p, A.rows);
  const x14: any = api.ext('F14') || {};
  const pk: any = LD.packageRollup(p, ro.byAct, { mgmt: x14.mgmt || null });
  const cur: any = p.currency || '';
  const setMgmt: any = (name: any) => { api.setExt('F14', { ...x14, mgmt: name || null }, t('ws.f14.mgmt_label')); bump(); };
  return (
    <div style={S.card} data-testid="f14-pkg">
      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
        <thead><tr><th style={{ ...S.th, textAlign: 'left' }}>{t('ws.f14.pkg_package')}</th><th style={{ ...S.th, textAlign: 'right' }}>{cur}</th><th style={{ ...S.th, textAlign: 'right' }}>{t('ws.f14.pkg_share')}</th><th style={S.th} /></tr></thead>
        <tbody>
          {pk.rows.map((r: any) => (
            <React.Fragment key={r.name}>
              <tr style={{ borderTop: '1px solid var(--track)', fontWeight: 700 }} data-testid={'f14-pkg-' + r.name}>
                <td style={S.td}>{r.name}</td><td style={{ ...S.td, ...S.num }}>{fmt2(r.cost)}</td><td style={{ ...S.td, ...S.num }}>{(r.share * 100).toFixed(2)} %</td>
                <td style={S.td}><label style={{ fontWeight: 400, fontSize: 11 }}><input type="radio" name="mgmt" checked={!!pk.mgmt && pk.mgmt.name === r.name} onChange={() => setMgmt(r.name)} data-testid={'f14-mgmt-' + r.name} /> {t('ws.f14.pkg_mgmt')}</label></td>
              </tr>
              {r.children.map((c: any) => <tr key={c.name}><td style={{ ...S.td, paddingLeft: 24, color: 'var(--muted)' }}>{c.name}</td><td style={{ ...S.td, ...S.num, color: 'var(--muted)' }}>{fmt2(c.cost)}</td><td style={{ ...S.td, ...S.num, color: 'var(--muted)' }}>{(c.share * 100).toFixed(2)} %</td><td /></tr>)}
            </React.Fragment>
          ))}
        </tbody>
      </table>
      <div style={{ padding: '8px 12px', borderTop: '1px solid var(--line)', display: 'flex', gap: 18, fontFamily: mono, fontSize: 11.5 }}>
        <span data-testid="f14-pkg-total">{t('ws.f14.pkg_total')} {cur}{fmt2(pk.total)}</span>
        {pk.mgmt ? <span data-testid="f14-pkg-mgmt">{t('ws.f14.pkg_mgmt_share', { name: pk.mgmt.name, pct: (pk.mgmt.share * 100).toFixed(2) })}</span> : <span style={{ color: 'var(--muted)' }}>{t('ws.f14.pkg_no_mgmt')}</span>}
      </div>
    </div>
  );
}
const fmt2: any = (x: any) => (Math.round(x * 100) / 100).toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function ReportTab({ t, p, api, mU, mL, view, setView, df, A, bump }: any) {
  const m: any = view === 'leveled' && mL ? mL : mU, vname: any = view === 'leveled' && mL ? 'leveled' : 'unleveled';
  const stamp: any = api.app && api.app.calcStamp ? api.app.calcStamp() : '';
  const md: any = LD.overloadReportMd(m, { project: p.name || '', view: vname, stamp, fmtDay: df });
  const download: any = () => { if (api.app.downloadText) api.app.downloadText((p.name || 'project').replace(/[^\w.-]+/g, '_') + '-overloads-' + vname + '.md', md, 'text/markdown'); };
  const toPack: any = () => { const x14 = api.ext('F14') || {}; api.setExt('F14', { ...x14, report: { view: vname, md, at: Date.now() } }, t('ws.f14.pack_label')); api.toast(t('ws.f14.pack_done')); bump(); };
  const inPack: any = (api.ext('F14') || {}).report;
  return (
    <div style={{ ...S.card, padding: 12 }} data-testid="f14-report">
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 8, flexWrap: 'wrap' }}>
        <Seg label={t('ws.f14.show')} value={vname} onChange={setView} testid="f14-rview" items={[{ id: 'unleveled', label: t('ws.f14.view_unleveled') }, { id: 'leveled', label: t('ws.f14.view_leveled'), disabled: !mL }]} />
        <Btn kind="primary" onClick={download} testid="f14-md">{t('ws.f14.md')}</Btn>
        <Btn onClick={toPack} testid="f14-pack">{t('ws.f14.pack')}</Btn>
        {inPack ? <Pill tone="ok" testid="f14-inpack">{t('ws.f14.in_pack', { view: inPack.view })}</Pill> : null}
      </div>
      <pre style={{ background: 'var(--panel)', border: '1px solid var(--line)', borderRadius: 6, padding: 10, fontFamily: mono, fontSize: 11, whiteSpace: 'pre-wrap', maxHeight: 320, overflow: 'auto', margin: 0 }} data-testid="f14-md-text">{md}</pre>
    </div>
  );
}

// Resource peak workloads options (Spider help): which resources skip the peak calculation. "Calculate for all" off lets the user move resources
// between the two lists (F17 flag peak = false); the choice is kept with the project and reaches the windows, the strip and the Gantt indicator.
function PeakOptions({ api, p, t, bump, onClose, onCalc }: any) {
  const R: any = RM.readResources(p), skip: any = new Set(OB.peakExcluded(p));
  const [all, setAll] = React.useState(skip.size === 0);
  const [qa, setQa] = React.useState(''), [qb, setQb] = React.useState('');
  const [pick, setPick] = React.useState<any>({ a: [], b: [] });
  const show: any = !!(api.ext('F14') || {}).peakOptShow;
  const save: any = (ids: any) => { const after = OB.setPeakExclusion(api.project(), ids); saveProject(api, api.project(), after, t('ws.wc.ov_peakopt_title')); bump(); };
  const match: any = (r: any, q: any) => !q || (r.id + ' ' + r.name).toLowerCase().includes(q.toLowerCase());
  const left: any = R.filter((r: any) => skip.has(r.id) && match(r, qa)), right: any = R.filter((r: any) => !skip.has(r.id) && match(r, qb));
  const toggle: any = (side: any, id: any) => setPick((s: any) => ({ ...s, [side]: s[side].includes(id) ? s[side].filter((x: any) => x !== id) : [...s[side], id] }));
  const list: any = (rows: any, side: any, tid: any) => (
    <div style={{ flex: 1, border: '1px solid var(--line-2)', borderRadius: 8, maxHeight: 190, overflow: 'auto' }} data-testid={tid}>
      {rows.map((r: any) => <label key={r.id} style={{ display: 'flex', gap: 6, padding: '3px 8px', fontSize: 12, opacity: all ? 0.5 : 1 }}><input type="checkbox" disabled={all} checked={(pick as any)[side].includes(r.id)} onChange={() => toggle(side, r.id)} data-testid={tid + '-' + r.id} /><b style={{ fontFamily: mono }}>{r.id}</b> {r.name}</label>)}
    </div>);
  return (
    <div role="dialog" aria-label={t('ws.wc.ov_peakopt_title')} data-testid="f14-peakopt-dialog" style={{ ...S.card, margin: '8px 14px', padding: 12 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}><b>{t('ws.wc.ov_peakopt_title')}</b><span style={{ flex: 1 }} /><Btn onClick={onClose} testid="f14-peakopt-close">{t('ws.wc.ov_close')}</Btn></div>
      <label style={{ display: 'flex', gap: 6, fontSize: 12.5 }}><input type="checkbox" checked={all} data-testid="f14-peakopt-all" onChange={(e: any) => { setAll(e.target.checked); if (e.target.checked) { save([]); setPick({ a: [], b: [] }); } }} />{t('ws.wc.ov_peakopt_all')}</label>
      <div style={{ display: 'flex', gap: 8, marginTop: 8, alignItems: 'stretch' }}>
        <div style={{ flex: 1 }}><div style={S.lbl}>{t('ws.wc.ov_peakopt_skip')}</div><input aria-label={t('ws.wc.ov_peakopt_find')} placeholder={t('ws.wc.ov_peakopt_find')} value={qa} onChange={(e: any) => setQa(e.target.value)} style={{ width: '100%', marginBottom: 4 }} />{list(left, 'a', 'f14-peakopt-skip')}</div>
        <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 6 }}>
          <Btn disabled={all || !pick.b.length} onClick={() => { save([...skip, ...pick.b]); setPick({ a: [], b: [] }); }} testid="f14-peakopt-move-in" title={t('ws.wc.ov_peakopt_skip')}>{'<<'}</Btn>
          <Btn disabled={all || !pick.a.length} onClick={() => { save([...skip].filter((x: any) => !pick.a.includes((x as any)))); setPick({ a: [], b: [] }); }} testid="f14-peakopt-move-out" title={t('ws.wc.ov_peakopt_calc')}>{'>>'}</Btn>
        </div>
        <div style={{ flex: 1 }}><div style={S.lbl}>{t('ws.wc.ov_peakopt_calc')}</div><input aria-label={t('ws.wc.ov_peakopt_find')} placeholder={t('ws.wc.ov_peakopt_find')} value={qb} onChange={(e: any) => setQb(e.target.value)} style={{ width: '100%', marginBottom: 4 }} />{list(right, 'b', 'f14-peakopt-calc')}</div>
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 8 }}>
        <label style={{ display: 'flex', gap: 6, fontSize: 12 }}><input type="checkbox" checked={show} data-testid="f14-peakopt-show" onChange={(e: any) => { api.setExt('F14', { ...(api.ext('F14') || {}), peakOptShow: e.target.checked }, t('ws.wc.ov_peakopt_title')); bump(); }} />{t('ws.wc.ov_peakopt_show')}</label>
        <span style={{ flex: 1 }} /><Btn kind="primary" onClick={onCalc} testid="f14-peakopt-calc">{t('ws.f14.calc')}</Btn>
      </div>
    </div>
  );
}
