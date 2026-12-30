// F12 Export dialog: every format with its options, the fidelity report before anything is written (what the file carries, what the target cannot hold,
// warnings and errors with activity IDs; errors block), the writer, the round-trip check of what was written, and the table exports of what is on screen.
import React from 'react';
import { FORMATS, withDefaults, exportReport, buildExport, exportRoundTrip, exportPreCheck, conversionPreview, formatById } from '../logic/exportFormats.ts';
import { finishRaster } from '../logic/exportRaster.ts';
import { PAPERS } from '../logic/printSetup.ts';
import { versionFileName } from '../logic/versions.ts';
import { tsvEffective } from '../logic/spiderTsv.ts';
import { projectTables } from '../logic/tableExport.ts';
import { icsResources, icsPreview, icsSched } from '../logic/ics.ts';
import * as DS from '../logic/docSheets.ts';
import { useT, useRev, Chip, Btn, Sec, Check, Findings, Kpi, Tabs, download, exportCtx, f70Get, f70Set } from './c07kit.tsx';
import { xerParity } from '../logic/xerParity.ts';
import F12Parity from './F12Parity.tsx';
import F12Ifc from './F12Ifc.tsx';
import { engineApi } from '../../engine/engineApi.js';
import { encodeSlvDocument, decodeSlvDocument, SLV_DOMAINS } from '../../io/slvFormat.js';
import { exportProjectToIfc43, ifc43RoundTripCheck, IFC43_FORMAT_META } from '../../io/ifc43Adapter.ts';
import {
  exportModelToIfcStep,
  exportModelToIfcx,
  validateIfcOrIfcx,
  packProjectToSlv,
  recoverModelSource,
  unpackProjectFromSlv,
  IFCX_PINNED_VERSION,
  type BimModelSnapshot,
} from '../../io/ifcExchange.ts';
import { buildUniversalXlsxWorkbook } from '../../io/xlsxUniversal.js';
import { exportMultiBaseline } from '../../io/slvMultiBaseline.ts';
import type { WinWindowProps } from './winApi.ts';

const SLV_FMT: any = { id: 'slv', label: 'Solvarium (.slv)', ext: '.slv' };
const IFC_FMT: any = IFC43_FORMAT_META;
const IFCX_FMT: any = { id: 'ifcx', label: 'IFCX (.ifcx)', ext: '.ifcx' };
const ALL_FORMATS: any = [SLV_FMT, IFC_FMT, IFCX_FMT, ...FORMATS];
const MB_FMT: any = new Set(['slv', 'xer', 'p6xml', 'json']);
const TABLE_FMT: any = new Set(['xlsx', 'csv', 'json', 'html']);
const RT_FMT: any = new Set(['slv', 'ifc', 'ifcx', 'yrm', 'msp', 'xer', 'p6xml', 'json', 'tsv']);

// the Gantt table as the Gantt tab shows it (filters, collapsed groups, chosen columns); only while that tab is open
function screenTable(app: any) {
  if (!app.state || app.state.tab !== 'gantt') return null;
  try { const v = app.renderVals(); if (!v.gtBuildModel) return null; const m = v.gtBuildModel(); return { title: m.title, cols: m.cols.map((c: any) => c.label), rows: m.rows.filter((r: any) => r.cells).map((r: any) => r.cells.slice(0, m.cols.length)) }; } catch { return null; }
}

