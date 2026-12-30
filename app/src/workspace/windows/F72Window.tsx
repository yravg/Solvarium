// F72 Time-location chart (line of balance) and 2D zones. Segments from (X start, activity start) to (X finish, activity finish) against a location axis,
// series by field value with a colour and a line form, team clashes where two series cross, a scrub date shared with the Gantt playback, axis setup, and 2D
// zones coloured by status at the scrub date. The maths is in workspace/logic/lob.js; the setup and the zones are saved on the project (ext.F72).
import React from 'react';
import { lobBalance } from '../logic/lobBalance.ts';
import { fieldCatalog, setupOf, lobModel, lobScene, lobSvg, lobPrintHtml, zoneStatus, zonesFromPoints, autoPlaceByZone, LINE_FORMS, STATUS_COLORS } from '../logic/lob.ts';
import { download } from '../../analysis/quality/xlsx.ts';
import F72Library from './F72Library.tsx';
import * as ED from '../logic/lobEdit.ts';
import * as ZE from '../logic/zoneEdit.ts';
import { LOC_TEMPLATES, generateLocations, layoutsOf, snapshotLayout, applyLayout, removeLayout, renameLayout } from '../logic/lobAi.ts';
import { bestEffort } from '../../util/safe.js';
import ui6 from '../../i18n/ws/ui6.json' with { type: 'json' };
import { drivingPreds } from '../../analysis/forensics/windows.ts';
import { printHtml } from './c08kit.tsx';
import { addStrings } from '../../i18n/index.js';
import strings from '../../i18n/ws/pl2o.json' with { type: 'json' };
import ugw from '../../i18n/ws/ugw.json' with { type: 'json' };
import { Seg, Field, NumInput, Badge, Section, WinFrame, inputStyle, C, mono, useAppRev, useViewer, thStyle, tdStyle } from './c03ui.tsx';
import boards from '../../i18n/ws/boards.json' with { type: 'json' };
import { keyActivate } from '../../util/keyActivate.ts';
import { confirmDialog, promptDialog } from '../../util/appDialog.ts';
import type { WinWindowProps } from './winApi.ts';

const fmtN: any = (v: any) => String(Math.round(v * 100) / 100).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
const DAY: any = 86400000;
const STATUSES: any = ['notstarted', 'inprogress', 'complete', 'delayed'];
addStrings(strings); addStrings(ui6); addStrings(ugw); addStrings(boards);
const ZONE_GLYPH: any = { notstarted: '\u25cb', inprogress: '\u25d0', complete: '\u2713', delayed: '!' }; // G-05: a status is never colour alone
const zoneCode: any = (i: any) => 'Z' + (i + 1);
const noteBox: any = { display: 'flex', gap: 8, alignItems: 'flex-start', fontSize: 11.5, padding: '8px 10px', border: '1px solid #D9A441', borderRadius: 8, background: 'var(--warn-soft)', color: 'var(--warn-ink)' }; // board G-05 Viewer / Overlap card
const srOnly: any = { position: 'absolute', width: 1, height: 1, margin: -1, overflow: 'hidden', clip: 'rect(0 0 0 0)', whiteSpace: 'nowrap' };
const CURSORS: any = { nw: 'nwse-resize', se: 'nwse-resize', ne: 'nesw-resize', sw: 'nesw-resize', n: 'ns-resize', s: 'ns-resize', e: 'ew-resize', w: 'ew-resize' };

const TL_REQUEST: any = 'Make a TL chart from this schedule'; // the chat parser reads English (workspace/logic/chatWire.js)

