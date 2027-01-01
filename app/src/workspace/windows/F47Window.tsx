import { getPanels as schedulePanels } from '../logic/panels.js';
import PrintStudioMod from '../../views/simple/PrintStudio.jsx';
const PrintStudio: any = PrintStudioMod;
// F47 Report templates, period grids, print preview and page setup. The designer (object, fields, grouping, totals, period grid, measure), the 2D field x period
// pivot, schedule statistics and the resource overload report, the print preview (paper, margins, fit to N pages, header / footer tokens, repeated header row and
// time scale, legend on the last page) on the geometry of the SVG export, and the templates stored with the project (project.ext.F47, per project or per recipient).
// The numbers come from logic/reportGrid.js, reportStats.js, printSetup.js, printModel.js and reportTemplates.js; variance and EVA templates run on the Run tab (logic/reportVariance.js), SP-trend templates open F62;
// the Monte Carlo command family is not built here. The print preview applies a saved Gantt layout (scale, columns) and a saved F24 filter (rows): logic/printView.js.
import React from 'react';
import * as RG from '../logic/reportGrid.ts';
import * as SPO from '../logic/wsSpiderOptions.ts';
import { spiderOpt } from '../../util/userPrefs.ts';
import * as RS from '../logic/reportStats.ts';
import * as PS from '../logic/printSetup.ts';
import * as PM from '../logic/printModel.ts';
import { printView } from '../logic/printView.ts';
import { layouts as layoutsOf } from '../components/layoutActions.ts';
import { savedOf } from '../logic/filterBuilder.ts';
import * as RT from '../logic/reportTemplates.ts';
import * as RV from '../logic/reportVariance.ts';
import { resolveSpan, MODES } from '../logic/reportSpan.ts';
import { runHealth } from '../../agent/dcma.js';
import { writeXlsx, download, rowsCsv } from '../../analysis/forensics/xlsx.ts';
import { addStrings } from '../../i18n/index.js';
import p6Wave3a from '../../i18n/ws/p6Wave3a.json' with { type: 'json' };
addStrings(p6Wave3a);
import { useAppRev, Chip, Btn, Sec, Kpi, Tabs, Radio, Check, today, winTip, onCtx, tipProps } from './c10kit.tsx';
import F47Audience from './F47Audience.tsx';
import F47Params from './F47Params.tsx';
import * as RP from '../logic/reportParams.ts';
import { readResources } from '../logic/resModel.js';
import { baselineOf } from '../logic/versions.ts';
import { PrintMore, PrintTemplatesTable } from './F47PrintMore.tsx';
import F47Transfer, { StatsTable } from './F47Transfer.tsx';
import { statsOf, spiderOf } from '../logic/resultsStats.js';
import { printHtml } from './c08kit.tsx';
import * as RF from '../logic/reportFormats.ts';
import { exportSCurveXlsx, exportEarnedHoursXlsx } from '../../io/scurveXlsx.ts';
import { parseRptText } from '../../io/rptImport.ts';
import { STARTER_REPORTS, runStarterReport, runBatchReports } from '../../analysis/reports/p6StarterReports.ts';
import type { WinWindowProps } from './winApi.ts';

const DAY: any = 86400000, XLSX: any = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const tp: any = (k: any) => tipProps('ws.f47.tip_' + k, 'F47');
const n0: any = (v: any) => Math.round(v).toLocaleString('en-US');
const TABS: any = ['report', 'pivot', 'avail', 'aggregate', 'stats', 'print', 'templates', 'vrun', 'commands', 'audience'];
const ZOOMS: any = [50, 75, 100];
const Sel: any = ({ value, onChange, options, tipKey, testid, disabled }: any) => (
  <select className="c10-input" value={value} onChange={(e: any) => onChange(e.target.value)} disabled={disabled} data-testid={testid} {...tp(tipKey)}>
    {options.map((o: any) => <option key={o.v} value={o.v}>{o.label}</option>)}
  </select>
);
const Field: any = ({ label, children }: any) => <label className="c4-muted" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>{label} {children}</label>;