export default function F12Window({ api, props }: WinWindowProps) {
  const t: any = useT(api), th: any = (k: any, v: any) => api.t('ws.hwd.' + k, v), app: any = api.app, rev: any = useRev(api);
  const [fmt, setFmt] = React.useState((props && props.format) || 'msp');
  const [tab, setTab] = React.useState((props && props.tab) === 'ifc' ? 'ifc' : 'export');   // I-09: the export dialog or the IFC 4D binding
  React.useEffect(() => { if (props && props.tab) setTab(props.tab === 'ifc' ? 'ifc' : 'export'); }, [props && props.tab, props && props.token]); // deep link on an open window (Model tab)
  React.useEffect(() => { if (props && props.format) { setFmt(props.format); setTab('export'); } }, [props && props.format, props && props.token]); // Explore: reopen on XER for that solution
  const [opts, setOpts] = React.useState<any>({});
  const [done, setDone] = React.useState<any>(null);
  const [busy, setBusy] = React.useState(false); // a picture is being drawn
  const [wasmReady, setWasmReady] = React.useState(() => engineApi.isLoaded());
  React.useEffect(() => {
    if (wasmReady) return;
    let alive = true;
    Promise.resolve(engineApi.load()).then(() => { if (alive) setWasmReady(true); }, () => {});
    return () => { alive = false; };
  }, [wasmReady]);
  const o0: any = fmt === 'slv' ? { includeBaselines: true, name: '', ...(opts.slv || {}) } : (fmt === 'ifc' || fmt === 'ifcx') ? { name: '', ...(opts[fmt] || {}) } : withDefaults(fmt, opts[fmt]);
  const setO: any = (patch: any) => { setDone(null); setOpts((s: any) => ({ ...s, [fmt]: { ...(fmt === 'slv' ? { includeBaselines: true, name: '' } : (fmt === 'ifc' || fmt === 'ifcx') ? { name: '' } : withDefaults(fmt, s[fmt])), ...(s[fmt] || {}), ...patch } })); };
  const f: any = fmt === 'slv' ? SLV_FMT : fmt === 'ifc' ? IFC_FMT : fmt === 'ifcx' ? IFCX_FMT : formatById(fmt);
  const onScreen: any = React.useMemo(() => screenTable(app), [rev, fmt]); // eslint-disable-line react-hooks/exhaustive-deps
  const o: any = { ...o0, ...(o0.table === 'gantt' && !onScreen ? { table: 'activities' } : {}) }; // the table as shown only exists while the Gantt tab is open
  const key: any = JSON.stringify(o);
  // the version to export: the open one (default) or any stored version of the same project, loaded and solved on its own
  const rows: any = (app.state && app.state.projRows) || [], active: any = app.projActive ? app.projActive() : null, prow: any = active ? active.project : null;
  const [verId, setVerId] = React.useState('');
  const [other, setOther] = React.useState<any>(null);
  React.useEffect(() => { app.projLoad && app.projLoad(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  React.useEffect(() => {
    if (!verId || !active || String(verId) === String(active.cutoff.id)) { setOther(null); return undefined; }
    let dead: any = false;
    (async () => { try { const c = prow.cutoffs.find((x: any) => String(x.id) === String(verId)), v = await app.projApi.loadVersion(c.id), cpm = api.engine().solveCPM(v.project); if (!dead) setOther({ project: v.project, cpm, startISO: /^\d{4}-\d\d-\d\d/.test(v.startDate || '') ? String(v.startDate).slice(0, 10) : null, label: c.label, file: versionFileName(prow.code, c.ver) }); } catch { if (!dead) setOther(null); } })();
    return () => { dead = true; };
  }, [verId]); // eslint-disable-line react-hooks/exhaustive-deps
  const guest: any = props && props.project;
  const guestCpm: any = React.useMemo(() => { if (!guest) return null; try { const c = api.engine().solveCPM(guest); return c && c.ok ? c : null; } catch { return null; } }, [guest, api]);
  const project: any = other ? other.project : (guest || api.project());
  const model: BimModelSnapshot | undefined = project?.bimModel || project?.ext?.F187?.snapshot || project?.ext?.F12?.ifc?.snapshot;
  const hasModel = !!model?.elements.length;
  const hasOriginal = !!(project?.ext?.F12?.ifc?.sourceBytesBase64 || project?.sourceEnvelope?.sourceBytesBase64 || project?.sourceEnvelope?.ifcText || project?.sourceEnvelope?.ifcxText);
  const te: any = fmt === 'tsv' ? tsvEffective(project, o) : null; // what the export will use: the choice, else the set the project was read from, else Spider's own
  const ctx: any = React.useMemo(() => {
    const x: any = exportCtx(api, o.table === 'gantt' && onScreen && !other ? { table: onScreen } : {});
    if (other) return { ...x, project: other.project, cpm: other.cpm, res: other.cpm, startISO: other.startISO || x.startISO, custom: null, resourceLinks: [], base: other.file, versionLabel: other.label };
    if (guest) { const start = /^\d{4}-\d\d-\d\d/.test(props.startISO || '') ? String(props.startISO).slice(0, 10) : x.startISO; return { ...x, project: guest, cpm: guestCpm || x.cpm, res: guestCpm || x.res, startISO: start, custom: null, resourceLinks: [] }; }
    return x;
  }, [rev, key, onScreen, other, guest, guestCpm, props && props.startISO]); // eslint-disable-line react-hooks/exhaustive-deps
  const report: any = React.useMemo(() => {
    if (fmt === 'slv') {
      const acts: any = (project && project.activities) || [];
      const links: any = acts.reduce((acc: any, a: any) => acc + ((a.preds && a.preds.length) || 0), 0);
      const asg: any = acts.reduce((acc: any, a: any) => acc + Object.keys(a.req || {}).length, 0);
      const base: any = (o.name || (project && project.name) || 'schedule').replace(/[^a-z0-9._-]+/gi, '_');
      return {
        ok: acts.length > 0 || hasModel,
        errors: acts.length || hasModel ? [] : [{ code: 'empty', ids: [], text: 'No model elements or activities to export' }],
        warnings: [],
        lost: [],
        notes: [`SLV1 preserves all ${SLV_DOMAINS.length} domain modules and SourceEnvelope.`],
        carries: { activities: acts.length, links, calendars: Object.keys((project && project.calendars) || {}).length, resources: ((project && project.resources) || []).length, assignments: asg },
        name: base.endsWith('.slv') ? base : base + '.slv',
      };
    }
    if (fmt === 'ifc') {
      const acts: any = (project && project.activities) || [];
      const links: any = acts.reduce((acc: any, a: any) => acc + ((a.preds && a.preds.length) || 0), 0);
      const resCount: any = ((project && project.resources) || []).length;
      const asgCount: any = acts.reduce((acc: any, a: any) => acc + Object.keys(a.req || {}).length, 0);
      const expCount: any = acts.reduce((acc: any, a: any) => acc + (Array.isArray(a.exp) ? a.exp.length : 0), 0);
      const base: any = (o.name || (project && project.name) || 'schedule').replace(/[^a-z0-9._-]+/gi, '_');
      const lost: any = [
        { code: 'ifc-resources', ids: [], text: `${resCount} resource(s) and ${asgCount} assignment(s) are not part of IFC4X3 IfcWorkSchedule task export.` },
        { code: 'ifc-expenses', ids: [], text: `${expCount} activity expense item(s) are not exported to IFC 4.3.` },
      ];
      if (hasModel && model) {
        const boxes = model.elements.filter(element => !element.mesh && element.box).length;
        const noBody = model.elements.filter(element => !element.mesh && !element.box).length;
        lost.push(
          { code: 'ifc-model-fidelity', ids: [], text: 'STEP conversion rebuilds entity references and writes triangle geometry. Parametric solids, materials, styles, source georeferencing, and unsupported relationships require the original model.' },
          { code: 'ifc-property-fidelity', ids: [], text: 'Unsupported classes become base classes or proxies. Complex property values survive as Solvarium text metadata. Type definitions and explicit property or quantity units require the original model.' },
          { code: 'ifc-model-units', ids: [], text: 'The converter writes SI-prefixed length, area, volume and mass units. Download the original model or save an SLV archive for other unit factors.' },
        );
        if (boxes || noBody) lost.push({ code: 'ifc-model-body', ids: [], text: `${boxes} element(s) will use box geometry. ${noBody} element(s) will export without a body.` });
      }
      return {
        ok: acts.length > 0 || hasModel,
        errors: acts.length || hasModel ? [] : [{ code: 'empty', ids: [], text: 'No model elements or activities to export' }],
        warnings: [],
        lost,
        notes: ['IFC4X3_ADD2 STEP 4D schedule (IfcProject, IfcWorkPlan, IfcWorkSchedule, IfcTask, IfcTaskTime, IfcRelSequence, IfcRelNests, IfcWorkCalendar, Pset_SolvariumTaskMeta).'],
        carries: { activities: acts.length, links, calendars: Object.keys((project && project.calendars) || {}).length, resources: 0, assignments: 0 },
        name: base.endsWith('.ifc') ? base : base + '.ifc',
      };
    }
    if (fmt === 'ifcx') {
      const acts: any = (project && project.activities) || [];
      const snap: BimModelSnapshot | null = (project && (project.bimModel || project.ext?.F187?.snapshot || project.ext?.F12?.ifc?.snapshot)) || null;
      const base: any = (o.name || (project && project.name) || 'model').replace(/[^a-z0-9._-]+/gi, '_');
      return {
        ok: acts.length > 0 || !!(snap && snap.elements && snap.elements.length > 0),
        errors: (acts.length || (snap && snap.elements?.length)) ? [] : [{ code: 'empty', ids: [], text: 'No model elements or activities to export' }],
        warnings: [],
        lost: [],
        notes: [`IFCX (${IFCX_PINNED_VERSION}) JSON export preserving IDs, hierarchy, units, geometry, properties, unknown attributes, and schedule metadata.`],
        carries: { activities: acts.length, links: 0, calendars: Object.keys((project && project.calendars) || {}).length, resources: 0, assignments: 0 },
        name: base.endsWith('.ifcx') ? base : base + '.ifcx',
      };
    }
    try { return exportReport(ctx, fmt, o); } catch (e: any) { return { ok: false, errors: [{ code: 'x', ids: [], text: String(e.message || e) }], warnings: [], lost: [], notes: [], carries: {}, name: '' }; }
  }, [ctx, fmt, key, project, wasmReady]); // eslint-disable-line react-hooks/exhaustive-deps
  const convRows: any = React.useMemo(() => {
    if (fmt !== 'msp') return [];
    try { return conversionPreview(ctx, fmt, o); } catch { return []; }
  }, [ctx, fmt, key, wasmReady]); // eslint-disable-line react-hooks/exhaustive-deps
  const par: any = React.useMemo(() => (fmt === 'xer' ? xerParity({ E: api.engine(), startISO: (app.state && app.state.startDate) || undefined }) : null), [fmt, api]); // eslint-disable-line react-hooks/exhaustive-deps
  const res: any = icsResources(project);
  const centres: any = ctx.costCentres ? ctx.costCentres() : [];
  const [pre, setPre] = React.useState<any>(null);
  const preKey: any = fmt + '|' + key + '|' + (other ? other.file : '');
  const hasLev: any = !!(ctx.res && ctx.res.S && ctx.res !== ctx.cpm);
  const tables: any = projectTables(project, null, ctx.startISO);
  const tableOpts: any = [...(onScreen ? [['gantt', t('f12_tbl_screen')]] : []), ['activities', t('f12_tbl_activities')], ['links', t('f12_tbl_links')], ['resources', t('f12_tbl_resources')], ['assignments', t('f12_tbl_assignments')], ['costs', t('f12_tbl_costs')]];
  const tableTitle: any = (id: any) => (id === 'gantt' ? (onScreen && onScreen.title) : tables[id] && tables[id].title);

  const doExport: any = async () => {
    if (fmt === 'slv') {
      const res: any = hasModel || project.rulebookControls ? packProjectToSlv(project) : o.includeBaselines !== false ? exportMultiBaseline(project, 'slv') : encodeSlvDocument(project);
      const outName: any = report.name || res.name || 'schedule.slv';
      download(api, outName, res.bytes, 'application/vnd.solvarium.slv+zip');
      api.log('export', t('f12_title') + ' · ' + f.label, outName);
      let rt: any = null;
      try { const dec = unpackProjectFromSlv(res.bytes); rt = { ok: dec.ok && (dec.project.activities as unknown[]).length === (project.activities || []).length, text: `SLV1 round-trip OK (${(dec.project.activities as unknown[]).length} activities, ${(dec.meta.domains as unknown[] || []).length} domains)` }; } catch (e: any) { rt = { ok: false, text: String(e.message || e) }; }
      setDone({ name: outName, size: res.bytes.length, rt, events: null });
      return;
    }
    if (fmt === 'ifc') {
      const snap: BimModelSnapshot | null = (project && (project.bimModel || project.ext?.F187?.snapshot || project.ext?.F12?.ifc?.snapshot)) || null;
      const outName: any = report.name || 'schedule.ifc';
      if (snap && snap.elements && snap.elements.length > 0) {
        const res = exportModelToIfcStep(snap, project, ctx.res || ctx.cpm, { startISO: ctx.startISO });
        const val = validateIfcOrIfcx(res.bytes, 'ifc');
        if (res.ok && val.ok) {
          download(api, outName, res.text, 'application/x-step');
          api.log('export', t('f12_title') + ' · IFC 4.3', outName);
        }
        setDone({ name: outName, size: res.bytes.length, rt: { ok: val.ok, text: val.ok ? `IFC4X3_ADD2 valid (${val.elementCount} elements, ${val.taskCount} tasks)` : val.errors.join('; ') }, events: null });
        return;
      }
      const res: any = exportProjectToIfc43(project, ctx.res || ctx.cpm, { startISO: ctx.startISO });
      const bytes: any = new TextEncoder().encode(res.ifc);
      download(api, outName, bytes, 'application/x-step');
      api.log('export', t('f12_title') + ' · IFC 4.3', outName);
      let rt: any = null;
      try { const chk = ifc43RoundTripCheck(project, ctx.res || ctx.cpm, { startISO: ctx.startISO }); rt = { ok: chk.ok, text: chk.text }; } catch (e: any) { rt = { ok: false, text: String(e.message || e) }; }
      setDone({ name: outName, size: bytes.length, rt, events: null });
      return;
    }
    if (fmt === 'ifcx') {
      const snap: BimModelSnapshot = (project && (project.bimModel || project.ext?.F187?.snapshot || project.ext?.F12?.ifc?.snapshot)) || {
        format: 'ifcx',
        schema: IFCX_PINNED_VERSION,
        ifcxVersion: IFCX_PINNED_VERSION,
        sourceFile: `${project.name || 'model'}.ifcx`,
        sourceSha256: '',
        units: { length: 1, area: 1, volume: 1, weight: 1000, lengthName: 'METRE' },
        spatial: { id: 'project-root', guid: '', cls: 'IfcProject', name: project.name || 'Solvarium Model', children: [], elementIds: [] },
        elements: [],
        unknownFields: {},
      };
      const outName: any = report.name || 'model.ifcx';
      const res = exportModelToIfcx(snap, project, ctx.res || ctx.cpm, { startISO: ctx.startISO });
      const val = validateIfcOrIfcx(res.bytes, 'ifcx');
      if (res.ok && val.ok) {
        download(api, outName, res.text, 'application/json');
        api.log('export', t('f12_title') + ' · IFCX', outName);
      }
      setDone({ name: outName, size: res.bytes.length, rt: { ok: val.ok, text: val.ok ? `IFCX ${IFCX_PINNED_VERSION} valid (${val.elementCount} elements, ${val.taskCount} tasks)` : val.errors.join('; ') }, events: null });
      return;
    }
    if (fmt === 'xlsx' && o.scope === 'universal') {
      const wb: any = buildUniversalXlsxWorkbook(project);
      const base: any = (o.name || (project && project.name) || 'schedule').replace(/[^a-z0-9._-]+/gi, '_');
      const outName: any = base.endsWith('.xlsx') ? base : base + '.universal.xlsx';
      download(api, outName, wb.bytes, wb.mime);
      api.log('export', t('f12_title') + ' · Universal XLSX', outName);
      setDone({ name: outName, size: wb.bytes.length, rt: { ok: true, text: `Multi-sheet XLSX (TASK ${wb.sheets.TASK.length}, TASKPRED ${wb.sheets.TASKPRED.length}, TASKRSRC ${wb.sheets.TASKRSRC.length}, SLV)` }, events: null });
      return;
    }
    if (MB_FMT.has(fmt) && o.includeBaselines) {
      const res: any = exportMultiBaseline(project, fmt);
      if (res && res.ok) {
        download(api, res.name, res.bytes, res.mime);
        api.log('export', t('f12_title') + ' · Multi-Baseline ' + f.label, res.name);
        setDone({ name: res.name, size: res.bytes.length, rt: { ok: true, text: `Multi-baseline export (${res.baselineCount} baseline(s))` }, events: null });
        return;
      }
    }
    let r; try { r = buildExport(ctx, fmt, o); } catch (e: any) { api.toast(String((e && e.message) || e)); return; } // a writer may refuse with a reason (F-01: a currency without a rate)
    if (!r.ok) { api.toast(t('f12_blocked')); return; }
    if ((r as any).raster) { // PNG / JPEG / PDF: the browser draws the SVG pages
      setBusy(true);
      try { r = await finishRaster(r); } catch (e: any) { api.toast(t('f12_raster_fail', { msg: String((e && e.message) || e) })); return; } finally { setBusy(false); }
    }
    download(api, r.name, r.bytes, r.mime);
    api.log('export', t('f12_title') + ' · ' + f.label, r.name);
    setDone({ name: r.name, size: r.bytes.length, rt: RT_FMT.has(fmt) ? exportRoundTrip(ctx, fmt, o, r) : null, events: r.events });
  };
  const copyAsDocument: any = () => {
    const tb: any = o.table === 'gantt' && onScreen ? onScreen : tables[o.table || 'activities'];
    if (!tb) return;
    const cur: any = f70Get(api), code: any = ('T' + String(cur.docs.length + 1).padStart(2, '0')), doc: any = DS.fromTable(tb, { code });
    f70Set(api, { docs: [...cur.docs, doc] }, t('f12_copy_doc'));
    api.toast(t('f12_copied', { code, n: doc.rows.length }));
  };
  const pick: any = o.resources && o.resources.length ? o.resources : res.map((r: any) => r.id);

  return (
    <div className="c7" data-testid="f12">
      <div className="c7-head"><span className="c7-title">{api.t('ws.imx.xp_win')}</span><span className="c7-sub">{project.name}</span><span className="c7-grow" />
        <Chip kind="na" testid="f12-ref" title={api.t('ws.imx.xp_ref_tip')}>{api.t('ws.imx.xp_ref')}</Chip>
        <Chip kind="info" testid="f12-stamp">{ctx.stamp || t('f12_day_grid')}</Chip></div>
      <Tabs tabs={[['export', api.t('ws.imx.xp_tab_export')], ['ifc', api.t('ws.imx.xp_tab_ifc')]]} value={tab} onChange={setTab} testid="f12-tab" />
      {tab === 'ifc' ? <F12Ifc api={api} /> : <div className="c7-split">
        <nav className="c7-side" aria-label={t('f12_formats')} data-testid="f12-formats">
          {ALL_FORMATS.map((x: any) => <button key={x.id} type="button" className="c7-nav" aria-selected={x.id === fmt} onClick={() => { setFmt(x.id); setDone(null); }} data-testid={'f12-fmt-' + x.id}>{x.label}<small>{x.ext}</small></button>)}
        </nav>
        <div className="c7-main">
          <Sec title={t('f12_options')} testid="f12-options">
            {fmt === 'slv' ? (
              <div data-testid="f12-slv-opts">
                <div className="c7-note">Lossless canonical Solvarium container (SLV1 ZIP+JSON) preserving all 10 domain modules and SourceEnvelope.</div>
                <Check checked={o.includeBaselines !== false} onChange={(v: any) => setO({ includeBaselines: v })} label="Include assigned baselines (Project, Primary, Secondary, Tertiary)" testid="f12-multi-baseline" />
              </div>
            ) : null}
            {fmt === 'ifc' ? (
              <div data-testid="f12-ifc43-opts">
                <div className="c7-note">IFC4X3_ADD2</div>
              </div>
            ) : null}
            {fmt === 'ifcx' ? (
              <div data-testid="f12-ifcx-opts">
                <div className="c7-note">{IFCX_PINNED_VERSION}</div>
              </div>
            ) : null}
            {fmt === 'xer' || fmt === 'p6xml' || fmt === 'json' ? (
              <Check checked={!!o.includeBaselines} onChange={(v: any) => setO({ includeBaselines: v })} label="Include assigned baselines (Multi-Baseline export)" testid="f12-multi-baseline" />
            ) : null}
            <Check checked={(fmt === 'xer' || fmt === 'p6xml') && !!o.keepDates} onChange={(v: any) => setO({ keepDates: v })} off={!(fmt === 'xer' || fmt === 'p6xml')} label={t('f12_xer_keep')} sub={(fmt === 'xer' || fmt === 'p6xml') ? t('f12_xer_keep_sub') : t('f12_xer_keep_off')} testid="f12-xer-keep" />
            {fmt === 'msp' ? (
              <>
                <Check checked={o.links} onChange={(v: any) => setO({ links: v })} label={t('f12_msp_links')} testid="f12-msp-links" />
                <Check checked={o.resources} onChange={(v: any) => setO({ resources: v })} label={t('f12_msp_resources')} testid="f12-msp-resources" />
                <Check checked={o.manual} onChange={(v: any) => setO({ manual: v })} label={t('f12_msp_manual')} testid="f12-msp-manual" />
                <Check checked={o.deadline} onChange={(v: any) => setO({ deadline: v })} label={t('f12_msp_deadline')} sub={t('f12_msp_deadline_sub')} testid="f12-msp-deadline" />
                <Check checked={!!o.spiderCode} onChange={(v: any) => setO({ spiderCode: v })} label={api.t('ws.e4.msp_code')} sub={api.t('ws.e4.msp_code_sub')} testid="f12-msp-spidercode" />
                <div className="c7-row"><label className="c7-lab">{t('f12_msp_cost')}<select value={o.costCentre || ''} onChange={(e: any) => setO({ costCentre: e.target.value })} disabled={!centres.length} data-testid="f12-msp-cost"><option value="">{centres.length ? t('f12_cost_none') : t('f12_msp_cost_off')}</option>{centres.map((c: any) => <option key={c.id} value={c.id}>{c.code} {c.name}</option>)}</select></label>
                  <span className="c7-note">{t('f12_msp_cost_sub')}</span></div>
                <div className="c7-row">
                  <label className="c7-lab">{t('f12_msp_dur')}<select value={o.durFormat} onChange={(e: any) => setO({ durFormat: +e.target.value })} data-testid="f12-msp-dur"><option value={7}>{t('f12_days')}</option><option value={5}>{t('f12_hours')}</option></select></label>
                  <label className="c7-lab">{t('f12_msp_lag')}<select value={o.lagFormat} onChange={(e: any) => setO({ lagFormat: e.target.value === 'auto' ? 'auto' : +e.target.value })} data-testid="f12-msp-lag"><option value={5}>{t('f12_hours')}</option><option value={7}>{t('f12_days')}</option><option value="auto">{t('f12_lag_auto')}</option></select></label>
                </div>
                <div className="c7-row">
                  <label className="c7-lab">{t('f12_msp_mpd')}<input type="number" placeholder="480" value={o.minutesPerDay ?? ''} onChange={(e: any) => setO({ minutesPerDay: e.target.value === '' ? null : +e.target.value })} data-testid="f12-msp-mpd" /><small className="c7-note">{t('f12_mpd_hint')}</small></label>
                  <label className="c7-lab">{t('f12_msp_mpw')}<input type="number" placeholder="2400" value={o.minutesPerWeek ?? ''} onChange={(e: any) => setO({ minutesPerWeek: e.target.value === '' ? null : +e.target.value })} data-testid="f12-msp-mpw" /></label>
                  <label className="c7-lab">{t('f12_msp_dpm')}<input type="number" placeholder="20" value={o.daysPerMonth ?? ''} onChange={(e: any) => setO({ daysPerMonth: e.target.value === '' ? null : +e.target.value })} data-testid="f12-msp-dpm" /></label>
                </div>
              </>
            ) : null}
            {fmt === 'xer' || fmt === 'p6xml' ? (
              <>
                <Check checked={o.cutCodes} onChange={(v: any) => setO({ cutCodes: v })} label={t('f12_xer_cut')} testid="f12-xer-cut" />
                <div className="c7-row" style={{ paddingLeft: 24 }}>
                  <label className="c7-lab">{t('f12_xer_len')}<input type="number" min="1" max="200" value={o.codeLen} disabled={!o.cutCodes} onChange={(e: any) => setO({ codeLen: +e.target.value })} data-testid="f12-xer-len" /></label>
                  <label className="c7-lab">{t('f12_xer_mode')}<select value={o.codeMode} disabled={!o.cutCodes} onChange={(e: any) => setO({ codeMode: e.target.value })} data-testid="f12-xer-mode"><option value="rename">{t('f12_xer_rename')}</option><option value="refuse">{t('f12_xer_refuse')}</option></select></label>
                </div>
                <Check checked={o.resourceLinks} onChange={(v: any) => setO({ resourceLinks: v })} label={t('f12_xer_reslinks')} sub={ctx.resourceLinks.length ? t('f12_xer_reslinks_n', { n: ctx.resourceLinks.length }) : t('f12_xer_reslinks_none')} testid="f12-xer-reslinks" />
                <Check checked={o.unusedLinks} onChange={(v: any) => setO({ unusedLinks: v })} label={t('f12_xer_unused')} sub={t('f12_xer_unused_sub')} testid="f12-xer-unused" />
                <Check checked={!!o.assignments} onChange={(v: any) => setO({ assignments: v })} label={t('f12_xer_asg')} sub={t('f12_xer_asg_sub')} testid="f12-xer-asg" />
                <Check checked={!!o.costs} onChange={(v: any) => setO({ costs: v })} label={t('f12_xer_costs')} sub={t('f12_xer_costs_sub')} testid="f12-xer-costs" />
                <Check checked={!!o.milestones} onChange={(v: any) => setO({ milestones: v })} label={t('f12_xer_ms')} sub={t('f12_xer_ms_sub')} testid="f12-xer-ms" />
                <div className="c7-row"><label className="c7-lab">{th('xr_cost')}<select value={o.costCentre || ''} onChange={(e: any) => setO({ costCentre: e.target.value })} disabled={!centres.length} data-testid="f12-xer-cost"><option value="">{centres.length ? t('f12_cost_none') : t('f12_msp_cost_off')}</option>{centres.map((c: any) => <option key={c.id} value={c.id}>{c.code} {c.name}</option>)}</select></label>
                  <span className="c7-note">{th('xr_cost_sub')}</span></div>
              </>
            ) : null}
            {TABLE_FMT.has(fmt) ? (
              <>
                {fmt === 'xlsx' || fmt === 'csv' || fmt === 'html' ? (
                  <div className="c7-row"><label className="c7-lab">{t('f12_scope')}<select value={o.scope} onChange={(e: any) => setO({ scope: e.target.value })} data-testid="f12-scope">
                    <option value={fmt === 'csv' ? 'schedule' : 'gantt'}>{fmt === 'csv' ? t('f12_scope_schedule') : t('f12_scope_gantt')}</option>
                    {fmt === 'xlsx' ? <option value="universal">Universal Multi-Sheet (TASK / TASKPRED / TASKRSRC / SLV)</option> : null}
                    <option value="table">{t('f12_scope_table')}</option></select></label></div>
                ) : (
                  <div className="c7-row"><label className="c7-lab">{t('f12_scope')}<select value={o.scope} onChange={(e: any) => setO({ scope: e.target.value })} data-testid="f12-scope">
                    <option value="auto">{t('f12_json_auto')}</option><option value="day-grid">{t('f12_json_day')}</option><option value="table">{t('f12_scope_table')}</option></select></label></div>
                )}
                {o.scope === 'table' ? (
                  <div className="c7-row"><label className="c7-lab">{t('f12_table')}<select value={o.table} onChange={(e: any) => setO({ table: e.target.value })} data-testid="f12-table">{tableOpts.map(([v, l]: any) => <option key={v} value={v}>{l}</option>)}</select></label>
                    <span className="c7-note">{o.table === 'gantt' ? t('f12_tbl_screen_n', { n: onScreen ? onScreen.rows.length : 0 }) : t('f12_tbl_n', { n: tables[o.table] ? tables[o.table].rows.length : 0 })}</span>
                    {!onScreen ? <Btn kind="link" onClick={() => api.goTab('gantt')} data-testid="f12-open-gantt">{t('f12_tbl_open_gantt')}</Btn> : null}</div>
                ) : null}
                {fmt === 'csv' ? <div className="c7-row"><b>{th('fl_title')}</b><Check checked={o.codes} onChange={(v: any) => setO({ codes: v })} label={th('fl_codes')} testid="f12-fl-codes" /><Check checked={o.names !== false} onChange={(v: any) => setO({ names: v })} label={th('fl_names')} testid="f12-fl-names" /></div> : null}
                {TABLE_FMT.has(fmt) ? <div className="c7-row" data-testid="f12-text-opts"><Check checked={o.fullValues !== false} onChange={(v: any) => setO({ fullValues: v })} label={api.t('ws.e4.ex_full')} sub={api.t('ws.e4.ex_full_sub')} testid="f12-full-values" /><Check checked={!!o.zeroBlank} onChange={(v: any) => setO({ zeroBlank: v })} label={api.t('ws.e4.ex_zero')} testid="f12-zero-blank" />{o.scope === 'table' && o.table === 'gantt' ? <Check checked={!!o.hiddenCols} onChange={(v: any) => setO({ hiddenCols: v })} label={api.t('ws.e4.ex_hidden')} sub={api.t('ws.e4.ex_hidden_sub')} testid="f12-hidden-cols" /> : null}</div> : null}
                {(fmt === 'xlsx' || fmt === 'csv') && o.scope === 'table' ? <Check checked={!!o.assignmentLevel} onChange={(v: any) => setO({ assignmentLevel: v })} label={th('al_label')} sub={th('al_sub')} testid="f12-assign-level" /> : null}
                <div className="c7-row"><Btn onClick={copyAsDocument} data-testid="f12-copy-doc">{t('f12_copy_doc')}</Btn><span className="c7-note">{t('f12_copy_doc_n')}</span></div>
              </>
            ) : null}
            {fmt === 'tsv' ? (
              <>
                <div className="c7-row">
                  <label className="c7-lab">{t('f13_delim')}<select value={te.delimiter} onChange={(e: any) => setO({ delimiter: e.target.value })} data-testid="f12-tsv-delim"><option value={'\t'}>{t('f13_tab')}</option><option value=",">,</option><option value=";">;</option></select></label>
                  <label className="c7-lab">{t('f13_encoding')}<select value={te.encoding} onChange={(e: any) => setO({ encoding: e.target.value })} data-testid="f12-tsv-enc"><option value="utf-8">UTF-8</option><option value="cp1252">cp1252</option><option value="utf-16le">UTF-16</option></select></label>
                  <label className="c7-lab">{t('f13_dateorder')}<select value={te.dateOrder} onChange={(e: any) => setO({ dateOrder: e.target.value })} data-testid="f12-tsv-order"><option value="MDY">M-D-Y</option><option value="DMY">D-M-Y</option></select></label>
                </div>
                <Check checked={o.minimal} onChange={(v: any) => setO({ minimal: v })} label={t('f13_minimal')} testid="f12-tsv-min" />
                <div className="c7-row"><Btn onClick={() => api.open('F13', { tab: 'export' })} data-testid="f12-open-f13">{t('f12_open_f13')}</Btn></div>
              </>
            ) : null}
            {fmt === 'svg' ? (
              <div className="c7-row"><label className="c7-lab">{t('f65_page')}<select value={o.page} onChange={(e: any) => setO({ page: e.target.value })} data-testid="f12-svg-page"><option value="">{t('f65_page_single')}</option><option value="A3">A3 (1587 px)</option><option value="A1">A1 (3178 px)</option></select></label></div>
            ) : null}
            {fmt === 'png' || fmt === 'jpeg' || fmt === 'pdf' ? (
              <>
                <div className="c7-note">{fmt === 'pdf' ? t('f12_pdf_n') : t('f12_raster_n')}</div>
                <div className="c7-row">
                  {fmt === 'pdf' ? (
                    <>
                      <label className="c7-lab">{t('f12_paper')}<select value={o.paper} onChange={(e: any) => setO({ paper: e.target.value })} data-testid="f12-pdf-paper">{PAPERS.map((p: any) => <option key={p} value={p}>{p}</option>)}</select></label>
                      <label className="c7-lab">{t('f12_orient')}<select value={o.orientation} onChange={(e: any) => setO({ orientation: e.target.value })} data-testid="f12-pdf-orient"><option value="landscape">{t('f12_landscape')}</option><option value="portrait">{t('f12_portrait')}</option></select></label>
                      <label className="c7-lab">{t('f12_fit')}<input type="number" min="0" max="50" step="1" value={o.fitPages} onChange={(e: any) => setO({ fitPages: e.target.value })} data-testid="f12-pdf-fit" /></label>
                    </>
                  ) : <label className="c7-lab">{t('f65_page')}<select value={o.page} onChange={(e: any) => setO({ page: e.target.value })} data-testid="f12-img-page"><option value="">{t('f65_page_single')}</option><option value="A3">A3 (1587 px)</option><option value="A1">A1 (3178 px)</option></select></label>}
                  <label className="c7-lab">{t('f12_scale')}<input type="number" min="0.25" max="4" step="0.25" value={o.scale} onChange={(e: any) => setO({ scale: e.target.value })} data-testid="f12-img-scale" /></label>
                  {fmt !== 'png' ? <label className="c7-lab">{t('f12_quality')}<input type="number" min="0.1" max="1" step="0.05" value={o.quality} onChange={(e: any) => setO({ quality: e.target.value })} data-testid="f12-img-quality" /></label> : null}
                </div>
              </>
            ) : null}
            {fmt === 'ics' ? (
              <>
                <div className="c7-note">{t('f12_ics_n')}</div>
                <div className="c7-row"><label className="c7-lab">{t('f12_ics_scope')}<select value={o.scope} onChange={(e: any) => setO({ scope: e.target.value })} data-testid="f12-ics-scope"><option value="resources">{t('f12_ics_scope_res')}</option><option value="activities">{t('f12_ics_scope_act')}</option></select></label>
                  {o.scope === 'activities' ? <label className="c7-lab">{t('f12_ics_prodid')}<select value={o.prodid} onChange={(e: any) => setO({ prodid: e.target.value })} data-testid="f12-ics-prodid"><option value="solvarium">Solvarium</option><option value="spider">SDPM Layout</option></select></label> : null}</div>
                {o.scope === 'activities' ? null : <div className="c7-row" data-testid="f12-ics-res">{res.map((r: any) => <label key={r.id} className="c7-check"><input type="checkbox" checked={pick.includes(r.id)} onChange={(e: any) => setO({ resources: e.target.checked ? [...pick, r.id] : pick.filter((x: any) => x !== r.id) })} data-testid={'f12-ics-' + r.id} />{r.id} {r.name}</label>)}</div>}
                <div className="c7-row">
                  <label className="c7-lab">{t('f12_from')}<input type="date" value={o.from || ctx.startISO} onChange={(e: any) => setO({ from: e.target.value })} data-testid="f12-ics-from" /></label>
                  <label className="c7-lab">{t('f12_to')}<input type="date" value={o.to || ''} onChange={(e: any) => setO({ to: e.target.value || null })} data-testid="f12-ics-to" /></label>
                  <label className="c7-lab">{t('f12_tz')}<input type="text" placeholder="Asia/Jakarta" value={o.tz} onChange={(e: any) => setO({ tz: e.target.value })} data-testid="f12-ics-tz" /></label>
                </div>
                <div className="c7-row"><label className="c7-lab">{t('f12_ics_dates')}<select value={o.dates} onChange={(e: any) => setO({ dates: e.target.value })} data-testid="f12-ics-dates"><option value="auto">{t('f12_dates_auto')}</option><option value="cpm">{t('f12_dates_cpm')}</option><option value="levelled" disabled={!hasLev}>{t('f12_dates_lev')}{hasLev ? '' : ' (' + t('f12_dates_nolev') + ')'}</option></select></label></div>
                {o.scope === 'activities' ? null : <Check checked={o.zip} onChange={(v: any) => setO({ zip: v })} label={t('f12_ics_zip')} testid="f12-ics-zip" />}
                {o.scope === 'activities' ? null : <IcsPreview rows={pick.length ? icsPreview(ctx, pick[0], ({ from: o.from || ctx.startISO, to: o.to, sched: icsSched(ctx, o.dates) } as any)) : []} name={(res.find((r: any) => r.id === pick[0]) || {}).name || pick[0]} t={t} />}
              </>
            ) : null}
            {fmt === 'html' && o.scope !== 'table' ? <><div className="c7-note">{t('f12_html_n')}</div><Check checked={o.interactive} onChange={(v: any) => setO({ interactive: v })} label={t('f12_html_interactive')} sub={t('f12_html_interactive_sub')} testid="f12-html-interactive" /></> : null}
          </Sec>

          <Sec title={t('f12_report')} kind={report.errors.length ? 'bad' : report.warnings.length || report.lost.length ? 'warn' : 'good'} testid="f12-report" right={<Chip kind={report.ok ? (par && par.counts.dropped && !report.warnings.length ? 'warn' : 'good') : 'bad'} testid="f12-status">{report.ok ? (report.warnings.length ? t('f12_ok_warn', { n: report.warnings.length }) : par && par.counts.dropped ? '! ' + api.t('ws.imx.xp_ok_dropped', { n: par.counts.dropped }) : t('f12_ok')) : t('f12_errors', { n: report.errors.length })}</Chip>}>
            <div className="c7-kpis" data-testid="f12-carries">
              <Kpi label={t('f12_k_acts')} value={report.carries.activities ?? '-'} testid="f12-k-acts" /><Kpi label={t('f12_k_links')} value={report.carries.links ?? '-'} testid="f12-k-links" />
              <Kpi label={t('f12_k_cals')} value={report.carries.calendars ?? '-'} /><Kpi label={t('f12_k_res')} value={report.carries.resources ?? '-'} /><Kpi label={t('f12_k_asg')} value={report.carries.assignments ?? '-'} />
            </div>
            <div className="c7-row" style={{ marginTop: 8 }}>
              <label className="c7-lab">{t('f12_file_name')}<input type="text" value={o.name || ''} placeholder={t('f12_name_auto')} onChange={(e: any) => setO({ name: e.target.value })} data-testid="f12-name-edit" /></label>
              {prow && prow.cutoffs.length > 1 ? <label className="c7-lab">{t('f12_version')}<select value={String(verId || (active ? active.cutoff.id : ''))} onChange={(e: any) => { setVerId(e.target.value); setDone(null); }} data-testid="f12-version">{prow.cutoffs.slice().sort((a: any, b: any) => b.ver - a.ver).map((c: any) => <option key={c.id} value={String(c.id)}>{c.label}{active && String(active.cutoff.id) === String(c.id) ? ' (' + t('f12_open_version') + ')' : ''}</option>)}</select></label> : null}
            </div>
            <div className="c7-note" style={{ marginTop: 4 }} data-testid="f12-name">{t('f12_file')}: <span className="c7-mono">{report.name}</span>{other ? ' · ' + other.label : ''}</div>
            {report.notes.map((n: any, i: any) => <div key={i} className="c7-note" data-testid="f12-note">· {n}</div>)}
          </Sec>
          {fmt === 'msp' ? <ConversionPreview rows={convRows} t={t} /> : null}
          <Findings list={report.errors} title={t('f12_errors_h')} kind="bad" testid="f12-err" />
          <Findings list={report.warnings} title={t('f12_warnings_h')} kind="warn" testid="f12-warn" />
          <Findings list={report.lost} title={t('f12_lost_h')} kind="warn" testid="f12-lost" />
          {par ? <F12Parity api={api} r={par} /> : null}

          <div className="c7-row">
            <Btn kind="primary" disabled={!report.ok || busy || ((fmt === 'ifcx' || (fmt === 'ifc' && hasModel)) && !wasmReady)} aria-describedby={report.ok ? undefined : 'f12-blocked-why'} onClick={doExport} data-testid="f12-export">{t('f12_export', { ext: f.ext })}</Btn>
            {hasOriginal && (fmt === 'slv' || fmt === 'ifc' || fmt === 'ifcx') ? <Btn data-testid="f12-model-source" onClick={() => {
              const source = recoverModelSource(project);
              if (source) download(api, source.filename, new Uint8Array(source.bytes));
            }}>Download original model</Btn> : null}
            {RT_FMT.has(fmt) && fmt !== 'slv' && fmt !== 'ifc' && fmt !== 'ifcx' ? <Btn onClick={() => setPre({ key: preKey, r: exportPreCheck(ctx, fmt, o) })} data-testid="f12-precheck">{t('f12_pre_run')}</Btn> : null}
            {done && RT_FMT.has(fmt) ? <Btn onClick={() => {
              if (fmt === 'slv') {
                const enc: any = o.includeBaselines !== false ? exportMultiBaseline(project, 'slv') : encodeSlvDocument(project);
                const dec: any = decodeSlvDocument(enc.bytes);
                setDone((d: any) => ({ ...d, rt: { ok: dec.ok && dec.project.activities.length === (project.activities || []).length, text: `SLV1 round-trip OK (${dec.project.activities.length} activities, ${dec.meta.domains.length} domains)` } }));
              } else if (fmt === 'ifc') {
                const chk: any = ifc43RoundTripCheck(project, ctx.res || ctx.cpm, { startISO: ctx.startISO });
                setDone((d: any) => ({ ...d, rt: { ok: chk.ok, text: chk.text } }));
              } else {
                setDone((d: any) => ({ ...d, rt: exportRoundTrip(ctx, fmt, o, buildExport(ctx, fmt, o)) }));
              }
            }} data-testid="f12-rt-run">{t('f12_rt_run')}</Btn> : null}
          </div>
          {!report.ok ? <div className="c7-note bad" id="f12-blocked-why" role="status" data-testid="f12-blocked-why">{report.errors.length === 1 ? t('f12_blocked_why_1', { first: report.errors[0].text }) : t('f12_blocked_why', { n: report.errors.length, first: report.errors[0].text })}</div> : null}
          {pre && pre.key === preKey && RT_FMT.has(fmt) ? <PreCheck r={pre.r} t={t} /> : null}
          {done ? (
            <Sec title={t('f12_written')} kind={done.rt && done.rt.ok === false ? 'warn' : 'good'} testid="f12-done">
              <div data-testid="f12-written">{t('f12_written_line', { name: done.name, kb: Math.max(1, Math.round(done.size / 1024)) })}</div>
              {done.events != null ? <div className="c7-note" data-testid="f12-events">{t('f12_ics_events', { n: done.events })}</div> : null}
              {done.rt ? <div data-testid="f12-rt" style={{ marginTop: 6 }}><Chip kind={done.rt.ok ? 'good' : done.rt.ok === false ? 'bad' : 'na'}>{t('f12_rt')}</Chip> <span data-testid="f12-rt-text">{done.rt.text}</span></div> : null}
            </Sec>
          ) : null}
        </div>
      </div>}
    </div>
  );
}

function IcsPreview({ rows, name, t }: any) {
  if (!rows.length) return null;
  return (
    <div className="c7-sec" data-testid="f12-ics-preview" style={{ marginTop: 6 }}>
      <h4>{t('f12_ics_prev', { name, n: rows.length })}</h4>
      <table className="c7-tbl"><thead><tr><th>{t('f12_prev_day')}</th><th>{t('f12_prev_interval')}</th><th>SUMMARY</th><th>VEVENT</th></tr></thead>
        <tbody>{rows.map((r: any) => <tr key={r.day} data-testid={'f12-prev-' + r.day}><td className="c7-mono">{r.day}</td><td className="c7-mono">{r.intervals.join(', ') || '-'}</td><td>{r.event ? r.summary : t('f12_prev_nonwork')}</td><td>{r.event ? r.intervals.length : 0}</td></tr>)}</tbody></table>
    </div>
  );
}
function ConversionPreview({ rows, t }: any) {
  if (!rows.length) return null;
  return (
    <Sec title={t('f12_conv')} testid="f12-conv">
      <table className="c7-tbl"><thead><tr><th>{t('f12_conv_what')}</th><th>{t('f12_conv_id')}</th><th>{t('f12_conv_sm')}</th><th>{t('f12_conv_file')}</th></tr></thead>
        <tbody>{rows.map((r: any) => <tr key={r.kind} data-testid={'f12-conv-' + r.kind}><td>{t('f12_conv_' + r.kind)}</td><td className="c7-mono">{r.id}</td><td>{r.schedmate}</td><td className="c7-mono">{r.written}</td></tr>)}</tbody></table>
    </Sec>
  );
}
function PreCheck({ r, t }: any) {
  const c: any = r.counts;
  return (
    <Sec title={t('f12_pre')} kind={r.ok ? 'good' : 'warn'} testid="f12-pre" right={<Chip kind={r.ok ? 'good' : r.ok === false ? 'bad' : 'na'} testid="f12-pre-status">{r.ok ? t('f12_pre_ok') : r.ok === false ? t('f12_pre_bad') : t('f12_pre_na')}</Chip>}>
      {c ? <div className="c7-kpis">{['activities', 'links', 'durations', 'lags'].map((k: any) => <Kpi key={k} label={t('f12_pre_' + k)} value={c[k]} testid={'f12-pre-' + k} />)}</div> : null}
      <div className="c7-note" data-testid="f12-pre-text">{r.text}</div>
    </Sec>
  );
}