export default function F72Window({ api, props }: WinWindowProps) {
  const t: any = api.t, app: any = api.app;
  const [project] = useAppRev(api) as any;
  const viewer: any = useViewer(api);
  const view: any = (props && props.view) || 'timeloc'; // UI-003: 'combined' = chart over the activity table, 'map' = the 2D plan
  const [tab, setTab] = React.useState((props && props.tab) || (view === 'map' ? '2d' : 'chart'));
  const [snapStep, setSnapStep] = React.useState(0), [edit, setEdit] = React.useState(false), [edTab, setEdTab] = React.useState('activities'), [drag, setDrag] = React.useState<any>(null), [ov, setOv] = React.useState('none');
  const [nb, setNb] = React.useState<any>({ name: '', x1: '', x2: '', t1: '', t2: '', series: '' }), [nbBad, setNbBad] = React.useState(false), svgRef = React.useRef<any>(null);
  const [hover, setHover] = React.useState<any>(null);
  const picked: any = (l: any) => l.kind === 'seg' && api.selection().includes(l.id.slice(4));
  const [selZone, setSelZone] = React.useState<any>(null);
  const [draw, setDraw] = React.useState(false);
  const [rub, setRub] = React.useState<any>(null);
  // G-05: the snap value is a viewer preference (ASSUMED: not saved with the project); zg = the zone rect while a handle or the body is dragged
  const [zSnap, setZSnap] = React.useState(() => { try { const raw: any = localStorage.getItem('airl.f72.zoneSnap'); const v: any = raw == null ? 0 : +raw; return ZE.SNAPS.includes(v) ? v : 0; } catch { return 0; } });
  const [zg, setZg] = React.useState<any>(null), [zNote, setZNote] = React.useState<any>(null), [zField, setZField] = React.useState<any>(null), importRef = React.useRef<any>(null); // zField = the typed X / Y / W / H that was corrected (red border)
  React.useEffect(() => { setZNote(null); setZField(null); }, [selZone]);
  const [layoutName, setLayoutName] = React.useState('');
  const ext: any = (project && project.ext) || {};
  const f72: any = ext.F72 || {};
  const setup: any = setupOf(ext);
  const w: any = app.whyPlan();
  const plan: any = w ? w.plan : null;
  const critical: any = project && plan ? app.critSet({ kind: 'cpm' }) : new Set();
  const fmt: any = (d: any) => app.fmtDate(d);
  const tc: any = (app.state.an && app.state.an.timecost) || {};
  const t1: any = plan ? Math.max(...(Object.values(plan.F || {}) as any), 1) : 1, t0: any = project ? project.dataDate | 0 : 0;
  const scrub: any = tc.playT == null ? null : Math.max(0, Math.min(t1, tc.playT));
  const day: any = scrub != null ? scrub : t0;
  const cat: any = project ? fieldCatalog(project, ext) : { numeric: [], text: [] };
  // TLC-008: the drivers come from the CPM of the plan on screen, so a schedule edit moves them with the blocks
  const driving: any = () => { const r = { project, cpm: w.cpm, byId: new Map(project.activities.map((a: any) => [a.id, a])) }; return (id: any) => { try { return drivingPreds(r, id); } catch { return []; } }; };
  // REC-034: the overlay is the second plan (a scenario, or the Gantt change baseline) drawn behind the live blocks
  const ghost: any = React.useMemo(() => {
    if (!project || ov === 'none') return null;
    if (ov === 'baseline') return app.changeBaseline ? ED.ghostFromBaseline(project, app.changeBaseline, setup, ext) : null;
    const sc: any = (app.scenarios || []).find((s: any) => s.id === ov); if (!sc) return null;
    const p: any = { ...sc.project, calendars: project.calendars };
    let res: any = null; try { const r = app.levelPlan(sc.order && sc.order.length ? sc.order : app.E.makeOrder(p, 'LST'), p); res = r && r.ok ? r : null; } catch { res = null; }
    if (!res) res = app.E.solveCPM(p);
    return ED.ghostSegments(p, res, setup, ext);
  }, [project, ov, f72, app.scenRev, plan]); // eslint-disable-line react-hooks/exhaustive-deps
  const model: any = React.useMemo(() => (project && plan ? lobModel(project, plan, setup, ext, { fmt, critical, day: scrub, driving: setup.drivers && w.cpm ? driving() : null, ghost }) : null), [project, plan, f72, scrub, ghost]); // eslint-disable-line react-hooks/exhaustive-deps
  const bal: any = setup.balance && model ? lobBalance(model, { day, buffer: setup.buffer }) : null; // LOB: production rates, buffers and the quantities at the scrub date
  const scene: any = model ? lobScene(model, { width: 900, height: 560, scrub, balance: bal, title: (project.name || '') + ' · ' + t('ws.f72.title') }) : null;

  // handlers read the latest saved record, not the one of the last render, so two quick edits never overwrite each other
  const latest: any = () => api.ext('F72') || {};
  // any edit of the setup marks the picked layout as modified (layoutId null) unless the patch names one (apply / snapshot)
  const save: any = (patch: any, label: any) => { if (!viewer) api.setExt('F72', { ...latest(), layoutId: null, ...patch }, label || t('ws.f72.title')); };
  const dayOfIso: any = (iso: any) => Math.round((Date.parse(iso + 'T00:00:00Z') - app.startUTC()) / DAY);
  const isoOfDay: any = (d: any) => new Date(app.startUTC() + Math.max(0, d) * DAY).toISOString().slice(0, 10);
  const put: any = (patch: any) => app.setState((s: any) => ({ an: { ...s.an, timecost: { ...(s.an.timecost || {}), playDay0: s.startDate, playEnd: t1, playMs: 1000, ...patch } } }));
  const play: any = () => { // reads the playback state now: this window re-renders only once a second, so the render's tc / scrub can be a tick old
    const c: any = (app.state.an && app.state.an.timecost) || {}, now: any = c.playT == null ? null : Math.max(0, Math.min(t1, c.playT));
    put(c.playing ? { playing: false, playT: now == null ? t0 : now } : { playing: true, playT: now == null || now >= t1 ? 0 : now, playStep: c.playStep || 7 });
  };
  const step: any = tc.playStep || 7;
  // LOB-002: Play / Reset / time per second, shared by the time-location and the 2D view (one playback clock, an.timecost)
  const playCtl: any = (
    <>
      <button type="button" className="btn ink" data-testid="f72-play-btn" onClick={play}>{tc.playing ? t('ws.f72.pause') : t('ws.f72.play')}</button>
      <button type="button" className="btn" data-testid="f72-reset" onClick={() => app.setState((s: any) => ({ an: { ...s.an, timecost: { ...(s.an.timecost || {}), playing: false, playT: null } } }))}>{t('ws.f72.reset')}</button>
      <label style={{ fontSize: 11.5, display: 'flex', alignItems: 'center', gap: 6 }}>{t('ws.f72.per_second')}
        <select data-testid="f72-rate" style={inputStyle} value={step} onChange={(e: any) => put({ playStep: +e.target.value })}>{[[1, t('ws.f72.r_day')], [7, t('ws.f72.r_week')], [14, t('ws.f72.r_2weeks')], [30, t('ws.f72.r_month')]].map(([v, l]: any) => <option key={v} value={v}>{l}</option>)}</select>
      </label>
    </>
  );

  const setStyle: any = (v: any, patch: any) => { if (patch.color) patch = { ...patch, color: patch.color.toUpperCase() }; const ss = latest().seriesStyle || {}; save({ seriesStyle: { ...ss, [v]: { ...(ss[v] || {}), ...patch } } }, t('ws.f72.series')); };
  const setPoint: any = (i: any, patch: any) => save({ points: setupOf({ F72: latest() }).points.map((p: any, k: any) => (k === i ? { ...p, ...patch } : p)) }, t('ws.f72.points'));
  const setDelivery: any = (i: any, patch: any) => save({ deliveries: setupOf({ F72: latest() }).deliveries.map((p: any, k: any) => (k === i ? { ...p, ...patch } : p)) }, t('ws.f72.deliveries'));
  const setRef: any = (i: any, patch: any) => save({ refs: setupOf({ F72: latest() }).refs.map((p: any, k: any) => (k === i ? { ...p, ...patch } : p)) }, t('ws.f72.refs'));
  const fname: any = (x: any) => String(project.name || 'project').replace(/[^A-Za-z0-9._-]+/g, '_') + '-time-location.' + x;
  const exportSvg: any = () => { if (scene) download(fname('svg'), lobSvg(scene), 'image/svg+xml'); };
  const exportPdf: any = () => { if (scene) printHtml(lobPrintHtml(scene, (project.name || '') + ' · ' + t('ws.f72.title'))); };
  const exportPng: any = () => {
    if (!scene) return;
    const img: any = new Image();
    img.onload = () => { // twice the size on screen, so the picture stays sharp in a report
      const c: any = document.createElement('canvas'); c.width = scene.width * 2; c.height = scene.height * 2;
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      c.toBlob((b: any) => { if (b) b.arrayBuffer().then((buf: any) => download(fname('png'), new Uint8Array(buf), 'image/png')); else api.toast(t('ws.f72.png_fail')); }, 'image/png');
    };
    img.onerror = () => api.toast(t('ws.f72.png_fail'));
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(lobSvg(scene));
  };

  // the data grid: F72 fields kept on the project
  const fields: any = f72.fields || {};
  const setFieldVal: any = (key: any, id: any, val: any, meta: any) => {
    const fl: any = latest().fields || {}, cur: any = fl[key] || { name: meta.name, ...(meta.text ? { text: true } : {}), values: {} };
    const values: any = { ...cur.values }; if (val === '' || val == null) delete values[id]; else values[id] = val;
    save({ fields: { ...fl, [key]: { ...cur, values } } }, t('ws.f72.tab_data'));
  };
  const fillZones: any = () => {
    const ap: any = autoPlaceByZone(project);
    save({ fields: { ...fields, xs: { name: (fields.xs && fields.xs.name) || t('ws.f72.x_start'), values: { ...((fields.xs && fields.xs.values) || {}), ...ap.xs } }, xf: { name: (fields.xf && fields.xf.name) || t('ws.f72.x_finish'), values: { ...((fields.xf && fields.xf.values) || {}), ...ap.xf } } }, xStart: 'xs', xFinish: 'xf', xMin: 0, xMax: 300, series: setup.series === 'wbs' || setup.series === 'res' ? setup.series : 'wbs', points: setup.points.length ? setup.points : [{ x: 150, caption: t('ws.f72.zone_b') }] }, t('ws.f72.fill_zones'));
  };
  const canFill: any = project ? Object.keys(autoPlaceByZone(project).xs).length > 0 : false;
  // Generate by AI: one-shot templates (lobAi.js); the model proposes, the planner reviews the table, every cell stays editable
  const mdl: any = app.modelChatOf ? app.modelChatOf() : null;
  const [ai, setAi] = React.useState({ open: false, tpl: 'linear', extra: '', busy: false, msg: '' });
  const genAi: any = async () => {
    setAi((a: any) => ({ ...a, busy: true, msg: t('ws.f72.ai_busy', { model: mdl.name }) }));
    const r: any = await generateLocations(project, latest(), ai.tpl, ai.extra, mdl.chat, { xs: t('ws.f72.x_start'), xf: t('ws.f72.x_finish'), team: t('ws.f72.team') });
    if (r.patch) { const tpl = LOC_TEMPLATES.find((x: any) => x.id === ai.tpl); save({ ...r.patch, ...snapshotLayout(latest(), t('ws.f72.layout_ai_name', { tpl: t('ws.f72.ai_tpl_' + (tpl ? tpl.id : 'custom')), at: new Date().toLocaleString() }), 'ai', r.patch) }, t('ws.f72.ai_btn')); }
    setAi((a: any) => ({ ...a, busy: false, msg: r.patch ? t('ws.f72.ai_done', { n: r.n, p: r.points, model: mdl.name }) : r.error === 'unreadable' || r.error === 'empty' ? t('ws.f72.ai_' + r.error) : t('ws.f72.ai_fail', { e: r.error }) }));
  };

  // saved layouts (top bar): the AI saves one per run, the planner saves the manual state; pick one to put it on screen
  const layouts: any = layoutsOf(latest()), layoutId: any = latest().layoutId || '';
  const pickLayout: any = (id: any) => { const p = applyLayout(latest(), id); if (p) save(p, t('ws.f72.layout_open', { name: layouts.find((l: any) => l.id === id).name })); };
  const saveLayout: any = () => { const name = layoutName.trim() || t('ws.f72.layout_manual_name', { at: new Date().toLocaleString() }); save(snapshotLayout(latest(), name, 'manual'), t('ws.f72.layout_save')); setLayoutName(''); };
  const renameCur: any = async () => { const l = layouts.find((x: any) => x.id === layoutId); const name = l && (await promptDialog({ title: t('ws.dlg.layout_name_title'), message: t('ws.f72.layout_name_q'), defaultValue: l.name, confirmLabel: t('ws.dlg.save'), testid: 'f72-layout-rename' })); if (name != null && name.trim()) save({ ...renameLayout(latest(), layoutId, name), layoutId }, t('ws.f72.layout_rename')); };
  const deleteCur: any = async () => { const l = layouts.find((x: any) => x.id === layoutId); if (l && (await confirmDialog({ title: t('ws.f72.layout_delete'), message: t('ws.f72.layout_delete_q', { name: l.name }), confirmLabel: t('ws.dlg.delete'), tone: 'danger', testid: 'f72-layout-delete' }))) save(removeLayout(latest(), layoutId), t('ws.f72.layout_delete')); };

  // 2D zones
  const zones: any = setup.zones;
  const saveZones: any = (z: any, label: any) => save({ zones: z }, label || t('ws.f72.tab_2d'));
  const zoneRows: any = zones.map((z: any) => ({ z, st: plan ? zoneStatus(z, project, plan, day) : { status: 'notstarted', pct: 0, planned: 0, actual: null } }));
  const svgPt: any = (e: any, el: any) => { const r = el.getBoundingClientRect(); return { x: ((e.clientX - r.left) / r.width) * 100, y: ((e.clientY - r.top) / r.height) * 60 }; };
  const onPlanDown: any = (e: any) => {
    if (!draw || viewer) return;
    const el: any = e.currentTarget, p0: any = svgPt(e, el); setRub({ x: p0.x, y: p0.y, w: 0, h: 0 });
    const move: any = (ev: any) => { const p = svgPt(ev, el); setRub({ x: Math.min(p0.x, p.x), y: Math.min(p0.y, p.y), w: Math.abs(p.x - p0.x), h: Math.abs(p.y - p0.y) }); };
    const up: any = (ev: any) => {
      window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up);
      const p: any = svgPt(ev, el), r: any = { x: Math.min(p0.x, p.x), y: Math.min(p0.y, p.y), w: Math.abs(p.x - p0.x), h: Math.abs(p.y - p0.y) };
      setRub(null);
      if (r.w < 3 || r.h < 3) return;
      let n: any = 1; while (zones.some((z: any) => z.id === 'z' + n)) n++;
      const nz: any = { id: 'z' + n, name: t('ws.f72.zone') + ' ' + n, source: 'drawn', rect: { x: Math.round(r.x * 10) / 10, y: Math.round(r.y * 10) / 10 * (100 / 60), w: Math.round(r.w * 10) / 10, h: Math.round(r.h * (100 / 60) * 10) / 10 }, acts: [] };
      saveZones([...zones, nz], t('ws.f72.draw_zone')); setSelZone(nz.id); setDraw(false);
    };
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up);
  };
  const zonesNow: any = () => setupOf({ F72: latest() }).zones;
  const patchZone: any = (id: any, patch: any, label: any) => saveZones(zonesNow().map((z: any) => (z.id === id ? { ...z, ...patch } : z)), label);
  // G-05 Select and edit: needs a calculated plan (the status at the scrub date), not a viewer; every change is one undo step
  const editOk: any = !viewer && !!plan;
  const setSnap: any = (v: any) => { setZSnap(v); try { localStorage.setItem('airl.f72.zoneSnap', String(v)); } catch (e: any) { bestEffort('F72 zone snap: storage blocked, kept for this session')(e); } };
  const commitRect: any = (id: any, rect: any, note: any, field: any) => {
    const f: any = ZE.fitRect(rect), z: any = zonesNow().find((q: any) => q.id === id);
    const nt: any = note !== undefined ? note : f.note; setZNote(nt); setZField(nt ? field || null : null);
    if (z && ['x', 'y', 'w', 'h'].some((k: any) => z.rect[k] !== f.rect[k])) patchZone(id, { rect: f.rect }, t('ws.f72.zone_edit'));
  };
  const startZoneDrag: any = (e: any, z: any, handle: any) => {
    if (!editOk || draw || e.button > 0) return;
    e.stopPropagation(); setSelZone(z.id); try { window.getSelection()?.removeAllRanges(); } catch (err: any) { bestEffort('F72 zone drag: no text selection to clear')(err); } // a text selection under the pointer would start a native drag and cancel ours
    const box: any = e.currentTarget.ownerSVGElement.getBoundingClientRect(), x0: any = e.clientX, y0: any = e.clientY, base: any = z.rect; let cur: any = null;
    const move: any = (ev: any) => {
      const dx: any = (ev.clientX - x0) / box.width * 100, dy: any = (ev.clientY - y0) / box.height * 100;
      cur = handle ? ZE.resizeRect(base, handle, dx, dy, zSnap) : ZE.moveRect(base, dx, dy, zSnap); setZg({ id: z.id, rect: cur.rect });
    };
    const up: any = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); setZg(null); if (cur) commitRect(z.id, cur.rect, cur.note); };
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up);
  };
  const onZoneKey: any = (e: any, z: any) => {
    if (!editOk || draw) return;
    if (e.key === 'Delete') { e.preventDefault(); saveZones(zonesNow().filter((q: any) => q.id !== z.id), t('ws.f72.remove')); setSelZone(null); return; }
    const cur: any = zonesNow().find((q: any) => q.id === z.id), n: any = cur && ZE.nudgeRect(cur.rect, e.key, { alt: e.altKey, shift: e.shiftKey }, zSnap);
    if (n) { e.preventDefault(); commitRect(z.id, n.rect, n.note); }
  };
  const toggleAct: any = (zid: any, aid: any) => { const z = zonesNow().find((q: any) => q.id === zid); if (z) patchZone(zid, { acts: z.acts.includes(aid) ? z.acts.filter((x: any) => x !== aid) : [...z.acts, aid] }); };
  const importZones: any = (file: any) => {
    const rd: any = new FileReader();
    rd.onload = () => {
      try {
        const arr: any = JSON.parse(String(rd.result)), list: any = Array.isArray(arr) ? arr : arr.zones;
        const norm: any = setupOf({ F72: { zones: (list || []).map((q: any, i: any) => ({ id: q.id ? String(q.id) : 'i' + (i + 1), name: q.name, source: 'imported', rect: q.rect || { x: q.x, y: q.y, w: q.w, h: q.h }, acts: q.acts })) } }).zones;
        if (!norm.length) { api.toast(t('ws.f72.import_none')); return; }
        const keep: any = zones.filter((z: any) => !norm.some((n: any) => n.id === z.id));
        saveZones([...keep, ...norm], t('ws.f72.import_zones'));
      } catch { api.toast(t('ws.f72.import_bad')); }
    };
    rd.readAsText(file);
  };
  const sz: any = zones.find((z: any) => z.id === selZone) || null;
  const th: any = { ...thStyle, textAlign: 'left' }, td: any = { ...tdStyle, textAlign: 'left', fontFamily: 'inherit', fontSize: 12 };
  const ncol: any = (k: any) => cat.numeric.find((f: any) => f.key === k);

  // TLC-006: a drag on the chart changes the LOCATION of a block, never its dates. A handle moves one end, the body moves both.
  const lines: any = scene ? scene.lines.map((l: any) => (drag && l.id === 'seg-' + drag.id ? { ...l, x1: Math.max(scene.plot.x, Math.min(scene.plot.x + scene.plot.w, scene.X(drag.xs))), x2: Math.max(scene.plot.x, Math.min(scene.plot.x + scene.plot.w, scene.X(drag.xf))) } : l)) : [];
  const commitLoc: any = (id: any, loc: any) => {
    if (id.startsWith('free:')) save({ free: ED.patchFree(setup.free, id.slice(5), { x1: loc.xs, x2: loc.xf }) }, t('ws.ui6.ed_title'));
    else save({ fields: ED.fieldsWith(latest().fields || {}, setup, id, loc) }, t('ws.ui6.ed_title'));
  };
  const startDrag: any = (e: any, l: any, mode: any) => {
    if (!model || !scene || viewer) return;
    e.preventDefault(); e.stopPropagation();
    const sid: any = l.id.slice(4), seg: any = model.segments.find((s: any) => s.id === sid); if (!seg) return;
    const box: any = svgRef.current.getBoundingClientRect(), k: any = scene.width / box.width, px: any = (ev: any) => (ev.clientX - box.left) * k;
    const lim: any = { min: model.axis.xmin, max: model.axis.xmax }, step: any = Math.max(0, +snapStep || 0);
    const off: any = ED.locAt(scene, model.axis, px(e)) - Math.min(seg.x1, seg.x2);
    const at: any = (ev: any) => ED.moveSeg(seg, mode, ED.snap(ED.locAt(scene, model.axis, px(ev)) - (mode === 'body' ? off : 0), step), lim);
    const move: any = (ev: any) => setDrag({ id: sid, ...at(ev) });
    const up: any = (ev: any) => {
      window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up);
      setDrag(null); const last = at(ev);
      if (last.xs !== seg.x1 || last.xf !== seg.x2) { commitLoc(sid, last); api.toast(t('ws.ui6.ed_moved', { id: sid, a: fmtN(seg.x1) + '-' + fmtN(seg.x2), b: fmtN(last.xs) + '-' + fmtN(last.xf) })); }
    };
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up);
  };
  const addBlock: any = () => {
    const next: any = ED.addFree(setup.free, nb);
    if (next === setup.free) return setNbBad(true);
    setNbBad(false); save({ free: next }, t('ws.ui6.ed_free')); setNb({ name: '', x1: '', x2: '', t1: '', t2: '', series: '' });
  };
  const ovChoices: any = ED.overlayChoices(app.scenarios || [], { hasBaseline: !!app.changeBaseline });
  const ovName: any = ov === 'baseline' ? t('ws.ui6.ov_baseline') : ((app.scenarios || []).find((s: any) => s.id === ov) || {}).name || '';
  const delta: any = ghost && model ? ED.overlayDelta(model.segments.filter((s: any) => !s.free), ghost) : null;
  // the tooltip of a segment
  const segTip: any = (id: any) => {
    const s: any = model && model.segments.find((x: any) => x.id === id); if (!s) return '';
    return s.name + ' · ' + s.series + ' · X ' + fmtN(s.x1) + ' → ' + fmtN(s.x2) + ' · ' + fmt(s.t1) + ' → ' + fmt(Math.max(s.t1, s.t2 - 1)) + ' · ' + t('ws.f72.slope', { v: fmtN(Math.abs(s.rate)), d: s.dur });
  };

  return (
    <WinFrame testid="f72-window">
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 14px', background: C.card, borderBottom: '1px solid ' + C.line, flexWrap: 'wrap' }}>
        <Seg testid="f72-tab" value={tab} onChange={setTab} options={[{ value: 'chart', label: t('ws.f72.tab_chart') }, { value: 'data', label: t('ws.f72.tab_data') }, { value: '2d', label: t('ws.f72.tab_2d') }, { value: 'library', label: t('ws.f72.tab_library') }]} />
        <span style={{ flex: 1 }} />
        <label style={{ fontSize: 11.5, display: 'flex', alignItems: 'center', gap: 5 }} title={t('ws.f72.layout_tip')}>{t('ws.f72.layout')}
          <select style={{ ...inputStyle, maxWidth: 260 }} data-testid="f72-layout" value={layoutId} disabled={viewer} onChange={(e: any) => { if (e.target.value) pickLayout(e.target.value); }}>
            <option value="">{layouts.length ? t('ws.f72.layout_modified') : t('ws.f72.layout_none')}</option>
            {layouts.map((l: any) => <option key={l.id} value={l.id}>{(l.source === 'ai' ? '\u2726 ' : '') + l.name}</option>)}
          </select>
          <input style={{ ...inputStyle, width: 130 }} data-testid="f72-layout-name" value={layoutName} placeholder={t('ws.f72.layout_name')} aria-label={t('ws.f72.layout_name')} disabled={viewer} onChange={(e: any) => setLayoutName(e.target.value)} onKeyDown={(e: any) => { if (e.key === 'Enter') saveLayout(); }} />
          <button type="button" className="btn" data-testid="f72-layout-save" disabled={viewer} title={t('ws.f72.layout_save_tip')} onClick={saveLayout}>{t('ws.f72.layout_save')}</button>
          {layoutId ? <button type="button" className="btn" data-testid="f72-layout-rename" disabled={viewer} onClick={renameCur}>{t('ws.f72.layout_rename')}</button> : null}
          {layoutId ? <button type="button" className="btn" data-testid="f72-layout-delete" disabled={viewer} aria-label={t('ws.f72.layout_delete')} title={t('ws.f72.layout_delete')} onClick={deleteCur}>{'\u00d7'}</button> : null}
        </label>
        {viewer ? <Badge tone="warn" testid="f72-viewer">{t('ws.f72.viewer')}</Badge> : null}
        {(f72.spiderLayouts || []).length ? <Badge tone="ok" testid="f72-spider-layouts">{t('ws.f72.spider_layouts', { n: f72.spiderLayouts.map((l: any) => l.name || l.code).join(', ') })}</Badge> : null}
        {tab === 'chart' ? <label title={t('ws.f72.drivers_tip')} style={{ fontSize: 11.5, display: 'flex', alignItems: 'center', gap: 5 }}><input type="checkbox" data-testid="f72-drivers" checked={setup.drivers} disabled={viewer} onChange={(e: any) => save({ drivers: e.target.checked }, t('ws.f72.drivers'))} />{t('ws.f72.drivers')}{setup.drivers && model ? ' (' + model.links.length + ')' : ''}</label> : null}
        {tab === 'chart' ? <label title={t('ws.f72.balance_tip')} style={{ fontSize: 11.5, display: 'flex', alignItems: 'center', gap: 5 }}><input type="checkbox" data-testid="f72-balance" checked={setup.balance} disabled={viewer} onChange={(e: any) => save({ balance: e.target.checked }, t('ws.f72.balance'))} />{t('ws.f72.balance')}</label> : null}
        {tab === 'chart' ? <label style={{ fontSize: 11.5, display: 'flex', alignItems: 'center', gap: 5 }} title={t('ws.ui6.ov_tip')}>{t('ws.ui6.ov_label')}
          <select data-testid="f72-overlay" style={inputStyle} value={ov} onChange={(e: any) => setOv(e.target.value)}>{ovChoices.map((c: any) => <option key={c.key} value={c.key}>{c.key === 'none' ? t('ws.ui6.ov_none') : c.key === 'baseline' ? t('ws.ui6.ov_baseline') : c.name}</option>)}</select></label> : null}
        {tab === 'chart' ? <label title={t('ws.ui6.ed_hint')} style={{ fontSize: 11.5, display: 'flex', alignItems: 'center', gap: 5 }}><input type="checkbox" data-testid="f72-edit" checked={edit && !viewer} disabled={viewer} onChange={(e: any) => setEdit(e.target.checked)} />{t('ws.ui6.ed_on')}</label> : null}
        {tab === 'chart' ? <button type="button" className="btn ink" data-testid="f72-export" onClick={exportSvg} disabled={!scene}>↓ SVG</button> : null}
        {tab === 'chart' ? <button type="button" className="btn" data-testid="f72-export-png" onClick={exportPng} disabled={!scene}>↓ PNG</button> : null}
        {tab === 'chart' ? <button type="button" className="btn" data-testid="f72-export-pdf" onClick={exportPdf} disabled={!scene}>↓ PDF</button> : null}
      </div>

      {tab === 'chart' ? (
        <div style={{ flex: 1, minHeight: 0, display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 340px', overflow: 'hidden' }}>
          <div style={{ display: 'flex', flexDirection: 'column', minHeight: 0, minWidth: 0 }}>
            <div style={{ flex: 1, minHeight: 0, overflow: 'auto', padding: 6 }} data-testid="f72-canvas">
              {scene && model.segments.length ? (
                <svg ref={svgRef} data-testid="lob-svg" width={scene.width} height={scene.height} viewBox={'0 0 ' + scene.width + ' ' + scene.height} style={{ display: 'block', background: 'var(--panel)' }} role="img" aria-label={t('ws.f72.title')}>
                  {scene.rects.map((r: any) => <rect key={r.id} data-testid={'lob-' + r.id} x={r.x} y={r.y} width={r.w} height={r.h} fill={r.fill} fillOpacity="0.14" stroke={r.fill} strokeDasharray="7 3"><title>{r.title}</title></rect>)}
                  {/* GNT-018: the activity selected in the table is the thick line here; a click on a line selects it everywhere */}
                  {lines.map((l: any) => (
                    <line key={l.id} data-testid={l.kind === 'seg' ? 'lob-seg-' + l.id.slice(4) : 'lob-' + l.kind + '-' + l.id} x1={l.x1} y1={l.y1} x2={l.x2} y2={l.y2} stroke={l.stroke} strokeWidth={picked(l) ? l.w + 3 : l.w} data-selected={picked(l) || undefined} strokeDasharray={l.dash || undefined} strokeLinecap={l.kind === 'seg' ? 'round' : undefined}
                      style={l.kind === 'seg' ? { cursor: 'pointer' } : undefined} onMouseEnter={l.kind === 'seg' ? () => setHover(l.id.slice(4)) : undefined} onMouseLeave={l.kind === 'seg' ? () => setHover(null) : undefined} onClick={l.kind === 'seg' ? () => api.select([l.id.slice(4)]) : undefined}>
                      {l.kind === 'seg' ? <title>{segTip(l.id.slice(4))}</title> : l.kind === 'link' ? <title>{l.title}</title> : null}
                    </line>))}
                  {edit && !viewer ? lines.filter((l: any) => l.kind === 'seg' || l.kind === 'free').map((l: any) => <g key={'ed' + l.id}>
                    <line x1={l.x1} y1={l.y1} x2={l.x2} y2={l.y2} stroke="transparent" strokeWidth={12} style={{ cursor: 'grab' }} onPointerDown={(e: any) => startDrag(e, l, 'body')} data-testid={'lob-ed-body-' + l.id.slice(4)} />
                    <circle cx={l.x1} cy={l.y1} r="6" fill="var(--panel)" stroke={l.stroke} strokeWidth="2" style={{ cursor: 'ew-resize' }} onPointerDown={(e: any) => startDrag(e, l, 'start')} data-testid={'lob-ed-start-' + l.id.slice(4)} />
                    <circle cx={l.x2} cy={l.y2} r="6" fill={l.stroke} stroke="var(--panel)" strokeWidth="2" style={{ cursor: 'ew-resize' }} onPointerDown={(e: any) => startDrag(e, l, 'end')} data-testid={'lob-ed-end-' + l.id.slice(4)} />
                  </g>) : null}
                  {scene.lines.filter((l: any) => l.kind === 'seg').map((l: any) => <line key={'hit' + l.id} x1={l.x1} y1={l.y1} x2={l.x2} y2={l.y2} stroke="transparent" strokeWidth={10} style={{ cursor: 'pointer' }} onMouseEnter={() => setHover(l.id.slice(4))} onMouseLeave={() => setHover(null)} onClick={() => api.select([l.id.slice(4)])} />)}
                  {scene.texts.map((x: any, i: any) => <text key={i} x={x.x} y={x.y} fontSize={x.size} fill={x.color} textAnchor={x.anchor} fontWeight={x.bold ? 700 : undefined}>{x.s}</text>)}
                  {scene.marks.map((k: any) => k.kind === 'clash'
                    ? <path key={k.id} data-testid={'lob-' + k.id} d={'M' + k.x + ',' + (k.y - 7) + ' L' + (k.x + 6) + ',' + (k.y + 5) + ' L' + (k.x - 6) + ',' + (k.y + 5) + ' z'} fill="var(--bad)" style={{ cursor: 'pointer' }}><title>{k.title}</title></path>
                    : <circle key={k.id} data-testid={'lob-' + k.id} cx={k.x} cy={k.y} r="4.5" fill={k.color} stroke="var(--panel)" strokeWidth="1.5"><title>{k.title}</title></circle>)}
                  {scene.legend.map((g: any, i: any) => <g key={i}><line x1={g.x} y1={g.y} x2={g.x + 22} y2={g.y} stroke={g.color} strokeWidth="2.4" strokeDasharray={g.dash || undefined} /><text x={g.x + 28} y={g.y + 3} fontSize="10" fill="var(--text-2)">{g.label}</text></g>)}
                </svg>
              ) : <div style={{ padding: 20, color: C.muted }} data-testid="lob-empty">{t('ws.f72.empty')}<div style={{ marginTop: 4 }}>{t('ws.f72.ask_skedy_note')}</div><div style={{ marginTop: 8 }}><button type="button" className="btn ink" data-testid="f72-ask-skedy" disabled={viewer} onClick={() => { api.close('F72'); api.goTab('agent'); app.agentSend(TL_REQUEST); }}>{t('ws.f72.ask_skedy')}</button> <button type="button" className="btn" data-testid="f72-goto-data" onClick={() => setTab('data')}>{t('ws.f72.goto_data')}</button> <button type="button" className="btn" data-testid="f72-goto-lib" onClick={() => setTab('library')}>{t('ws.tlx.give_geometry')}</button>{canFill ? <button type="button" className="btn ink" style={{ marginLeft: 8 }} data-testid="f72-fill-empty" onClick={fillZones} disabled={viewer}>{t('ws.f72.fill_zones')}</button> : null}</div></div>}
            </div>
            {delta ? <div data-testid="f72-ov-note" style={{ padding: '3px 14px', fontSize: 11.5, background: 'var(--surface)', borderTop: '1px solid ' + C.line }}>{delta.moved ? t('ws.ui6.ov_delta', { n: delta.moved, name: ovName, d: (delta.finish > 0 ? '+' : '') + delta.finish }) : t('ws.ui6.ov_same', { name: ovName })}</div> : null}
            {view === 'combined' && model ? (
              <div data-testid="f72-combined" style={{ maxHeight: 180, overflow: 'auto', borderTop: '1px solid ' + C.line }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 11.5 }}><tbody>
                  {ED.activityRows(model).map((r: any) => <tr key={r.id} onClick={() => !r.free && api.select([r.id])} style={{ cursor: r.free ? 'default' : 'pointer', background: !r.free && api.selection().includes(r.id) ? '#E8DFC9' : undefined }} tabIndex={r.free ? undefined : 0} onKeyDown={keyActivate(() => !r.free && api.select([r.id]))}>
                    <td style={{ ...tdStyle, textAlign: 'left' }}>{r.free ? '' : r.id}</td><td style={{ ...tdStyle, textAlign: 'left' }}>{r.name}</td><td style={tdStyle}>{fmt(r.t1)}</td><td style={tdStyle}>{fmt(Math.max(r.t1, r.t2 - 1))}</td><td style={tdStyle}>{fmtN(r.x1)} - {fmtN(r.x2)}</td></tr>)}
                </tbody></table>
              </div>) : null}
            <div data-testid="lob-tip" style={{ padding: '4px 14px', fontSize: 11.5, color: C.soft, minHeight: 20, borderTop: '1px solid ' + C.line, background: C.card }}>{hover ? segTip(hover) : (model ? t('ws.f72.status', { n: model.segments.length, total: model.total, c: model.clashes.length, u: model.unplaced.length }) : '')}</div>
            <div data-testid="f72-play" style={{ padding: '8px 14px', borderTop: '1px solid ' + C.line, background: 'var(--surface)', display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <span style={{ fontFamily: mono, fontSize: 9.5, letterSpacing: '.12em', color: C.muted }}>{t('ws.f72.playback')}</span>
              {playCtl}
              <input type="range" data-testid="f72-scrub" min={0} max={t1} step={1} value={scrub == null ? t0 : scrub} onChange={(e: any) => put({ playing: false, playT: +e.target.value })} style={{ flex: 1, minWidth: 140 }} aria-label={t('ws.f72.scrub')} />
              <span data-testid="f72-date" style={{ fontFamily: mono, fontSize: 11.5, minWidth: 82 }}>{scrub == null ? '—' : fmt(scrub)}</span>
              <span style={{ fontSize: 11, color: C.muted }}>{t('ws.f72.shared')}</span>
            </div>
          </div>

          <div style={{ borderLeft: '1px solid ' + C.line, overflow: 'auto', padding: '10px 14px' }} data-testid="f72-side">
            {edit && !viewer ? (
              <Section title={t('ws.ui6.ed_title')} hint={t('ws.ui6.ed_hint')}>
                <Seg testid="f72-ed-tab" value={edTab} onChange={setEdTab} options={ED.EDITOR_TABS.map((k: any) => ({ value: k, label: t('ws.ui6.ed_tab_' + k) }))} />
                {edTab === 'activities' && model ? (
                  <div data-testid="f72-ed-activities" style={{ marginTop: 8 }}>
                    <label style={{ fontSize: 11.5 }}>{t('ws.ui6.ed_snap')} <NumInput testid="f72-ed-snap" value={snapStep} width={64} min={0} onCommit={(v: any) => setSnapStep(v)} /></label>
                    <div style={{ maxHeight: 170, overflow: 'auto', marginTop: 6 }}>
                      {ED.activityRows(model).map((r: any) => <div key={r.id} style={{ fontSize: 11.5, display: 'flex', gap: 6 }}><span style={{ flex: 1 }}>{r.name}{r.free ? <> <Badge tone="muted">{t('ws.ui6.ed_free_tag')}</Badge></> : null}</span><span style={{ fontFamily: mono }}>{fmtN(r.x1)} - {fmtN(r.x2)}</span>
                        {r.free ? <button type="button" className="btn ghost" data-testid={'f72-free-del-' + r.id.slice(5)} onClick={() => save({ free: ED.removeFree(setup.free, r.id.slice(5)) }, t('ws.ui6.ed_free'))}>{t('ws.ui6.ed_remove')}</button> : null}</div>)}
                    </div>
                    <div style={{ marginTop: 8, fontSize: 11.5 }} title={t('ws.ui6.ed_free_hint')}><b>{t('ws.ui6.ed_free')}</b>
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6, marginTop: 4 }}>
                        {[['name', 'ed_name'], ['series', 'ed_series'], ['x1', 'ed_from'], ['x2', 'ed_to'], ['t1', 'ed_day1'], ['t2', 'ed_day2']].map(([k, s]: any) => <input key={k} style={inputStyle} data-testid={'f72-free-' + k} aria-label={t('ws.ui6.' + s)} placeholder={t('ws.ui6.' + s)} value={(nb as any)[k]} onChange={(e: any) => setNb({ ...nb, [k]: e.target.value })} />)}
                      </div>
                      <button type="button" className="btn" style={{ marginTop: 6 }} data-testid="f72-free-add" onClick={addBlock}>{t('ws.ui6.ed_add')}</button>
                      {nbBad ? <span data-testid="f72-free-bad" role="alert" style={{ color: 'var(--bad-ink)', marginLeft: 8 }}>{t('ws.ui6.ed_bad')}</span> : null}
                    </div>
                  </div>) : null}
                {edTab === 'paths' && model ? (
                  <div data-testid="f72-ed-paths" style={{ marginTop: 8 }}>{ED.pathRows(model).map((r: any) => <div key={r.value} style={{ fontSize: 11.5, display: 'flex', gap: 8, alignItems: 'center' }}><i style={{ width: 22, borderTop: '2.4px solid ' + r.color }} /><span style={{ flex: 1 }}>{r.value}</span><span>{t('ws.ui6.ed_blocks', { n: r.count })}</span></div>)}</div>) : null}
                {edTab === 'locations' ? (
                  <div data-testid="f72-ed-locations" style={{ marginTop: 8, fontSize: 11.5 }}>
                    <div>{t('ws.ui6.ed_points')}: {setup.points.length}</div><div>{t('ws.ui6.ed_zones')}: {setup.zones.length}</div><div>{t('ws.ui6.ed_refs')}: {setup.refs.length}</div>
                    <div className="c4-muted" style={{ marginTop: 4 }}>{t('ws.ui6.ed_loc_hint')}</div>
                  </div>) : null}
              </Section>) : null}
            <Section title={t('ws.f72.axis')} hint={t('ws.f72.axis_hint')}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                <Field label={t('ws.f72.x_start_field')}><select data-testid="f72-xstart" style={inputStyle} value={setup.xStart} disabled={viewer} onChange={(e: any) => save({ xStart: e.target.value }, t('ws.f72.axis'))}>{cat.numeric.map((f: any) => <option key={f.key} value={f.key}>{f.label}</option>)}{ncol(setup.xStart) ? null : <option value={setup.xStart}>{setup.xStart}</option>}</select></Field>
                <Field label={t('ws.f72.x_finish_field')}><select data-testid="f72-xfinish" style={inputStyle} value={setup.xFinish} disabled={viewer} onChange={(e: any) => save({ xFinish: e.target.value }, t('ws.f72.axis'))}>{cat.numeric.map((f: any) => <option key={f.key} value={f.key}>{f.label}</option>)}{ncol(setup.xFinish) ? null : <option value={setup.xFinish}>{setup.xFinish}</option>}</select></Field>
                <Field label={t('ws.f72.x_min')}><NumInput testid="f72-xmin" value={setup.xMin == null ? 0 : setup.xMin} width={90} onCommit={(v: any) => save({ xMin: v }, t('ws.f72.axis'))} /></Field>
                <Field label={t('ws.f72.x_max')}><NumInput testid="f72-xmax" value={setup.xMax == null ? (model ? model.axis.xmax : 0) : setup.xMax} width={90} onCommit={(v: any) => save({ xMax: v }, t('ws.f72.axis'))} /></Field>
              </div>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 8, flexWrap: 'wrap' }}>
                <span style={{ fontSize: 11.5 }}>{t('ws.f72.y_range')}</span>
                <Seg testid="f72-yrange" value={setup.y.mode} onChange={(v: any) => save({ y: v === 'whole' ? { mode: 'whole' } : { mode: 'range', from: Math.max(0, t0), to: t1 } }, t('ws.f72.axis'))} options={[{ value: 'whole', label: t('ws.f72.y_whole') }, { value: 'range', label: t('ws.f72.y_custom') }]} />
              </div>
              {setup.y.mode === 'range' ? (
                <div style={{ display: 'flex', gap: 8, marginTop: 6 }}>
                  <input type="date" data-testid="f72-yfrom" style={inputStyle} value={isoOfDay(setup.y.from)} disabled={viewer} onChange={(e: any) => { const d = dayOfIso(e.target.value); if (d < setup.y.to) save({ y: { mode: 'range', from: d, to: setup.y.to } }, t('ws.f72.axis')); }} />
                  <input type="date" data-testid="f72-yto" style={inputStyle} value={isoOfDay(setup.y.to)} disabled={viewer} onChange={(e: any) => { const d = dayOfIso(e.target.value); if (d > setup.y.from) save({ y: { mode: 'range', from: setup.y.from, to: d } }, t('ws.f72.axis')); }} />
                </div>) : null}
            </Section>

            <Section title={t('ws.f72.points')} hint={t('ws.f72.points_hint')} right={<button type="button" className="btn" data-testid="f72-point-add" disabled={viewer} onClick={() => save({ points: [...setup.points, { x: model ? Math.round((model.axis.xmin + model.axis.xmax) / 2) : 0, caption: '' }] }, t('ws.f72.points'))}>+ {t('ws.f72.add')}</button>}>
              {setup.points.map((p: any, i: any) => (
                <div key={i} data-testid={'f72-point-' + i} style={{ display: 'flex', gap: 6, marginBottom: 4 }}>
                  <NumInput testid={'f72-point-x-' + i} value={p.x} width={74} onCommit={(v: any) => setPoint(i, { x: v })} />
                  <input style={{ ...inputStyle, flex: 1, minWidth: 0 }} data-testid={'f72-point-cap-' + i} defaultValue={p.caption} key={i + p.caption} placeholder={t('ws.f72.caption')} disabled={viewer} onBlur={(e: any) => { if (e.target.value !== p.caption) setPoint(i, { caption: e.target.value }); }} />
                  <button type="button" className="btn ghost" data-testid={'f72-point-del-' + i} disabled={viewer} onClick={() => save({ points: setup.points.filter((_: any, k: any) => k !== i) }, t('ws.f72.points'))}>×</button>
                </div>))}
            </Section>

            <Section title={t('ws.f72.refs')} hint={t('ws.f72.refs_hint')} right={<button type="button" className="btn" data-testid="f72-ref-add" disabled={viewer || !model} onClick={() => save({ refs: [...setup.refs, { from: day, to: day + 7, x1: model.axis.xmin, x2: model.axis.xmax, caption: '' }] }, t('ws.f72.refs'))}>+ {t('ws.f72.add')}</button>}>
              {setup.refs.map((r: any, i: any) => (
                <div key={i} data-testid={'f72-ref-' + i} style={{ display: 'flex', gap: 6, marginBottom: 6, flexWrap: 'wrap' }}>
                  <input type="date" aria-label={t('ws.f72.ref_from')} title={t('ws.f72.ref_from')} data-testid={'f72-ref-from-' + i} style={inputStyle} value={isoOfDay(r.from)} disabled={viewer} onChange={(e: any) => { if (e.target.value) setRef(i, { from: dayOfIso(e.target.value) }); }} />
                  <input type="date" aria-label={t('ws.f72.ref_to')} title={t('ws.f72.ref_to')} data-testid={'f72-ref-to-' + i} style={inputStyle} value={isoOfDay(r.to)} disabled={viewer} onChange={(e: any) => { if (e.target.value) setRef(i, { to: dayOfIso(e.target.value) }); }} />
                  <button type="button" className="btn ghost" data-testid={'f72-ref-del-' + i} disabled={viewer} onClick={() => save({ refs: setup.refs.filter((_: any, k: any) => k !== i) }, t('ws.f72.refs'))}>×</button>
                  <NumInput testid={'f72-ref-x1-' + i} value={r.x1 == null ? (model ? model.axis.xmin : 0) : r.x1} width={74} onCommit={(v: any) => setRef(i, { x1: v, x2: r.x2 == null ? (model ? model.axis.xmax : v) : r.x2 })} />
                  <NumInput testid={'f72-ref-x2-' + i} value={r.x2 == null ? (model ? model.axis.xmax : 0) : r.x2} width={74} onCommit={(v: any) => setRef(i, { x2: v, x1: r.x1 == null ? (model ? model.axis.xmin : v) : r.x1 })} />
                  <input style={{ ...inputStyle, flex: 1, minWidth: 0 }} data-testid={'f72-ref-cap-' + i} defaultValue={r.caption} key={i + r.caption} placeholder={t('ws.f72.caption')} disabled={viewer} onBlur={(e: any) => { if (e.target.value !== r.caption) setRef(i, { caption: e.target.value }); }} />
                </div>))}
            </Section>

            <Section title={t('ws.f72.series')} hint={t('ws.f72.series_hint')}>
              <Field label={t('ws.f72.series_by')}><select data-testid="f72-series" style={inputStyle} value={setup.series} disabled={viewer} onChange={(e: any) => save({ series: e.target.value }, t('ws.f72.series'))}>{cat.text.map((f: any) => <option key={f.key} value={f.key}>{f.label}</option>)}</select></Field>
              <table style={{ borderCollapse: 'collapse', width: '100%', marginTop: 6 }}>
                <thead><tr><th style={th}>{t('ws.f72.colour')}</th><th style={th}>{t('ws.f72.value')}</th><th style={th}>{t('ws.f72.acts')}</th><th style={th}>{t('ws.f72.line')}</th></tr></thead>
                <tbody>{model ? model.series.map((s: any) => (
                  <tr key={s.value} data-testid={'f72-series-' + s.value}>
                    <td style={td}><input type="color" data-testid={'f72-scolor-' + s.value} value={s.color.toLowerCase()} disabled={viewer} onChange={(e: any) => setStyle(s.value, { color: e.target.value })} style={{ width: 28, height: 20, padding: 0, border: '1px solid ' + C.line2, borderRadius: 4 }} /></td>
                    <td style={td}>{s.value}</td><td style={td}>{s.count}</td>
                    <td style={td}><select style={inputStyle} data-testid={'f72-sline-' + s.value} value={s.line} disabled={viewer} onChange={(e: any) => setStyle(s.value, { line: e.target.value })}>{LINE_FORMS.map((l: any) => <option key={l} value={l}>{t('ws.f52.line_' + l)}</option>)}</select></td>
                  </tr>)) : null}</tbody>
              </table>
              <div style={{ fontSize: 11, color: C.muted, marginTop: 4 }}>{t('ws.f72.series_note')}</div>
            </Section>

            <Section title={t('ws.f72.clashes')} hint={model ? t('ws.f72.clashes_n', { n: model.clashes.length }) : ''}>
              <div data-testid="f72-clashes">
                {model && model.clashes.length ? model.clashes.map((c: any) => (
                  <button key={c.a + c.b} type="button" data-testid={'f72-clash-' + c.a + '-' + c.b} onClick={() => put({ playing: false, playT: Math.round(c.day) })} style={{ display: 'flex', width: '100%', gap: 8, alignItems: 'center', textAlign: 'left', padding: '3px 4px', border: 'none', background: 'transparent', cursor: 'pointer', font: 'inherit', fontSize: 11.5 }}>
                    <span style={{ color: 'var(--bad-ink)' }}>▲</span><span style={{ flex: 1 }}>{c.a} × {c.b}</span><span style={{ fontFamily: mono }}>{fmtN(c.x)}</span><span style={{ fontFamily: mono, color: C.muted }}>{fmt(Math.round(c.day))}</span>
                  </button>)) : <div style={{ fontSize: 11.5, color: C.muted }}>{t('ws.f72.no_clash')}</div>}
              </div>
              <div style={{ fontSize: 11, color: C.muted, marginTop: 4 }}>{t('ws.f72.clash_note')}</div>
            </Section>

            {bal ? (
              <Section title={t('ws.f72.balance')} hint={t('ws.f72.balance_hint')}>
                <label style={{ fontSize: 11.5, display: 'flex', alignItems: 'center', gap: 6, marginBottom: 6 }}>{t('ws.f72.buffer')}
                  <NumInput testid="f72-buffer" value={setup.buffer} min={0} width={60} onCommit={(v: any) => save({ buffer: v }, t('ws.f72.buffer'))} /></label>
                <table data-testid="f72-bal-trades" style={{ borderCollapse: 'collapse', width: '100%' }}>
                  <thead><tr><th style={th}>{t('ws.f72.team')}</th><th style={th}>{t('ws.f72.bal_rate')}</th><th style={th}>{t('ws.f72.bal_done')}</th></tr></thead>
                  <tbody>{bal.trades.map((r: any) => (
                    <tr key={r.series} data-testid={'f72-bal-trade-' + r.series}><td style={td}>{r.series}</td><td style={{ ...td, fontFamily: mono }}>{fmtN(r.rate)}</td><td style={{ ...td, fontFamily: mono }}>{fmtN(r.done)} / {fmtN(r.qty)} ({r.pct}%)</td></tr>))}</tbody>
                </table>
                <table data-testid="f72-bal-pairs" style={{ borderCollapse: 'collapse', width: '100%', marginTop: 8 }}>
                  <thead><tr><th style={th}>{t('ws.f72.bal_pair')}</th><th style={th}>{t('ws.f72.bal_min')}</th><th style={th}>{t('ws.f72.bal_shift')}</th></tr></thead>
                  <tbody>{bal.pairs.map((p: any) => (
                    <tr key={p.from + p.to} data-testid={'f72-bal-pair-' + p.from + '-' + p.to}>
                      <td style={td}>{p.from} → {p.to}{p.relation ? ' · ' + t('ws.f72.bal_' + p.relation) : ''}</td>
                      <td style={{ ...td, fontFamily: mono }}>{p.min == null ? '–' : fmtN(p.min) + ' · ' + bal.locations[p.minAt].name}</td>
                      <td style={{ ...td, fontFamily: mono }}>{p.shift == null ? '–' : (p.shift > 0 ? '+' : '') + fmtN(p.shift)}</td></tr>))}</tbody>
                </table>
                <div style={{ fontSize: 11, color: C.muted, marginTop: 4 }}>{t('ws.f72.bal_note')}</div>
              </Section>) : null}

            <Section title={t('ws.f72.deliveries')} hint={t('ws.f72.deliveries_hint')} right={<button type="button" className="btn" data-testid="f72-del-add" disabled={viewer} onClick={() => save({ deliveries: [...setup.deliveries, { value: 0, unit: '', caption: '' }] }, t('ws.f72.deliveries'))}>+ {t('ws.f72.add')}</button>}>
              {setup.deliveries.map((d: any, i: any) => (
                <div key={i} data-testid={'f72-del-' + i} style={{ display: 'flex', gap: 6, marginBottom: 4 }}>
                  <NumInput testid={'f72-del-v-' + i} value={d.value} width={74} onCommit={(v: any) => setDelivery(i, { value: v })} />
                  <input style={{ ...inputStyle, width: 52 }} data-testid={'f72-del-u-' + i} defaultValue={d.unit} key={'u' + i + d.unit} placeholder="m2" disabled={viewer} onBlur={(e: any) => { if (e.target.value !== d.unit) setDelivery(i, { unit: e.target.value }); }} />
                  <input style={{ ...inputStyle, flex: 1, minWidth: 0 }} data-testid={'f72-del-c-' + i} defaultValue={d.caption} key={'c' + i + d.caption} placeholder={t('ws.f72.caption')} disabled={viewer} onBlur={(e: any) => { if (e.target.value !== d.caption) setDelivery(i, { caption: e.target.value }); }} />
                  <button type="button" className="btn ghost" data-testid={'f72-del-del-' + i} disabled={viewer} onClick={() => save({ deliveries: setup.deliveries.filter((_: any, k: any) => k !== i) }, t('ws.f72.deliveries'))}>×</button>
                </div>))}
            </Section>
          </div>
        </div>
      ) : null}

      {tab === 'data' ? (
        <div style={{ flex: 1, minHeight: 0, overflow: 'auto', padding: '12px 16px' }} data-testid="f72-data">
          <Section title={t('ws.f72.data_title')} hint={t('ws.f72.data_hint')} right={<span style={{ display: 'flex', gap: 6 }}>
            <button type="button" className={'btn ink' + (ai.open ? ' on' : '')} data-testid="f72-ai" disabled={viewer || !mdl} title={mdl ? undefined : t('ws.f72.ai_btn0')} onClick={() => setAi((a: any) => ({ ...a, open: !a.open }))}>{t('ws.f72.ai_btn')}</button>
            {canFill ? <button type="button" className="btn" data-testid="f72-fill-zones" disabled={viewer} onClick={fillZones}>{t('ws.f72.fill_zones')}</button> : null}
          </span>}>
            {ai.open && mdl ? (
              <div data-testid="f72-ai-panel" style={{ border: '1px solid ' + C.line, borderRadius: 8, padding: '10px 12px', marginBottom: 10, background: 'var(--card)', display: 'grid', gap: 8 }}>
                <div style={{ display: 'flex', alignItems: 'baseline', gap: 10 }}><h3 style={{ margin: 0, fontFamily: mono, fontSize: 10, letterSpacing: '0.13em', textTransform: 'uppercase', color: C.muted }}>{t('ws.f72.ai_title')}</h3><span style={{ fontSize: 11, color: C.muted }}>{t('ws.f72.ai_hint')}</span></div>
                <div className="seg" role="group" data-testid="f72-ai-tpl" style={{ flexWrap: 'wrap' }}>{LOC_TEMPLATES.map((x: any) => <button key={x.id} type="button" className={'pill' + (ai.tpl === x.id ? ' on' : '')} aria-pressed={ai.tpl === x.id} data-testid={'f72-ai-tpl-' + x.id} disabled={ai.busy} onClick={() => setAi((a: any) => ({ ...a, tpl: x.id }))}>{t('ws.f72.ai_tpl_' + x.id)}</button>)}</div>
                <textarea rows={2} style={{ ...inputStyle, width: '100%', resize: 'vertical', fontFamily: 'inherit' }} data-testid="f72-ai-extra" placeholder={t('ws.f72.ai_extra')} aria-label={t('ws.f72.ai_extra')} value={ai.extra} disabled={ai.busy} onChange={(e: any) => setAi((a: any) => ({ ...a, extra: e.target.value }))} />
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <button type="button" className="btn ink" data-testid="f72-ai-go" disabled={ai.busy || (ai.tpl === 'custom' && !ai.extra.trim())} onClick={genAi}>{t('ws.f72.ai_go', { model: mdl.name })}</button>
                  {ai.msg ? <span style={{ fontSize: 11.5, color: C.muted }} data-testid="f72-ai-msg" role="status">{ai.msg}</span> : null}
                </div>
              </div>) : null}
            <table style={{ borderCollapse: 'collapse', width: '100%' }}>
              <thead><tr><th style={th}>{t('ws.f72.col_id')}</th><th style={th}>{t('ws.f72.col_name')}</th><th style={th}>{(fields.xs && fields.xs.name) || t('ws.f72.x_start')}</th><th style={th}>{(fields.xf && fields.xf.name) || t('ws.f72.x_finish')}</th><th style={th}>{(fields.team && fields.team.name) || t('ws.f72.team')}</th></tr></thead>
              <tbody>{(project ? project.activities : []).filter((a: any) => a.dur > 0).map((a: any) => {
                const v: any = (k: any) => (fields[k] && fields[k].values && fields[k].values[a.id] != null ? fields[k].values[a.id] : '');
                return (
                  <tr key={a.id} data-testid={'f72-row-' + a.id}>
                    <td style={{ ...td, fontFamily: mono, fontWeight: 600 }}>{a.id}</td><td style={td}>{a.name}</td>
                    {['xs', 'xf'].map((k: any) => <td key={k} style={td}><input type="number" style={{ ...inputStyle, width: 90 }} data-testid={'f72-' + k + '-' + a.id} defaultValue={v(k)} key={k + a.id + v(k)} disabled={viewer} onBlur={(e: any) => { const n = e.target.value === '' ? '' : +e.target.value; if (String(n) !== String(v(k))) setFieldVal(k, a.id, n, { name: k === 'xs' ? t('ws.f72.x_start') : t('ws.f72.x_finish') }); }} /></td>)}
                    <td style={td}><input style={{ ...inputStyle, width: 120 }} data-testid={'f72-team-' + a.id} defaultValue={v('team')} key={'t' + a.id + v('team')} disabled={viewer} onBlur={(e: any) => { if (e.target.value !== String(v('team'))) setFieldVal('team', a.id, e.target.value, { name: t('ws.f72.team'), text: true }); }} /></td>
                  </tr>);
              })}</tbody>
            </table>
            <div style={{ fontSize: 11.5, color: C.muted, marginTop: 8 }}>{t('ws.f72.data_note')}</div>
          </Section>
        </div>
      ) : null}

      {tab === 'library' ? <F72Library api={api} project={project} viewer={viewer} onOpened={() => setTab('chart')} /> : null}
      {tab === '2d' ? (
        <div style={{ flex: 1, minHeight: 0, overflow: 'auto', padding: '12px 16px', display: 'grid', gridTemplateColumns: 'minmax(360px, 1.55fr) minmax(320px, 1fr)', gap: 18, alignContent: 'start' }} data-testid="f72-2d">
          <div>
            <h3 style={srOnly}>{t('ws.f72.view2d')} {t('ws.f72.view2d_hint', { date: fmt(day) })}</h3>
            <div data-testid="f72-tools" style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', padding: '6px 8px', background: C.card, borderRadius: 8, marginBottom: 6 }}>
              <button type="button" className={'pill' + (!draw ? ' on' : '')} aria-pressed={!draw} data-testid="f72-select" disabled={!editOk} onClick={() => setDraw(false)}>{'✥ '}{t('ws.f72.zone_select')}</button>
              <button type="button" className={'pill' + (draw ? ' on' : '')} aria-pressed={draw} data-testid="f72-draw" disabled={viewer} onClick={() => setDraw((d: any) => !d)}>{'+ '}{t('ws.f72.draw_zone')}</button>
              <label style={{ fontSize: 11.5, color: C.muted, display: 'flex', alignItems: 'center', gap: 6 }}>{t('ws.f72.snap')}
                <select data-testid="f72-snap" style={inputStyle} value={zSnap} onChange={(e: any) => setSnap(+e.target.value)}>{ZE.SNAPS.map((v: any) => <option key={v} value={v}>{v ? v + ' %' : t('ws.f72.snap_off')}</option>)}</select>
              </label>
              <button type="button" className="btn ghost" data-testid="f72-zone-undo" disabled={viewer} onClick={() => app.undo()}>{'↶ '}{t('ws.f72.undo')}</button>
            </div>
            <div style={{ fontSize: 11.5, color: C.muted, marginBottom: 6 }} data-testid="f72-zone-hint">{t('ws.f72.zone_hint')}</div>
            {viewer ? <div role="status" data-testid="f72-viewer-banner" style={{ ...noteBox, marginBottom: 6 }}><span aria-hidden="true">{'🔒'}</span><span><b>{t('ws.f72.viewer_b')}</b> {t('ws.f72.viewer_t')}</span></div> : null}
            {!plan && !viewer ? <div role="status" data-testid="f72-edit-off" style={{ ...noteBox, background: C.card, borderColor: C.line2, color: C.soft, marginBottom: 6 }}><span aria-hidden="true">{'🔒'}</span><span>{t('ws.f72.edit_off')}</span></div> : null}
            <div style={{ position: 'relative' }}>
            <svg data-testid="f72-plan" viewBox="0 0 100 60" style={{ width: '100%', background: C.panel, border: '1px solid ' + C.line2, borderRadius: 8, display: 'block', cursor: draw ? 'crosshair' : 'default', touchAction: 'none', userSelect: 'none' }} onPointerDown={onPlanDown}>
              <defs>
                <pattern id="f72-stripe" width="2" height="2" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="2" height="2" fill={C.panel} /><rect width="1" height="2" fill={STATUS_COLORS.inprogress} fillOpacity=".7" /></pattern>
                <pattern id="f72-dots" width="1.6" height="1.6" patternUnits="userSpaceOnUse"><rect width="1.6" height="1.6" fill={C.panel} /><circle cx=".8" cy=".8" r=".4" fill={STATUS_COLORS.delayed} /></pattern>
                {zoneRows.map(({ z }: any) => <clipPath key={z.id} id={'f72-clip-' + z.id}><rect x={z.rect.x} y={z.rect.y * 0.6} width={z.rect.w} height={z.rect.h * 0.6} /></clipPath>)}
              </defs>
              <g data-testid="f72-grid" stroke={C.dim} strokeWidth="0.15" strokeOpacity=".55" aria-hidden="true">{[10, 20, 30, 40, 50, 60, 70, 80, 90].map((v: any) => <line key={'v' + v} x1={v} y1="0" x2={v} y2="60" />)}{[10, 20, 30, 40, 50].map((v: any) => <line key={'h' + v} x1="0" y1={v} x2="100" y2={v} />)}</g>
              <g fontFamily={mono} fontSize="1.6" fill={C.muted} aria-hidden="true">
                <text data-testid="f72-north" x="1" y="3">N</text>
                <text data-testid="f72-axis-min" x="1" y="58.6">{setup.xMin != null ? setup.xMin : 0}{setup.xMax != null ? '' : ' %'}</text>
                <text data-testid="f72-axis-max" x="99" y="58.6" textAnchor="end">{setup.xMax != null ? setup.xMax : '100 %'}</text>
              </g>
              {zoneRows.map(({ z, st }: any, i: any) => {
                const sel: any = z.id === selZone, X: any = z.rect.x, Y: any = z.rect.y * 0.6, W: any = z.rect.w, H: any = z.rect.h * 0.6, col: any = (STATUS_COLORS as any)[st.status];
                const look: any = ({ notstarted: { fill: 'none', dash: '1.2 0.9' }, inprogress: { fill: 'url(#f72-stripe)' }, complete: { fill: col, op: 0.28 }, delayed: { fill: 'url(#f72-dots)', dash: '0.5 0.7' } } as any)[st.status];
                return (
                  <g key={z.id} data-testid={'f72-plan-zone-' + z.id} data-status={st.status} role="button" aria-label={z.name + ', ' + st.pct + ' %'} tabIndex={editOk && !draw ? 0 : undefined} onFocus={() => { if (editOk && !draw) setSelZone(z.id); }} onKeyDown={(e: any) => onZoneKey(e, z)} onPointerDown={(e: any) => startZoneDrag(e, z, null)} onClick={(e: any) => { if (!draw) { e.stopPropagation(); setSelZone(z.id); } }} style={{ cursor: draw ? 'crosshair' : editOk ? 'move' : 'pointer', outline: 'none' }}>
                    <rect x={X} y={Y} width={W} height={H} fill={look.fill} fillOpacity={look.op == null ? 1 : look.op} stroke={sel ? STATUS_COLORS.inprogress : col} strokeWidth={sel ? 0.8 : 0.45} strokeDasharray={look.dash} rx="0.8" />
                    <g clipPath={'url(#f72-clip-' + z.id + ')'} fill={C.text} fontFamily={mono}>
                      <rect x={X + 0.7} y={Y + 0.8} width={(zoneCode(i).length + 2) * 1.1 + 0.8} height="2.6" rx="0.5" fill="var(--surface)" stroke={col} strokeWidth="0.2" />
                      <text x={X + 1.2} y={Y + 2.6} fontSize="1.7" fontWeight="700">{(ZONE_GLYPH as any)[st.status]} {zoneCode(i)}</text>
                      <text x={X + 1.2} y={Y + 5.2} fontSize="1.5">{z.name}</text>
                      <text x={X + 1.2} y={Y + 6.9} fontSize="1.4" fill={C.soft}>{t('ws.f72.st_' + st.status)} · {st.pct} %</text>
                    </g>
                  </g>);
              })}
              {editOk && !draw && sz ? (() => {
                const r: any = zg && zg.id === sz.id ? zg.rect : sz.rect, X: any = r.x, Y: any = r.y * 0.6, W: any = r.w, H: any = r.h * 0.6;
                const at: any = { nw: [X, Y], n: [X + W / 2, Y], ne: [X + W, Y], e: [X + W, Y + H / 2], se: [X + W, Y + H], s: [X + W / 2, Y + H], sw: [X, Y + H], w: [X, Y + H / 2] };
                return (
                  <g data-testid="f72-handles">
                    {zg ? <rect data-testid="f72-ghost" x={X} y={Y} width={W} height={H} fill="none" stroke={C.ink} strokeDasharray="1.4 1" strokeWidth="0.5" /> : null}
                    {ZE.HANDLES.map((h: any) => <rect key={h} data-testid={'f72-handle-' + h} x={at[h][0] - 1.1} y={at[h][1] - 1.1} width="2.2" height="2.2" fill="var(--surface)" stroke={C.ink} strokeWidth="0.3" style={{ cursor: (CURSORS as any)[h] }} onPointerDown={(e: any) => startZoneDrag(e, sz, h)} />)}
                    <circle data-testid="f72-grip" cx={X + W / 2} cy={Y + H / 2} r="1.5" fill="var(--surface)" stroke={C.ink} strokeWidth="0.3" style={{ cursor: 'move' }} onPointerDown={(e: any) => startZoneDrag(e, sz, null)} />
                  </g>);
              })() : null}
              {rub ? <rect data-testid="f72-rubber" x={rub.x} y={rub.y} width={rub.w} height={rub.h} fill="rgba(20,51,44,.12)" stroke={C.ink} strokeDasharray="1.4 1" strokeWidth="0.4" /> : null}
            </svg>
            {zg ? <div data-testid="f72-zone-readout" role="status" style={{ position: 'absolute', left: Math.min(zg.rect.x, 62) + '%', top: Math.max(zg.rect.y, 8) + '%', transform: 'translateY(-110%)', background: C.ink, color: 'var(--on-ink)', fontFamily: mono, fontSize: 11, padding: '2px 7px', borderRadius: 4, whiteSpace: 'nowrap', pointerEvents: 'none' }}>{['x', 'y', 'w', 'h'].map((k: any) => k.toUpperCase() + ' ' + zg.rect[k].toFixed(1)).join('  ')}</div> : null}
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginTop: 8, padding: '8px 10px', background: C.card, border: '1px solid ' + C.line, borderRadius: 8 }}>
              {playCtl}
              <div style={{ flexBasis: '100%', display: 'flex', alignItems: 'center', gap: 10 }}>
                <span style={{ fontFamily: mono, fontSize: 9.5, letterSpacing: '.12em', textTransform: 'uppercase', color: C.muted }}>{t('ws.f72.scrub_lbl')}</span>
                <input type="range" data-testid="f72-scrub2" min={0} max={t1} step={1} value={scrub == null ? t0 : scrub} onChange={(e: any) => put({ playing: false, playT: +e.target.value })} style={{ flex: 1 }} aria-label={t('ws.f72.scrub')} />
                <span style={{ fontFamily: mono, fontSize: 11.5 }} data-testid="f72-date2">{fmt(day)}</span>
              </div>
            </div>
            <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', marginTop: 8, padding: '6px 10px', border: '1px solid ' + C.line, borderRadius: 8, fontSize: 11.5, color: C.soft }} data-testid="f72-legend">
              {STATUSES.map((s: any) => <span key={s}><span aria-hidden="true" style={{ marginRight: 5 }}>{(ZONE_GLYPH as any)[s]}</span>{t('ws.f72.lg_' + s)}</span>)}
            </div>
            <div style={{ fontSize: 11.5, color: C.muted, marginTop: 6 }}>{t('ws.f72.status_note')}</div>
          </div>
          <div>
            <Section title={t('ws.f72.zones')} hint={t('ws.f72.zones_hint')}>
              <div style={{ display: 'flex', gap: 6, marginBottom: 8 }}>
                <button type="button" className="btn" data-testid="f72-zones-axis" disabled={viewer || !setup.points.length} title={t('ws.f72.zones_axis_title')} onClick={() => saveZones([...zones.filter((z: any) => z.source !== 'axis'), ...zonesFromPoints(project, setup, ext)], t('ws.f72.zones_axis'))}>{t('ws.f72.zones_axis')}</button>
                <label className="btn" style={{ cursor: viewer ? 'default' : 'pointer' }}>{t('ws.f72.import_zones')}<input type="file" accept=".json,application/json" data-testid="f72-import" ref={importRef} disabled={viewer} style={{ display: 'none' }} onChange={(e: any) => { const f = e.target.files && e.target.files[0]; if (f) importZones(f); e.target.value = ''; }} /></label>
              </div>
              <table style={{ borderCollapse: 'collapse', width: '100%' }}>
                <thead><tr><th style={th}>{t('ws.f72.zone')}</th><th style={th}>{t('ws.f72.source')}</th><th style={th}>{t('ws.f72.at_scrub')}</th><th style={{ ...th, textAlign: 'right' }}>%</th></tr></thead>
                <tbody>{zoneRows.map(({ z, st }: any, i: any) => (
                  <tr key={z.id} data-testid={'f72-zone-' + z.id} data-status={st.status} onClick={() => setSelZone(z.id)} style={{ cursor: 'pointer', background: z.id === selZone ? '#DCEBE3' : 'transparent' }} tabIndex={0} onKeyDown={keyActivate(() => setSelZone(z.id))}>
                    <td style={td}><b style={{ fontFamily: mono }}>{zoneCode(i)}</b> {z.name}<div style={{ fontFamily: mono, fontSize: 10, color: C.muted }}>{z.acts.slice(0, 4).join(', ')}{z.acts.length > 4 ? ' +' + (z.acts.length - 4) : ''}</div></td>
                    <td style={{ ...td, color: C.muted }}>{t('ws.f72.src_' + z.source)}</td>
                    <td style={td}><Badge tone={({ notstarted: 'muted', inprogress: 'warn', complete: 'ok', delayed: 'bad' } as any)[st.status]}><span aria-hidden="true">{(ZONE_GLYPH as any)[st.status]}</span> {t('ws.f72.st_' + st.status)}</Badge></td>
                    <td style={{ ...td, textAlign: 'right', fontFamily: mono }} data-testid={'f72-zone-pct-' + z.id}>{st.pct} %{st.actual != null && st.status === 'delayed' ? ' ' + t('ws.f72.vs', { p: Math.round(st.planned * 100) }) : ''}</td>
                  </tr>))}
                </tbody>
              </table>
              {!zones.length ? (
                <div data-testid="f72-nozones" style={{ border: '1px dashed ' + C.line2, borderRadius: 8, padding: '16px 14px', marginTop: 6, textAlign: 'center' }}>
                  <div data-testid="f72-nozones-card" style={{ fontWeight: 700, fontSize: 13 }}>{t('ws.f72.no_zones_h')}</div>
                  <div style={{ fontSize: 12, color: C.muted, margin: '4px 0 10px' }}>{t('ws.f72.no_zones')}</div>
                  <div style={{ display: 'flex', gap: 8, justifyContent: 'center', flexWrap: 'wrap' }}>
                    <button type="button" className="btn ink" data-testid="f72-empty-draw" disabled={viewer} onClick={() => setDraw(true)}>{t('ws.f72.draw_zone')}</button>
                    <button type="button" className="btn" data-testid="f72-empty-axis" disabled={viewer || !setup.points.length} title={t('ws.f72.zones_axis_title')} onClick={() => saveZones([...zones.filter((z: any) => z.source !== 'axis'), ...zonesFromPoints(project, setup, ext)], t('ws.f72.zones_axis'))}>{t('ws.f72.zones_axis')}</button>
                    <button type="button" className="btn" data-testid="f72-empty-import" disabled={viewer} onClick={() => importRef.current && importRef.current.click()}>{t('ws.f72.import_zones')}</button>
                  </div>
                </div>) : null}
              {sz ? (
                <div data-testid="f72-zone-edit" style={{ marginTop: 10, padding: 10, border: '1px solid ' + C.line2, borderRadius: 8, background: 'var(--surface)' }}>
                  <Field label={t('ws.f72.zone_name')}>
                    <span style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                      <input style={{ ...inputStyle, flex: 1 }} data-testid="f72-zone-name" defaultValue={sz.name} key={sz.id + sz.name} disabled={viewer} onBlur={(e: any) => { if (e.target.value && e.target.value !== sz.name) patchZone(sz.id, { name: e.target.value }); }} />
                      <button type="button" className="btn ghost" data-testid="f72-zone-del" disabled={viewer} aria-label={t('ws.f72.remove')} title={t('ws.f72.remove')} onClick={() => { saveZones(zones.filter((z: any) => z.id !== sz.id)); setSelZone(null); }}>{'×'}</button>
                    </span>
                  </Field>
                  <div style={{ display: 'flex', gap: 8, alignItems: 'flex-end', marginTop: 8, flexWrap: 'wrap' }} data-testid="f72-zone-rect">
                    {['x', 'y', 'w', 'h'].map((k: any) => <Field key={k} label={k.toUpperCase() + ' %'}>{editOk
                      ? <NumInput testid={'f72-zone-' + k} value={sz.rect[k]} min={0} max={100} step={0.5} width={66} invalid={zField === k} onCommit={(v: any) => commitRect(sz.id, { ...sz.rect, [k]: v }, undefined, k)} />
                      : <span data-testid={'f72-zone-' + k} style={{ fontFamily: mono, fontSize: 12.5, padding: '5px 0' }}>{sz.rect[k]}</span>}</Field>)}
                  </div>
                  {zNote ? <div role="status" data-testid="f72-zone-note" style={{ display: 'flex', gap: 6, fontSize: 11.5, color: 'var(--bad-ink)', marginTop: 4 }}><span aria-hidden="true">{'⚠'}</span><span>{t('ws.f72.zone_' + zNote)}</span></div> : null}
                  {ZE.overlaps(zones, sz.id).map((o: any) => <div key={o.id} data-testid={'f72-overlap-' + o.id} style={{ ...noteBox, marginTop: 6 }}><span aria-hidden="true">{'⚠'}</span><span><b>{t('ws.f72.zone_overlap', { a: zoneCode(zones.findIndex((q: any) => q.id === sz.id)), b: zoneCode(zones.findIndex((q: any) => q.id === o.id)), p: o.pct })}</b> {t('ws.f72.zone_overlap2')}</span></div>)}
                  <div style={{ marginTop: 8 }}><Field label={t('ws.f72.map_acts')}>
                    <span style={{ maxHeight: 150, overflow: 'auto', display: 'flex', flexWrap: 'wrap', gap: '2px 12px' }}>
                      {project.activities.filter((a: any) => a.dur > 0).map((a: any) => <label key={a.id} title={a.name} style={{ fontSize: 12, fontFamily: mono, whiteSpace: 'nowrap' }}><input type="checkbox" data-testid={'f72-map-' + a.id} aria-label={a.id + ' ' + a.name} checked={sz.acts.includes(a.id)} disabled={viewer} onChange={() => toggleAct(sz.id, a.id)} /> {a.id}</label>)}
                    </span>
                  </Field></div>
                </div>) : null}
            </Section>
          </div>
        </div>
      ) : null}
    </WinFrame>
  );
}