export default function F47Window({ api, props }: WinWindowProps) {
  const t: any = api.t;
  useAppRev(api);
  const proj: any = api.project(), cpm: any = api.cpm();
  const ready: any = !!(proj && cpm && cpm.S);
  const can: any = api.role() !== 'viewer';
  const day0: any = Math.round((api.app && api.app.startUTC ? api.app.startUTC() : Date.UTC(2024, 6, 15)) / DAY);
  const range: any = { start: RG.isoOfDay(day0), end: RG.isoOfDay(day0 + Math.ceil((cpm && cpm.makespan) || 0)) };
  const projName: any = (proj && proj.name) || 'Project';
  const active: any = api.app && api.app.projActive ? api.app.projActive() : null;
  const others: any = active ? (active.project.cutoffs || []).filter((c: any) => c.id !== active.cutoff.id).sort((a: any, b: any) => String(b.cutoff_date).localeCompare(String(a.cutoff_date))) : [];

  const [tab, setTab] = React.useState(props && TABS.includes(props.tab) ? props.tab : 'report');
  React.useEffect(() => { if (props && TABS.includes(props.tab)) setTab(props.tab); }, [props]); // Ctrl+P on an open window brings its print tab up
  const [store, setStore] = React.useState(() => RT.normalizeStore(api.ext('F47')));
  const [tplMsg, setTplMsg] = React.useState<any>(null);
  const [vh, setVh] = React.useState<any>({ name: '', code: '', ver: '' }); // help: Variance report properties, Report name / Report code / Report version
  const [def, setDef] = React.useState(() => RT.normalizeDef(RT.STARTERS[0].def));
  const [pv, setPv] = React.useState({ rowBy: 'res', level: 1, unit: 'month' });
  const [uunit, setUunit] = React.useState('week'); // the period of the availability and Aggregate tabs
  const [setup, setSetup] = React.useState<any>(() => PS.normalizeSetup({ ...RT.STARTERS.find((x: any) => x.id === 'starter:print:gantt_a3').setup, ...(props && props.setup) }));
  const [pageIdx, setPageIdx] = React.useState(0), [logoErr, setLogoErr] = React.useState('');
  React.useEffect(() => { if (props && props.setup) { setSetup((s: any) => PS.normalizeSetup({ ...s, ...props.setup })); setPageIdx(0); } }, [props]); // WF-T18: the chat's "print the Gantt A3 landscape" sets paper, orientation, fit and filter
  const [zoom, setZoom] = React.useState(50);
  const [ovExpand, setOvExpand] = React.useState(true); // help: Resources - Overloads, Overloads expand to assignments (ASSUMED on: the list shows the activities as before)
  const [ranOnce, setRanOnce] = React.useState(false); // Define version number and report period: confirmed for this template
  const [tname, setTname] = React.useState('');
  const [scope, setScope] = React.useState('project');
  const [recipient, setRecipient] = React.useState('');
  const [msg, setMsg] = React.useState<any>(null); // { kind: 'good' | 'bad', text }
  const [transfer, setTransfer] = React.useState(!!(props && props.transfer)); // I-01: the Transfer to results statistics dialog
  React.useEffect(() => { if (props && props.transfer) { setTab('stats'); setTransfer(true); } }, [props]);
  const [sent, setSent] = React.useState<any>(null);
  const [res, setRes] = React.useState({ kind: 'report', recipient: '' });
  const [runTpl, setRunTpl] = React.useState('starter:variance:finish_by_phase'), [revId, setRevId] = React.useState(''), [rev, setRev] = React.useState<any>(null), [revErr, setRevErr] = React.useState('');
  const [starterId, setStarterId] = React.useState((STARTER_REPORTS as any)[0].id);
  const [batchSel, setBatchSel] = React.useState(() => STARTER_REPORTS.slice(0, 4).map((r: any) => r.id));
  const [batchRes, setBatchRes] = React.useState<any>(null);
  const [rptText, setRptText] = React.useState('');
  const [rptOut, setRptOut] = React.useState<any>(null);

  const wk: any = SPO.weekStart({ weekSun: spiderOpt('weekSun', false) }); // Workspace options: week from Sunday
  const persist: any = (next: any, label: any) => { setStore(next); api.setExt('F47', next, label); };
  const dataIso: any = RG.isoOfDay(day0 + ((proj && proj.dataDate) | 0)), spanned: any = ['toDataDate', 'shift', 'fromDataDate'].includes(def.span.mode); // help: For a given period
  const d: any = { ...def, start: def.start || range.start, end: def.end || range.end, ...(spanned ? resolveSpan(def.span, { projStart: range.start, projEnd: range.end, dataDate: dataIso }) : {}) };
  const asked: any = def.askSpan && !ranOnce; // help: Define version number and report period: the report waits for the planner to confirm both
  // help: Version of a parameter (Current / Baseline / Compared); Current is the plan on screen, Baseline the version designated in the project properties, Compared the one picked on the Variance tab
  const wants: any = (v: any) => d.version === v || (d.params || []).some((p: any) => p.kind !== 'formula' && p.version === v);
  const needBase: any = wants('baseline'), needCmp: any = wants('compared');
  const baseCid: any = active ? RP.baselineCid(active.project.cutoffs, baselineOf(proj)) : null;
  const [bl, setBl] = React.useState<any>(null);
  React.useEffect(() => {
    let live: any = true; setBl(null);
    if (!needBase || baseCid == null || !api.app.projApi) return undefined;
    api.app.projApi.loadVersion(+baseCid).then((v: any) => { if (live) setBl(v.project); }).catch(() => { if (live) setBl(null); });
    return () => { live = false; };
  }, [baseCid, needBase]); // eslint-disable-line react-hooks/exhaustive-deps
  const solved: any = (p: any) => { if (!p) return null; try { const c = api.engine().solveCPM(p); return c && c.ok ? c : null; } catch { return null; } };
  const revCpm: any = React.useMemo(() => (needCmp ? solved(rev) : null), [rev, needCmp]); // eslint-disable-line react-hooks/exhaustive-deps
  const blCpm: any = React.useMemo(() => (needBase ? solved(bl) : null), [bl, needBase]); // eslint-disable-line react-hooks/exhaustive-deps
  const planOf: any = (v: any) => (v === 'compared' ? { p: rev, c: revCpm } : v === 'baseline' ? { p: bl, c: blCpm } : { p: proj, c: cpm });
  const useRev: any = d.version !== 'current' && planOf(d.version).p && planOf(d.version).c ? planOf(d.version).p : null; // the report falls back to the plan on screen until the version is loaded
  const verCpm: any = useRev ? planOf(d.version).c : null;

  // ---- the report (designer) and the 2D pivot
  const items: any = React.useMemo(() => (ready ? (useRev && verCpm ? RG.costItems(useRev, verCpm, day0, { measure: d.measure }) : RG.costItems(proj, cpm, day0, { measure: d.measure })) : []), [proj, cpm, day0, d.measure, ready, useRev, verCpm]); // eslint-disable-line react-hooks/exhaustive-deps
  const customKey: any = d.custom.join(',');
  const grid: any = React.useMemo(() => RG.periodGrid(({ start: d.start, end: d.end, unit: d.unit, custom: d.custom, weekStart: wk } as any)), [d.start, d.end, d.unit, customKey, wk]); // eslint-disable-line react-hooks/exhaustive-deps
  const placed: any = React.useMemo(() => (grid.ok ? RG.place(items, grid.periods) : []), [items, grid]);
  const resOf: any = React.useMemo(() => (proj ? readResources(proj).map((r: any) => ({ id: r.id, name: r.name, type: r.type })) : []), [proj]);
  const paramRun: any = React.useMemo(() => {
    if (!ready || !grid.ok || !(d.params || []).length) return null;
    const itemsFor: any = (v: any, measure: any) => { const s = planOf(v); return s.p && s.c ? RG.costItems(s.p, s.c, day0, { measure }) : []; };
    return RP.runParams(d, d.params, itemsFor, grid.periods);
  }, [ready, grid, d.params, d.cumulative, d.summarize, proj, cpm, rev, revCpm, bl, blCpm, day0]); // eslint-disable-line react-hooks/exhaustive-deps
  const rep: any = grid.ok && !asked ? RG.report(d, placed, grid.periods) : null;
  const pgrid: any = React.useMemo(() => RG.periodGrid(({ start: d.start, end: d.end, unit: pv.unit, custom: d.custom, weekStart: wk } as any)), [d.start, d.end, pv.unit, customKey, wk]); // eslint-disable-line react-hooks/exhaustive-deps
  const pivot: any = pgrid.ok && tab === 'pivot' ? RG.pivot2d(RG.place(items, pgrid.periods), pgrid.periods, { rowBy: pv.rowBy, level: Number(pv.level) || 0 }) : null;

  // ---- resource availability and Aggregate: units available / booked / free per resource (centre) and period
  const ugrid: any = React.useMemo(() => RG.periodGrid(({ start: d.start, end: d.end, unit: uunit, custom: d.custom, weekStart: wk } as any)), [d.start, d.end, uunit, customKey, wk]); // eslint-disable-line react-hooks/exhaustive-deps
  const units: any = ugrid.ok && ready && (tab === 'avail' || tab === 'aggregate') ? (tab === 'avail' ? RS.availabilityReport : RS.aggregateReport)(proj, cpm, day0, ugrid.periods) : null;

  // ---- statistics and overload
  const stats: any = React.useMemo(() => {
    if (!ready || tab !== 'stats') return null;
    let findings: any = null; try { findings = runHealth(proj, cpm); } catch { findings = null; }
    return { s: RS.scheduleStats(proj, cpm, findings), o: RS.overloadReport(proj, cpm, day0) };
  }, [ready, tab, proj, cpm, day0]);

  // ---- variance and EVA runs: the other revision (a saved version of this project) is loaded when picked; the first one is the latest before today's
  const othersKey: any = others.map((c: any) => c.id).join(',');
  React.useEffect(() => { if (!revId && others.length) setRevId(String(others[0].id)); }, [othersKey]); // eslint-disable-line react-hooks/exhaustive-deps
  React.useEffect(() => {
    let live: any = true; setRev(null); setRevErr('');
    if (!revId || !api.app.projApi) return undefined;
    api.app.projApi.loadVersion(+revId).then((v: any) => { if (live) setRev(v.project); }).catch((e: any) => { if (live) setRevErr(String((e && e.message) || e)); });
    return () => { live = false; };
  }, [revId]); // eslint-disable-line react-hooks/exhaustive-deps
  const vtpl: any = RT.STARTERS.find((x: any) => x.id === runTpl) || RT.listTemplates(store, 'variance').concat(RT.listTemplates(store, 'eva')).find((x: any) => x.id === runTpl) || RT.STARTERS.find((x: any) => x.kind === 'variance');
  const vrun: any = React.useMemo(() => (ready && tab === 'vrun' && vtpl ? RV.runTemplate(vtpl, { project: proj, prev: vtpl.kind === 'variance' ? rev : null, baseline: vtpl.kind === 'eva' ? rev : null, startDate: RG.isoOfDay(day0) }) : null), [ready, tab, vtpl, proj, rev, day0]);

  // ---- print preview
  const norm: any = PS.normalizeSetup(setup);
  const layoutList: any = tab === 'print' ? layoutsOf(api) : [], savedFilters: any = savedOf(proj);
  const view: any = React.useMemo(() => (ready ? printView(proj, cpm, { layout: norm.layout, filter: norm.filter }, ({ layouts: layoutList, day0, E: api.engine() } as any)) : null), [ready, proj, cpm, day0, norm.layout, norm.filter, layoutList.length]); // eslint-disable-line react-hooks/exhaustive-deps
  const theme: any=api.app?.state?.gantt?.ganttTheme||schedulePanels().get('header').ganttTheme;
  const skin: any=api.app?.state?.gantt?.p6Skin||schedulePanels().get('header').p6Skin;
  const { print, visibleOnly } = PS.moreOf(norm).diagrams;
  const printDiagrams = ready && tab === 'print' && print;
  const app = api.app;
  const diagrams = React.useMemo(() => {
    if (!printDiagrams || !app?.renderVals) return [];
    const gantt = app.renderVals(visibleOnly ? 'visible' : 'all');
    const scaleX = view.ppd / gantt.gtPpd;
    return gantt.gtPanels?.map((pane: any) => {
      const graphs = pane.opts?.showGraphs !== false;
      return {
        title: pane.title, h: pane.h, note: pane.note, scaleX,
        bars: graphs ? pane.bars : [], band: graphs ? pane.band : null,
        paths: graphs ? pane.paths.filter((path: any) => path.d && !path.bar).map((path: any) => ({
          d: path.d, color: path.color, width: pane.opts?.lineWidth, dash: path.dash,
        })) : [],
      };
    }) || [];
  }, [app, app?.state?.gantt, app?.state?.gtViewW, proj, cpm, visibleOnly, view?.ppd, printDiagrams]);
  const model: any = React.useMemo(() => (ready ? PM.ganttModel(proj, cpm, ({ theme, skin, day0, title: projName, ppd: view.ppd, extra: view.extra, ids: view.ids, right: view.right, panels: diagrams } as any)) : null), [ready, proj, cpm, day0, projName, view, theme, skin, diagrams]);
  const pl: any = model ? PM.plan(model, norm) : null;
  const pi: any = pl ? Math.min(pageIdx, pl.count - 1) : 0;
  const ctx: any = { project: projName, date: today(), datadate: RG.isoOfDay(day0) };

  const L: any = { fields: Object.fromEntries((RG.FIELDS as any)[d.object].map((f: any) => [f, t('ws.f47.fld_' + f)])), total: t('ws.f47.total'), grand: t('ws.f47.grand'), budget: t('ws.f47.budget'), pct: t('ws.f47.pct'), groupTotal: (n: any) => t('ws.f47.group_total', { n }) };
  const save: any = (name: any) => String(name || 'report').replace(/[^\w.-]+/g, '_');
  const xlsx: any = (rows: any, name: any, sheet: any) => download(save(name) + '.xlsx', writeXlsx([{ name: sheet, rows }]), XLSX);
  const csv: any = (rows: any, name: any) => api.app.downloadText && api.app.downloadText(save(name) + '.csv', rowsCsv(rows), 'text/csv');

  const errText: any = (e: any) => t('ws.f47.err_' + e);
  const saveTpl: any = (kind: any, makeCurrent: any) => {
    if (!can) return;
    const r: any = RT.saveTemplate(store, { kind, name: tname, def: kind === 'print' ? undefined : d, setup: kind === 'print' ? norm : undefined, scope, recipient }, { by: api.role() });
    if (r.error) { setMsg({ kind: 'bad', text: errText(r.error) }); return; }
    let next: any = r.store;
    if (makeCurrent) next = RT.setCurrent(next, { kind, templateId: r.template.id, at: today() });
    persist(next, 'Template: ' + r.template.name);
    setMsg({ kind: 'good', text: t(makeCurrent ? 'ws.f47.saved_cur' : 'ws.f47.saved', { name: r.template.name }) });
  };
  const useTpl: any = (x: any) => {
    if (x.kind === 'print') { setSetup(PS.normalizeSetup(x.setup)); setPageIdx(0); setTab('print'); } else if (x.kind === 'sptrend') api.open(x.target.id, x.target.props); else if (x.kind === 'report') { setRanOnce(false); setDef(RT.normalizeDef(x.def)); setTab(x.target && TABS.includes(x.target.tab) ? x.target.tab : 'report'); } else { setRunTpl(x.id); setTab('vrun'); }
  };
  const allTpl: any = RT.KINDS.flatMap((k: any) => RT.listTemplates(store, k));
  const current: any = store.current ? allTpl.find((x: any) => x.id === store.current.templateId) : null;
  const avail: any = (x: any) => RT.availability(x, { hasRevision: others.length > 0, hasEarnedValue: RV.evaPossible(proj) });
  const runnable: any = () => true;
  const doPrint: any = () => {
    if (!pl) return;
    const f: any = document.createElement('iframe');
    f.setAttribute('aria-hidden', 'true'); f.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0';
    document.body.appendChild(f);
    const doc: any = f.contentWindow.document; doc.open(); doc.write(PM.printHtml(model, pl, norm, ctx)); doc.close();
    setSent(pl.count);
    setTimeout(() => { try { f.contentWindow.focus(); f.contentWindow.print(); } catch { /* no print dialog here */ } setTimeout(() => f.remove(), 3000); }, 200);
  };
  const svgOne: any = (p: any) => api.app.downloadText && api.app.downloadText('gantt-page-' + p.n + '-of-' + pl.count + '.svg', PM.renderPage(model, pl, p), 'image/svg+xml');

  const unitOpts: any = RG.UNITS.map((v: any) => ({ v, label: t('ws.f47.un_' + v) }));
  const periodsText: any = grid.ok ? t('ws.f47.n_periods', { n: grid.periods.length, unit: t('ws.f47.adj_' + d.unit) }) : errText(grid.error);
  const setD: any = (patch: any) => setDef((s: any) => { const n = { ...s, ...patch }; return n.showTotal || n.showIntermediate ? n : { ...n, showTotal: true }; }); // Total and Intermediate cannot both be off
  const setField: any = (f: any, on: any) => setD({ fields: on ? (RG.FIELDS as any)[d.object].filter((x: any) => x === f || d.fields.includes(x)) : d.fields.filter((x: any) => x !== f) });
  const outside: any = placed.reduce((a: any, it: any) => a + (it.outside || 0), 0);
  const customBox: any = (unit: any) => (unit === 'custom' ? <Field label={t('ws.f47.lbl_custom')}><input className="c10-input" style={{ width: 220 }} defaultValue={d.custom.join(', ')} onBlur={(e: any) => setD({ custom: e.target.value.split(/[\s,;]+/).filter(Boolean) })} data-testid="f47-custom" {...tp('custom')} /></Field> : null);
  // the print path: the rows go through the shared report writer (reportFormats.js) to the browser print dialog, the same page F46 and F62 print from
  const printRows: any = (title: any, rows: any) => { const b = RF.build(RF.reportFromRows(title, rows, { subtitle: projName }), 'pdf', save(title)); if (b.html) printHtml(b.html); };

  const saveBox: any = (kind: any) => ( // a function, not a component: an input inside must keep its focus across renders
    <Sec title={t('ws.f47.sec_save')} right={<span className="c4-muted">{t('ws.f47.stored')}</span>} testid="f47-save-box">
      <div className="c10-filters">
        <Field label={t('ws.f47.lbl_name')}><input className="c10-input" value={tname} onChange={(e: any) => setTname(e.target.value)} disabled={!can} data-testid="f47-name" {...tp('name')} /></Field>
        <Sel value={scope} onChange={setScope} tipKey="scope" testid="f47-scope" disabled={!can} options={[{ v: 'project', label: t('ws.f47.sc_project') }, { v: 'recipient', label: t('ws.f47.sc_recipient') }]} />
        {scope === 'recipient' ? <Field label={t('ws.f47.lbl_recipient')}><input className="c10-input" value={recipient} onChange={(e: any) => setRecipient(e.target.value)} disabled={!can} data-testid="f47-recipient" {...tp('recipient')} /></Field> : null}
        <Btn kind="primary" onClick={() => saveTpl(kind, false)} disabled={!can} tip="ws.f47.tip_save" testid="f47-save">{t('ws.f47.btn_save')}</Btn>
        <Btn onClick={() => saveTpl(kind, true)} disabled={!can} tip="ws.f47.tip_save_cur" testid="f47-save-cur">{t('ws.f47.btn_save_cur')}</Btn>
      </div>
      {!can ? <div className="c4-muted" style={{ marginTop: 6 }} data-testid="f47-ro">{t('ws.f47.read_only')}</div> : null}
      {msg ? <div style={{ marginTop: 6 }}><Chip kind={msg.kind} testid="f47-msg">{msg.text}</Chip></div> : null}
    </Sec>
  );

  const Report: any = () => (
    <>
      <Sec title={t('ws.f47.sec_builder')} right={<span className="c4-muted">{t('ws.f47.builder_sub')}</span>} testid="f47-builder">
        <div className="c10-filters">
          <Sel value={d.object} onChange={(v: any) => setD({ object: v, fields: (RG.FIELDS as any)[v].slice(0, 4) })} tipKey="object" testid="f47-object" options={RG.OBJECTS.map((v: any) => ({ v, label: t('ws.f47.obj_' + v) }))} />
          <Sel value={d.measure} onChange={(v: any) => setD({ measure: v })} tipKey="measure" testid="f47-measure" options={RG.MEASURES.map((v: any) => ({ v, label: t('ws.f47.ms_' + v) }))} />
          <Sel value={d.unit} onChange={(v: any) => setD({ unit: v })} tipKey="unit" testid="f47-unit" options={unitOpts} />
          <Field label={t('ws.f47.lbl_from')}><input type="date" className="c10-input" value={d.start} onChange={(e: any) => e.target.value && setD({ start: e.target.value })} data-testid="f47-start" {...tp('start')} /></Field>
          <Field label={t('ws.f47.lbl_to')}><input type="date" className="c10-input" value={d.end} onChange={(e: any) => e.target.value && setD({ end: e.target.value })} data-testid="f47-end" {...tp('end')} /></Field>
          {customBox(d.unit)}
          <Chip kind={grid.ok ? 'good' : 'bad'} testid="f47-periods">{periodsText}</Chip>
        </div>
        <div className="c10-filters" style={{ marginTop: 8 }}>
          <Sel value={d.groupBy} onChange={(v: any) => setD({ groupBy: v })} tipKey="group" testid="f47-group" options={[{ v: 'wbs', label: t('ws.f47.grp_wbs') }, { v: 'none', label: t('ws.f47.grp_none') }]} />
          <Field label={t('ws.f47.lbl_level')}><input type="number" min="0" max="9" className="c10-input" style={{ width: 56 }} value={d.level} onChange={(e: any) => setD({ level: Math.max(0, Math.min(9, Number(e.target.value) || 0)) })} data-testid="f47-level" {...tp('level')} /></Field>
          <span {...tp('ck_totals')}><Check checked={d.groupTotals} onChange={(v: any) => setD({ groupTotals: v })} label={t('ws.f47.ck_totals')} testid="f47-ck-totals" /></span>
          <span {...tp('ck_grand')}><Check checked={d.grandTotal} onChange={(v: any) => setD({ grandTotal: v })} label={t('ws.f47.ck_grand')} testid="f47-ck-grand" /></span>
          <span {...tp('ck_pct')}><Check checked={d.pctGrand} onChange={(v: any) => setD({ pctGrand: v })} label={t('ws.f47.ck_pct')} testid="f47-ck-pct" /></span>
          <span {...tp('ck_cumulative')}><Check checked={d.cumulative} onChange={(v: any) => setD({ cumulative: v })} label={t('ws.f47.ck_cumulative')} testid="f47-ck-cumulative" /></span>
          <span {...tp('ck_budget')}><Check checked={d.budget} onChange={(v: any) => setD({ budget: v })} label={t('ws.f47.ck_budget')} testid="f47-ck-budget" /></span>
        </div>
        <div className="c10-filters" style={{ marginTop: 8 }} data-testid="f47-span-box">
          <Sel value={d.span.mode} onChange={(v: any) => setD({ span: { ...d.span, mode: v } })} testid="f47-span-mode" options={MODES.map((v: any) => ({ v, label: t('ws.e4.span_' + v) }))} />
          {d.span.mode === 'shift' ? (
            <>
              <Sel value={d.span.unit} onChange={(v: any) => setD({ span: { ...d.span, unit: v } })} testid="f47-span-unit" options={['day', 'week', 'month', 'quarter', 'year'].map((v: any) => ({ v, label: t('ws.f47.un_' + v) }))} />
              <Field label={t('ws.e4.span_shift_a')}><input type="number" className="c10-input" style={{ width: 70 }} value={d.span.shiftStart} onChange={(e: any) => setD({ span: { ...d.span, shiftStart: e.target.value } })} data-testid="f47-span-a" /></Field>
              <Field label={t('ws.e4.span_shift_b')}><input type="number" className="c10-input" style={{ width: 70 }} value={d.span.shiftEnd} onChange={(e: any) => setD({ span: { ...d.span, shiftEnd: e.target.value } })} data-testid="f47-span-b" /></Field>
            </>
          ) : null}
          <Chip kind="good" testid="f47-span-chip">{d.start + ' - ' + d.end}</Chip>
          <Sel value={d.version} onChange={(v: any) => setD({ version: v })} testid="f47-version" options={[{ v: 'current', label: t('ws.e4.ver_current') }, { v: 'baseline', label: t('ws.e4.ver_baseline') }, { v: 'compared', label: t('ws.e4.ver_compared') }]} />
          {d.version !== 'current' ? <Chip kind={useRev && verCpm ? 'good' : 'warn'} testid="f47-version-chip">{useRev && verCpm ? t(d.version === 'baseline' ? 'ws.e4.ver_baseline_loaded' : 'ws.e4.ver_loaded') : t(d.version === 'baseline' ? 'ws.e4.pm_no_baseline' : 'ws.e4.ver_none')}</Chip> : null}
          <Sel value={d.resType} onChange={(v: any) => setD({ resType: v })} testid="f47-restype" options={['', 'labour', 'nonlabour', 'material'].map((v: any) => ({ v, label: t(v ? 'ws.e4.rt_' + v : 'ws.e4.rt_all') }))} />
        </div>
        <div className="c10-filters" style={{ marginTop: 8 }} data-testid="f47-shape-box">
          <Check checked={d.deleteBlankRows} onChange={(v: any) => setD({ deleteBlankRows: v })} label={t('ws.e4.ck_blank_rows')} testid="f47-ck-blank-rows" />
          <Check checked={d.deleteBlankCols} onChange={(v: any) => setD({ deleteBlankCols: v })} label={t('ws.e4.ck_blank_cols')} testid="f47-ck-blank-cols" />
          <Check checked={d.showTotal} onChange={(v: any) => setD({ showTotal: v })} label={t('ws.e4.ck_total')} testid="f47-ck-total" />
          <Check checked={d.showIntermediate} onChange={(v: any) => setD({ showIntermediate: v })} label={t('ws.e4.ck_mid')} testid="f47-ck-mid" />
          <Check checked={d.totalOnly} onChange={(v: any) => setD({ totalOnly: v })} label={t('ws.e4.ck_total_only')} testid="f47-ck-total-only" />
          <Check checked={d.summarize} onChange={(v: any) => setD({ summarize: v })} label={t('ws.e4.pm_summarize')} testid="f47-ck-summarize" />
          <Check checked={d.askSpan} onChange={(v: any) => { setD({ askSpan: v }); setRanOnce(false); }} label={t('ws.e4.ck_ask')} testid="f47-ck-ask" />
        </div>
        <div className="c10-filters" style={{ marginTop: 8 }} data-testid="f47-fields">
          <span className="c4-muted">{t('ws.f47.lbl_fields')}</span>
          {(RG.FIELDS as any)[d.object].map((f: any) => <span key={f} {...tp('field')}><Check checked={d.fields.includes(f)} onChange={(v: any) => setField(f, v)} label={t('ws.f47.fld_' + f)} testid={'f47-fld-' + f} /></span>)}
        </div>
        <div className="c10-note" style={{ marginTop: 8 }}>{t('ws.f47.basis')}</div>
      </Sec>
      <Sec title={t('ws.f47.sec_report')} right={
        <span className="c10-filters">
          <Btn onClick={() => rep && xlsx(RG.tableRows(rep, d, L), 'report-' + d.object, t('ws.f47.sheet_report'))} disabled={!rep} tip="ws.f47.tip_xlsx" testid="f47-xlsx">{t('ws.f47.xlsx')}</Btn>
          <Btn onClick={() => rep && csv(RG.tableRows(rep, d, L), 'report-' + d.object)} disabled={!rep} tip="ws.f47.tip_csv" testid="f47-csv">{t('ws.f47.csv')}</Btn>
          <Btn onClick={() => rep && printRows(t('ws.f47.sec_report'), RG.tableRows(rep, d, L))} disabled={!rep} tip="ws.f47.tip_print_tbl" testid="f47-print-report">{t('ws.f47.btn_print')}</Btn>
        </span>} testid="f47-report">
        {asked ? (
          <div className="c10-filters" data-testid="f47-ask">
            <span>{t('ws.e4.ask_text', { v: d.version === 'compared' ? t('ws.e4.ver_compared') : d.version === 'baseline' ? t('ws.e4.ver_baseline') : t('ws.e4.ver_current'), a: d.start, b: d.end })}</span>
            <Btn kind="primary" onClick={() => setRanOnce(true)} tip="ws.e4.tip_ask_run" testid="f47-ask-run">{t('ws.e4.ask_run')}</Btn>
          </div>
        ) : !rep ? <div className="c10-note" data-testid="f47-err">{errText(grid.error)}</div> : (
          <div className="c10-tbl-wrap">
            <table className="c4-tbl" data-testid="f47-table">
              <thead><tr>{d.fields.map((f: any) => <th key={f}>{t('ws.f47.fld_' + f)}</th>)}{rep.labels.map((l: any, i: any) => <th key={i} style={{ textAlign: 'right' }}>{l}</th>)}{d.showTotal ? <th style={{ textAlign: 'right' }}>{t('ws.f47.total')}</th> : null}{d.budget ? <th style={{ textAlign: 'right' }}>{t('ws.f47.budget')}</th> : null}{d.pctGrand ? <th style={{ textAlign: 'right' }}>{t('ws.f47.pct')}</th> : null}</tr></thead>
              <tbody>
                {rep.lines.map((l: any, i: any) => {
                  if (l.kind === 'group') return <tr key={i} data-testid={'f47-group-' + i}><td colSpan={d.fields.length + rep.labels.length + (d.showTotal ? 1 : 0) + (d.budget ? 1 : 0) + (d.pctGrand ? 1 : 0)}><b>{l.label}</b></td></tr>;
                  const lead: any = l.kind === 'row' ? d.fields.map((f: any) => <td key={f}>{l.f && l.f[f] != null ? String(l.f[f]) : ''}</td>) : [<td key="l" colSpan={d.fields.length}><b>{l.kind === 'grand' ? t('ws.f47.grand') : t('ws.f47.group_total', { n: l.label })}</b></td>];
                  return (
                    <tr key={i} data-testid={l.kind === 'grand' ? 'f47-grand' : 'f47-line-' + i}>
                      {lead}{l.cells.map((c: any, j: any) => <td key={j} style={{ textAlign: 'right' }}>{c ? n0(c) : ''}</td>)}
                      {d.showTotal ? <td style={{ textAlign: 'right' }} data-testid={l.kind === 'grand' ? 'f47-grand-total' : undefined}><b>{n0(l.total)}</b></td> : null}
                      {d.budget ? <td style={{ textAlign: 'right' }}>{n0(l.budget)}</td> : null}{d.pctGrand ? <td style={{ textAlign: 'right' }}>{l.pct != null ? l.pct.toFixed(1) + '%' : ''}</td> : null}
                    </tr>);
                })}
              </tbody>
            </table>
          </div>)}
        {outside > 0.5 ? <div className="c4-muted" style={{ marginTop: 6 }} data-testid="f47-outside">{t('ws.f47.outside', { v: n0(outside) })}</div> : null}
      </Sec>
      <F47Params t={t} d={d} setD={setD} run={paramRun} can={can} resources={resOf} status={{ baseline: !!(bl && blCpm), compared: !!(rev && revCpm) }} />
      {saveBox('report')}
    </>
  );

  const Pivot: any = () => (
    <Sec title={t('ws.f47.sec_pivot')} right={<span className="c4-muted">{t('ws.f47.pivot_sub')}</span>} testid="f47-pivot">
      <div className="c10-filters">
        <Sel value={pv.rowBy} onChange={(v: any) => setPv((s: any) => ({ ...s, rowBy: v }))} tipKey="rowby" testid="f47-rowby" options={['res', 'wbs', 'act'].map((v: any) => ({ v, label: t('ws.f47.rb_' + v) }))} />
        {pv.rowBy === 'wbs' ? <Field label={t('ws.f47.lbl_level')}><input type="number" min="0" max="9" className="c10-input" style={{ width: 56 }} value={pv.level} onChange={(e: any) => setPv((s: any) => ({ ...s, level: Math.max(0, Math.min(9, Number(e.target.value) || 0)) }))} data-testid="f47-pv-level" {...tp('level')} /></Field> : null}
        <Sel value={pv.unit} onChange={(v: any) => setPv((s: any) => ({ ...s, unit: v }))} tipKey="unit" testid="f47-pv-unit" options={unitOpts} />
        <Sel value={d.measure} onChange={(v: any) => setD({ measure: v })} tipKey="measure" testid="f47-pv-measure" options={RG.MEASURES.map((v: any) => ({ v, label: t('ws.f47.ms_' + v) }))} />
        <Chip kind="good" testid="f47-pv-title">{t('ws.f47.pv_title', { row: t('ws.f47.rb_' + pv.rowBy), per: t('ws.f47.pn_' + pv.unit), m: t('ws.f47.ms_' + d.measure) })}</Chip>
        <Btn onClick={() => pivot && xlsx(RG.pivotRows(pivot, { row: t('ws.f47.rb_' + pv.rowBy), total: t('ws.f47.total') }), 'pivot-' + pv.rowBy + '-' + pv.unit, t('ws.f47.sheet_pivot'))} disabled={!pivot} tip="ws.f47.tip_pv_xlsx" testid="f47-pv-xlsx">{t('ws.f47.xlsx')}</Btn>
        <Btn onClick={() => pivot && csv(RG.pivotRows(pivot, { row: t('ws.f47.rb_' + pv.rowBy), total: t('ws.f47.total') }), 'pivot-' + pv.rowBy + '-' + pv.unit)} disabled={!pivot} tip="ws.f47.tip_pv_csv" testid="f47-pv-csv">{t('ws.f47.csv')}</Btn>
        <Btn onClick={() => pivot && printRows(t('ws.f47.sec_pivot'), RG.pivotRows(pivot, { row: t('ws.f47.rb_' + pv.rowBy), total: t('ws.f47.total') }))} disabled={!pivot} tip="ws.f47.tip_print_tbl" testid="f47-print-pivot">{t('ws.f47.btn_print')}</Btn>
      </div>
      {!pivot ? <div className="c10-note" style={{ marginTop: 8 }} data-testid="f47-pv-err">{errText(pgrid.error || 'range')}</div> : (
        <>
          <div className="c4-kpis" style={{ marginTop: 8 }}>
            <Kpi label={t('ws.f47.pv_grand')} value={n0(pivot.grand)} sub={t('ws.f47.pv_rows', { n: pivot.rows.length, c: pivot.labels.length })} testid="f47-pv-grand" />
          </div>
          <div className="c10-tbl-wrap" style={{ marginTop: 8 }}>
            <table className="c4-tbl" data-testid="f47-pv-table">
              <thead><tr><th>{t('ws.f47.rb_' + pv.rowBy)}</th>{pivot.labels.map((l: any, i: any) => <th key={i} style={{ textAlign: 'right' }}>{l}</th>)}<th style={{ textAlign: 'right' }}>{t('ws.f47.total')}</th></tr></thead>
              <tbody>
                {pivot.rows.map((r: any) => <tr key={r.key} data-testid={'f47-pv-row-' + r.key}><td>{r.label}</td>{r.cells.map((c: any, i: any) => <td key={i} style={{ textAlign: 'right' }}>{c ? n0(c) : ''}</td>)}<td style={{ textAlign: 'right' }}><b>{n0(r.total)}</b></td></tr>)}
                <tr data-testid="f47-pv-total"><td><b>{t('ws.f47.total')}</b></td>{pivot.colTotals.map((c: any, i: any) => <td key={i} style={{ textAlign: 'right' }}><b>{n0(c)}</b></td>)}<td style={{ textAlign: 'right' }}><b>{n0(pivot.grand)}</b></td></tr>
              </tbody>
            </table>
          </div>
        </>)}
    </Sec>
  );

  const Units: any = () => {
    const agg: any = tab === 'aggregate', UL: any = { res: t(agg ? 'ws.f47.agg_col' : 'ws.f47.th_res'), measure: t('ws.f47.th_measure'), total: t('ws.f47.agg_total'), noCentre: t('ws.f47.agg_none'), kinds: { avail: t('ws.f47.ur_avail'), used: t('ws.f47.ur_used'), free: t('ws.f47.ur_free') } };
    const sheet: any = units ? RS.unitsRows(units, UL) : null, title: any = t(agg ? 'ws.f47.sec_aggregate' : 'ws.f47.sec_avail'), file: any = agg ? 'aggregate' : 'availability';
    const num: any = (v: any) => (v == null ? '' : String(Math.round(v * 100) / 100));
    return (
      <Sec title={title} right={<span className="c4-muted">{t(agg ? 'ws.f47.agg_sub' : 'ws.f47.avail_sub')}</span>} testid={'f47-' + tab}>
        <div className="c10-filters">
          <Sel value={uunit} onChange={setUunit} tipKey="unit" testid="f47-ur-unit" options={unitOpts} />
          {customBox(uunit)}
          <Chip kind={ugrid.ok ? 'good' : 'bad'} testid="f47-ur-periods">{ugrid.ok ? t('ws.f47.n_periods', { n: ugrid.periods.length, unit: t('ws.f47.adj_' + uunit) }) : errText(ugrid.error)}</Chip>
          <Btn onClick={() => sheet && xlsx(sheet, file, title)} disabled={!sheet} tip="ws.f47.tip_xlsx" testid="f47-ur-xlsx">{t('ws.f47.xlsx')}</Btn>
          <Btn onClick={() => sheet && csv(sheet, file)} disabled={!sheet} tip="ws.f47.tip_csv" testid="f47-ur-csv">{t('ws.f47.csv')}</Btn>
          <Btn onClick={() => sheet && printRows(title, sheet)} disabled={!sheet} tip="ws.f47.tip_print_tbl" testid="f47-print-units">{t('ws.f47.btn_print')}</Btn>
        </div>
        {!sheet ? <div className="c10-note" style={{ marginTop: 8 }} data-testid="f47-ur-err">{errText(ugrid.error || 'range')}</div> : (
          <div className="c10-tbl-wrap" style={{ marginTop: 8 }}>
            <table className="c4-tbl" data-testid="f47-ur-table">
              <thead><tr>{sheet[0].map((h: any, i: any) => <th key={i} style={i > 1 ? { textAlign: 'right' } : undefined}>{h}</th>)}</tr></thead>
              <tbody>{sheet.slice(1).map((r: any, i: any) => <tr key={i} data-testid={'f47-ur-row-' + i}>{r.map((c: any, j: any) => (j < 2 ? <td key={j}>{j === 0 && units.rows[i].kind !== 'avail' ? '' : c}</td> : <td key={j} style={{ textAlign: 'right', color: units.rows[i].kind === 'free' && c < 0 ? '#b3261e' : undefined }}>{num(c)}</td>))}</tr>)}</tbody>
            </table>
          </div>)}
        <div className="c10-note" style={{ marginTop: 8 }}>{t(agg ? 'ws.f47.agg_note' : 'ws.f47.avail_note')}</div>
      </Sec>
    );
  };

  const Stats: any = () => {
    if (!stats) return null;
    const { s, o } = stats;
    return (
      <>
        <Sec title={t('ws.f47.sec_stats')} right={<span className="c4-muted">{t('ws.f47.stats_sub')}</span>} testid="f47-stats">
          <div className="c4-kpis">
            <Kpi label={t('ws.f47.st_activities')} value={String(s.activities)} sub={t('ws.f47.st_split', { w: s.working, m: s.milestones })} testid="f47-st-activities" />
            <Kpi label={t('ws.f47.st_projwd')} value={String(s.projectWd)} sub={t('ws.f47.st_work', { n: s.totalDur })} testid="f47-st-projwd" />
            <Kpi label={t('ws.f47.st_longest')} value={s.longest ? s.longest.dur + ' wd' : '-'} sub={s.longest ? s.longest.id + ' ' + (s.longest.name || '') : ''} testid="f47-st-longest" />
            <Kpi label={t('ws.f47.st_avg')} value={s.avgDur.toFixed(1) + ' wd'} sub={s.shortest ? t('ws.f47.st_shortest', { id: s.shortest.id, n: s.shortest.dur }) : ''} testid="f47-st-avg" />
            <Kpi label={t('ws.f47.st_critical')} value={String(s.critical)} sub={t('ws.f47.st_critical_s')} testid="f47-st-critical" />
            {s.dcma ? <Kpi label={t('ws.f47.st_dcma')} value={String(s.dcma.score)} sub={t('ws.f47.st_dcma_s', { p: s.dcma.pass, w: s.dcma.warn, f: s.dcma.fail })} testid="f47-st-dcma" /> : null}
          </div>
          <h5 style={{ margin: '10px 0 4px' }}>{t('ws.f47.sec_float')}</h5>
          <div className="c10-filters" data-testid="f47-bands">
            {s.bands.map((b: any) => <Chip key={b.id} kind={b.id === 'zero' ? 'bad' : b.id === 'neg' ? 'bad' : 'good'} testid={'f47-band-' + b.id}>{t('ws.f47.band_' + b.id)} {b.count}</Chip>)}
          </div>
        </Sec>
        <Sec title={t('ws.imx.st_title')} right={<Btn tip="ws.imx.tip_transfer" onClick={() => setTransfer(true)} testid="f47-transfer-open">{t('ws.imx.tr_open_btn')}</Btn>} testid="f47-results-stats">
          {statsOf(store).length ? <StatsTable t={t} rows={statsOf(store)} /> : <div className="c10-note" data-testid="f47-stats-empty"><Chip kind="muted">{'– ' + t('ws.imx.st_empty_chip')}</Chip> {t('ws.imx.st_empty')} <Btn tip="ws.imx.tip_transfer" kind="primary" onClick={() => setTransfer(true)} testid="f47-transfer-first">{t('ws.imx.tr_first')}</Btn> <span className="c4-muted">{t('ws.imx.tr_empty_cap')}</span></div>}
        </Sec>
        <Sec title={t('ws.f47.sec_overload')} right={<span className="c10-filters"><Check checked={ovExpand} onChange={setOvExpand} label={t('ws.e4.ck_ovexpand')} testid="f47-ov-expand" /><span className="c4-muted">{t('ws.f47.overload_sub')}</span></span>} testid="f47-overload">
          <div className="c4-kpis">
            <Kpi label={t('ws.f47.ov_resdays')} value={String(o.resDays)} sub={t('ws.f47.resource_days')} testid="f47-ov-resdays" />
            <Kpi label={t('ws.f47.ov_windows')} value={String(o.windows.length)} testid="f47-ov-windows" />
            <Kpi label={t('ws.f47.ov_worst')} value={String(o.maxDeficit)} sub={t('ws.f47.ov_worst_s')} testid="f47-ov-worst" />
          </div>
          {!o.windows.length ? <div className="c10-note" style={{ marginTop: 8 }} data-testid="f47-ov-none">{t('ws.f47.ov_none')}</div> : (
            <div className="c10-tbl-wrap" style={{ marginTop: 8 }}>
              <table className="c4-tbl" data-testid="f47-ov-table">
                <thead><tr><th>{t('ws.f47.th_res')}</th><th>{t('ws.f47.th_from')}</th><th>{t('ws.f47.th_to')}</th><th>{t('ws.f47.th_wd')}</th><th>{t('ws.f47.th_peak')}</th><th>{t('ws.f47.th_cap')}</th><th>{t('ws.f47.th_deficit')}</th>{ovExpand ? <th>{t('ws.f47.th_acts')}</th> : null}</tr></thead>
                <tbody>{o.windows.map((w: any, i: any) => <tr key={i} data-testid={'f47-ov-' + i}><td>{w.name}</td><td>{w.from}</td><td>{w.to}</td><td>{w.wd}</td><td>{w.peak}</td><td>{w.cap}</td><td>{w.deficit}</td>{ovExpand ? <td>{w.acts.map((a: any) => { const x = (proj.activities || []).find((y: any) => y.id === a); return x && x.name ? a + ' ' + x.name : a; }).join(', ')}</td> : null}</tr>)}</tbody>
              </table>
            </div>)}
        </Sec>
      </>
    );
  };

  const setM: any = (k: any, v: any) => setSetup((s: any) => ({ ...s, margins: { ...s.margins, [k]: v } }));
  const setHF: any = (part: any, k: any, v: any) => setSetup((s: any) => ({ ...s, [part]: { ...s[part], [k]: v } }));
  const Print: any = () => {
    const sheet: any = PS.pageSizePx(norm.paper, norm.orientation), z: any = zoom / 100;
    const page: any = pl.pages[pi];
    return (
      <>
        <Sec title={t('ws.f47.sec_setup')} right={<span className="c4-muted">{t('ws.f47.setup_sub')}</span>} testid="f47-setup">
          <div className="c10-filters">
            <Field label={t('ws.e4.pm_load_template')}>
              <Sel value="" onChange={(id: string) => {
                const template = RT.listTemplates(store, 'print').find(item => item.id === id);
                if (template) useTpl(template);
              }} tipKey="pv_layout" testid="f47-print-template" options={[
                { v: '', label: t('ws.f47.pv_none') },
                ...RT.listTemplates(store, 'print').map(template => ({ v: template.id, label: template.name })),
              ]} />
            </Field>
          </div>
          <div className="c10-filters">
            <Sel value={norm.paper} onChange={(v: any) => { setSetup((s: any) => ({ ...s, paper: v })); setPageIdx(0); }} tipKey="paper" testid="f47-paper" options={PS.PAPERS.map((v: any) => ({ v, label: v }))} />
            <Radio value={norm.orientation} onChange={(v: any) => { setSetup((s: any) => ({ ...s, orientation: v })); setPageIdx(0); }} testid="f47-orient" options={[{ v: 'landscape', label: t('ws.f47.or_landscape') }, { v: 'portrait', label: t('ws.f47.or_portrait') }]} />
            {['top', 'right', 'bottom', 'left'].map((k: any) => <Field key={k} label={t('ws.f47.mg_' + k)}><input type="number" min="0" max="50" step="1" className="c10-input" style={{ width: 54 }} value={(setup.margins as any)[k]} onChange={(e: any) => { setM(k, e.target.value); setPageIdx(0); }} data-testid={'f47-mg-' + k} {...tp('margin')} /></Field>)}
            <span className="c4-muted">{t('ws.f47.mm')}</span>
          </div>
          <div className="c10-filters" style={{ marginTop: 8 }}>
            <Radio value={norm.fit.mode} onChange={(v: any) => { setSetup((s: any) => ({ ...s, fit: { ...norm.fit, mode: v } })); setPageIdx(0); }} testid="f47-fit" options={[{ v: 'actual', label: t('ws.f47.fit_actual') }, { v: 'pages', label: t('ws.f47.fit_pages') }]} />
            {norm.fit.mode === 'pages' ? <Field label={t('ws.f47.fit_n')}><input type="number" min="1" max="20" className="c10-input" style={{ width: 54 }} value={setup.fit.n} onChange={(e: any) => { setSetup((s: any) => ({ ...s, fit: { ...norm.fit, n: e.target.value } })); setPageIdx(0); }} data-testid="f47-fit-n" {...tp('fit_n')} /></Field> : null}
            <span {...tp('ck_legend')}><Check checked={norm.legendLast} onChange={(v: any) => setSetup((s: any) => ({ ...s, legendLast: v }))} label={t('ws.f47.ck_legend')} testid="f47-ck-legend" /></span>
            <Chip kind="good" testid="f47-repeat">{t('ws.f47.repeat')}</Chip>
          </div>
          <div className="c10-filters" style={{ marginTop: 8 }} data-testid="f47-view">
            <Field label={t('ws.f47.pv_layout')}><Sel value={norm.layout} onChange={(v: any) => { setSetup((s: any) => ({ ...s, layout: v })); setPageIdx(0); }} tipKey="pv_layout" testid="f47-layout" options={[{ v: '', label: t('ws.f47.pv_none') }, ...layoutList.map((l: any) => ({ v: l.id, label: l.name }))]} /></Field>
            <Field label={t('ws.f47.pv_filter')}><Sel value={norm.filter} onChange={(v: any) => { setSetup((s: any) => ({ ...s, filter: v })); setPageIdx(0); }} tipKey="pv_filter" testid="f47-filter" options={[{ v: '', label: t('ws.f47.pv_none') }, ...savedFilters.map((f: any) => ({ v: f.name, label: f.name }))]} /></Field>
            {view && view.ids ? <Chip kind="good" testid="f47-view-rows">{t('ws.f47.pv_rows', { shown: view.shown, of: view.of })}</Chip> : null}
            {view && view.missing.map((k: any) => <Chip key={k} kind="bad" testid={'f47-view-missing-' + k}>{k === 'layout' ? t('ws.f47.pv_missing_layout') : t('ws.f47.pv_missing_filter')}</Chip>)}
          </div>
          <div className="c10-filters" style={{ marginTop: 8 }} data-testid="f47-logo">
            <span className="c4-muted" style={{ minWidth: 52 }}>{t('ws.f47.logo')}</span>
            {norm.logo ? <img src={norm.logo} alt="" style={{ height: 24 }} data-testid="f47-logo-img" /> : <span className="c4-muted">{t('ws.f47.logo_none')}</span>}
            <label className="c4-btn" {...tp('logo_pick')}>{t('ws.f47.logo_pick')}<input type="file" accept="image/png,image/jpeg,image/gif,image/svg+xml" hidden data-testid="f47-logo-file" onChange={(e: any) => { const f = e.target.files && e.target.files[0]; e.target.value = ''; if (!f) return; const r = new FileReader(); r.onload = () => { const v = PS.normalizeSetup({ ...setup, logo: String(r.result) }).logo; if (v) { setSetup((s: any) => ({ ...s, logo: v })); setLogoErr(''); setPageIdx(0); } else setLogoErr(t('ws.f47.logo_bad', { kb: Math.round(PS.LOGO_MAX / 1000) })); }; r.readAsDataURL(f); }} /></label>
            {norm.logo ? <Btn onClick={() => { setSetup((s: any) => ({ ...s, logo: '' })); setPageIdx(0); }} tip="ws.f47.tip_logo_clear" testid="f47-logo-clear">{t('ws.f47.logo_clear')}</Btn> : null}
            {logoErr ? <Chip kind="bad" testid="f47-logo-err">{logoErr}</Chip> : null}
          </div>
          {['header', 'footer'].map((part: any) => (
            <div key={part} className="c10-filters" style={{ marginTop: 8 }}>
              <span className="c4-muted" style={{ minWidth: 52 }}>{t('ws.f47.' + part)}</span>
              {['left', 'center', 'right'].map((k: any) => <input key={k} className="c10-input" style={{ width: 170 }} value={(setup as any)[part][k]} onChange={(e: any) => { setHF(part, k, e.target.value); setPageIdx(0); }} placeholder={t('ws.f47.pos_' + k)} data-testid={'f47-' + (part === 'header' ? 'hdr' : 'ftr') + '-' + k} {...tp(part === 'header' ? 'hdr' : 'ftr')} aria-label={part + ' ' + k} />)}
            </div>))}
          <div className="c4-muted" style={{ marginTop: 6 }}>{t('ws.f47.tokens')}</div>
        </Sec>
        <PrintMore api={api} setup={setup} setSetup={setSetup} norm={norm} reset={() => setPageIdx(0)} />
        <Sec title={t('ws.f47.sec_preview')} right={
          <span className="c10-filters">
            <Btn onClick={() => setPageIdx(Math.max(0, pi - 1))} disabled={pi <= 0} tip="ws.f47.tip_prev" testid="f47-pg-prev">{t('ws.f47.pg_prev')}</Btn>
            <Chip kind="good" testid="f47-pg-of">{PM.pageText(pl, pi + 1)}</Chip>
            <Btn onClick={() => setPageIdx(Math.min(pl.count - 1, pi + 1))} disabled={pi >= pl.count - 1} tip="ws.f47.tip_next" testid="f47-pg-next">{t('ws.f47.pg_next')}</Btn>
            <Sel value={String(zoom)} onChange={(v: any) => setZoom(Number(v))} tipKey="zoom" testid="f47-zoom" options={ZOOMS.map((v: any) => ({ v: String(v), label: v + '%' }))} />
            <Btn kind="primary" onClick={doPrint} tip="ws.f47.tip_print" hot="Ctrl+P" testid="f47-print">{t('ws.f47.btn_print')}</Btn>
            <Btn onClick={() => svgOne(page)} tip="ws.f47.tip_svg" testid="f47-svg">{t('ws.f47.btn_svg')}</Btn>
            <Btn onClick={() => pl.pages.forEach(svgOne)} tip="ws.f47.tip_svg_all" testid="f47-svg-all">{t('ws.f47.btn_svg_all', { n: pl.count })}</Btn>
          </span>} testid="f47-preview-sec">
          <div className="c4-muted" style={{ marginBottom: 6 }} data-testid="f47-geom">{t('ws.f47.geom', { w: sheet.w, h: sheet.h, n: pl.count })}{sent ? ' · ' : ''}{sent ? <Chip kind="good" testid="f47-print-sent">{t('ws.f47.print_sent', { n: sent })}</Chip> : null}</div>
          <div style={{ overflow: 'auto', maxHeight: 460, background: 'var(--card-2)', padding: 8, border: '1px solid rgba(0,0,0,.12)' }} data-testid="f47-preview" data-page={pi + 1} data-pages={pl.count}>
            <div style={{ width: Math.round(sheet.w * z), height: Math.round(sheet.h * z) }}>
              <div style={{ transform: 'scale(' + z + ')', transformOrigin: '0 0', width: sheet.w }} dangerouslySetInnerHTML={{ __html: PM.pageHtml(model, pl, page, norm, ctx, { preview: true }) }} />
            </div>
          </div>
          <div className="c10-note" style={{ marginTop: 8 }}>{t('ws.f47.print_note')}</div>
        </Sec>
        {saveBox('print')}
      </>
    );
  };

  const Templates: any = () => {
    const counts: any = RT.counts(store), r: any = RT.resolve(store, res.kind, res.recipient);
    return (
      <>
        <Sec title={t('ws.f47.sec_counts')} right={<span className="c4-muted" data-testid="f47-manage">{t('ws.f47.manage')}</span>} testid="f47-counts">
          <div className="c4-kpis">
            {RT.KINDS.map((k: any) => <Kpi key={k} label={t('ws.f47.ct_' + k)} value={String(counts[k])} testid={'f47-count-' + k} />)}
          </div>
          <div className="c4-muted" style={{ marginTop: 6 }}>{t('ws.f47.stored')}</div>
          <div className="c10-filters" style={{ marginTop: 6 }}>
            <Btn onClick={() => download('report-templates.json', RT.exportTemplates(store), 'application/json')} tip="ws.e4.tip_tf_save" testid="f47-tpl-save-file">{t('ws.e4.tf_save')}</Btn>
            <label className="c10-btn" style={{ cursor: can ? 'pointer' : 'not-allowed' }}>{t('ws.e4.tf_load')}
              <input type="file" accept=".json,application/json" hidden disabled={!can} data-testid="f47-tpl-load-file" onChange={async (e: any) => {
                const f: any = e.target.files && e.target.files[0]; e.target.value = '';
                if (!f) return;
                if (f.size > RT.MAX_FILE) { setTplMsg({ ok: false, text: t('ws.e4.tf_err_big') }); return; }
                const r: any = RT.importTemplates(store, await f.text(), { by: api.role() });
                if (r.error) { setTplMsg({ ok: false, text: t('ws.e4.tf_err_' + r.error) }); return; }
                persist(r.store, 'Templates loaded from file'); setTplMsg({ ok: true, text: t('ws.e4.tf_done', { a: r.added, r: r.replaced, s: r.skipped }) });
              }} /></label>
            {tplMsg ? <span role={tplMsg.ok ? 'status' : 'alert'} style={{ color: tplMsg.ok ? 'inherit' : 'var(--bad-ink)' }} data-testid="f47-tpl-file-msg">{tplMsg.text}</span> : null}
          </div>
        </Sec>
        <PrintTemplatesTable api={api} store={store} can={can} persist={persist} onUse={useTpl} />
        {RT.KINDS.map((k: any) => (
          <Sec key={k} title={t('ws.f47.ct_' + k)} right={<span className="c4-muted">{t('ws.f47.n_templates', { n: counts[k] })}</span>} testid={'f47-list-' + k}>
            <div className="c10-tbl-wrap">
              <table className="c4-tbl">
                <thead><tr><th>{t('ws.f47.th_name')}</th><th>{t('ws.f47.th_scope')}</th><th>{t('ws.f47.th_state')}</th><th>{t('ws.f47.th_actions')}</th></tr></thead>
                <tbody>
                  {RT.listTemplates(store, k).map((x: any) => {
                    const a: any = avail(x), cur: any = store.current && store.current.templateId === x.id;
                    return (
                      <tr key={x.id} data-testid={'f47-tpl-' + x.id}>
                        <td><b>{x.name}</b>{x.default ? <> <Chip kind="good">{t('ws.f47.default')}</Chip></> : null}{cur ? <> <Chip kind="good">{t('ws.f47.is_current')}</Chip></> : null}</td>
                        <td>{x.builtin ? <Chip kind="na">{t('ws.f47.builtin')}</Chip> : x.scope === 'recipient' ? t('ws.f47.sc_recipient_n', { n: x.recipient }) : t('ws.f47.sc_project')}</td>
                        <td>{!a.ok ? <Chip kind="warn">{t('ws.f47.av_' + a.reason)}</Chip> : !runnable(x) ? <Chip kind="na">{t('ws.f47.av_not_built')}</Chip> : <Chip kind="good">{t('ws.f47.av_ok')}</Chip>}</td>
                        <td>
                          <span className="c10-filters">
                            <Btn onClick={() => useTpl(x)} disabled={!runnable(x) || !a.ok} tip="ws.f47.tip_use" testid={'f47-use-' + x.id}>{t('ws.f47.btn_use')}</Btn>
                            {x.builtin ? (x.kind === 'sptrend' ? null : <Btn onClick={() => { const q = RT.duplicateStarter(store, x.id, { name: t('ws.f47.copy_of', { n: x.name }), by: api.role() }); if (!q.error) { persist(q.store, 'Template: ' + (q.template as any).name); setMsg({ kind: 'good', text: t('ws.f47.saved', { name: (q.template as any).name }) }); } }} disabled={!can} tip="ws.f47.tip_dup" testid={'f47-dup-' + x.id}>{t('ws.f47.btn_dup')}</Btn>) : (
                              <>
                                <Btn onClick={() => persist(RT.saveTemplate(store, { ...x, default: !x.default }, { by: api.role() }).store, 'Template default: ' + x.name)} disabled={!can} tip="ws.f47.tip_default" testid={'f47-default-' + x.id}>{t('ws.f47.btn_default')}</Btn>
                                <Btn onClick={() => persist(RT.setCurrent(store, { kind: x.kind, templateId: x.id, at: today() }), 'Current document: ' + x.name)} disabled={!can} tip="ws.f47.tip_current" testid={'f47-current-' + x.id}>{t('ws.f47.btn_current')}</Btn>
                                <Btn kind="danger" onClick={() => { const q = RT.removeTemplate(store, x.id); const s2 = store.current && store.current.templateId === x.id ? RT.setCurrent(q.store, null) : q.store; persist(s2, 'Template removed: ' + x.name); }} disabled={!can} tip="ws.f47.tip_remove" testid={'f47-remove-' + x.id}>{t('ws.f47.btn_remove')}</Btn>
                              </>)}
                          </span>
                        </td>
                      </tr>);
                  })}
                </tbody>
              </table>
            </div>
          </Sec>))}
        <Sec title={t('ws.f47.sec_resolve')} right={<span className="c4-muted">{t('ws.f47.resolve_rule')}</span>} testid="f47-resolve">
          <div className="c10-filters">
            <Sel value={res.kind} onChange={(v: any) => setRes((s: any) => ({ ...s, kind: v }))} tipKey="res_kind" testid="f47-res-kind" options={RT.KINDS.map((v: any) => ({ v, label: t('ws.f47.ct_' + v) }))} />
            <Field label={t('ws.f47.lbl_recipient')}><input className="c10-input" value={res.recipient} onChange={(e: any) => setRes((s: any) => ({ ...s, recipient: e.target.value }))} data-testid="f47-res-recipient" {...tp('res_recipient')} /></Field>
            <Chip kind={r.source === 'generic' ? 'na' : 'good'} testid="f47-res-source">{t('ws.f47.src_' + r.source)}</Chip>
            <b data-testid="f47-res-name">{r.template.name}</b>
          </div>
        </Sec>
        <Sec title={t('ws.f47.sec_pack')} right={<span className="c4-muted">{t('ws.f47.pack_sub')}</span>} testid="f47-pack">
          <div className="c10-filters">{RT.PACK_NAMES.map((n: any) => <Chip key={n} kind="good">{n}</Chip>)}</div>
          <div className="c10-note" style={{ marginTop: 8 }}>{t('ws.f47.builtin_note')}</div>
        </Sec>
      </>
    );
  };

  const VRun: any = () => {
    const cells: any = (r: any) => r.map((c: any) => (typeof c === 'number' ? (Number.isInteger(c) ? String(c) : String(Math.round(c * 100) / 100)) : c == null ? '—' : String(c)));
    const okRows: any = vrun && vrun.ok ? vrun.rows : [];
    const vhead: any = () => [vh.name || projName, vh.code, vh.ver ? 'v' + vh.ver : ''];
    return (
      <Sec title={t('ws.f47.sec_vrun')} right={<span className="c4-muted">{vtpl ? vtpl.name : ''}</span>} testid="f47-vrun">
        <div className="c10-filters">
          <Sel value={runTpl} onChange={setRunTpl} tipKey="vrun_tpl" testid="f47-vrun-tpl" options={RT.STARTERS.filter((x: any) => x.kind === 'variance' || x.kind === 'eva').map((x: any) => ({ v: x.id, label: t('ws.f47.ct_' + x.kind) + ': ' + x.name }))} />
          <Field label={t('ws.f47.vrun_rev')}><Sel value={revId} onChange={setRevId} tipKey="vrun_rev" testid="f47-vrun-rev" options={[{ v: '', label: t('ws.f47.vrun_none') }, ...others.map((c: any) => ({ v: String(c.id), label: c.label + ' · ' + c.cutoff_date }))]} /></Field>
          <Btn onClick={() => { const rows = [vrun.cols.map((c: any) => t('ws.f47.vc_' + c)), ...okRows]; xlsx([vhead(), [], ...rows], 'variance-eva', 'Run'); }} disabled={!okRows.length} tip="ws.f47.tip_vrun_xlsx" testid="f47-vrun-xlsx">XLSX</Btn>
          <Btn onClick={() => csv([vhead(), [], vrun.cols.map((c: any) => t('ws.f47.vc_' + c)), ...okRows], 'variance-eva')} disabled={!okRows.length} tip="ws.f47.tip_vrun_csv" testid="f47-vrun-csv">CSV</Btn>
          <Btn onClick={() => printRows(vhead().filter(Boolean).join(' - ') || (vtpl ? vtpl.name : t('ws.f47.sec_vrun')), [vrun.cols.map((c: any) => t('ws.f47.vc_' + c)), ...okRows])} disabled={!okRows.length} tip="ws.f47.tip_print_tbl" testid="f47-print-vrun">{t('ws.f47.btn_print')}</Btn>
        </div>
        <div className="c10-filters" style={{ marginTop: 6 }} data-testid="f47-vrun-head">
          {['name', 'code', 'ver'].map((k: any) => <Field key={k} label={t('ws.e4.vh_' + k)}><input className="c10-input" style={{ width: k === 'name' ? 200 : 90 }} value={(vh as any)[k]} placeholder={k === 'name' ? projName : ''} onChange={(e: any) => setVh({ ...vh, [k]: e.target.value })} data-testid={'f47-vrun-' + k} /></Field>)}
          <span className="c4-muted">{t('ws.e4.vh_note')}</span>
        </div>
        {revErr ? <div className="c10-note" data-testid="f47-vrun-err">{revErr}</div> : null}
        {vrun && !vrun.ok ? <div className="c10-note" style={{ marginTop: 8 }} data-testid="f47-vrun-reason">{t('ws.f47.av_' + vrun.reason) === 'ws.f47.av_' + vrun.reason ? t('ws.f47.vrun_reason', { r: vrun.reason }) : t('ws.f47.av_' + vrun.reason)}</div> : null}
        {vrun && vrun.ok ? (
          <div className="c10-tbl-wrap" style={{ marginTop: 8 }}>
            <table className="c4-tbl" data-testid="f47-vrun-table">
              <thead><tr>{vrun.cols.map((c: any) => <th key={c} className={c === 'name' || c === 'month' ? '' : 'n'}>{t('ws.f47.vc_' + c)}</th>)}</tr></thead>
              <tbody>{okRows.map((r: any, i: any) => <tr key={i} data-testid={'f47-vrun-row-' + i}>{cells(r).map((c: any, j: any) => <td key={j} className={j ? 'n' : ''}>{c}</td>)}</tr>)}</tbody>
            </table>
          </div>) : null}
        <div className="c10-note" style={{ marginTop: 8 }}>{t('ws.f47.vrun_note')}</div>
      </Sec>
    );
  };

  const Commands: any = () => (
    <Sec title={t('ws.f47.sec_commands')} right={<span className="c4-muted" data-testid="f47-cmd-total">{t('ws.f47.cmd_total', { n: RT.COMMAND_TOTAL })}</span>} testid="f47-commands">
      <div className="c10-tbl-wrap">
        <table className="c4-tbl">
          <thead><tr><th>{t('ws.f47.th_family')}</th><th>{t('ws.f47.th_n')}</th><th>{t('ws.f47.th_state')}</th></tr></thead>
          <tbody>{RT.COMMANDS.map((c: any) => <tr key={c.family} data-testid={'f47-cmd-' + c.family}><td>{t('ws.f47.cm_' + c.family)}</td><td>{c.n}</td><td><Chip kind={c.status === 'generic' ? 'good' : 'warn'}>{t('ws.f47.cs_' + c.status)}</Chip></td></tr>)}</tbody>
        </table>
      </div>
      <div className="c10-note" style={{ marginTop: 8 }}>{t('ws.f47.cmd_note')}</div>
    </Sec>
  );

  const body: any = ({ report: Report, pivot: Pivot, avail: Units, aggregate: Units, stats: Stats, print: Print, templates: Templates, vrun: VRun, commands: Commands, audience: () => <F47Audience api={api} /> } as any)[tab];
  return (
    <div className="c4" data-testid="f47" data-screen="F47" {...winTip('F47')} onContextMenu={onCtx(api)}>
      <div className="c4-head">
        <PrintStudio testId="studio-f47" source={()=>({app:api.app,theme,skin,project:proj,cpm,name:projName,version:active?.cutoff?.label,startISO:RG.isoOfDay(day0),visible:view?.ids?[...view.ids]:null,setup:{paper:norm.paper,orientation:norm.orientation,...norm.margins,logo:norm.logo,wide:norm.fit.mode==='pages'?Math.min(12,norm.fit.n):1}})}/><span className="c4-title">{t('ws.f47.title')}</span><span className="c4-sub">{t('ws.f47.sub')}</span>
        <span className="c4-grow" />
        <Btn disabled={!ready} tip={t('ws.p6w3a.f47_scurve_xlsx')} data-feature="PXO07" data-testid="f47-export-scurve" onClick={() => { const x = exportSCurveXlsx(proj, cpm, { day0Ms: day0 * DAY }); download(x.name, x.bytes, XLSX); }}>{t('ws.p6w3a.f47_scurve_xlsx')}</Btn>
        <Btn disabled={!ready} tip={t('ws.p6w3a.f47_eh_xlsx')} data-feature="PXO07" data-testid="f47-export-earned-hours" onClick={() => { const x = exportEarnedHoursXlsx(proj, cpm, { day0Ms: day0 * DAY }); download(x.name, x.bytes, XLSX); }}>{t('ws.p6w3a.f47_eh_xlsx')}</Btn>
        <Chip kind={current ? 'good' : 'na'} testid="f47-current" title={t('ws.f47.tip_current_doc')}>{current ? t('ws.f47.current', { name: current.name }) : t('ws.f47.current_none')}</Chip>
      </div>
      <div className="c4-body">
        <Tabs value={tab} onChange={setTab} tabs={TABS.map((v: any) => ({ v, label: t('ws.f47.tab_' + v) }))} />
        {ready ? body() : <div className="c10-note" data-testid="f47-no-plan">{t('ws.f47.no_plan')}</div>}
        {ready && tab === 'report' ? (() => {
          const sr: any = runStarterReport(starterId, proj, cpm, { day0Ms: day0 * DAY });
          return (
            <Sec title={t('ws.p6w3a.f47_starter_title')} right={<Chip kind="good">{String(STARTER_REPORTS.length)}</Chip>} testid="f47-starter-pack">
              <div className="c10-filters" data-feature="PXO61">
                <select className="c10-input" value={starterId} aria-label={t('ws.p6w3a.f47_starter_title')} data-testid="f47-starter-select" onChange={(e: any) => setStarterId(e.target.value)}>
                  {STARTER_REPORTS.map((r: any) => <option key={r.id} value={r.id}>{r.group + ' · ' + r.title}</option>)}
                </select>
                <Btn kind="primary" tip={t('ws.p6w3a.f47_export_starter', { n: sr.count })} data-testid="f47-starter-xlsx" onClick={() => download(sr.id + '.xlsx', writeXlsx([{ name: sr.title.slice(0, 31), rows: [sr.cols, ...sr.rows] }]), XLSX)}>{t('ws.p6w3a.f47_export_starter', { n: sr.count })}</Btn>
                <Btn tip={t('ws.p6w3a.f47_run_batch', { n: batchSel.length })} data-testid="f47-batch-run" onClick={() => setBatchRes(runBatchReports(batchSel, proj, cpm, { day0Ms: day0 * DAY }))}>{t('ws.p6w3a.f47_run_batch', { n: batchSel.length })}</Btn>
                {batchRes ? <Btn tip={t('ws.p6w3a.f47_dl_batch')} data-testid="f47-batch-xlsx" onClick={() => download('batch-reports.xlsx', writeXlsx([{ name: 'Summary', rows: batchRes.summaryRows }, ...batchRes.reports.map((r: any) => ({ name: r.title.slice(0, 31), rows: [r.cols, ...r.rows] }))]), XLSX)}>{t('ws.p6w3a.f47_dl_batch')}</Btn> : null}
              </div>
              <div className="c10-tbl-wrap" style={{ marginTop: 8 }}>
                <table className="c4-tbl" data-testid="f47-starter-table">
                  <thead><tr>{sr.cols.map((c: any) => <th key={c}>{c}</th>)}</tr></thead>
                  <tbody>{sr.rows.slice(0, 12).map((r: any, i: any) => <tr key={i}>{r.map((v: any, j: any) => <td key={j}>{v == null ? '—' : String(v)}</td>)}</tr>)}</tbody>
                </table>
              </div>
              {batchRes ? <div className="c10-note" style={{ marginTop: 6 }} data-testid="f47-batch-summary">{t('ws.p6w3a.f47_batch_done', { n: batchRes.count, r: batchRes.reports.reduce((s: any, r: any) => s + r.count, 0) })}</div> : null}
              <div className="c10-filters" style={{ marginTop: 10 }} data-feature="PXO61">
                <input className="c10-input" style={{ flex: 1 }} value={rptText} onChange={(e: any) => setRptText(e.target.value)} placeholder={t('ws.p6w3a.f47_rpt_ph')} data-testid="f47-rpt-input" />
                <Btn tip={t('ws.p6w3a.f47_rpt_import')} data-testid="f47-rpt-import" onClick={() => setRptOut(parseRptText(rptText))}>{t('ws.p6w3a.f47_rpt_import')}</Btn>
                <Btn tip={t('ws.p6w3a.f47_sel_all')} onClick={() => setBatchSel(batchSel.length === STARTER_REPORTS.length ? STARTER_REPORTS.slice(0, 4).map((r: any) => r.id) : STARTER_REPORTS.map((r: any) => r.id))} data-testid="f47-batch-toggle">{batchSel.length === STARTER_REPORTS.length ? t('ws.p6w3a.f47_sel_4') : t('ws.p6w3a.f47_sel_all')}</Btn>
              </div>
              {rptOut ? <div className="c10-note" style={{ marginTop: 6 }} data-testid="f47-rpt-result">{rptOut.ok ? t('ws.p6w3a.f47_imported', { name: rptOut.name, area: rptOut.area, cols: rptOut.columns.join(', ') }) : rptOut.error}</div> : null}
            </Sec>
          );
        })() : null}
        {transfer ? <F47Transfer api={api} ctx={{ project: proj, cpm, plan: api.app.leveled || null, day0, spider: ready ? spiderOf(api.app, proj) : null }} rows={statsOf(store)} onClose={() => setTransfer(false)} onSaved={(stats: any) => { setStore((s: any) => ({ ...s, stats })); setTransfer(false); }} /> : null}
      </div>
    </div>
  );
}
