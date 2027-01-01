// F187 BIM workspace (IFC / BIM 3D, docs/roadmap/ifc-bim-3d.md step 3; board BM12 in docs/design/ifc3d-canvas; matrix BIM-110 to BIM-116):
// the reference product's ten-tab ribbon (logic/bimRibbon.js, one source with the canvas), File menu with the Exchange page, left / right /
// bottom docks with their tabs, and the centre view tabs and 3D toolbar. A command whose stage is not 'built' stays visible and focusable,
// aria-disabled, with its stage and matrix row in the tooltip. Built: View > Workspace (Windows, Export / Import / Reset Layout; the layout
// lives in this browser, api.prefs) and, step 3a, File > New from IFC with the 3D view (Bim3dView.tsx) and its toolbar modes, fit, views,
// render mode and opacity. Building Explorer and properties fill in step 4. The IFC engine runs in its own worker (bim/ifcClient.js).
import React from 'react';
import { tr, addStrings, useLocale } from '../../i18n/index.js';
import strings from '../../i18n/ws/bim.json' with { type: 'json' };
import { G as GGlyph } from '../shell/glyphs.jsx';
const G: any = GGlyph;
import { downloadFile } from '../../util/download.ts';
import { BIM_RIBBON, APP_MENU, DOCKS, VIEW_TABS, VIEW_TOOLS, cleanLayout, DEFAULT_LAYOUT, LAYOUT_KIND } from '../logic/bimRibbon.ts';
import { MAX_BYTES } from '../logic/ifcBind.ts';
import { openIfc as openInWorker, LICENCE } from '../../bim/ifcClient.ts';
import { demoFile, sampleEvent, MODEL_SAMPLES } from '../../projects/demoFiles.ts';
import SampleChoice from './SampleChoice.tsx';
import { VIEWS, RENDER_MODES, SEL_MODES, combineSel } from '../../bim/scene3d.ts';
import Bim3dView, { ROTATE_TYPES } from './Bim3dView.tsx';
import BimMenu from './BimMenu.tsx';
import BimExplorer from './BimExplorer.tsx';
import BimProps from './BimProps.tsx';
import BimSelInfo from './BimSelInfo.tsx';
import BimLevelMap from './BimLevelMap.tsx';
import BimSchedule from './BimSchedule.tsx';
import BimMilestones from './BimMilestones.tsx';
import BimAnimation from './BimAnimation.tsx';
import BimPlannerFlow, { usePlannerEngine, usePlannerFrame } from './BimPlannerFlow.tsx';
import { plannerAnimation, plannerElements, plannerPaint } from '../../bim/plannerFlow.ts';
import type { PlannerModelMetadata, PlannerSettings } from '../../bim/plannerFlow.ts';
import type { BimModelSnapshot } from '../../io/ifcExchange.ts';
import { engineApi } from '../../engine/engineApi.js';
import { playState } from '../../views/GanttPlay.jsx';
import { statesAt, overlayAt } from '../../bim/fourd.ts';
import { FindDialog, InfoDialog, RenameDialog, SettingsDialog, RuleDialog, KeysDialog, ShotDialog, ColoursDialog, TextureDialog, AskDialog } from './BimDialogs.tsx';
import { parseAsk, runAsk } from '../../bim/assist.ts';
import { cleanTextures } from '../../bim/textures.ts';
import { levelsOf, linksOf, linkTo } from '../../bim/links.ts';
import { cleanSettings, fmtQty, BACKGROUNDS, storeysOf } from '../../bim/panes.ts';
import { spatialOf, applySpatial, setLayout, moveTo as spMoveTo, stepStorey } from '../../bim/spatial.ts';
import { SpatialDialog, MoveDialog, StepDialog } from './BimSpatial.tsx';
import { FACES, faceOf, withFace, MAX_PLANES } from '../../bim/section.ts';
import BimSets, { SetDialog, ManageDialog } from './BimSets.tsx';
import { setsOf, addSet, editSet, removeSet, moveSet, copySets, pasteSets, ruleIds, modelSig } from '../../bim/sets.ts';
import BimBreakdowns, { BreakdownDialog, LegendDialog, ViewLegend } from './BimBreakdowns.tsx';
import { breakdownsOf, nextBreakdownId, cleanBreakdowns, propsOf, groupTree, colourMap, FLOAT } from '../../bim/breakdowns.ts';
import BimViews from './BimViews.tsx';
import { viewsOf, addView, removeView, renameView, moveView, nextViewName, camAt, LEG_MS } from '../../bim/views.ts';
import { assignmentOf, baselineOf } from '../../bim/schemes.ts';
import './bim.css';
import type { WinWindowProps } from './winApi.ts';

// BIM-111: these need the BIM model store or an IFC writer (owner question Q3), so stage B3
const MENU_LATER: any = { New: 'BIM-111', 'Projects and Versions': 'BIM-209', 'Online Projects': 'BIM-209', 'Save As': 'BIM-111', 'Export to IFC': 'BIM-111' };
const MODES: any = { 'Navigation Mode': 'nav', 'Selection Mode': 'select', Pan: 'pan', Zoom: 'zoom', 'Rotate Mode': 'rotate', 'Walk Mode': 'walk' };
const POPS: any = ['Selection Modes', 'Set Rotate Type', 'Render Mode', 'Predefined Views', 'Opacity', 'Field of View', 'Background', 'Grid Options', 'Set Aspect Ratio', 'Animation Viewpoint', 'Animation Scene'];
const ASPECTS: any = ['Free', '16:9', '4:3', '1:1'], GRID_STEPS: any = [0.5, 1, 2, 5, 10];
const HEXC: any = /^#[0-9a-f]{6}$/i;
const ORTHO: any = (VIEW_TABS as any)[1], CC3: any = (VIEW_TABS as any)[3], CCO: any = (VIEW_TABS as any)[4];
// Viewer Mode of the colour-coded views (BIM-141): takeoffs and classifications come with the cost stage
const CC_MODES: any = [['Custom Breakdowns', ''], ['Quantity Takeoffs', 'BIM-190'], ['Classification', 'BIM-191']];
const DIALOGS: any = ['Find Elements', 'AI Assistant', 'Project Information', 'Rename Project', 'General Settings', 'Viewport Settings', 'Units'];
const SETTINGS: any = ['General Settings', 'Viewport Settings', 'Units', 'Schedule Settings'];
const SV: any = 'Schedule Viewer';
// the Selection tab (BIM-137) runs the same actions as the view menu
const SEL_CMDS: any = { 'Select Previous': 'Previous Selection', 'Select Next': 'Next Selection', 'Invert Selection': 'Invert Selection', 'By Type': 'By Type', 'By Color': 'By Color', 'Entire Family': 'Entire Family', 'Entire Category': 'Entire Category', 'Copy GUIDs': 'Copy GUIDs', 'Copy Source IDs': 'Copy Source IDs' };
// Selection Sets ribbon tab and pane toolbar (BIM-130 to BIM-134); the Manage window's own buttons share the runner
const SET_CMDS: any = ['New Selection Set', 'New Smart Set', 'New Folder', 'Manage Selection Sets', 'Update All', 'Update Selected'];
const NEED_MODEL: any = ['Find Elements', 'Project Information', 'Rename Project', ...Object.keys(SEL_CMDS), ...SET_CMDS, 'Enable Sectioning', 'Splitting Planes', 'Element Colors', 'Texture Editor', 'AI Assistant', 'Perspective Color Coded', 'Ortho Color Coded', 'Assignment', 'Baseline Schedule', 'Edit Spatial Structure', 'Move to Building/Storey', 'Move Above/Below Storey'];
const familyOf: any = (e: any) => String(e.family || '').split(':')[0].trim(); // 'Basic Wall:200' -> 'Basic Wall' (ours: IFC has no family, the type name carries it)
const ERR: any = { engine: 'ws.bim.err_engine', schema: 'ws.bim.err_schema', broken: 'ws.bim.err_broken', size: 'ws.bim.err_size' };

addStrings(strings);

const SIDES: any = ['left', 'right', 'bottom'];
const docksOf: any = (side: any) => DOCKS.filter((d: any) => d[1] === side);
const slug: any = (s: any) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

function Cmd({ c, onRun, size = 22, off = false, pressed }: any) {
  const [label, icon, row, stage] = c, live: any = stage === 'built' && !off;
  return (
    <button type="button" className="bim-cmd" data-testid={'bim-cmd-' + slug(label)} aria-disabled={live ? undefined : 'true'} aria-pressed={pressed}
      title={live ? label : stage === 'built' ? tr('ws.bim.need_model', { c: label }) : tr('ws.bim.stage', { c: label, s: stage, r: row })} onClick={live ? () => onRun(label) : undefined}>
      <G n={'p6:' + icon} s={size} /><span>{label.split('/').join('/' + String.fromCharCode(0x200b))}</span>
    </button>
  );
}

function DockTabs({ side, value, onChange }: any) {
  return (
    <div className="bim-dtabs" role="tablist" aria-label={tr('ws.bim.' + side)}>
      {docksOf(side).map(([n]: any) => <button type="button" key={n} role="tab" aria-selected={n === value} data-testid={'bim-dock-' + slug(n)} onClick={() => onChange(n)}>{n}</button>)}
    </div>
  );
}

function DockBody({ side, name, children }: any) {
  const d: any = DOCKS.find((x: any) => x[0] === name);
  const body: any = d[3] !== 'built' ? <p className="bim-note">{tr('ws.bim.dock_empty', { d: name, s: d[3] })}</p> : children || <p className="bim-note">{tr('ws.bim.dock_wait', { d: name })}</p>;
  return <div className={'bim-dbody' + (d[3] === 'built' && children ? ' fill' : '')} data-testid={'bim-' + side + '-body'}>{body}</div>;
}

export default function F187Window({ api, props }: WinWindowProps) {
  useLocale();
  const prefs: any = React.useMemo(() => api.prefs('F187'), [api]);
  const [lay, setLay] = React.useState(() => cleanLayout(prefs.get('layout', null)));
  const [menu, setMenu] = React.useState(false), [wins, setWins] = React.useState(false), [msg, setMsg] = React.useState('');
  const fileRef: any = React.useRef(null);
  const put: any = (patch: any) => setLay((l: any) => { const n = cleanLayout({ ...l, ...patch }); prefs.set('layout', n); return n; });
  // deep link from the Model tab (BIM-100): 4d = Schedule Viewer with Schedule Animation, link = Schedule Editor, colour = the colour-coded
  // view with Custom Breakdowns; viewer just opens (no model yet: the window's own Open state)
  React.useEffect(() => {
    const t: any = props && props.tab, go: any = (f: any) => setLay((l: any) => { const n = cleanLayout(f(l)); prefs.set('layout', n); return n; });
    if (t === '4d') go((l: any) => ({ ...l, view: 'Schedule Viewer', bottom: 'Schedule Animation', show: { ...l.show, bottom: true } }));
    else if (t === 'link') go((l: any) => ({ ...l, bottom: 'Schedule Editor', show: { ...l.show, bottom: true } }));
    else if (t === 'colour') go((l: any) => ({ ...l, view: '3D Color Coded View', left: 'Custom Breakdowns', show: { ...l.show, left: true } }));
  }, [props && props.tab, props && props.token]); // eslint-disable-line react-hooks/exhaustive-deps
  const p: any = api.project();
  const active: any = api.app?.projActive?.(), unsaved: any = api.app?.histSaveInfo?.().unsaved || 0;
  const projectIdentity = [active?.project?.id || active?.id || p?.id || p?.name || '', active?.cutoff?.id].join('|');
  const owner = React.useRef(projectIdentity);
  owner.current = projectIdentity;
  // the opened model: geometry lives in memory only (engine.js); a new file or closing the window frees it
  const opening: any = React.useRef(null); // the AbortController of an open in progress (BIM-003 Cancel)
  const [openedModel, setModel] = React.useState<any>(null), [busy, setBusy] = React.useState(''), [err, setErr] = React.useState('');
  const model = openedModel?.projectIdentity === projectIdentity ? openedModel : null;
  React.useEffect(() => {
    opening.current?.abort();
    autoDone.current = '';
    readArchive.current = '';
    setModel(null);
    setBusy('');
  }, [projectIdentity]);
  // sections and measure (B2, BM04): the cut lives in the view only; tool '' | 'plane' | 'measure'
  const [section, setSection] = React.useState<any>(null), [tool, setTool] = React.useState(''), [secAll, setSecAll] = React.useState<any>(null);
  // view tools (B2, BM16): Field of View, Grid Options, Set Aspect Ratio live in this browser session; Element Colors on the project
  const [cam, setCam] = React.useState<any>(null); // the 3D camera, for the Level Map
  const [fov, setFov] = React.useState(45), [grid, setGrid] = React.useState({ on: false, step: 1 }), [aspect, setAspect] = React.useState('Free');
  const [mode, setMode] = React.useState('nav'), [render, setRender] = React.useState((RENDER_MODES as any)[0]), [opacity, setOpacity] = React.useState(100);
  const [sel, setSel] = React.useState<any[]>([]), [pop, setPop] = React.useState(''), ifcRef: any = React.useRef(null), view3d: any = React.useRef(null);
  React.useEffect(() => () => { if (model) model.close(); }, [model]);
  const openIfc: any = async (e: any) => {
    const f: any = e.target.files && e.target.files[0]; e.target.value = '';
    if (!f) return;
    setErr(''); setMsg('');
    opening.current?.abort();
    const ac = new AbortController(); opening.current = ac;
    try {
      if (f.size > MAX_BYTES) throw Object.assign(new Error('too large'), { code: 'size' });
      setBusy(f.name);
      const bytes = new Uint8Array(await f.arrayBuffer());
      const exchange = await import('../../io/ifcExchange.ts');
      const fmt = exchange.detectModelFormat(bytes, f.name);
      let snapshot: BimModelSnapshot | undefined;
      if (fmt === 'ifcx') {
        await engineApi.load();
        const imported = exchange.importIfcOrIfcx(bytes, f.name);
        if (!imported.ok || !imported.model) throw new Error(imported.errors.join(' ') || 'Invalid IFCX model.');
        snapshot = imported.model;
      }
      const m: any = snapshot ? exchange.modelSnapshotToWorkerResult(snapshot) : await openInWorker(bytes.buffer, { signal: ac.signal }); // the engine runs in its own worker (bim/ifc.worker.js)
      if (ac.signal.aborted || owner.current !== projectIdentity) { m.close(); return; }
      setSel([]); setPop(''); setSection(null); setTool(''); setHidden(new Set()); setLocked(new Set()); setDim(null); setVpMenu(null); visHist.current = []; selHist.current = { list: [], i: -1, nav: false }; setDlg(''); setRender(settings.edges ? 'Shaded with edges' : (RENDER_MODES as any)[0]);
      setModel({ projectIdentity, file: f, snapshot, name: f.name, schema: m.schema, meshes: m.meshes, data: { spatial: m.spatial, index: m.index }, units: m.units, props: m.props, find: m.find, values: m.values, close: m.close, opened: new Date().toLocaleString() });
      setLay((l: any) => {
        const n = cleanLayout({ ...l, view: l.view === SV ? SV : (VIEW_TABS as any)[0] });
        prefs.set('layout', n);
        return n;
      });
    } catch (x: any) {
      if (owner.current !== projectIdentity || opening.current !== ac) return;
      if (x && x.code === 'cancel') { setModel(null); setMsg(tr('ws.bim.open_cancelled', { f: f.name })); return; } // the worker stopped, with the model before
      setErr(tr((ERR as any)[x && x.code] || 'ws.bim.err_other', { f: f.name, m: (x && x.message) || String(x) }));
    } finally { if (opening.current === ac) { setBusy(''); opening.current = null; } }
  };
  const closeModel: any = () => { setSection(null); setTool(''); setModel(null); setSel([]); setHidden(new Set()); setLocked(new Set()); setDim(null); setMsg(tr('ws.bim.closed')); };
  // File > Save: the BIM name and links live on the schedule project, so Save saves a version of it (the Save version command)
  const saveProject: any = () => Promise.resolve(api.app.projSaveVersion(active.cutoff.id)).then((c: any) => { if (c) setMsg(tr('ws.bim.saved', { v: c.label })); });
  const fileRun: any = { 'New from IFC': () => ifcRef.current && ifcRef.current.click(), Open: () => ifcRef.current && ifcRef.current.click(), 'Close Project': closeModel, Save: saveProject, Quit: () => api.close('F187') };
  const fileOff: any = (m: any) => ((MENU_LATER as any)[m] ? tr('ws.bim.stage', { c: m, s: 'B3', r: (MENU_LATER as any)[m] }) : m === 'Close Project' && !model ? tr('ws.bim.need_model', { c: m }) : m === 'Save' && !active ? tr('ws.bim.save_none') : '');
  const [hidden, setHidden] = React.useState<any>(() => new Set()), [locked, setLocked] = React.useState<any>(() => new Set()), [dlg, setDlg] = React.useState('');
  const [settings, setSettingsState] = React.useState(() => cleanSettings(prefs.get('settings', null)));
  const saveSettings: any = (x: any) => { const c = cleanSettings(x); prefs.set('settings', c); setSettingsState(c); setMsg(tr('ws.bim.settings_saved')); };
  // the BIM project name (Rename Project): kept on the project (undoable) when one is open, else for this session only
  const ext: any = (p && api.ext('F187')) || null, [localName, setLocalName] = React.useState(''), [askSample, setAskSample] = React.useState(false);
  // a project that names a shipped sample model (ext.F187.sample) or a synthetic Rule-Book model (ext.F187.rulebookModel) opens it by itself
  const sampleIfc: any = ext && Object.values(MODEL_SAMPLES).includes(ext.sample) ? ext.sample : '';
  const rulebookModel: string = ext && typeof ext.rulebookModel === 'string' ? ext.rulebookModel : '';
  const autoKey: any = sampleIfc ? ((active && active.id) || '') + '|' + sampleIfc : rulebookModel ? ((active && active.id) || '') + '|rb:' + rulebookModel : '', autoDone: any = React.useRef('');
  React.useEffect(() => { // once per project: a model closed by hand stays closed
    if (!autoKey || autoDone.current === autoKey || ext?.snapshot || p?.bimModel || p?.ext?.F12?.ifc?.snapshot) return;
    let current = true;
    const file = sampleIfc
      ? demoFile('model', sampleIfc)
      : import('../../demos/rulebookDemoGeometry.ts').then((m: any) => m.buildRulebookIfcFile(rulebookModel));
    file.then((f: File) => {
      if (!current) return;
      autoDone.current = autoKey;
      void openIfc(sampleEvent(f));
    }).catch((x: Error) => {
      if (current) setErr(x.message);
    });
    return () => { current = false; };
  }, [autoKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const savedSnapshot: BimModelSnapshot | undefined = ext?.snapshot || p?.bimModel || p?.ext?.F12?.ifc?.snapshot;
  const kept = React.useRef<File | null>(null);
  const [keeping, setKeeping] = React.useState(false);
  const retained = model && (kept.current === model.file || model.snapshot === savedSnapshot && !!savedSnapshot);
  const keepModel = async () => {
    const f: File | undefined = model?.file;
    if (!f || !p || keeping || api.role() === 'viewer') return;
    setKeeping(true);
    try {
      await engineApi.load();
      const exchange = await import('../../io/ifcExchange.ts');
      const parsed = exchange.importIfcOrIfcx(new Uint8Array(await f.arrayBuffer()), f.name);
      if (!parsed.ok || !parsed.model || !parsed.sourceBytesBase64) throw new Error(parsed.errors.join(' ') || 'Unable to keep this model.');
      const current = api.project();
      if (!current || owner.current !== projectIdentity) return;
      const result = api.commit({ ...current, bimModel: parsed.model,
        ext: { ...current.ext, F187: { ...current.ext?.F187, snapshot: parsed.model } },
        sourceEnvelope: { ...current.sourceEnvelope, originFormat: parsed.format === 'ifcx' ? 'IFCX' : 'IFC',
          originalFilename: f.name, sourceSha256: parsed.sourceSha256, sourceBytesBase64: parsed.sourceBytesBase64 },
      }, 'Keep model in project');
      if (result?.ok === false) throw new Error(result.error || 'Unable to keep this model.');
      kept.current = f;
      setMsg('Model saved with the project and its source bytes.');
    } catch (x) {
      setErr(x instanceof Error ? x.message : String(x));
    } finally {
      setKeeping(false);
    }
  };
  const archivedKey = savedSnapshot ? `${active?.id || p?.name}|${savedSnapshot.sourceSha256}` : '';
  const readArchive = React.useRef('');
  React.useEffect(() => {
    if (!savedSnapshot || readArchive.current === archivedKey || model && kept.current === model.file) return;
    readArchive.current = archivedKey;
    let live = true;
    void import('../../io/ifcExchange.ts').then(exchange => {
      if (!live || owner.current !== projectIdentity) return;
      const original = exchange.recoverModelSource(p);
      if (savedSnapshot.format === 'ifc-step' && original && original.filename === savedSnapshot.sourceFile) {
        const source = Uint8Array.from(original.bytes);
        const file = new File([source.buffer], original.filename);
        kept.current = file;
        void openIfc(sampleEvent(file));
        return;
      }
      const m = exchange.modelSnapshotToWorkerResult(savedSnapshot);
      setModel({ projectIdentity, name: savedSnapshot.sourceFile, snapshot: savedSnapshot, schema: m.schema, meshes: m.meshes,
        data: { spatial: m.spatial, index: m.index }, units: m.units, props: m.props, find: m.find, values: m.values,
        close: m.close, opened: new Date().toLocaleString() });
    }).catch((error: unknown) => {
      if (live && owner.current === projectIdentity) setErr(error instanceof Error ? error.message : String(error));
    });
    return () => { live = false; };
  }, [archivedKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const bimName: any = (ext && ext.name) || localName || (model && model.data.spatial && model.data.spatial.name) || (model ? model.name.replace(/.ifc$/i, '') : '');
  const rename: any = (n: any) => { if (p) api.setExt('F187', { ...(ext || {}), name: n }, tr('ws.bim.rename_label', { n })); else setLocalName(n); setMsg(tr('ws.bim.renamed', { n })); };
  const byId: any = React.useMemo(() => new Map(model ? model.data.index.map((e: any) => [e.id, e]) : []), [model]);
  // Manage > Spatial (BIM-173): the edits sit over the IFC tree; every pane reads the effective tree (spatialEff, mdata), the model
  // object itself never changes (a new one would close the worker)
  const spEdits: any = React.useMemo(() => spatialOf(p), [p]);
  const spatialEff: any = React.useMemo(() => (model ? applySpatial(model.data.spatial, spEdits) : null), [model, spEdits]);
  const mdata: any = React.useMemo(() => (model ? { ...model.data, spatial: spatialEff } : null), [model, spatialEff]);
  const spBuildings: any = React.useMemo(() => (model ? storeysOf(spatialEff, model.data.index) : []), [model, spatialEff]);
  const saveSpatial: any = (next: any, label: any) => api.setExt('F187', { ...(api.ext('F187') || {}), spatial: next }, label);
  const labelOf: any = React.useCallback((id: any) => { const e = byId.get(id); return e ? (e.name || e.cls.replace(/^Ifc/, '') + ' #' + id) + ' · ' + e.cls : '#' + id; }, [byId]);
  const zoom: any = (ids: any) => { if (view3d.current) view3d.current.zoomTo(ids); };
  // Selection Modes (BIM-151): a pick or a window makes a new selection, or adds, intersects or subtracts
  const [selMode, setSelMode] = React.useState((SEL_MODES as any)[0]), [rotateType, setRotateType] = React.useState((ROTATE_TYPES as any)[0]), modeRef: any = React.useRef(selMode); modeRef.current = selMode;
  const pick: any = React.useCallback((id: any) => {
    const how: any = modeRef.current;
    if (id == null && how !== 'New') return;
    setSel((cur: any) => combineSel(cur, id == null ? [] : [id], how));
    setMsg(id == null ? '' : tr('ws.bim.picked', { id }));
  }, []);
  const windowSel: any = React.useCallback((ids: any) => { setSel((cur: any) => { const n = combineSel(cur, ids, modeRef.current); setMsg(tr('ws.bim.selected_n', { n: n.length })); return n; }); }, []);
  // Previous / Next Selection and Undo Visibility (viewport right-click, BIM-153)
  const selHist: any = React.useRef({ list: [], i: -1, nav: false }), visHist: any = React.useRef([]);
  React.useEffect(() => { const h = selHist.current; if (h.nav) { h.nav = false; return; } if (!sel.length) return; h.list = [...h.list.slice(0, h.i + 1), sel].slice(-50); h.i = h.list.length - 1; }, [sel]);
  const [dim, setDim] = React.useState<any>(null), [vpMenu, setVpMenu] = React.useState<any>(null);
  const selectIds: any = React.useCallback((ids: any) => { setSel(ids); setMsg(ids.length === 1 ? tr('ws.bim.picked', { id: ids[0] }) : tr('ws.bim.selected_n', { n: ids.length })); }, []);
  const selectFromTree: any = (ids: any) => { selectIds(ids); if (settings.zoomOnSelect) zoom(ids); };
  // Selection Sets (B2, BM14): kept on the project (ext.F187.sets), one undo step per change; a viewer or no project only reads
  const sets: any = React.useMemo(() => setsOf(p), [p]);
  const sig: any = React.useMemo(() => (model ? modelSig(model.data.index) : ''), [model]);
  const [ssActive, setSsActive] = React.useState(''), [ssForm, setSsForm] = React.useState<any>(null), [ssClip, setSsClip] = React.useState<any>(null);
  const viewer: any = api.role && api.role() === 'viewer', ssEdit: any = !!p && !viewer, ssWhy: any = !p ? tr('ws.bim.ss_noproj') : viewer ? tr('ws.bim.ss_viewer') : '';
  const saveSets: any = (next: any, label: any) => api.setExt('F187', { ...(api.ext('F187') || {}), sets: next }, label);
  const ssCur: any = sets.find((s: any) => s.id === ssActive), ssParent: any = ssCur ? (ssCur.kind === 'folder' ? ssCur.id : ssCur.parent) : '';
  const guidsOf: any = (ids: any) => ids.map((id: any) => (byId.get(id) || {}).guid).filter(Boolean);
  const saveForm: any = (v: any) => {
    const f: any = ssForm, item: any = f.id ? sets.find((s: any) => s.id === f.id) : null, kind: any = item ? item.kind : f.kind;
    const content: any = kind === 'smart' ? { rules: v.rules, guids: guidsOf(v.ids), sig } : kind === 'set' && !item ? { guids: guidsOf(v.ids) } : {};
    let next, id;
    if (item) { next = editSet(sets, item.id, { name: v.name, desc: v.desc, ...content }); id = item.id; if (v.parent !== item.parent) next = moveSet(next, id, v.parent) || next; }
    else ({ sets: next, id } = addSet(sets, { kind, name: v.name, desc: v.desc, parent: v.parent, ...content }));
    saveSets(next, tr(item ? 'ws.bim.ss_edit_l' : 'ws.bim.ss_new_l', { s: v.name }));
    setSsActive(id); setMsg(tr('ws.bim.ss_saved', { s: v.name, n: (next.find((s: any) => s.id === id) || {}).guids.length }));
  };
  // Update All / Update Selected (BIM-134): smart sets re-sort by hand; locked ones stay as they were
  const updateSets: any = async (only: any) => {
    const pick: any = only ? sets.filter((s: any) => s.id === ssActive || (ssCur && ssCur.kind === 'folder' && s.parent === ssCur.id)) : sets;
    const smart: any = pick.filter((s: any) => s.kind === 'smart'), todo: any = smart.filter((s: any) => !s.locked);
    if (!todo.length) { setMsg(tr('ws.bim.ss_no_smart')); return; }
    setMsg(tr('ws.bim.ss_updating'));
    try {
      const got: any = new Map();
      for (const s of todo) got.set(s.id, guidsOf(await ruleIds(s.rules, ssCtx)));
      saveSets(setsOf(api.project()).map((s: any) => (got.has(s.id) ? { ...s, guids: got.get(s.id), sig } : s)), tr('ws.bim.ss_update_l'));
      const left: any = smart.length - todo.length;
      setMsg(tr('ws.bim.ss_updated', { n: todo.length, l: left ? tr('ws.bim.ss_updated_l', { n: left }) : '' }));
    } catch (x: any) { setMsg(tr('ws.bim.err_other', { f: model.name, m: (x && x.message) || String(x) })); }
  };
  const runSets: any = (t: any) => {
    if (t !== 'Manage Selection Sets' && t !== 'Copy' && ssWhy) { setMsg(ssWhy); return; }
    if (t === 'New Selection Set') { if (!sel.length) { setMsg(tr('ws.bim.need_sel', { c: t })); return; } setSsForm({ kind: 'set', ids: sel, parent: ssParent }); }
    else if (t === 'New Smart Set') setSsForm({ kind: 'smart', parent: ssParent });
    else if (t === 'New Folder' || t === 'New Selection Set Folder') setSsForm({ kind: 'folder', parent: ssParent });
    else if (t === 'Manage Selection Sets') setDlg(t);
    else if (t === 'Update All' || t === 'Update Selected') updateSets(t === 'Update Selected');
    else if (!ssCur && t !== 'Paste') setMsg(tr('ws.bim.ss_pick'));
    else if (ssCur && ssCur.locked && (t === 'Edit' || t === 'Delete')) setMsg(tr('ws.bim.ss_is_locked', { s: ssCur.name }));
    else if (t === 'Edit') setSsForm({ id: ssCur.id });
    else if (t === 'Delete') { saveSets(removeSet(sets, ssCur.id), tr('ws.bim.ss_del_l', { s: ssCur.name })); setSsActive(''); setMsg(tr('ws.bim.ss_deleted', { s: ssCur.name })); }
    else if (t === 'Copy') { setSsClip(copySets(sets, ssCur.id)); setMsg(tr('ws.bim.ss_copied', { s: ssCur.name })); }
    else if (t === 'Paste' && ssClip) { const r = pasteSets(sets, ssClip, ssParent); saveSets(r.sets, tr('ws.bim.ss_paste_l', { s: ssClip[0].name })); setSsActive(r.id); setMsg(tr('ws.bim.ss_saved', { s: ssClip[0].name + ' - Copy', n: ssClip[0].guids.length })); }
  };
  const moveTo: any = (id: any, parent: any) => { const s = sets.find((x: any) => x.id === id), next = moveSet(sets, id, parent); if (!next) { setMsg(tr('ws.bim.ss_move_bad')); return; } saveSets(next, tr('ws.bim.ss_move_l', { s: s.name })); };
  const ssCtx: any = React.useMemo(() => (model ? { index: model.data.index, levels: levelsOf(spatialEff), find: model.find } : null), [model, spatialEff]);
  // Custom Breakdowns and the colour-coded views (B2, BM15): kept on the project (ext.F187.breakdowns); property values read once per model
  const bds: any = React.useMemo(() => breakdownsOf(p), [p]);
  const [bdId, setBdId] = React.useState(''), [bdForm, setBdForm] = React.useState<any>(null), [bdVals, setBdVals] = React.useState<any>({}), [ccOnly, setCcOnly] = React.useState(false), [ccMode, setCcMode] = React.useState((CC_MODES as any)[0][0]);
  const bd: any = bds.find((b: any) => b.id === bdId) || bds[0] || null;
  React.useEffect(() => { setBdVals({}); }, [model]);
  const bdNeed: any = model && bd ? propsOf(bd).filter((x: any) => !(x in bdVals)) : [];
  React.useEffect(() => {
    if (!bdNeed.length) return undefined;
    let live: any = true;
    const ids: any = model.data.index.map((e: any) => e.id);
    Promise.all(bdNeed.map((x: any) => model.values(ids, x).then((v: any) => [x, v]))).then((got: any) => { if (live) setBdVals((v: any) => ({ ...v, ...Object.fromEntries(got) })); },
      (x: any) => { if (live) { setMsg(tr('ws.bim.bd_err', { m: (x && x.message) || String(x) })); setBdVals((v: any) => ({ ...v, ...Object.fromEntries(bdNeed.map((k: any) => [k, {}])) })); } });
    return () => { live = false; };
  }, [bdNeed.join('|'), model]); // eslint-disable-line react-hooks/exhaustive-deps
  // Group by Total Float (BIM-061): the linked activity's total float from the CPM (LS - ES, grid days); only when a rule asks for it
  const wantsFloat: any = !!(bd && bd.rules.some((r: any) => r.by === 'Total Float'));
  const floatsNow: any = () => {
    const c: any = api.cpm(), byEl: any = linksOf(p, model.data.index).byId, out: any = {};
    if (!c || !c.LS || !c.ES) return out;
    for (const e of model.data.index) { const a = byEl.get(e.id); if (a != null && c.LS[a] != null && c.ES[a] != null) out[e.id] = c.LS[a] - c.ES[a]; }
    return out;
  };
  const floatVals: any = React.useMemo(() => (wantsFloat && model && p ? floatsNow() : null), [wantsFloat, model, p]); // eslint-disable-line react-hooks/exhaustive-deps
  const bdTree: any = React.useMemo(() => (model && bd && !bdNeed.length ? groupTree(bd, model.data.index, levelsOf(spatialEff), floatVals ? { ...bdVals, [FLOAT]: floatVals } : bdVals) : null), [model, spatialEff, bd, bdVals, bdNeed.length, floatVals]);
  const ccView: any = lay.view === CC3 || lay.view === CCO;
  const paint: any = React.useMemo(() => (ccView && ccMode === (CC_MODES as any)[0][0] && bdTree ? { colours: colourMap(bdTree.leaves), only: ccOnly } : null), [ccView, ccMode, bdTree, ccOnly]);
  const saveBds: any = (next: any, label: any) => api.setExt('F187', { ...(api.ext('F187') || {}), breakdowns: cleanBreakdowns(next) }, label);
  const runBd: any = (t: any) => {
    if (ssWhy) { setMsg(ssWhy); return; }
    if (t === 'New') setBdForm({});
    else if (!bd) setMsg(tr('ws.bim.bd_pick'));
    else if (t === 'Edit') setBdForm({ id: bd.id });
    else if (t === 'Edit Legend') setDlg('Edit Legend');
    else if (t === 'Delete') { saveBds(bds.filter((b: any) => b.id !== bd.id), tr('ws.bim.bd_del_l', { s: bd.name })); setBdId(''); setMsg(tr('ws.bim.bd_deleted', { s: bd.name })); }
  };
  const saveBd: any = (v: any) => {
    const old: any = bdForm.id ? bds.find((b: any) => b.id === bdForm.id) : null, id: any = old ? old.id : nextBreakdownId(bds);
    const item: any = { id, name: v.name, rules: v.rules, colour: v.colour, legend: old ? old.legend : {} };
    saveBds(old ? bds.map((b: any) => (b.id === id ? item : b)) : [...bds, item], tr(old ? 'ws.bim.bd_edit_l' : 'ws.bim.bd_new_l', { s: v.name }));
    setBdId(id); setMsg(tr('ws.bim.bd_saved', { s: v.name }));
  };
  const quickBd: any = (by: any) => { const rules = [{ by }, ...bd.rules.slice(1)]; saveBds(bds.map((b: any) => (b.id === bd.id ? { ...b, rules, legend: {} } : b)), tr('ws.bim.bd_edit_l', { s: bd.name })); };
  // Favorite Properties (BIM-161): property names kept in this browser (api.prefs), like the layout
  const [favs, setFavs] = React.useState(() => (Array.isArray(prefs.get('favs', null)) ? prefs.get('favs', null).filter((x: any) => typeof x === 'string').slice(0, 50) : []));
  const saveFavs: any = (next: any) => { const c = next.filter((x: any) => typeof x === 'string' && x).slice(0, 50); prefs.set('favs', c); setFavs(c); };
  const createSetFrom: any = (prop: any, value: any) => { if (ssWhy) { setMsg(ssWhy); return; } setSsForm({ kind: 'smart', parent: ssParent, name: prop + ' = ' + value, rules: [{ mode: 'Inclusive', field: 'Property', prop, op: 'equals', value }] }); };
  const dockFor: any = (name: any) => (!model ? null
    : name === 'Custom Breakdowns' ? <BimBreakdowns list={bds} active={bd ? bd.id : ''} onActive={setBdId} tree={bdTree} loading={!!bd && !bdTree} hidden={hidden} onHidden={setHidden} onSelect={selectFromTree} canEdit={ssEdit} offWhy={ssWhy} onRun={runBd} onQuick={quickBd} />
    : name === 'Selection Sets' ? <BimSets sets={sets} index={model.data.index} sig={sig} hidden={hidden} onHidden={setHidden} selected={sel} onSelect={selectFromTree} active={ssActive} onActive={setSsActive} canEdit={ssEdit} offWhy={ssWhy} onRun={runSets} onSave={saveSets} />
    : name === 'Building Explorer' ? <BimExplorer key={model.opened + model.name} data={mdata} hidden={hidden} onHidden={setHidden} selected={sel} onSelect={selectFromTree} locked={locked} onLocked={setLocked} onZoom={zoom} />
    : name === 'Properties' ? <BimProps selected={sel} read={model.props} units={model.units} settings={settings} model={model} favs={favs} onFavs={saveFavs} onSelect={selectFromTree} onMsg={setMsg} onCreateSet={createSetFrom} />
    : name === 'Level Map' ? <BimLevelMap data={mdata} view3d={view3d} cam={cam} />
    : name === 'Selection Info' ? <BimSelInfo data={mdata} sets={sets} selected={sel} onSelect={selectFromTree} /> : null);
  // the bottom dock works without a model too (it lists the activities and their stored element counts)
  // 4D (step 6): the app's one playback clock (an.timecost, as the Gantt date line); states from the CPM dates of the linked activities
  const app: any = api.app, startIso: any = (app && app.state && app.state.startDate) || '', cpm: any = p ? api.cpm() : null;
  const play: any = p && cpm && app && app.state ? playState({ project: p, cpm, an: app.state.an || {}, startDate: startIso, setAn: (area: any, patch: any) => app.setState((s: any) => ({ an: { ...s.an, [area]: { ...(s.an[area] || {}), ...patch } } })) }) : null;
  const links4: any = React.useMemo(() => (model && p ? linksOf(p, model.data.index) : null), [model, p]);
  const elIds: any = React.useMemo(() => (model ? model.meshes.map((m: any) => m.id) : []), [model]);
  const day4: any = play ? play.t : null;
  const plannerSettings: PlannerSettings = ext?.planner ?? {};
  const liveModelMetadata: PlannerModelMetadata[] = model?.snapshot?.elements ?? (retained ? savedSnapshot?.elements : undefined) ?? [];
  const inventory = React.useMemo(() => model ? plannerElements(
    model.data.index, levelsOf(spatialEff), [...(ext?.elements ?? []), ...liveModelMetadata],
    plannerSettings.exclusions ?? ext?.exclusions, spatialEff?.name, plannerSettings.assignments,
  ) : [], [model, spatialEff, ext?.elements, model?.snapshot, savedSnapshot, retained, plannerSettings.exclusions, ext?.exclusions, plannerSettings.assignments]);
  const plannerLinks: Map<number, string> = React.useMemo(() => links4?.byId ?? new Map(), [links4]);
  const plannerEngine = usePlannerEngine(!!model && lay.bottom === 'Schedule Animation');
  const { frame, error: frameError } = usePlannerFrame(plannerEngine && !ccView, p, cpm?.ok === false ? null : cpm,
    inventory, plannerLinks, day4, plannerSettings, p?.ext?.F66?.plannerCriticality ?? undefined);
  const animation = React.useMemo(() => frame ? plannerAnimation(frame, inventory, elIds) : null, [frame, inventory, elIds]);
  const overlayPaint = React.useMemo(() => frame && frame.overlayMode !== 'status' ? plannerPaint(frame, inventory) : null, [frame, inventory]);
  const fd: any = React.useMemo(() => animation || (links4 && day4 != null ? statesAt(p, cpm, links4.byId, day4, elIds) : null),
    [animation, links4, day4, cpm, elIds, p]);
  const fourOn: any = !!(fd && (play.on || lay.view === SV));
  // View > Assignment / Baseline Schedule (BIM-186, BIM-051): a colour scheme on the 3D and ortho views, legend with counts; the
  // baseline view compares the states on the 4D date (the app's playback clock)
  const [scheme, setScheme] = React.useState('');
  const schemeLeaves: any = React.useMemo(() => (!links4 || ccView ? null : scheme === 'assignment' ? assignmentOf(links4.byId, elIds) : scheme === 'baseline' && day4 != null ? baselineOf(p, cpm, links4.byId, day4, elIds) : null), [scheme, links4, elIds, day4, p, cpm, ccView]);
  const schemePaint: any = React.useMemo(() => (schemeLeaves ? { colours: colourMap(schemeLeaves), only: false } : null), [schemeLeaves]);
  const runScheme: any = (s: any) => {
    if (!p) { setMsg(tr('ws.bim.sch_noproj')); return; }
    const on: any = scheme !== s; setScheme(on ? s : '');
    if (on && ccView) put({ view: (VIEW_TABS as any)[0] });
    setMsg(on ? tr(s === 'assignment' ? 'ws.bim.sch_assign_on' : 'ws.bim.sch_base_on') : tr('ws.bim.sch_off'));
  };
  const colours: any = React.useMemo(() => ({ progress: settings.animProgress, done: settings.animDone, future: settings.animFuture, unlinked: settings.animUnlinked }), [settings]);
  const bottomFor: any = (name: any) => (name === 'Schedule Animation' ? <BimAnimation project={p} cpm={cpm} start={startIso} play={play} byId={links4 && links4.byId} counts={fd && fd.counts} colours={colours} selected={sel} onSelect={selectFromTree} onSettings={() => setDlg('Schedule Settings')} activityStates={animation?.activityStates}
      planner={p ? <BimPlannerFlow key={projectIdentity} api={api} project={p} elements={inventory} settings={plannerSettings} frame={frame} links={plannerLinks}
        linkStore={links4?.store || ext?.links || {}} selected={sel} onSelect={selectFromTree} initiallyOpen={props?.planner === true}
        engineReady={plannerEngine} frameError={frameError}
        modelAttachment={(model?.file || retained) ? { busy: keeping, retained: !!retained, save: () => { void keepModel(); } } : undefined} /> : null} />
    : name === 'Schedule Editor' ? <div className="bim-se-wrap">{(model || p) ? <BimSchedule api={api} data={model && model.data} selected={sel} onSelect={selectFromTree} onOpenRule={() => setDlg('Link by Rule')} onMsg={setMsg} /> : null}<BimMilestones api={api} index={model ? model.data.index : null} selected={sel} onSelect={selectFromTree} onMsg={setMsg} /></div> : dockFor(name));
  const levels: any = React.useMemo(() => (model ? levelsOf(spatialEff) : new Map()), [model, spatialEff]);
  const applyRule: any = (pv: any) => {
    const L: any = linksOf(api.project(), model.data.index), guid: any = new Map(model.data.index.map((e: any) => [e.id, e.guid]));
    let links: any = L.store, moved: any = 0;
    for (const r of pv.rows) { const x = linkTo(links, r.ids.map((id: any) => guid.get(id)).filter(Boolean), r.id); links = x.links; moved += x.moved; }
    api.setExt('F187', { ...(api.ext('F187') || {}), links }, tr('ws.bim.rule_label'));
    setMsg(tr('ws.bim.rule_done', { n: pv.total, a: pv.rows.length, u: pv.unmatched.length, m: moved }));
  };

  const importLayout: any = async (e: any) => {
    const f: any = e.target.files && e.target.files[0]; e.target.value = '';
    if (!f) return;
    let x: any = null;
    try { x = JSON.parse(await f.text()); } catch { x = null; }
    if (!x || x.kind !== LAYOUT_KIND) { setMsg(tr('ws.bim.layout_bad', { f: f.name })); return; }
    put(x.layout); setMsg(tr('ws.bim.layout_loaded', { f: f.name }));
  };
  const run: any = (label: any) => {
    if (label === 'Windows') setWins((w: any) => !w);
    else if (label === 'Reset Layout') { put({ ...DEFAULT_LAYOUT, tab: lay.tab }); setMsg(tr('ws.bim.layout_reset')); } // docks and views; the ribbon stays on its tab
    else if (label === 'Export Layout') { const f = 'bim-layout.json'; downloadFile(f, JSON.stringify({ kind: LAYOUT_KIND, v: 1, layout: lay }, null, 2), 'application/json', { stamp: false }); setMsg(tr('ws.bim.layout_saved', { f })); }
    else if (label === 'Import Layout') fileRef.current && fileRef.current.click();
    else if ((MODES as any)[label]) { setMode((MODES as any)[label]); setPop(''); if (label === 'Walk Mode') { setMsg(tr('ws.bim.walk_help')); const c = document.querySelector('[data-testid="bim-canvas"]'); if (c) (c as any).focus(); } }
    else if (label === 'Edit Spatial Structure' || label === 'Move to Building/Storey' || label === 'Move Above/Below Storey') {
      if (!ssEdit) setMsg(!p ? tr('ws.bim.sp_noproj') : tr('ws.bim.sp_viewer'));
      else if (!spBuildings.length) setMsg(tr('ws.bim.lm_none'));
      else if (label !== 'Edit Spatial Structure' && !sel.length) setMsg(tr('ws.bim.need_sel', { c: label }));
      else setDlg(label);
    }
    else if (label === 'Zone Editor' || label === 'Methodology Editor') { // BIM-181: one zone and method store, ALICE's (F185), as the Model tab steps 2 and 3
      const tab: any = label === 'Zone Editor' ? 'zones' : 'recipes';
      if (api.open) api.open('F185', { tab, token: Date.now() });
      setMsg(tr('ws.bim.open_alice', { c: label }));
    }
    else if (label === 'Assignment') runScheme('assignment');
    else if (label === 'Baseline Schedule') runScheme('baseline');
    else if (label === 'Level Map') put({ right: 'Level Map', show: { ...lay.show, right: true } });
    else if (label === 'Fit to Bounds') { setPop(''); view3d.current && view3d.current.view('Fit'); }
    else if (POPS.includes(label)) setPop((x: any) => (x === label ? '' : label));
    else if (DIALOGS.includes(label)) { setPop(''); setDlg(label); }
    else if ((SEL_CMDS as any)[label]) runVp((SEL_CMDS as any)[label]);
    else if (SET_CMDS.includes(label)) runSets(label);
    else if (label === 'Schedule') put({ view: SV });
    else if (label === 'Perspective' || label === 'Ortho') put({ view: label === 'Ortho' ? ORTHO : (VIEW_TABS as any)[0] });
    else if (label === 'Enable Sectioning') toggleBox();
    else if (label === 'Screenshot') { setPop(''); setDlg('Screenshot'); }
    else if (label === 'Element Colors') { if (ssWhy) setMsg(ssWhy); else setDlg('Element Colors'); }
    else if (label === 'Texture Editor') { if (ssWhy) setMsg(ssWhy); else setDlg('Texture Editor'); }
    else if (label === 'Splitting Planes') { setPop(''); setTool((t: any) => (t === 'plane' ? '' : 'plane')); setSection((x: any) => x || { box: null, planes: [] }); setMsg(tr('ws.bim.sec_pick')); }
    else if (label === 'Measure Distance') { setPop(''); setTool((t: any) => (t === 'measure' ? '' : 'measure')); setMsg(tr('ws.bim.measure_go')); }
    else if (label === 'Perspective Color Coded' || label === 'Ortho Color Coded') put({ view: label === 'Ortho Color Coded' ? CCO : CC3 });
  };
  // viewport right-click (BIM-153): a click on an element outside the selection selects it first
  const openVp: any = React.useCallback((at: any) => { setPop(''); if (at.id != null) setSel((cur: any) => (cur.includes(at.id) ? cur : [at.id])); setVpMenu(at); }, []);
  const allIds: any = () => model.data.index.map((e: any) => e.id);
  const setVis: any = (nextHidden: any, nextDim: any) => { visHist.current = [...visHist.current, { hidden, dim }].slice(-30); setHidden(nextHidden); setDim(nextDim); };
  const vpItems: any = () => {
    const none: any = !sel.length, h: any = selHist.current;
    return [
      { head: true, label: 'Select' }, { label: 'Entire Family', off: none }, { label: 'Entire Category', off: none }, { label: 'Previous Selection', off: h.i < 1 }, { label: 'Next Selection', off: h.i >= h.list.length - 1 },
      { label: 'Select Visible' }, { label: 'Invert Selection' },
      { head: true, label: 'Visibility' }, { label: 'Show All', off: !hidden.size && !dim }, { label: 'Hide Selected', off: none }, { label: 'Isolate Selected', off: none }, { label: 'Isolate With Dim', off: none }, { label: 'Undo Visibility', off: !visHist.current.length },
      { head: true, label: 'Appearance' }, { label: 'Render Type…' }, { label: 'Opacity…' }, { label: 'Element Colour', off: none },
      { head: true, label: 'Viewport Options' }, { label: 'Background…' }, { label: 'Tooltip', checked: !!settings.tooltip }, { label: 'Grid', checked: grid.on },
    ];
  };
  const colours0: any = React.useMemo(() => new Map(model ? model.meshes.map((x: any) => { const c = x.parts[0] && x.parts[0].color; return [x.id, c ? [c.x, c.y, c.z, c.w].map((v: any) => Math.round(v * 255)).join() : '']; }) : []), [model]);
  const colourOf: any = (id: any) => colours0.get(id);
  const runVp: any = (m: any) => {
    const first: any = byId.get(sel[0]), vis: any = allIds().filter((id: any) => !hidden.has(id)), h: any = selHist.current;
    setVpMenu(null);
    const needSel: any = ['Entire Family', 'Entire Category', 'By Type', 'By Color', 'Copy GUIDs', 'Copy Source IDs'];
    if (needSel.includes(m) && !first) { setMsg(tr('ws.bim.need_sel', { c: m })); return; }
    if (m === 'By Type') selectIds(model.data.index.filter((e: any) => e.cls === first.cls && e.family === first.family).map((e: any) => e.id));
    else if (m === 'Entire Family') selectIds(model.data.index.filter((e: any) => e.cls === first.cls && familyOf(e) === familyOf(first)).map((e: any) => e.id));
    else if (m === 'By Color') { const col = colourOf(sel[0]); selectIds(model.meshes.filter((x: any) => colourOf(x.id) === col).map((x: any) => x.id)); }
    else if (m === 'Copy GUIDs' || m === 'Copy Source IDs') {
      const txt: any = sel.map((id: any) => (m === 'Copy GUIDs' ? (byId.get(id) || {}).guid : '#' + id)).filter(Boolean).join('\n');
      (navigator.clipboard ? navigator.clipboard.writeText(txt) : Promise.reject(new Error('no clipboard'))).then(() => setMsg(tr('ws.bim.copied', { n: sel.length })), () => setMsg(tr('ws.bim.copy_bad')));
    }
    else if (m === 'Entire Category' && first) selectIds(model.data.index.filter((e: any) => e.cls === first.cls).map((e: any) => e.id));
    else if (m === 'Previous Selection' || m === 'Next Selection') { h.i += m === 'Previous Selection' ? -1 : 1; h.nav = true; selectIds(h.list[h.i]); }
    else if (m === 'Select Visible') selectIds(vis);
    else if (m === 'Invert Selection') selectIds(vis.filter((id: any) => !sel.includes(id)));
    else if (m === 'Show All') setVis(new Set(), null);
    else if (m === 'Hide Selected') setVis(new Set([...hidden, ...sel]), dim);
    else if (m === 'Isolate Selected') setVis(new Set(allIds().filter((id: any) => !sel.includes(id))), null);
    else if (m === 'Isolate With Dim') setVis(hidden, new Set(sel));
    else if (m === 'Undo Visibility') { const last = visHist.current[visHist.current.length - 1]; visHist.current = visHist.current.slice(0, -1); setHidden(last.hidden); setDim(last.dim); }
    else if (m === 'Render Type…') setPop('Render Mode');
    else if (m === 'Opacity…') setPop('Opacity');
    else if (m === 'Background…') setDlg('Viewport Settings');
    else if (m === 'Element Colour') { if (ssWhy) setMsg(ssWhy); else setDlg('Element Colors'); }
    else if (m === 'Grid') setGrid((g: any) => ({ ...g, on: !g.on }));
    else if (m === 'Tooltip') saveSettings({ ...settings, tooltip: !settings.tooltip });
  };
  const centre: any = () => {
    if (busy) return <p className="bim-busy" role="status" data-testid="bim-busy">{tr('ws.bim.opening', { f: busy })} <button type="button" className="bim-btn" data-testid="bim-cancel-open" onClick={() => opening.current && opening.current.abort()}>{tr('ws.bim.cancel')}</button></p>;
    if (!model) return <div className="bim-empty"><b>{tr('ws.bim.no_model_t')}</b><span>{tr('ws.bim.no_model')}</span><button type="button" className="bim-btn" data-testid="bim-open-ifc" onClick={() => ifcRef.current && ifcRef.current.click()}>{tr('ws.bim.open_ifc')}</button><button type="button" className="bim-btn" data-testid="bim-open-sample" onClick={() => setAskSample(true)}>{tr('ws.bim.open_sample')}</button>{askSample ? <SampleChoice api={api} what="ifc" note="ws.msample.note_ifc" onHere={(f: any) => openIfc(sampleEvent(f))} onError={setErr} onClose={() => setAskSample(false)} /> : null}</div>;
    if (lay.view !== (VIEW_TABS as any)[0] && lay.view !== SV && lay.view !== ORTHO && !ccView) return <p className="bim-note">{tr('ws.bim.view_later', { v: lay.view })}</p>;
    const ov: any = lay.view === SV && p && cpm && day4 != null ? overlayAt(p, cpm, startIso, day4) : null;
    return <>{ov ? <p className="bim-sv" data-testid="bim-sv" role="status">{tr('ws.bim.sv_line', { w: ov.week, m: ov.month, p: ov.pct })} · <span title={tr('ws.bim.stage', { c: tr('ws.bim.t_completed_cost'), s: 'B3', r: 'BIM-190' })}>{tr('ws.bim.t_completed_cost_none')}</span> · {play.date}</p> : lay.view === SV ? <p className="bim-sv" data-testid="bim-sv">{tr('ws.bim.sv_noproj')}</p> : null}
      {ccView ? <div className="bim-sv bim-cc" data-testid="bim-cc">
        <label>{tr('ws.bim.cc_mode')}: <select value={ccMode} onChange={(e: any) => setCcMode(e.target.value)} data-testid="bim-cc-mode">{CC_MODES.map(([m, row]: any) => <option key={m} disabled={!!row} title={row ? tr('ws.bim.stage', { c: m, s: 'B3', r: row }) : undefined}>{m}</option>)}</select></label>
        <label className="bim-ck"><input type="checkbox" checked={ccOnly} onChange={(e: any) => setCcOnly(e.target.checked)} data-testid="bim-cc-only" />{tr('ws.bim.cc_only')}</label>
        {!bd ? <span data-testid="bim-cc-none">{tr('ws.bim.cc_none')}</span> : null}
      </div> : null}
      {secPanel()}
      {paint ? <ViewLegend title={bdTree.root.label} leaves={bdTree.leaves} /> : schemeLeaves ? <ViewLegend title={tr(scheme === 'assignment' ? 'ws.bim.sch_assign_t' : 'ws.bim.sch_base_t', { d: play ? play.date : '' })} leaves={schemeLeaves.map((l: any) => ({ ...l, key: tr('ws.bim.sch_' + l.key) }))} /> : null}<Bim3dView ref={view3d} states={fourOn && !ccView && !schemePaint ? fd.states : null} paint={paint || schemePaint || (fourOn && !ccView ? overlayPaint : null)} onCamera={setCam} own={own} tex={tex} fov={fov} grid={grid} aspect={aspect} section={section} tool={tool} onSection={onSection} onMeasure={onMeasure} fmtLen={fmtLen} colours={colours} dim={dim} projection={lay.view === ORTHO || lay.view === CCO ? 'Ortho' : 'Perspective'} rotateType={rotateType} onWindow={windowSel} onContext={openVp} meshes={model.meshes} label={tr('ws.bim.canvas', { f: model.name, n: model.meshes.length })} mode={mode} render={render} opacity={opacity} selected={sel} hidden={hidden} locked={locked} settings={settings} labelOf={labelOf} onPick={pick}
      onError={(x: any) => { setModel(null); setErr(tr('ws.bim.err_webgl', { m: (x && x.message) || String(x) })); }} /></>;
  };
  // Enable Sectioning (BIM-030): the section box starts around the whole model; off ends the box (planes stay)
  const toggleBox: any = () => {
    if (section && section.box) { setSection((x: any) => ({ ...x, box: null })); return; }
    const b: any = view3d.current && view3d.current.box();
    if (!b) return;
    setSecAll(b); setSection((x: any) => ({ planes: [], ...(x || {}), box: b })); setMsg(tr('ws.bim.sec_on'));
  };
  // Animation Viewpoint / Animation Scene (BIM-062): saved on the project, one undo step each; a scene also restores the view tab,
  // visibility, section and colour scheme. The camera is set after the view tab has rendered (pendingCam).
  const views: any = React.useMemo(() => viewsOf(p), [p]);
  const saveViews: any = (next: any, label: any) => api.setExt('F187', { ...(api.ext('F187') || {}), views: next }, label);
  const [pendingCam, setPendingCam] = React.useState<any>(null), [playing, setPlaying] = React.useState(false), playRef: any = React.useRef(0);
  React.useEffect(() => { if (pendingCam && view3d.current) { view3d.current.setCam(pendingCam.pos, pendingCam.target); setPendingCam(null); } }, [pendingCam, lay.view]);
  React.useEffect(() => () => cancelAnimationFrame(playRef.current), []);
  const viewSave: any = (kind: any, name: any) => {
    const c: any = view3d.current && view3d.current.cam();
    if (!c) return;
    const v: any = { kind, name: name || nextViewName(views, kind), cam: c, fov };
    if (kind === 'scene') Object.assign(v, { view: lay.view, hidden: [...hidden], dim: dim ? [...dim] : null, section, bd: bd ? bd.id : '' });
    saveViews(addView(views, v), tr('ws.bim.vw_save_l', { s: v.name })); setMsg(tr('ws.bim.vw_saved', { s: v.name }));
  };
  const viewGo: any = (v: any) => {
    if (v.kind === 'scene') {
      if (VIEW_TABS.includes(v.view) && v.view !== lay.view) put({ view: v.view });
      setVis(new Set(v.hidden), v.dim ? new Set(v.dim) : null);
      if (v.section && v.section.box && !secAll && view3d.current) setSecAll(view3d.current.box());
      setSection(v.section); setTool('');
      if (v.bd && bds.some((b: any) => b.id === v.bd)) setBdId(v.bd);
    }
    setFov(v.fov); setPendingCam(v.cam); setMsg(tr(v.kind === 'scene' ? 'ws.bim.vw_applied' : 'ws.bim.vw_went', { s: v.name }));
  };
  const stopPlay: any = () => { cancelAnimationFrame(playRef.current); playRef.current = 0; setPlaying(false); };
  // the walkthrough: every viewpoint in list order, eased; with reduced motion it jumps from one to the next
  const playViews: any = () => {
    if (playRef.current) { stopPlay(); setMsg(tr('ws.bim.vw_stopped')); return; }
    const path: any = views.filter((v: any) => v.kind === 'viewpoint');
    if (path.length < 2) return;
    const rm: any = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches), t0: any = performance.now();
    const duration = (path.length - 1) * LEG_MS;
    const step = (now: number) => {
      const elapsed = now - t0;
      const t = Math.min(elapsed, duration);
      const c = camAt(path, rm ? Math.floor(t / LEG_MS) * LEG_MS : t);
      if (c && view3d.current) {
        view3d.current.setCam(c.pos, c.target);
        setFov(Math.round(c.fov));
      }
      if (elapsed >= duration || !view3d.current) {
        stopPlay();
        setMsg(tr('ws.bim.vw_done', { n: path.length }));
      } else {
        playRef.current = requestAnimationFrame(step);
      }
    };
    setPlaying(true); setMsg(tr('ws.bim.vw_playing', { n: path.length }));
    playRef.current = requestAnimationFrame(step);
  };
  const viewsPop: any = (kind: any) => <BimViews kind={kind} list={views} canEdit={ssEdit} offWhy={!p ? tr('ws.bim.vw_noproj') : tr('ws.bim.vw_viewer')} playing={playing}
    onSave={(n: any) => viewSave(kind, n)} onGo={viewGo} onMove={(id: any, d: any) => saveViews(moveView(views, id, d), tr('ws.bim.vw_move_l'))}
    onRename={(id: any, n: any) => { if (n.trim()) saveViews(renameView(views, id, n), tr('ws.bim.vw_rename_l', { s: n.trim() })); }}
    onRemove={(v: any) => { saveViews(removeView(views, v.id), tr('ws.bim.vw_del_l', { s: v.name })); setMsg(tr('ws.bim.vw_deleted', { s: v.name })); }} onPlay={playViews} />;
  const fmtLen: any = React.useCallback((d: any) => fmtQty('Length', d, 1, settings), [settings]);
  const onMeasure: any = React.useCallback((d: any, ended: any) => { if (ended) { setTool(''); setMsg(''); } else if (d != null) setMsg(tr('ws.bim.measured', { d: fmtQty('Length', d, 1, settings) })); else setMsg(tr('ws.bim.measure_next')); }, [settings]);
  const secPanel: any = () => {
    if (!section || (!section.box && !section.planes.length && tool !== 'plane')) return null;
    const all: any = secAll || section.box, step: any = all ? Math.max(0.01, Math.max(...all.max.map((v: any, i: any) => v - all.min[i])) / 200) : 0.01;
    const lim: any = (f: any) => { const a = ({ Top: 1, Bottom: 1, Front: 2, Back: 2, Right: 0, Left: 0 } as any)[f]; return [all.min[a], all.max[a]]; };
    return (
      <div className="bim-sec" data-testid="bim-sec" role="group" aria-label={tr('ws.bim.sec_t')}>
        {section.box ? <>
          <b>{tr('ws.bim.t_section_box')}</b> <span className="bim-note">{tr('ws.bim.sec_drag')}</span>
          <div className="bim-sec-faces">{FACES.map((f: any) => { const [lo, hi] = lim(f); return (
            <label key={f}><span>{f}</span><input type="range" min={lo} max={hi} step={step} value={faceOf(section.box, f)} data-testid={'bim-sec-' + f.toLowerCase()} aria-valuetext={fmtLen(faceOf(section.box, f))}
              onChange={(e: any) => { const v = Number(e.target.value); setSection((x: any) => ({ ...x, box: withFace(x.box, f, v) })); }} /></label>); })}</div>
          <div className="bim-acts start">
            <button type="button" className="bim-btn" data-testid="bim-sec-reset" onClick={() => setSection((x: any) => ({ ...x, box: secAll }))}>{tr('ws.bim.t_reset')}</button>
            <button type="button" className="bim-btn" data-testid="bim-sec-fit" aria-disabled={sel.length ? undefined : 'true'} title={sel.length ? tr('ws.bim.t_fit_to_selection') : tr('ws.bim.need_sel', { c: tr('ws.bim.t_fit_to_selection') })} onClick={sel.length ? () => { const b = view3d.current.box(sel); if (b) setSection((x: any) => ({ ...x, box: b })); } : undefined}>{tr('ws.bim.t_fit_to_selection')}</button>
          </div>
        </> : null}
        {section.planes.map((pl: any, i: any) => (
          <div className="bim-sec-pl" key={i} data-testid={'bim-sec-plane-' + i}>
            <span>{tr('ws.bim.sec_plane', { n: i + 1 })}</span>
            <input type="range" min={-step * 100} max={step * 100} step={step} value={pl.off} aria-label={tr('ws.bim.sec_move', { n: i + 1 })} aria-valuetext={fmtLen(pl.off)} data-testid={'bim-sec-off-' + i}
              onChange={(e: any) => { const v = Number(e.target.value); setSection((x: any) => ({ ...x, planes: x.planes.map((q: any, j: any) => (j === i ? { ...q, off: v } : q)) })); }} />
            <button type="button" className="bim-btn" data-testid={'bim-sec-flip-' + i} onClick={() => setSection((x: any) => ({ ...x, planes: x.planes.map((q: any, j: any) => (j === i ? { n: q.n.map((v: any) => -v || 0), c: -q.c, off: -q.off } : q)) }))}>{tr('ws.bim.sec_flip')}</button>
            <button type="button" className="bim-btn" data-testid={'bim-sec-del-' + i} onClick={() => setSection((x: any) => ({ ...x, planes: x.planes.filter((_: any, j: any) => j !== i) }))}>{tr('ws.bim.sec_del')}</button>
          </div>
        ))}
        <div className="bim-acts start">
          <button type="button" className="bim-btn" aria-pressed={tool === 'plane'} data-testid="bim-sec-addplane" aria-disabled={section.planes.length >= MAX_PLANES ? 'true' : undefined} onClick={section.planes.length >= MAX_PLANES ? undefined : () => setTool((t: any) => (t === 'plane' ? '' : 'plane'))}>{tr('ws.bim.sec_add')}</button>
          <button type="button" className="bim-btn" data-testid="bim-sec-off" onClick={() => { setSection(null); setTool(''); }}>{tr('ws.bim.sec_end')}</button>
        </div>
      </div>
    );
  };
  const onSection: any = React.useCallback((x: any) => { if (x.planes && x.planes.length > MAX_PLANES) return; setSection(x); setTool((t: any) => (t === 'plane' ? '' : t)); }, []);
  // Element Colors (BIM-171): ext.F187.colours = { GlobalId: '#rrggbb' }, one undo step per change
  const ownStore: any = (ext && ext.colours && typeof ext.colours === 'object') ? ext.colours : {};
  const own: any = React.useMemo(() => { if (!model) return null; const m = new Map(); for (const e of model.data.index) { const c = ownStore[e.guid]; if (HEXC.test(c || '')) m.set(e.id, c); } return m.size ? m : null; }, [model, ownStore]);
  const applyColours: any = (how: any, c: any) => {
    const next: any = { ...ownStore };
    if (how === 'reset') for (const k of Object.keys(next)) delete next[k];
    else for (const id of sel) { const g = (byId.get(id) || {}).guid; if (!g) continue; if (how === 'set') next[g] = c; else delete next[g]; }
    api.setExt('F187', { ...(api.ext('F187') || {}), colours: next }, tr('ws.bim.col_label'));
    setMsg(tr(how === 'reset' ? 'ws.bim.col_reset_done' : 'ws.bim.col_done', { n: sel.length }));
  };
  // Texture Editor (BIM-171): ext.F187.textures = { GlobalId: { p: pattern, s: tile metres } }, one undo step per change
  const texStore: any = React.useMemo(() => cleanTextures(ext && ext.textures), [ext]);
  const tex: any = React.useMemo(() => { if (!model) return null; const m = new Map(); for (const e of model.data.index) { const t = texStore[e.guid]; if (t) m.set(e.id, t); } return m.size ? m : null; }, [model, texStore]);
  const applyTextures: any = (how: any, t: any) => {
    const next: any = { ...texStore };
    if (how === 'reset') for (const k of Object.keys(next)) delete next[k];
    else for (const id of sel) { const g = (byId.get(id) || {}).guid; if (!g) continue; if (how === 'set') next[g] = t; else delete next[g]; }
    api.setExt('F187', { ...(api.ext('F187') || {}), textures: next }, tr('ws.bim.tex_label'));
    setMsg(tr(how === 'reset' ? 'ws.bim.tex_reset_done' : how === 'set' ? 'ws.bim.tex_done' : 'ws.bim.tex_removed', { n: sel.length, p: t ? t.p : '' }));
  };
  // AI Assistant (BIM-137): the sentence is read against this model's classes and storeys; linked and critical come from the project
  const askCtx: any = React.useMemo(() => (model ? { classes: [...new Set(model.data.index.map((e: any) => e.cls))], storeys: [...new Set(levels.values())] } : null), [model, levels]);
  const askRun: any = (text: any) => {
    const q: any = parseAsk(text, askCtx), links: any = p ? linksOf(p, model.data.index).byId : new Map();
    const fl: any = q.critical && p ? floatsNow() : {};
    return { q, ids: runAsk(q, model.data.index, { levels, linked: new Set(links.keys()), float: new Map(Object.entries(fl).map(([k, v]: any) => [Number(k), v])) }) };
  };
  const saveShot: any = (o: any) => {
    const url: any = view3d.current && view3d.current.shot(o);
    if (!url) return;
    const bin: any = atob(url.split(',')[1]), bytes: any = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const f: any = (bimName || 'bim').replace(/[^\w.-]+/g, '_') + '-view.' + (o.type === 'jpeg' ? 'jpg' : 'png');
    downloadFile(f, bytes, o.type === 'jpeg' ? 'image/jpeg' : 'image/png', { stamp: false });
    setMsg(tr('ws.bim.shot_saved', { f }));
  };
  const tab: any = BIM_RIBBON.find((t: any) => t[0] === lay.tab);
  // BIM-116: the ribbon tabs are one tab stop; Left / Right / Home / End move and open a tab, Tab goes on to its commands
  const tabKey: any = (e: any, from: any) => {
    const names: any = BIM_RIBBON.map((t: any) => t[0]), i: any = names.indexOf(from), k: any = ({ ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: names.length - 1 } as any)[e.key];
    if (k == null) return;
    e.preventDefault();
    const n: any = names[(k + names.length) % names.length]; put({ tab: n });
    const b: any = e.currentTarget.parentElement.querySelector('[data-testid="bim-tab-' + slug(n) + '"]'); if (b) (b as any).focus();
  };
  const cols: any = [lay.show.left ? '240px' : '', 'minmax(0,1fr)', lay.show.right ? '250px' : ''].filter(Boolean).join(' ');

  return (
    <div className="bim-ws" data-testid="f187">
      <input ref={fileRef} type="file" hidden accept=".json,application/json" onChange={importLayout} data-testid="bim-layout-file" />
      <input ref={ifcRef} type="file" hidden accept=".ifc,.ifcx" onChange={openIfc} data-testid="bim-ifc-file" />
      <div className="bim-rtabs" role="tablist" aria-label={tr('ws.bim.ribbon')}>
        <button type="button" className="bim-appb" aria-expanded={menu} data-testid="bim-file" onClick={() => setMenu((m: any) => !m)}><G n="p6:projects" s={14} />{tr('ws.bim.file')}</button>
        {BIM_RIBBON.map(([n]: any) => <button type="button" key={n} role="tab" aria-selected={n === lay.tab} data-testid={'bim-tab-' + slug(n)} tabIndex={n === lay.tab ? 0 : -1} onKeyDown={(e: any) => tabKey(e, n)} onClick={() => { put({ tab: n }); setMenu(false); }}>{n}</button>)}
        <button type="button" className="bim-keysb" data-testid="bim-keys" title={tr('ws.bim.keys_t')} aria-label={tr('ws.bim.keys_t')} onClick={() => setDlg('Keyboard Shortcuts')}>?</button>
        {model ? <span className="bim-title" data-testid="bim-title" title={bimName + ' : ' + model.name}>{bimName} : {model.name}</span> : null}
        {model && unsaved ? <span className="bim-dirty" data-testid="bim-dirty" title={tr('ws.bim.unsaved', { n: unsaved })} aria-label={tr('ws.bim.unsaved', { n: unsaved })}>*</span> : null}
      </div>
      {menu ? (
        <div className="bim-menu" data-testid="bim-menu">
          <ul>{APP_MENU.map((m: any) => <li key={m}><button type="button" data-testid={'bim-menu-' + slug(m)} aria-disabled={fileOff(m) ? 'true' : undefined} aria-current={m === 'Exchange' ? 'page' : undefined} title={fileOff(m) || m}
            onClick={fileOff(m) || !fileRun[m] ? undefined : () => { setMenu(false); fileRun[m](); }}>{m}</button></li>)}</ul>
          <div className="bim-exch" data-testid="bim-exchange">
            <h3>{tr('ws.bim.exchange_t')}</h3>
            <div className="bim-cards">{['exchange_p', 'exchange_i'].map((k: any) => <section key={k}><b>{tr('ws.bim.' + k)}</b>{['export', 'import'].map((a: any) => <button type="button" key={a} className="bim-btn" aria-disabled="true" title={tr('ws.bim.stage', { c: tr('ws.bim.' + a), s: 'B3', r: 'BIM-209' })}>{tr('ws.bim.' + a)}</button>)}</section>)}</div>
            <button type="button" className="bim-btn" data-testid="bim-menu-close" onClick={() => setMenu(false)}>{tr('ws.bim.close')}</button>
          </div>
        </div>
      ) : <>
        <div className="bim-rb" data-testid={'bim-ribbon-' + slug(tab[0])}>
          {tab[1].map(([g, cs]: any) => <div className="bim-rg" key={g} role="group" aria-label={g}><div className="bim-rcs">{cs.map((c: any) => <Cmd key={c[0]} c={c} onRun={run} off={!model && NEED_MODEL.includes(c[0])} pressed={c[0] === 'Assignment' ? scheme === 'assignment' : c[0] === 'Baseline Schedule' ? scheme === 'baseline' : undefined} />)}</div><span className="bim-rgc">{g}</span></div>)}
          {tab[2] === '?' ? <span className="bim-rq">{tr('ws.bim.best_fit')}</span> : null}
          {wins ? (
            <div className="bim-wins" data-testid="bim-windows" role="group" aria-label={tr('ws.bim.windows')}>
              {SIDES.map((s: any) => <label key={s}><input type="checkbox" checked={lay.show[s]} data-testid={'bim-show-' + s} onChange={(e: any) => put({ show: { ...lay.show, [s]: e.target.checked } })} />{tr('ws.bim.' + s)}</label>)}
            </div>
          ) : null}
        </div>
        {msg ? <p className="bim-msg" role="status" data-testid="bim-msg">{msg}</p> : null}
        {!p ? <p className="bim-msg" data-testid="bim-no-project">{tr('ws.bim.no_project')}</p> : null}
        <div className="bim-body" style={{ gridTemplateColumns: cols }}>
          {lay.show.left ? <div className="bim-dock l" data-testid="bim-left"><DockBody side="left" name={lay.left}>{dockFor(lay.left)}</DockBody><DockTabs side="left" value={lay.left} onChange={(v: any) => put({ left: v })} /></div> : null}
          <div className="bim-center">
            <div className="bim-vtabs" role="tablist" aria-label={tr('ws.bim.views')}>{VIEW_TABS.map((v: any) => <button type="button" key={v} role="tab" aria-selected={v === lay.view} data-testid={'bim-view-' + slug(v)} onClick={() => put({ view: v })}>{v}</button>)}</div>
            <div className="bim-vtl" role="toolbar" aria-label={tr('ws.bim.tools')}>
              {VIEW_TOOLS.map(([l, i, s]: any) => <Cmd key={l} c={[l, i, 'BIM-150', s]} onRun={run} size={16} off={!model} pressed={(MODES as any)[l] ? (MODES as any)[l] === mode : POPS.includes(l) ? pop === l : l === 'Measure Distance' ? tool === 'measure' : undefined} />)}
              {model && pop ? (
                <div className="bim-pop" data-testid="bim-pop" role="group" aria-label={pop}>
                  {pop === 'Selection Modes' ? SEL_MODES.map((m: any) => <button type="button" key={m} aria-pressed={m === selMode} data-testid={'bim-selmode-' + slug(m)} onClick={() => { setSelMode(m); setPop(''); }}>{m}</button>) : null}
                  {pop === 'Set Rotate Type' ? ROTATE_TYPES.map((r: any) => <button type="button" key={r} aria-pressed={r === rotateType} data-testid={'bim-rotate-' + slug(r)} onClick={() => { setRotateType(r); setPop(''); }}>{r}</button>) : null}
                  {pop === 'Render Mode' ? RENDER_MODES.map((r: any) => <button type="button" key={r} aria-pressed={r === render} data-testid={'bim-render-' + slug(r)} onClick={() => setRender(r)}>{r}</button>) : null}
                  {pop === 'Predefined Views' ? VIEWS.map((v: any) => <button type="button" key={v} data-testid={'bim-view3d-' + slug(v)} onClick={() => view3d.current && view3d.current.view(v)}>{v}</button>) : null}
                  {pop === 'Field of View' ? <label>{tr('ws.bim.fov', { d: fov })}<input type="range" min="20" max="90" step="5" value={fov} data-testid="bim-fov" onChange={(e: any) => setFov(Number(e.target.value))} /></label> : null}
                  {pop === 'Background' ? BACKGROUNDS.map((b: any) => <button type="button" key={b} aria-pressed={b === settings.background} data-testid={'bim-bg-' + b.toLowerCase()} onClick={() => { saveSettings({ ...settings, background: b }); setPop(''); }}>{b}</button>) : null}
                  {pop === 'Grid Options' ? <><label className="bim-ck"><input type="checkbox" checked={grid.on} data-testid="bim-grid-on" onChange={(e: any) => setGrid((g: any) => ({ ...g, on: e.target.checked }))} />{tr('ws.bim.grid_on')}</label>
                    <label>{tr('ws.bim.grid_step')}<select value={grid.step} data-testid="bim-grid-step" onChange={(e: any) => setGrid((g: any) => ({ ...g, on: true, step: Number(e.target.value) }))}>{GRID_STEPS.map((n: any) => <option key={n} value={n}>{fmtQty('Length', n, 1, settings)}</option>)}</select></label></> : null}
                  {pop === 'Set Aspect Ratio' ? ASPECTS.map((a: any) => <button type="button" key={a} aria-pressed={a === aspect} data-testid={'bim-aspect-' + slug(a)} onClick={() => { setAspect(a); setPop(''); }}>{a}</button>) : null}
                  {pop === 'Animation Viewpoint' ? viewsPop('viewpoint') : pop === 'Animation Scene' ? viewsPop('scene') : null}
                  {pop === 'Opacity' ? <label>{tr('ws.bim.opacity', { p: opacity })}<input type="range" min="10" max="100" step="10" value={opacity} data-testid="bim-opacity" onChange={(e: any) => setOpacity(Number(e.target.value))} /></label> : null}
                </div>
              ) : null}
            </div>
            {err ? <p className="bim-err" role="alert" data-testid="bim-err">{err}</p> : null}
            <div className="bim-cv" data-testid="bim-center">{centre()}</div>
            {model ? <p className="bim-credit" data-testid="bim-credit">{model.name} ({model.schema}) · {tr('ws.bim.credit')} <a href={LICENCE.licence} target="_blank" rel="noopener noreferrer">{tr('ws.bim.licence')}</a> · <a href={LICENCE.notice} target="_blank" rel="noopener noreferrer">NOTICE</a></p> : null}
          </div>
          {lay.show.right ? <div className="bim-dock r" data-testid="bim-right"><DockTabs side="right" value={lay.right} onChange={(v: any) => put({ right: v })} /><DockBody side="right" name={lay.right}>{dockFor(lay.right)}</DockBody></div> : null}
        </div>
        {lay.show.bottom ? <div className="bim-dock b" data-testid="bim-bottom"><DockTabs side="bottom" value={lay.bottom} onChange={(v: any) => put({ bottom: v })} /><DockBody side="bottom" name={lay.bottom}>{bottomFor(lay.bottom)}</DockBody></div> : null}
      </>}
      {vpMenu && model ? <BimMenu at={[vpMenu.x, vpMenu.y]} label={tr('ws.bim.vp_menu')} testid="bim-vp-menu" prefix="bim-vp-m-" items={vpItems()} onPick={runVp} onClose={() => { setVpMenu(null); const c = document.querySelector('[data-testid="bim-canvas"]'); if (c && vpMenu.keyboard) (c as any).focus(); }} /> : null}
      {dlg === 'AI Assistant' && model ? <AskDialog run={askRun} noProject={!p} onSelect={(ids: any) => { selectIds(ids); setDlg(''); }} onClose={() => setDlg('')} /> : null}
      {dlg === 'Find Elements' && model ? <FindDialog index={model.data.index} selected={sel} onFind={model.find} onSelect={selectIds} onCreate={ssEdit ? (ids: any) => { setDlg(''); setSsForm({ kind: 'set', ids, parent: ssParent }); } : null} createWhy={ssWhy} onClose={() => setDlg('')} /> : null}
      {dlg === 'Edit Spatial Structure' && model ? <SpatialDialog buildings={spBuildings} edits={spEdits} onClose={() => setDlg('')}
        onSave={(m: any) => { saveSpatial(Object.entries(m).reduce((e: any, [b, l]: any) => setLayout(e, b, l), spEdits), tr('ws.bim.sp_edit_l')); setDlg(''); setMsg(tr('ws.bim.sp_saved')); }} /> : null}
      {dlg === 'Move to Building/Storey' && model ? <MoveDialog buildings={spBuildings} count={sel.length} onClose={() => setDlg('')}
        onMove={(st: any) => { const g = sel.map((id: any) => byId.get(id) && byId.get(id).guid).filter(Boolean), name = (spBuildings.flatMap((b: any) => b.storeys).find((s: any) => s.guid === st) || {}).name; saveSpatial(spMoveTo(spEdits, g, st), tr('ws.bim.sp_move_l', { n: g.length, s: name })); setDlg(''); setMsg(tr('ws.bim.sp_moved', { n: g.length, s: name })); }} /> : null}
      {dlg === 'Move Above/Below Storey' && model ? <StepDialog count={sel.length} onClose={() => setDlg('')}
        onStep={(dir: any) => { const r = stepStorey(spBuildings, sel, (id: any) => byId.get(id) && byId.get(id).guid, dir); if (r.moved) saveSpatial({ ...spEdits, moves: { ...spEdits.moves, ...r.moves } }, tr(dir > 0 ? 'ws.bim.sp_above_l' : 'ws.bim.sp_below_l', { n: r.moved })); setDlg(''); setMsg(tr('ws.bim.sp_stepped', { n: r.moved, k: r.stuck })); }} /> : null}
      {dlg === 'Project Information' && model ? <InfoDialog name={bimName} model={model} project={p} onClose={() => setDlg('')} /> : null}
      {dlg === 'Rename Project' && model ? <RenameDialog name={bimName} onSave={rename} onClose={() => setDlg('')} /> : null}
      {dlg === 'Link by Rule' && model && p ? <RuleDialog activities={p.activities || []} index={model.data.index} levels={levels} onApply={applyRule} onClose={() => setDlg('')} /> : null}
      {dlg === 'Manage Selection Sets' && model && !ssForm ? <ManageDialog sets={sets} index={model.data.index} sig={sig} active={ssActive} onActive={setSsActive} canEdit={ssEdit} offWhy={ssWhy} hasSel={sel.length > 0} clip={ssClip} onCmd={runSets} onMove={moveTo} onClose={() => setDlg('')} /> : null}
      {ssForm && model ? <SetDialog form={ssForm} sets={sets} ctx={ssCtx} onSave={saveForm} onClose={() => setSsForm(null)} /> : null}
      {bdForm && model ? <BreakdownDialog item={bdForm.id ? bds.find((b: any) => b.id === bdForm.id) : null} onSave={saveBd} onClose={() => setBdForm(null)} /> : null}
      {dlg === 'Edit Legend' && bd && bdTree ? <LegendDialog bd={bd} leaves={bdTree.leaves} onSave={(legend: any) => saveBds(bds.map((b: any) => (b.id === bd.id ? { ...b, legend } : b)), tr('ws.bim.bd_legend_l', { s: bd.name }))} onClose={() => setDlg('')} /> : null}
      {dlg === 'Screenshot' && model ? <ShotDialog onShot={saveShot} onClose={() => setDlg('')} /> : null}
      {dlg === 'Texture Editor' && model ? <TextureDialog count={sel.length} total={Object.keys(texStore).length} onApply={applyTextures} onClose={() => setDlg('')} /> : null}
      {dlg === 'Element Colors' && model ? <ColoursDialog count={sel.length} total={Object.keys(ownStore).length} onApply={applyColours} onClose={() => setDlg('')} /> : null}
      {dlg === 'Keyboard Shortcuts' ? <KeysDialog onClose={() => setDlg('')} /> : null}
      {SETTINGS.includes(dlg) ? <SettingsDialog kind={dlg} settings={settings} onSave={saveSettings} onClose={() => setDlg('')} /> : null}
    </div>
  );
}
