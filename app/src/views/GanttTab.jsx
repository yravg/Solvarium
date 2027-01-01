import {SavedPresentation} from './SavedPresentation.tsx';
import { SavedStartMarker, SavedHeading, SavedDisclosure, savedPhaseSpacing, savedCellSpacing, savedHeaderSpacing, savedHeaderFace, SavedChartScroll, SavedNumber, SavedColumnEnd, SavedDividerRail, SavedTableEdge, useSavedDividerHeight } from './SavedRibbon.tsx';
import './nativeScheduleTheme.css';
import WsEmbed from '../workspace/components/WsEmbed.jsx';
import React from 'react';
import { createPortal } from 'react-dom';
import LazyBoundary from './LazyBoundary.tsx';
const WhyPanel = React.lazy(() => import('./WhyPanel.tsx')); // F53: loads when a date is first explained
import sx from '../util/sx.ts';
import { bus } from '../workspace/logic/viewBus.js';
import TimelineView from './TimelineView.tsx';
// T-08-11: the criticality colour mode (GanttCrit.jsx pulls the Risk screens) loads the first time it is switched on
let crit = null, critLoading = null;
export const loadCrit = () => critLoading || (critLoading = import('./GanttCrit.jsx').then(m => { crit = m; }, () => { critLoading = null; }));

import { tr, addStrings, isRtl, useLocale } from '../i18n/index.js';
import GlossaryHint from '../help/GlossaryHint.jsx';
import { glossaryTermForColumn } from '../help/plannerGlossaryCore.js';
import w3b from '../i18n/ws/p6Wave3b.json' with { type: 'json' };

addStrings(w3b);
import { G } from '../workspace/shell/glyphs.jsx';
import { Select, Input, Tabs, StatusPill } from '../design/ui';
import './GanttTab.css';
import PhoneGanttList from './PhoneGanttList.tsx';
import CoreStatusStrip from './CoreStatusStrip.tsx';
import CalcProfileBar from './CalcProfileBar.tsx';
import ContextMenu from '../workspace/quick/ContextMenu.jsx';
import { useUiMode } from '../workspace/shell/useUiMode.js';
import { getQuick } from '../workspace/logic/quick.js';
import { normalizeSettings } from '../analysis/gantt/settings.js';
// A DOM slot that another part of the shell renders (the quick strip row, the ribbon toolbar): found again when that part mounts later or is replaced.
function useSlot(id) {
  const [el, setEl] = React.useState(() => (typeof document !== 'undefined' && document.getElementById ? document.getElementById(id) : null));
  React.useEffect(() => {
    const look = () => setEl(cur => { const n = document.getElementById(id); return n === cur ? cur : n; });
    look();
    const t = setInterval(look, 400);
    return () => clearInterval(t);
  }, [id]);
  return el;
}
import { PlayBar, GanttSCurve } from './GanttPlay.jsx';
import GanttInteract from './GanttInteract.jsx';
import GanttColChooser from './GanttColChooser.jsx';
import GroupSortDialog from './GroupSortDialog.tsx';
import EditDialogs from '../workspace/p6mode/EditDialogs.jsx';
const GanttSelectFields = React.lazy(() => import('./GanttSelectFields.tsx')); // the Select fields pane loads when it opens (bundle plan step 5)
import GanttViewLens from './GanttViewLens.tsx';
import { DiagramsMenu, DiagramPanes, PaneStrip } from './GanttDiagrams.jsx';
import { TimeStripMenu } from './DiagramMenu.tsx';
import RemainingGrid from '../workspace/p6bp/RemainingGrid.jsx'; // P6BP-162 date grid
import ActivityTablePane from '../workspace/p6bp/ActivityTablePane.jsx';
import { SavedObjectBars, savedRowRule, savedChartRule } from './SavedObjectBars.tsx';
import { ResTree, RxRow, Expander, ResChildRow, MatGridRow, ResXTools } from './ResMatBits.jsx';
import { useWsStrings } from '../workspace/strings.js';
import usePhaseComments from '../workspace/shell/PhaseComments.jsx';
import { keyCommand, animateRows, flipDeltas, zoomAt, anchoredZoomScroll, revealScrollPos, dataDateScrollPos, FLASH_MS, ROW_MS } from '../workspace/logic/motion.js';
import { rowTops, rowWindowVar } from '../analysis/gantt/rowWindow.ts';
import { aaInk } from '../workspace/logic/a11y.js';
import { gridAction, activeRowKey } from '../workspace/logic/gridNav.js';

const mono = "var(--font-mono)";
const GSEP = <span className="gt-sep" aria-hidden="true" />;
const MODE_IC = { act: 'gantt', res: 'users', tl: 'clock', mat: 'layers' };
// a sortable column header's label is a real button (keyboard + name) and owns the sort click
const HEAD_SORT_BTN = { font: 'inherit', letterSpacing: 'inherit', lineHeight: 'inherit', color: 'inherit', textAlign: 'inherit', whiteSpace: 'inherit', background: 'none', border: 0, padding: 0, margin: 0, minWidth: 0, flex: '1 1 auto', alignSelf: 'stretch', display: 'inline-flex', alignItems: 'center', cursor: 'pointer' };
// GNT-017: above this many rows only the rows in view are in the DOM. ponytail: smaller schedules keep every row (row animation, tests that
// reach a row below the fold); window always once those read rows through the scroll position.
const VIRT_ROWS = 400, HEAD_H = 76; // sticky scale (46) + project summary row (30) above the first row

const NO_APP = { state: {} }; // the static render of the test suites passes no app
// Spider-style table pane: clip the columns at the pane width, shift them by --gt-tx (the pane's own scrollbar)
// Two table panes (SDPM Layout): the first n cells go in the left pane, the rest in the right pane; each clips and scrolls on its own
function LaySpans({ v, cells, fs, ink, level = 0 }) {
  return (v.gtHeadCols || []).map((c, i) => (
    <span key={c.key} data-testid={'gt-cell-' + c.k} title={v.gtSavedLayout ? cells?.[i] : undefined} style={{ width: c.w, flex: 'none', padding: '0 6px', textAlign: c.just === 'flex-end' ? 'end' : (c.just === 'center' ? 'center' : 'start'), fontFamily: c.k === 'name' ? undefined : mono, fontSize: fs || 11, fontWeight: c.k === 'id' ? 600 : 400, color: ink || 'var(--text)', boxSizing: 'border-box', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', ...(v.gtSavedLayout ? {position:'relative',letterSpacing:v.gtTokenLayout?undefined:savedCellSpacing(cells?.[i],!!ink),fontKerning:v.gtTokenLayout?undefined:'none',paddingInlineStart: c.k === 'name' ? 2 + level * 10 : 2, paddingInlineEnd: 2, textOverflow:'clip', fontSize: 12, fontFamily: 'Arial, sans-serif', height:'100%',display:'flex',alignItems:'center',justifyContent:c.just,borderInlineEnd:'1px solid #ccc', color: ink || '#0000ff', fontWeight: ink ? 700 : 400} : {}) }}>{v.gtSavedLayout && c.just==='flex-end' ? <SavedNumber native={!v.gtTokenLayout} text={String(cells?.[i]??'')} width={c.w} bold={!!ink}/> : v.gtSavedLayout && !v.gtTokenLayout ? <span style={{overflow:'hidden',textOverflow:'clip',minWidth:0}}>{cells?.[i] ?? ''}</span> : (cells || [])[i] ?? ''}</span>
  ));
}
function splitKey(nudge, fit, e) {
  if (e.key === 'ArrowLeft') { e.preventDefault(); if (nudge) nudge(-16); }
  else if (e.key === 'ArrowRight') { e.preventDefault(); if (nudge) nudge(16); }
  else if (e.key === 'Home') { e.preventDefault(); if (nudge) nudge(-1e9); }
  else if (e.key === 'End' || e.key === 'Enter') { e.preventDefault(); if (fit) fit(); }
}
function TSplit({ v, n, al = 'center', children, index, expanded }) {
  const two = v.gtTwo;
  const gutter = v.gtGutter ? <span aria-hidden="true" style={{ width:v.gtGutter, flex:'none', alignSelf:'stretch', display:'flex', alignItems:'center', justifyContent:'end', font:'12px Arial', background:'#dadad0', color:'#111',boxShadow:'inset 1px 1px white, inset 0 -1px #777',gap:2, borderInlineEnd:'1px solid #777', boxSizing:'border-box' }}>{index}<span style={{width:v.gtTokenLayout?16:18,position:'relative',textAlign:'center',height:'100%',boxSizing:'border-box',borderInlineStart:'1px solid #777',boxShadow:'inset 1px 1px white',lineHeight:'18px'}}>{React.isValidElement(expanded) ? expanded : expanded == null ? '' : !v.gtTokenLayout ? <SavedDisclosure open={expanded}/> : expanded ? '−' : '+'}</span></span> : null;
  if (!two) return gutter ? <>{gutter}{children}</> : children;
  // toArray keeps a Fragment as one child: open it, or every cell lands in the left pane
  const flat = k => React.Children.toArray(k).flatMap(c => (c.type === React.Fragment ? flat(c.props.children) : [c]));
  if (two.bound) n = two.bound;
  const a = flat(children).flatMap(c => two.bound && c.type === LaySpans ? LaySpans(c.props) : [c]);
  const pane = (w, x, kids, edge) => <div style={{ width: w, ...(v.gtSavedLayout && w<=8 ? {background:'#dadad0',boxShadow:'inset 1px 0 white, inset -1px 0 #777'} : {}), flex: 'none', alignSelf: 'stretch', overflow: 'hidden', display: 'flex', boxSizing: 'border-box', borderInlineEnd: edge ? v.gtSavedLayout && (two.lCols>w || w-two.lCols>=7) ? '7px solid #dadad0' : '2px solid var(--line-2)' : undefined }}><div style={{ display: 'flex', alignItems: al, flex: 'none', position:v.gtSavedLayout?'relative':undefined, transform: x ? 'translateX(' + -x + 'px)' : undefined,visibility:v.gtSavedLayout && w<=8 ? 'hidden' : undefined }}>{kids}{v.gtSavedLayout && index != null && <SavedColumnEnd width={w} content={edge?two.lCols:two.rCols} />}</div></div>;
  return <>{gutter}{pane(two.l, two.xl, a.slice(0, n), true)}{pane(two.r, v.gtTableX, a.slice(n), false)}</>;
}
const PANE_CLIP = '[data-testid="gantt-scroll"] [data-gt-table]{overflow:hidden}';
const PANE_SHIFT = '[data-testid="gantt-scroll"] [data-gt-table]>*{transform:translateX(calc(var(--gt-tx,0px) * -1))}';

export default function GanttTab({ v, ctx, app = NO_APP }) {
  const cellInk = ink => {
    if (!v.gtP6Mode || !v.gtActMode) return ink;
    if (['#404040', '#636363', '#6B6B6B', '#0F2342'].includes(ink)) return 'var(--gt-chart-ink)';
    if (ink === '#C2410C') return 'var(--bad-ink)';
    return v.gtGanttTheme === 'dark-slate' && /^#[0-9a-f]{6}$/i.test(ink) ? 'color-mix(in srgb, ' + ink + ' 52%, var(--gt-chart-ink))' : ink;
  };
  useWsStrings(); // the Gantt menus, panes and column chooser read feature-window strings (lazy chunk)
  // follow the Time–Cost playback line: keep it in view as it moves
  const scRef = React.useRef(null), contentRef = React.useRef(null);
  // F07: one vertical cursor over the chart area and every lower pane, with the date read-out (DOM updates through refs: no re-render per mouse move)
  const curLine = React.useRef(null), curTag = React.useRef(null), curStat = React.useRef(null), vRef = React.useRef(v);
  vRef.current = v;
  const gset = normalizeSettings(app.state.gantt || {});
  const [splitView, setSplitView] = React.useState(() => bus.get('gantt.splitView', 'off'));
  React.useEffect(() => bus.sub((k) => { if (k === 'gantt.splitView') setSplitView(bus.get('gantt.splitView', 'off')); }), []);
  const cycleSplit = () => {
    const next = splitView === 'off' ? 'vertical' : splitView === 'vertical' ? 'horizontal' : 'off';
    bus.set('gantt.splitView', next);
    setSplitView(next);
  };
  const showProgressLine = !!(app.state && app.state.gantt && app.state.gantt.progressLine);
  const phc = usePhaseComments(app, gset.phaseComments && gset.structure === 'wbs'); // G-06: the optional comment count on a phase row (Gantt option phaseComments, default off)
  const cursorMove = (e) => {
    const cv = vRef.current; if (!cv.gtShowCursor || !cv.gtActMode || !curLine.current) return;
    const r = e.currentTarget.getBoundingClientRect(), x = e.clientX - r.left - cv.gtTableW;
    if (x < 0 || x > cv.gtChartW) { cursorHide(); return; }
    const label = cv.gtDateAt(x / cv.gtPpd), day = Math.floor(x / cv.gtPpd);
    if (bus.get('ganttCursor', null) !== day) bus.set('ganttCursor', day); // the bottom panel follows the cursor date (U05)
    curLine.current.style.display = 'block'; curLine.current.style.left = x + 'px'; curLine.current.dataset.date = label;
    if (curTag.current) { curTag.current.style.display = 'block'; curTag.current.style.left = (x + 4) + 'px'; curTag.current.textContent = label; }
    if (curStat.current) curStat.current.textContent = ' · ' + tr('ws.f07.cursor') + ' ' + label;
  };
  const cursorHide = () => { if (curLine.current) curLine.current.style.display = 'none'; if (curTag.current) curTag.current.style.display = 'none'; if (curStat.current) curStat.current.textContent = ''; };
  // Ctrl+M shows or hides material rows (there is no material model yet: the status line says so)
  React.useEffect(() => {
    const onKey = (e) => {
      if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== 'm' || e.altKey || e.shiftKey) return;
      const t = e.target; if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
      const cv = vRef.current; if (!cv.gtActMode || !cv.gtToggleMaterials) return;
      e.preventDefault(); cv.gtToggleMaterials();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  // F39 collapse and expand keys: Ctrl+ Ctrl- Ctrl+Shift+ Ctrl* Alt+1..9 Shift+Alt+1..9 act on the selected phase
  React.useEffect(() => {
    const onKey = (e) => {
      const cmd = keyCommand(e); if (!cmd) return;
      const t = e.target; if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
      const cv = vRef.current; if (!cv.gtActMode || !cv.gtCollapseCmd) return;
      e.preventDefault(); cv.gtCollapseCmd(cmd);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  // F39 rows slide into place over 120 ms when a phase opens or closes (FLIP: measure, then ease the offset back to zero); off above 2,000 rows and under reduced motion
  const rowMem = React.useRef({ keys: '', tops: {} });
  React.useLayoutEffect(() => {
    const host = contentRef.current; if (!host || !v.gtActMode) return;
    const nodes = [...host.querySelectorAll('[data-rowkey]')], keys = nodes.map(n => n.dataset.rowkey).join('|'), tops = {};
    nodes.forEach(n => { tops[n.dataset.rowkey] = n.offsetTop; });
    const prev = rowMem.current; rowMem.current = { keys, tops };
    if (!prev.keys || prev.keys === keys || !animateRows(nodes.length, v.gtReduced)) return;
    const byKey = new Map(nodes.map(n => [n.dataset.rowkey, n]));
    for (const d of flipDeltas(prev.tops, tops)) {
      const n = byKey.get(d.key); if (!n) continue;
      n.style.transition = 'none'; n.style.transform = 'translateY(' + d.dy + 'px)';
    }
    void host.offsetHeight; // commit the start position before the transition begins
    for (const n of nodes) {
      if (!(n.dataset.rowkey in prev.tops)) { n.classList.add('gt-rowin'); setTimeout(() => n.classList.remove('gt-rowin'), ROW_MS + 40); continue; }
      if (n.style.transform) { n.style.transition = 'transform ' + ROW_MS + 'ms ease-out'; n.style.transform = ''; setTimeout(() => { n.style.transition = ''; }, ROW_MS + 40); }
    }
  });
  // F39 change highlight after a calculation: changed cells flash pale yellow for 800 ms, moved bars leave a ghost for 600 ms (not under reduced motion)
  const [flash, setFlash] = React.useState({ rev: 0, on: false });
  const chRev = v.gtChanges ? v.gtChanges.rev : 0;
  React.useEffect(() => {
    if (!chRev || v.gtReduced) return undefined;
    setFlash({ rev: chRev, on: true });
    const h = setTimeout(() => setFlash(f => (f.rev === chRev ? { ...f, on: false } : f)), FLASH_MS + 150);
    return () => clearTimeout(h);
  }, [chRev]); // eslint-disable-line react-hooks/exhaustive-deps
  const flashOn = !!(flash.on && v.gtChanges && flash.rev === v.gtChanges.rev && !v.gtReduced);
  const chg = flashOn ? v.gtChanges : null;
  // F39 Ctrl+wheel zooms continuously between 0.2 and 200 px/day, anchored at the date under the pointer (one step per frame)
  const zoomPending = React.useRef(null);
  React.useEffect(() => {
    const el = scRef.current; if (!el) return undefined;
    let acc = 0, raf = 0, ptr = 0;
    const onWheel = (e) => {
      const cv = vRef.current; if (!(e.ctrlKey || e.metaKey) || !cv.gtActMode) return;
      e.preventDefault();
      ptr = e.clientX - el.getBoundingClientRect().left - cv.gtTableW; acc += e.deltaY;
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0; const dy = acc; acc = 0;
        const c2 = vRef.current, z = zoomAt({ ppd: c2.gtPpd, deltaY: dy, pointerX: ptr, scrollLeft: el.scrollLeft });
        zoomPending.current = z.scrollLeft; c2.gtPpdSlider(+z.ppd.toFixed(3));
      });
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => { el.removeEventListener('wheel', onWheel); cancelAnimationFrame(raf); };
  }, [v.ganttVisible, v.gtTlMode]); // eslint-disable-line react-hooks/exhaustive-deps
  const prevZoom = React.useRef({ ppd: v.gtPpd, proj: app.project });
  React.useLayoutEffect(() => {
    const el = scRef.current, prev = prevZoom.current;
    prevZoom.current = { ppd: v.gtPpd, proj: app.project };
    if (!el) return;
    if (zoomPending.current != null) { el.scrollLeft = zoomPending.current; zoomPending.current = null; return; }
    if (prev.proj === app.project && prev.ppd > 0 && v.gtPpd > 0 && prev.ppd !== v.gtPpd && v.gtZoomKey !== 'fromDD') {
      el.scrollLeft = anchoredZoomScroll({ oldPpd: prev.ppd, newPpd: v.gtPpd, scrollLeft: el.scrollLeft, viewW: Math.max(0, el.clientWidth - v.gtTableW), maxChartW: v.gtChartW });
    }
  }, [v.gtPpd]);
  const [colsOpen, setColsOpen] = React.useState(false);
  const [fieldsDlg, setFieldsDlg] = React.useState(null); // Spider Select fields window: { at } = the column the menu was opened on
  const [hiStage, setHiStage] = React.useState(null); // G-02: the stage piece hovered / focused { aid, k }: its tooltip card and its row in the stage table
  const colsReq = !!app.state.gtColsOpen;
  React.useEffect(() => { // the ribbon's Columns: the Select fields window on the activity table, else the Table and field chooser (F09)
    if (!colsReq) return;
    app.setState({ gtColsOpen: false });
    if (v.gtActMode) setFieldsDlg({ at: null }); else app.wsOpen('F09'); // Spider: Show columns opens Select fields on the Activity Gantt
  }, [colsReq]); // eslint-disable-line react-hooks/exhaustive-deps
  // T-17-02: in ar/ur the activity table mirrors (dir=rtl) but the chart block stays ltr, so the time axis reads earliest on the left.
  const td = isRtl(useLocale()) ? 'rtl' : undefined;
  const playX = v.gtPlay ? v.gtPlay.x : null;
  const tblBarRef = React.useRef(null), tblBarLRef = React.useRef(null);
  const xl = v.gtTwo ? v.gtTwo.xl : 0;
  React.useEffect(() => { const el = tblBarLRef.current; if (el && Math.abs(el.scrollLeft - xl) > 1) el.scrollLeft = xl; }, [xl]);
  React.useEffect(() => { const el = tblBarRef.current; if (el && Math.abs(el.scrollLeft - (v.gtTableX || 0)) > 1) el.scrollLeft = v.gtTableX || 0; }, [v.gtTableX, v.gtTableW]);
  React.useEffect(() => {
    const el = scRef.current; if (!el || playX == null) return;
    const x = v.gtTableW + playX, left = el.scrollLeft + v.gtTableW, right = el.scrollLeft + el.clientWidth - 40;
    if (x < left || x > right) el.scrollLeft = Math.max(0, x - v.gtTableW - 80);
  }, [playX]); // eslint-disable-line react-hooks/exhaustive-deps
  // measure the chart viewport for Whole project / From data date (SPG-01); honour the range / data-date scroll target
  React.useEffect(() => {
    const el = scRef.current; if (!el || !v.gtSetViewW) return undefined;
    const w = () => v.gtSetViewW(Math.max(0, el.clientWidth - v.gtTableW));
    w();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(w); ro.observe(el); return () => ro.disconnect();
  }, [v.gtTableW, v.ganttVisible]); // eslint-disable-line react-hooks/exhaustive-deps
  const previousMode = React.useRef(app.state.gantt?.layoutId);
  React.useLayoutEffect(() => {
    const id = app.state.gantt?.layoutId;
    if (scRef.current && (id?.startsWith?.('m:') || previousMode.current?.startsWith?.('m:'))) scRef.current.scrollTo(0, 0);
    previousMode.current = id;
  }, [app.state.gantt?.layoutId]);
  const scrollKey = v.gtScroll ? v.gtScroll.key : null;
  React.useEffect(() => { const el = scRef.current; if (el && v.gtScroll) el.scrollLeft = Math.max(0, v.gtScroll.x - 20); }, [scrollKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const scrollDdSeq = (app.state && app.state.gtScrollDd) || 0;
  const handledDd = React.useRef(0);
  React.useEffect(() => {
    if (!scrollDdSeq || scrollDdSeq === handledDd.current || !v.ganttVisible || v.gtTlMode) return;
    const el = scRef.current; if (!el) return;
    handledDd.current = scrollDdSeq;
    const ddX = v.gtDd ? v.gtDd.x : ((app.project && app.project.dataDate) || 0) * (v.gtPpd || 1);
    el.scrollLeft = dataDateScrollPos({ ddX, viewW: Math.max(0, el.clientWidth - v.gtTableW), maxChartW: v.gtChartW });
  }, [scrollDdSeq, v.ganttVisible, v.gtTlMode]);
  // Criticality colour mode (T-49-02/10): same rows and geometry, fill and tooltip from the last Monte Carlo run
  const critWant = !!(ctx && v.gtActMode && (ctx.an.risk || {}).ganttColor === 'crit');
  const [, critLoaded] = React.useState(0);
  React.useEffect(() => { if (critWant && !crit) loadCrit().then(() => critLoaded(n => n + 1)); }, [critWant]);
  const critOn = critWant && !!crit;
  const csrc = critOn ? crit.critSource(ctx) : null;
  const marks = csrc ? crit.critMarks(ctx, csrc) : null;
  const lazy = v.gtRowOf, critRow = (r) => (r.isAct ? { ...r, ...crit.critBar(r, csrc, marks) } : r); // GNT-017: a large schedule hands over stubs, the full row is built for the window only
  const rows = csrc && !lazy ? v.gtRows.map(critRow) : v.gtRows;
  const chgW = v.gtChgW || 0;
  const legend = critOn ? (csrc ? crit.critLegend : []) : v.gtLegend;
  // GNT-017 row window: the scroll position is local state, so scrolling re-renders this tab only, never App
  const virt = !!v.gtActMode && rows.length > VIRT_ROWS;
  const [vs, setVs] = React.useState({ top: 0, h: 900 });
  const [scH, setScH] = React.useState(0);
  useSavedDividerHeight(!!(v.ganttVisible && v.gtSavedLayout && !v.gtTlMode),scRef,contentRef);
  React.useEffect(() => {
    const el = scRef.current; if (!el || typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(() => setScH(el.clientHeight)); ro.observe(el); setScH(el.clientHeight);
    return () => ro.disconnect();
  }, [v.ganttVisible, v.gtTlMode]);
  React.useEffect(() => {
    const el = scRef.current; if (!el || !virt) return undefined;
    let raf = 0;
    const read = () => { raf = 0; const top = el.scrollTop, h = el.clientHeight; setVs(s => (s.top === top && s.h === h ? s : { top, h })); };
    const onScroll = () => { if (!raf) raf = requestAnimationFrame(read); };
    read(); el.addEventListener('scroll', onScroll, { passive: true });
    return () => { el.removeEventListener('scroll', onScroll); cancelAnimationFrame(raf); };
  }, [virt, v.ganttVisible, v.gtTlMode]);
  const tops = React.useMemo(() => (virt ? rowTops(rows) : null), [virt, rows]);
  const win = virt ? rowWindowVar(tops, vs.top - HEAD_H, vs.h) : null;
  // Planned-progress fill while playback is on (T-44-03): the part of each bar right of the playback line is veiled,
  // and each WBS group shows the duration-weighted planned percent of its visible activities.
  const shown = win ? rows.slice(win.from, win.to) : rows, drawn = lazy ? shown.map(r => (csrc ? critRow(lazy(r)) : lazy(r))) : shown;
  // ponytail: with stubs the planned-progress veil covers the bars in view; the phase and project percent need every bar, so they are left out
  // T-17-14 (UX-14 / QA-17): the activity table is a treegrid with one tab stop (roving tabindex); gridNav.js maps the keys
  const [focusKey, setFocusKey] = React.useState(null), wantFocus = React.useRef(false);
  const selId = Array.isArray(v.gtTlSel) ? v.gtTlSel[0] : v.gtTlSel;
  const tabKey = v.gtActMode ? activeRowKey(rows, focusKey, selId) : null;
  React.useEffect(() => {
    if (!wantFocus.current || !focusKey) return;
    const el = contentRef.current && contentRef.current.querySelector('[data-rowkey="' + (window.CSS && CSS.escape ? CSS.escape(focusKey) : focusKey) + '"]');
    if (el) { wantFocus.current = false; el.focus({ preventScroll: false }); }
  });
  const gridKey = (e) => {
    const rowEl = e.target.closest && e.target.closest('[role="row"][data-rowidx]'); if (!rowEl || rowEl !== e.target) return;
    const full = (j) => (lazy ? lazy(rows[j]) : rows[j]);
    const i = +rowEl.dataset.rowidx, act = gridAction(rows, i, e, (r) => (lazy ? lazy(r) : r)); if (!act) return;
    e.preventDefault(); e.stopPropagation();
    if (act.focus != null) {
      const r = rows[act.focus]; wantFocus.current = true; setFocusKey(r.key);
      if (r.aid && !r.isAsg && !r.isGroup && v.gtSelectRow) v.gtSelectRow(r.aid);
      const sc = scRef.current;
      if (virt && sc && tops) { const y = tops[act.focus] + HEAD_H; if (y < sc.scrollTop + HEAD_H || y + r.h > sc.scrollTop + sc.clientHeight) sc.scrollTop = Math.max(0, y - sc.clientHeight / 2); }
    } else if (act.asg != null) { // W7: + / - and the arrows on an activity with assignments
      const r = full(act.asg), d = act.dir, nx = rows[act.asg + 1]; wantFocus.current = true; setFocusKey(r.key);
      if (d === 1 && r.asgOpen) { if (nx && nx.parentId === r.aid) setFocusKey(nx.key); }
      else if (d > 0 ? !r.asgOpen : r.asgOpen) r.onAsgToggle();
    } else if (act.toggle != null) { const r = full(act.toggle); wantFocus.current = true; setFocusKey(r.key); if (r.onClick) r.onClick({}); }
    else if (act.open != null) { const r = rows[act.open]; if (v.gtEdit && v.gtEdit.openProps) v.gtEdit.openProps(r.aid); else if (v.gtOpenRow) v.gtOpenRow(r.aid); }
    else if (act.select != null) { const r = rows[act.select]; if (v.gtSelectRow) v.gtSelectRow(r.aid); }
    else if (act.menu != null) {
      const cell = rowEl.querySelector('[data-gt-table]'), b = (cell || rowEl).getBoundingClientRect();
      (cell || rowEl).dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: b.left + 24, clientY: b.top + b.height }));
    }
  };
  const rowA11y = (r, k) => {
    const idx = (win ? win.from : 0) + k;
    return { role: 'row', 'data-rowidx': idx, 'aria-rowindex': idx + 3, 'aria-level': (r.lvl || 0) + 1, tabIndex: r.key === tabKey ? 0 : -1, onMouseDown: (e) => { const t = e.target; if (!t || !t.closest || !t.closest('button,a[href],input,select,textarea,[contenteditable="true"]')) { if (focusKey !== r.key) setFocusKey(r.key); if (e.currentTarget && e.currentTarget.focus) e.currentTarget.focus({ preventScroll: true }); } }, onFocus: (e) => { if (e.target === e.currentTarget && focusKey !== r.key) setFocusKey(r.key); },
      ...(r.isGroup ? { 'aria-expanded': r.gOpen ? 'true' : 'false' } : r.isAsg ? {} : { 'aria-selected': r.selected || (selId != null && r.aid === selId) ? 'true' : 'false' }) };
  };
  const fills = playX != null ? playFills(lazy ? drawn.filter(r => !r.isGroup) : rows, playX, v.gtPlay.label.replace(/^\S+ /, ''), lazy ? '' : v.gtSum.barStyle) : null;
  // UX-01 (strict review 2026-10-05): one toolbar row; playback is a strip closed by default (open while playing)
  const [playOpen, setPlayOpen] = React.useState(false);
  const playing = !!(ctx && ctx.an && ctx.an.timecost && ctx.an.timecost.playing);
  const critPathOn = (v.gtLayoutId || '').startsWith('b:critical');
  const newUi = useUiMode() === 'new';
  const q = getQuick();
  React.useSyncExternalStore(q.subscribe, q.version, q.version);
  const [revealFlash, setRevealFlash] = React.useState(null);
  const revealReq = app.state && app.state.gtReveal;
  const handledRev = React.useRef(0);
  React.useLayoutEffect(() => {
    if (!revealReq || !revealReq.seq || revealReq.seq === handledRev.current || !v.ganttVisible || !v.gtActMode || v.gtTlMode) return;
    const el = scRef.current; if (!el) return;
    const idx = rows.findIndex(r => r.aid === revealReq.id && !r.isGroup && !r.isAsg);
    if (idx < 0) return;
    handledRev.current = revealReq.seq;
    let rowTop = 0;
    if (tops) rowTop = tops[idx];
    else for (let j = 0; j < idx; j++) rowTop += rows[j].h || v.gtRowH || 24;
    const rowH = rows[idx].h || v.gtRowH || 24;
    const bar = v.gtBarOf ? v.gtBarOf(revealReq.id) : null;
    const pos = revealScrollPos({ rowTop, rowH, viewH: el.clientHeight || 600, headH: HEAD_H, barX: bar ? bar.x : null, barW: bar ? bar.w : 0, viewW: Math.max(0, el.clientWidth - v.gtTableW), maxChartW: v.gtChartW });
    el.scrollTop = pos.top;
    if (pos.left != null) el.scrollLeft = pos.left;
    if (virt) setVs(s => (s.top === el.scrollTop && s.h === el.clientHeight ? s : { top: el.scrollTop, h: el.clientHeight }));
    if (revealReq.flash && !v.gtReduced) setRevealFlash({ id: revealReq.id, seq: revealReq.seq });
  }, [revealReq && revealReq.seq, rows, v.ganttVisible, v.gtActMode, v.gtTlMode]);
  React.useEffect(() => {
    if (!revealFlash) return undefined;
    const h = setTimeout(() => setRevealFlash(f => (f && f.seq === revealFlash.seq ? null : f)), FLASH_MS + 150);
    return () => clearTimeout(h);
  }, [revealFlash && revealFlash.seq]);
  const qFindOpen = q.get().open === 'find';
  const qFindSet = qFindOpen && q.hooks.findMatchSet ? q.hooks.findMatchSet : null;
  const qFindCur = qFindOpen ? q.hooks.findCurrent || null : null;
  const inFocus = !!q.get().focusMode;
  const toolSlot = useSlot('wq-tool-slot'); // the quick strip row; inline when it is not on screen
  const optsOpen = !!(app.state && app.state.gtOptsOpen);
  const [chartCtx, setChartCtx] = React.useState(null);
  const [visPop, setVisPop] = React.useState(null);
  const openChartCtx = (x, y) => {
    const mw = 276, mh = 660;
    setVisPop(null);
    setChartCtx({
      left: Math.max(8, Math.min(Math.round(x), Math.max(8, window.innerWidth - mw - 8))),
      top: Math.max(8, Math.min(Math.round(y), Math.max(8, window.innerHeight - mh - 8))),
    });
  };
  const openVisPop = (x, y) => {
    const mw = 316, mh = 520;
    setChartCtx(null);
    setVisPop({
      left: Math.max(8, Math.min(Math.round(x), Math.max(8, window.innerWidth - mw - 8))),
      top: Math.max(8, Math.min(Math.round(y), Math.max(8, window.innerHeight - mh - 8))),
    });
  };
  React.useEffect(() => {
    if (!chartCtx && !visPop) return undefined;
    const away = (e) => { if (!e.target.closest || !e.target.closest('.gt-ctx-menu, .gt-vis-pop, [data-testid="gantt-p6-theme-btn"]')) { setChartCtx(null); setVisPop(null); } };
    const esc = (e) => { if (e.key === 'Escape') { setChartCtx(null); setVisPop(null); } };
    document.addEventListener('mousedown', away); document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', away); document.removeEventListener('keydown', esc); };
  }, [chartCtx, visPop]);
  React.useEffect(() => { // the Gantt options popover (Display toolbar button / Gantt menu): closes on Esc or a click away from it
    if (!optsOpen) return undefined;
    const shut = () => app.setState({ gtOptsOpen: false });
    const away = (e) => { if (!e.target.closest || !e.target.closest('.gt-opts-pop, [data-testid="rb-gtopts"], .export-menu, .pop')) shut(); };
    const esc = (e) => { if (e.key === 'Escape') shut(); };
    document.addEventListener('mousedown', away); document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', away); document.removeEventListener('keydown', esc); };
  }, [optsOpen]);
  const optsPos = () => { const b = document.querySelector('[data-testid="rb-gtopts"]'), r = b ? b.getBoundingClientRect() : null; return { left: Math.max(8, Math.min(r ? r.left : 8, window.innerWidth - 858)), top: r ? r.bottom + 4 : 120 }; }; // 850 wide (.gt-opts-pop): one row, two under 830 px
  const critMenu = (e) => { const r = e.currentTarget.getBoundingClientRect(); getQuick().menu({ x: r.left, y: r.bottom + 4, title: tr('ws.rvux.crit_path'), items: v.gtLayoutOpts.filter(o => o.id.startsWith('b:critical')).map(o => ({ type: 'item', key: o.id, label: o.label, hint: '', on: v.gtLayoutId === o.id, run: () => v.gtLayoutPick(o.id) })) }); };
  const zoomMenu = (e) => { // the mock's two scales first (Week, Month), then the live-only ones after a divider
    const r = e.currentTarget.getBoundingClientRect(), mock = ['week', 'month'], zs = [...v.gtZoomChips.filter(z => mock.includes(z.key)), ...v.gtZoomChips.filter(z => !mock.includes(z.key))];
    getQuick().menu({ x: r.left, y: r.bottom + 4, title: tr('ws.rvux.timescale'), items: zs.map((z, i) => ({ type: 'item', key: z.key, label: z.label, hint: '', on: v.gtZoomKey === z.key, sep: i === mock.length, run: z.onClick })) });
  };
  // the mock's zoom slider: fine to coarse scales, then Whole project; From data date sits on the Whole stop
  const zoomSteps = v.gtZoomChips.filter(z => z.key !== 'fromDD'), zoomIdx = Math.max(0, zoomSteps.findIndex(z => z.key === (v.gtZoomKey === 'fromDD' ? 'whole' : v.gtZoomKey)));
  const zoomTo = (i) => { const z = zoomSteps[Math.max(0, Math.min(zoomSteps.length - 1, i))]; if (z && z.key !== v.gtZoomKey) z.onClick(); };
  const gs = normalizeSettings((app.state && app.state.gantt) || {});
  const asgTint = (t) => 'color-mix(in srgb, var(' + (t === 'pool' ? '--ok' : '--warn') + ') 15%, var(--panel))'; // W7: crew / resource rows light yellow, skill pools light green
  const tg =(id, on, label, title, onClick) => <button type="button" className={'btn' + (on ? ' on' : '')} aria-pressed={on ? 'true' : 'false'} data-testid={'wq-tg-' + id} title={title} onClick={onClick}>{label}</button>;
  const selRows = newUi ? rows.filter(r => !r.isGroup && !r.isAsg && (r.selected || (selId != null && r.aid === selId))) : [];
  const [trackOpen, setTrackOpen] = React.useState(null);
  const trackMenu = (e) => {
    if (trackOpen) { setTrackOpen(null); return; }
    const r = e.currentTarget.getBoundingClientRect();
    const items = [
      ['baseline', 'ws.cs.baseline', 'F209'],
      ['progress', 'ws.cs.update_progress', 'F218'],
      ['lookahead', 'ws.cs.lookahead', 'F218'],
    ].map(([key, label, screen]) => ({ type: 'item', key, label: tr(label), testid: 'gantt-track-' + key, run: () => app.wsOpen(screen) }));
    setTrackOpen({ x: r.left, y: r.bottom + 4, title: tr('ws.cs.zone_track'), testid: 'gantt-track-menu', anchor: e.currentTarget, items });
  };
  const tool = (
        <div className="gt-toolbar tool" data-testid="gantt-toolbar" data-screen={newUi ? 'S01' : undefined} data-feature={newUi ? 'CSP01' : undefined} aria-label={v.gtCaption}>
          {v.gtFocus && v.gtFocus.back ? (
            <button type="button" className="btn" onClick={v.gtFocus.back.onClick} data-testid="gantt-back-chip">
              <span aria-hidden="true">←</span> {v.gtFocus.back.label}
            </button>
          ) : null}
          {v.gtFocus ? (
            <button type="button" className="btn" onClick={v.gtFocus.onClear} data-testid="gantt-focus-chip" title={tr('gantttab.clear_the_filter_and_show_every_activity')}>{tr('gantttab.filter', { v0: v.gtFocus.label || tr('gantttab.selection'), v1: v.gtFocus.n ? (v.gtFocus.n !== v.gtFocus.of ? tr('gantttab.n_of_activities', { n: v.gtFocus.n, of: v.gtFocus.of }) : tr('gantttab.n_activities', { n: v.gtFocus.n })) : tr('gantttab.none_of_ids_are_in_this_project', { of: v.gtFocus.of }) })}{' '}<span aria-hidden="true">✕</span>
            </button>
          ) : null}
          <div className="seg" data-testid="gantt-modes">
            {v.gtModeChips.map(mc => { const qn = mc.label + ' ' + tr('ws.gt.q_mode'); return <button key={mc.key} type="button" className={mc.on ? 'on' : ''} data-testid={'gantt-mode-' + mc.key} onClick={mc.onClick} title={mc.reason || qn} aria-label={qn} aria-pressed={!!mc.on} disabled={!!mc.off}>{MODE_IC[mc.key] ? <G n={MODE_IC[mc.key]} s={14} /> : null}{!inFocus ? <span className="lbl">{mc.label}</span> : null}{mc.lock ? <G n="lock" s={11} /> : null}</button>; })}
          </div>
          {v.gtActMode ? GSEP : null}
          {v.gtActMode ? <WsEmbed app={app} kind="filters" mode="gantt" /> : null}
          {v.gtActMode && v.gtLayoutPick ? <GanttViewLens v={v} app={app} /> : null}
          {v.gtActMode && v.gtLayoutPick ? (
            <span className="split" data-testid="gantt-crit-split">
              <button type="button" className={'btn main' + (critPathOn ? ' on' : '')} data-testid="gantt-crit-path" aria-pressed={critPathOn} title={tr('ws.rvux.crit_path_title')} aria-label={tr('ws.rvux.crit_path')} onClick={() => (critPathOn ? v.gtLayoutReset() : v.gtLayoutPick('b:critical'))}><G n="route" s={14} /></button>
              <button type="button" className={'btn chev' + (critPathOn ? ' on' : '')} data-testid="gantt-crit-menu" aria-haspopup="menu" aria-label={tr('ws.rvux.crit_path_more')} title={tr('ws.rvux.crit_path_more')} onClick={critMenu}><G n="chevd" s={11} /></button>
            </span>
          ) : null}
          {GSEP}
          {/* UX-012: every timescale seat announces its own qualified name (the three controls used to share one bare "Timescale") */}
          <button type="button" className="btn" data-testid="gantt-zoom-select" aria-haspopup="menu" aria-label={tr('ws.rvux.timescale') + ' ' + tr('ws.rvux.q_menu')} title={tr('ws.rvux.timescale') + ' ' + tr('ws.rvux.q_menu')} onClick={zoomMenu}>{(v.gtZoomChips.find(z => z.key === v.gtZoomKey) || { label: tr('ws.rvux.timescale') }).label}<G n="chevd" s={11} /></button>
          {zoomSteps.length ? (
            <span data-testid="gantt-zoom-chip" style={{ display: 'inline-flex', alignItems: 'center', gap: 6, height: 26, padding: '0 8px', border: '1px solid var(--line-2)', borderRadius: 'var(--radius-m)' }}>
              <button type="button" className="btn-link" data-testid="gantt-zoom-out" aria-label={tr('ws.f39.zoom_out')} title={tr('ws.f39.zoom_out')} disabled={zoomIdx >= zoomSteps.length - 1} onClick={() => zoomTo(zoomIdx + 1)} style={{ border: 0, background: 'none', width: 24, height: 24, cursor: 'pointer', font: '600 14px/1 inherit', color: 'inherit' }}>−</button>
              <input type="range" min={0} max={zoomSteps.length - 1} step={1} value={zoomSteps.length - 1 - zoomIdx} aria-label={tr('ws.rvux.timescale') + ' ' + tr('ws.rvux.q_step')} aria-valuetext={zoomSteps[zoomIdx].label} onChange={e => zoomTo(zoomSteps.length - 1 - Number(e.target.value))} style={{ width: 92, accentColor: 'var(--accent)' }} />
              <button type="button" className="btn-link" data-testid="gantt-zoom-in" aria-label={tr('ws.f39.zoom_in')} title={tr('ws.f39.zoom_in')} disabled={zoomIdx <= 0} onClick={() => zoomTo(zoomIdx - 1)} style={{ border: 0, background: 'none', width: 24, height: 24, cursor: 'pointer', font: '600 14px/1 inherit', color: 'inherit' }}>+</button>
            </span>
          ) : null}
          {ctx && v.gtActMode ? GSEP : null}
          {ctx && v.gtActMode ? <button type="button" className={'btn' + (playOpen || playing ? ' on' : '')} data-testid="gantt-play-strip" aria-expanded={playOpen || playing} aria-label={tr('ws.rvux.playback')} title={tr('ws.rvux.playback_title')} onClick={() => setPlayOpen(o => !(o || playing))}><G n={playing ? 'pause' : 'play'} s={12} /><G n={playOpen || playing ? 'chevu' : 'chevd'} s={11} /></button> : null}
          {ctx && v.gtActMode ? <button type="button" className={'btn' + (critOn ? ' on' : '')} data-testid="gantt-crit-toggle" aria-pressed={critWant} onClick={() => ctx.setAn('risk', { ganttColor: critWant ? null : 'crit' })} title={tr('gantt.crit_toggle_title')} aria-label={tr('gantt.crit_toggle')}><G n="alert" s={14} /></button> : null}
          <ResXTools v={v} />
          {v.gtActMode ? GSEP : null}
          {v.gtActMode ? <DiagramsMenu v={v} /> : null}
          {v.gtActMode && v.gtAcwpRows != null ? <span data-testid="gantt-acwp-rows" role="status" title={tr('ws.f07.pane_acwp')} style={{ display: 'inline-flex', alignItems: 'center', gap: 4, padding: '2px 8px', borderRadius: 12, border: '1px solid var(--line-2)', fontSize: 11, color: 'var(--accent-ink)', whiteSpace: 'nowrap' }}><span aria-hidden="true">{'✓ '}</span>{tr('ws.gt.acwp_rows', { n: v.gtAcwpRows })}</span> : null}
          {v.gtActMode && v.gtAsg ? GSEP : null}
          {v.gtActMode && v.gtAsg ? <button type="button" className={'btn' + (v.gtAsg.on ? ' on' : '')} data-testid="gantt-asg-show" aria-pressed={v.gtAsg.on ? 'true' : 'false'} title={tr('ws.gt.asg_show_t')} aria-label={tr('ws.gt.asg_show_t')} onClick={() => v.gtAsgShow(!v.gtAsg.on)}><G n="users" s={14} /></button> : null}
          {v.gtActMode && v.gtAsg && v.gtAsg.on && v.gtAsg.has ? (
            <>
              <button type="button" className="btn" data-testid="gantt-asg-expand" title={tr('ws.gt.asg_expand_t')} aria-label={tr('ws.gt.asg_expand_t')} onClick={() => v.gtAsgAll(true)}><G n="plus" s={14} /></button>
              <button type="button" className="btn" data-testid="gantt-asg-collapse" title={tr('ws.gt.asg_collapse_t')} aria-label={tr('ws.gt.asg_collapse_t')} onClick={() => v.gtAsgAll(false)}><G n="minus" s={14} /></button>
            </>
          ) : null}
          {v.gtActMode && !inFocus && app.wsFeature && app.wsFeature('F108') ? GSEP : null}
          {v.gtActMode && !inFocus && app.wsFeature && app.wsFeature('F108') ? <button type="button" className="btn" data-testid="gt-formulas" title={tr('ws.e2.fm_tb_tip')} aria-label={tr('ws.e2.fm_title')} onClick={() => app.wsOpen('F108', { ids: v.gtRows.filter(r => r.isAct).map(r => r.aid) })}><G n="calc" s={14} /><span className="lbl">{tr('ws.e2.fm_title')}</span></button> : null}
          {newUi && v.gtActMode && app.wsOpen ? <>
            <button type="button" className="btn" data-testid="gantt-zone-track" data-feature="CSP15" aria-haspopup="menu" aria-expanded={!!trackOpen} onClick={trackMenu} onKeyDown={e => { if (e.key === 'ArrowDown' && !trackOpen) { e.preventDefault(); trackMenu(e); } }}>{tr('ws.cs.zone_track')}<G n="chevd" s={11} /></button>
            {trackOpen ? createPortal(<ContextMenu menu={trackOpen} onClose={() => setTrackOpen(null)} />, document.body) : null}
          </> : null}
          {v.gtP6Mode && v.gtActMode && v.gtSetP6Skin ? (
            <>
              {GSEP}
              {newUi ? null : <div className="seg" role="group" data-testid="gantt-p6-skin" data-feature="P6C-20" aria-label={tr('ws.p6c.skin_aria')}>
                <button type="button" className={v.gtP6Classic ? 'on' : ''} data-testid="gantt-p6-skin-classic" data-feature="P6C-20" title={tr('ws.p6c.classic_full')} aria-label={tr('ws.p6c.classic_full')} aria-pressed={v.gtP6Classic ? 'true' : 'false'} onClick={() => v.gtSetP6Skin('classic')}>{tr('ws.p6c.classic')}</button>
                <button type="button" className={!v.gtP6Classic ? 'on' : ''} data-testid="gantt-p6-skin-modern" data-feature="P6C-20" title={tr('ws.p6c.modern')} aria-label={tr('ws.p6c.modern')} aria-pressed={!v.gtP6Classic ? 'true' : 'false'} onClick={() => v.gtSetP6Skin('modern')}>{tr('ws.p6c.modern_short')}</button>
              </div>}
              <button type="button" className={'btn' + (visPop ? ' on' : '')} data-testid="gantt-p6-theme-btn" data-feature="P6C-27" aria-label={tr('ws.p6c.sec_theme')} title={tr('ws.p6c.sec_theme') + ': ' + ((v.gtThemePresets || []).find(t => t.id === v.gtGanttTheme) || { label: tr('ws.p6c.theme') }).label} aria-haspopup="dialog" aria-expanded={visPop ? 'true' : 'false'} onClick={(e) => { if (visPop) { setVisPop(null); return; } const r = e.currentTarget.getBoundingClientRect(); openVisPop(r.left, r.bottom + 4); }}><span className="gt-ctx-sw" data-sw={v.gtGanttTheme || 'p6-default'} />{((v.gtThemePresets || []).find(t => t.id === v.gtGanttTheme) || { shortLabel: tr('ws.p6c.theme') }).shortLabel} ▾</button>
            </>
          ) : null}
        </div>
  );
  // the other live controls of the Gantt: the "Gantt options" popover of the Display toolbar (the mock keeps them out of the tool row)
  const opts = (
        <div className="gt-toolbar tool opts" data-testid="gantt-opts-bar" aria-label={tr('ws.rb.c_gtopts')}>
          {v.gtTlMode ? (
            <div className="seg" data-testid="tl-style">
              {v.gtTlStyleChips.map(sc => <button key={sc.key} type="button" onClick={sc.onClick} style={sx(sc.style)}>{sc.label}</button>)}
            </div>
          ) : null}
          {v.gtTlMode ? (
            <div className="seg">
              {v.gtTlLaneChips.map(lc => <button key={lc.key} type="button" onClick={lc.onClick} style={sx(lc.style)}>{lc.label}</button>)}
            </div>
          ) : null}
          <button type="button" className="btn" data-testid="gantt-settings-open" onClick={v.gtPanelOpenFn}>{tr('gs.open')}</button>
          {v.gtActMode ? tg('links', v.gtLinksOn, tr('ws.q.tg_links'), tr('ws.q.tg_links_t'), v.gtLinksToggle) : null}
          {v.gtActMode ? tg('density', gs.rowsPerCell > 1, tr('ws.q.tg_density'), tr('ws.q.tg_density_t'), () => app.gtSet('rowsPerCell', gs.rowsPerCell > 1 ? 1 : 2)) : null}
          {v.gtActMode ? tg('days', gs.floatUnit === 'd', tr('ws.q.tg_days'), tr('ws.q.tg_days_t'), () => app.gtSet('floatUnit', gs.floatUnit === 'd' ? 'h' : 'd')) : null}
          {v.gtTlMode ? <button type="button" className={'btn' + (v.gtLinksOn ? ' on' : '')} onClick={v.gtLinksToggle}>{v.gtLinksLabel}</button> : null}
          {v.gtP6Toggle && v.gtActMode ? <button type="button" className={'btn' + (v.gtP6Toggle.on ? ' on' : '')} data-testid="gantt-p6-toggle" aria-pressed={v.gtP6Toggle.on} onClick={v.gtP6Toggle.onClick} title={v.gtP6Toggle.title}>{v.gtP6Toggle.label}</button> : null}
          {v.gtActMode ? tg('remgrid', !!gs.remainGrid, tr('ws.p6bp162.toggle'), tr('ws.p6bp162.toggle_t'), () => app.gtSet('remainGrid', !gs.remainGrid)) : null}
          {v.gtActMode ? tg('sightlines', !!gs.sightLines, tr('ws.w3b.sight_lines'), tr('ws.w3b.sight_lines_t'), () => app.gtSet('sightLines', !gs.sightLines)) : null}
          {v.gtActMode ? tg('linenums', !!gs.lineNumbers, tr('ws.w3b.line_nums'), tr('ws.w3b.line_nums_t'), () => app.gtSet('lineNumbers', !gs.lineNumbers)) : null}
          {v.gtActMode ? tg('autosched', gs.autoSchedule !== false, tr(gs.autoSchedule !== false ? 'ws.w3b.auto_on' : 'ws.w3b.auto_off'), tr('ws.w3b.auto_t'), () => app.gtSet('autoSchedule', gs.autoSchedule === false)) : null}
          {v.gtActMode ? <button type="button" className={'btn' + ((gs.curtains || []).length ? ' on' : '')} data-testid="gt-curtain-add" data-feature="PXO50" onClick={() => { const cur = Array.isArray(gs.curtains) ? gs.curtains : []; if (cur.length) app.gtSet('curtains', []); else app.gtSet('curtains', [{ id: 'curt-1', label: tr('ws.w3b.curtain_default'), startDay: Math.max(0, Number(app.project && app.project.dataDate) || 5), endDay: Math.max(5, (Number(app.project && app.project.dataDate) || 5) + 5), visible: true }]); }}>{tr('ws.w3b.curtains', { n: (gs.curtains || []).length })}</button> : null}
          {v.gtActMode && v.gtIntr ? (
            <><span aria-hidden="true" className="gt-opts-lbl">{v.gtIntr.label}</span>
            <div className="seg" role="group" data-testid="gt-intr" aria-label={v.gtIntr.label} title={v.gtIntr.off ? v.gtIntr.reason : v.gtIntr.label}>
              {v.gtIntr.chips.map(c => <button key={c.key} type="button" className={c.on ? 'on' : ''} data-testid={'gt-intr-' + c.key} aria-pressed={c.on ? 'true' : 'false'} disabled={v.gtIntr.off} title={v.gtIntr.off ? v.gtIntr.reason : c.label} onClick={c.onClick}>{c.label}</button>)}
            </div>
            {v.gtIntr.busy ? (
              <div data-testid="gt-intr-loading" role="status" style={{ flexBasis: '100%', fontSize: 11, color: 'var(--muted)' }}>
                <div aria-hidden="true" style={{ height: 8, width: '70%', borderRadius: 4, background: 'var(--card-2)', marginBottom: 4 }} /><div aria-hidden="true" style={{ height: 8, width: '50%', borderRadius: 4, background: 'var(--card-2)', marginBottom: 4 }} />{v.gtIntr.loading}
              </div>
            ) : v.gtIntr.off ? (
              <div data-testid="gt-intr-reason" data-why={v.gtIntr.why} style={{ flexBasis: '100%', display: 'flex', gap: 6, alignItems: 'flex-start', fontSize: 11, color: 'var(--muted)' }}>
                <svg aria-hidden="true" width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.2" style={{ flex: 'none', marginTop: 2 }}>{v.gtIntr.why === 'option' ? <><rect x="2.5" y="5.5" width="7" height="5" rx="1" /><path d="M4 5.5V4a2 2 0 0 1 4 0v1.5" /></> : <><circle cx="6" cy="6" r="4.8" /><path d="M6 5.5v3M6 3.6v.1" /></>}</svg>
                <span>{v.gtIntr.reason}{v.gtIntr.why === 'option' ? <> <button type="button" className="btn-link" data-testid="gt-intr-f69" onClick={() => app.wsOpen('F69')} style={{ border: 'none', background: 'none', padding: 0, font: 'inherit', color: 'var(--accent-ink)', textDecoration: 'underline', cursor: 'pointer' }}>{v.gtIntr.f69}</button></> : null}</span>
              </div>
            ) : null}</>
          ) : null}
          {v.gtSpActive && v.gtActMode ? (
            <div className="seg" data-testid="gt-unit" title={tr('spider.unit_title')}>
              {v.gtSpUnitChips.map(u => <button key={u.key} type="button" data-testid={'gt-unit-' + u.key} className={u.on ? 'on' : ''} aria-pressed={u.on ? 'true' : 'false'} onClick={u.onClick} title={u.title}>{u.label}</button>)}
            </div>
          ) : null}
          {v.gtSpActive && v.gtActMode && v.gtSpChooser ? (
            <div style={{ position: 'relative' }}>
              <button type="button" className={'btn' + (colsOpen ? ' on' : '')} data-testid="gt-cols-open" aria-expanded={colsOpen ? 'true' : 'false'} onClick={() => setColsOpen(o => !o)}>{tr('spider.columns')} ▾</button>
              {colsOpen ? (
                <div className="export-menu left" data-testid="gt-cols-menu" style={{ width: 300, zIndex: 60 }}>
                  <GanttColChooser c={v.gtSpChooser} />
                </div>
              ) : null}
            </div>
          ) : null}
          {v.gtSort && v.gtSort.key && v.gtActMode ? <button type="button" className="btn" data-testid="gt-sort-chip" onClick={v.gtSort.onClear} title={tr('spider.sort_clear')}>{v.gtSort.label} ✕</button> : null}
          {v.gtTlMode ? (
            <button type="button" className="btn" onClick={v.gtTlExportPng} title={tr('gantttab.download_the_timeline_as_a_png_image')}>⤓ PNG</button>
          ) : null}
          {v.gtActMode && v.gtSetBaseline ? (
            <button type="button" className="btn" onClick={v.gtSetBaseline} title={tr('gantttab.set_change_baseline_to_current_schedule')}>
              {tr('gantttab.set_baseline')}
            </button>
          ) : null}
          {v.gtActMode ? <input type="range" data-testid="gantt-zoom-slider" aria-label={tr('ws.rvux.timescale') + ' ' + tr('ws.rvux.q_pxd')} title={v.gtPpdValue + ' px/day'} aria-valuetext={v.gtPpdValue + ' px/day'} min={Math.log(0.2)} max={Math.log(200)} step={0.02} value={Math.log(Math.max(0.2, v.gtPpdValue))} onChange={e => v.gtPpdSlider(+Math.exp(+e.target.value).toFixed(2))} style={{ width: 90 }} /> : null}
          {v.gtActMode ? <button type="button" className="btn" data-testid="gantt-export-svg" onClick={v.gtExportSvg} title={tr('gs.exportSvg')}>SVG</button> : null}
        </div>
  );
  const matTip = v.gtMatInfo && v.gtMatInfo.kind !== 'error' ? tr(v.gtMatInfo.kind === 'locked' ? 'ws.gt.mat_locked' : 'ws.gt.mat_empty') : '';
  const footInfo = [v.gtCaption, v.gtFootLeft, v.gtFootRight, legend.map(l => l.label).join(', '), matTip].filter(Boolean).join(' · ');
  const body = (
    <div data-saved-presentation={v.gtSavedLayout?(v.gtTokenLayout?'tokens':'sdpm'):undefined} style={{ height: '100%', display: 'flex', flexDirection: 'column', padding: v.gtSavedLayout ? '1px 0 0 12px' : '6px 12px 8px' }}>
      {v.gtSavedLayout && <SavedPresentation/>}
      {!inFocus && toolSlot ? createPortal(tool, toolSlot) : tool}
      {app.state.gtGroupDlg ? <GroupSortDialog app={app} /> : null}
      <EditDialogs app={app} />
      {fieldsDlg ? <React.Suspense fallback={null}><GanttSelectFields app={app} at={fieldsDlg.at} onClose={() => setFieldsDlg(null)} /></React.Suspense> : null}
      {optsOpen ? createPortal(<div className="gt-opts-pop" role="dialog" data-testid="gantt-opts-pop" aria-label={tr('ws.rb.c_gtopts')} style={optsPos()}>{opts}</div>, document.body) : null}
      {v.gtActMode || v.gtObjectCells ? <PaneStrip v={v} app={app} /> : null}
      <div style={{ flex: 1, minHeight: 0, background: 'var(--panel)', border: '1px solid var(--line)', borderRadius: 8, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
        {v.gtActMode && app && app.project ? <CalcProfileBar app={app} testidPrefix="gantt-calc" /> : null}
        {ctx && v.gtActMode && (playOpen || playing) ? <PlayBar ctx={ctx} /> : null}
        {v.gtMatInfo && v.gtMatInfo.kind === 'error' ? (
          <div role="alert" data-testid="gantt-mat-error" style={{ flex: 'none', display: 'flex', alignItems: 'flex-start', gap: 10, margin: '6px 14px', padding: '8px 12px', border: '1px solid var(--bad)', borderRadius: 8, background: 'var(--bad-soft)', color: 'var(--bad-ink)', fontSize: 11 }}>
            <span style={{ flex: 1 }}><b>{tr('ws.gt.mat_err_t')}</b> {tr('ws.gt.mat_err_b')}</span>
            {v.gtMatInfo.open ? <button type="button" className="btn sm" data-testid="gantt-mat-open" onClick={v.gtMatInfo.open}>{tr('ws.gt.mat_open')}</button> : null}
          </div>
        ) : null}
        {v.gtMatNote ? (
          <div data-testid="gantt-mat-note" style={{ flex: 'none', display: 'flex', alignItems: 'center', gap: 10, padding: '5px 14px', borderBottom: '1px solid var(--line)', background: 'var(--card)', fontSize: 11, color: 'var(--muted)', flexWrap: 'wrap' }}>
            <span data-testid="gantt-mat-pill" style={{ fontFamily: mono, fontSize: 10, fontWeight: 600, padding: '2px 8px', borderRadius: 10, background: 'var(--card-2)', color: 'var(--warn-ink)' }}>{v.gtMatNote.pill}</span>
            <span>{v.gtMatNote.help}</span>
          </div>
        ) : null}

        {v.gtTlMode ? (
          <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
            <div dir="ltr" style={{ flex: 1, minHeight: 0, overflow: 'auto', background: v.gtTlTheme === 'planlab' ? 'var(--surface)' : undefined }} onContextMenu={(e) => { e.preventDefault(); v.gtScaleMenuOpen(e.clientX, e.clientY); }}>
              <TimelineView v={v} />
            </div>
            {v.gtTlTheme === 'planlab' && v.gtTl ? (
              <div data-testid="tl-legend" style={{ flex: 'none', display: 'flex', alignItems: 'center', gap: 14, padding: '6px 14px', borderTop: '1px solid var(--line-2)', background: 'var(--surface)', fontFamily: mono, fontSize: 9.5, color: 'var(--text-2)', overflow: 'auto' }}>
                <span style={{ letterSpacing: '.12em', color: 'var(--muted)' }}>{tr('gantttab.legend')}</span>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}><span style={{ width: 12, height: 10, background: 'var(--gt-tl-act)', borderRadius: 2 }} />{tr('gantttab.activity')}</span>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}><span style={{ width: 12, height: 10, background: 'var(--gt-tl-crit)', borderRadius: 2 }} />{tr('gantttab.critical')}</span>
                <span style={{ width: 1, height: 12, background: 'var(--line-2)' }} />
                {v.gtTl.lanes.map(ln => <span key={ln.key} style={{ display: 'inline-flex', alignItems: 'center', gap: 5, whiteSpace: 'nowrap' }}><span style={{ width: 10, height: 10, background: ln.color, borderRadius: 2 }} />{ln.label} <span style={{ color: 'var(--muted)' }}>{ln.count}</span></span>)}
              </div>
            ) : null}
          </div>
        ) : (
        <div data-screen="F07" data-p6-skin={v.gtP6Classic ? 'classic' : 'modern'} data-gantt-theme={v.gtThemeActive ? v.gtGanttTheme : undefined} data-feature="P6C-01" style={{ flex: 1, minHeight: 0, position: 'relative', display: 'flex', flexDirection: splitView === 'vertical' ? 'row' : 'column' }}>
        <div style={{ flex: 1, minWidth: 0, minHeight: 0, display: 'flex', flexDirection: 'column', position: 'relative' }}>
        {newUi && selRows.length > 0 ? (
          <div className="cs-selbar" data-testid="gantt-docked-selbar" data-feature="CSP03">
            <span className="cs-selbar-title">{selRows.length === 1 ? `${selRows[0].aid} ${selRows[0].name || ''}`.trim() : tr('ws.cs.sel_count', { count: selRows.length })}</span>
            <button type="button" className="btn" data-testid="gantt-sel-link" onClick={() => app && app.wsOpen && app.wsOpen('F15')}>{tr('ws.cs.sel_link')}</button>
            <button type="button" className="btn" data-testid="gantt-sel-res" onClick={() => app && app.wsOpen && app.wsOpen('F17')}>{tr('ws.cs.sel_resources')}</button>
          </div>
        ) : null}
        {showProgressLine ? <div data-testid="gt-progress-line" role="status" style={{ padding: '2px 8px', background: 'var(--track)', borderBottom: '1px solid var(--accent)', color: 'var(--text)', flex: 'none' }}>{tr('ws.w3b.prog_line_active', { d: Number((app.project && app.project.dataDate) || 0) })}</div> : null}
        {v.gtColsW > v.gtTableW && !v.gtTwo ? <style>{PANE_CLIP + (v.gtTableX > 0 ? PANE_SHIFT : '')}</style> : null}
        <div ref={scRef} className={v.gtP6Mode && v.gtActMode ? 'native-schedule' : undefined} dir="ltr" data-testid="gantt-scroll" style={{ flex: 1, minHeight: 0, overflow: 'auto', background: v.gtSavedLayout ? '#d6d6d6' : undefined }}>
          <div ref={contentRef} style={{ position: 'relative', background: v.gtSavedLayout ? 'var(--surface)' : undefined, width: v.gtTotalW, '--gt-tx': (v.gtTableX || 0) + 'px' }} onMouseMove={cursorMove} onMouseLeave={cursorHide}
            onContextMenu={(e) => {
              const t = e.target;
              if (t && t.closest && t.closest('[data-gt-table="1"], [data-testid="gantt-scale"]')) return;
              if (!v.gtActMode) { e.preventDefault(); v.gtScaleMenuOpen(e.clientX, e.clientY); return; }
              if (!t || !t.closest || !t.closest('[data-gt-chart="1"], [data-testid="gantt-chart-bg"]')) return;
              e.preventDefault();
              openChartCtx(e.clientX, e.clientY);
            }}
            {...(v.gtActMode ? { role: 'treegrid', 'aria-label': tr('ws.gt.grid_label'), 'aria-description': tr('ws.gt.grid_hint'), 'aria-rowcount': rows.length + 2, 'aria-multiselectable': 'false', onKeyDown: gridKey } : {})}>
            {v.gtEdit ? <GanttInteract v={v} host={contentRef} onColumns={(col) => setFieldsDlg({ at: col == null ? null : String(col) })} /> : null}
            {/* the table dividers ride a zero-width sticky strip: fixed while the chart scrolls, as tall as the header and rows (not the panes under them) */}
            {v.gtStick !== false ? <div style={{ position: 'sticky', left: 0, width: 0, height: 0, zIndex: 45 }}>
              {v.gtTwo && v.gtStick !== false ? <div data-testid="gantt-splitter-l" role="separator" aria-orientation="vertical" tabIndex={0} aria-valuemin={40} aria-valuenow={v.gtTwo.l} aria-valuemax={v.gtTwo.lCols} title={tr('ws.f07.splitter_title')} className="hv-split" onPointerDown={v.gtTwo.onDownL} onDoubleClick={v.gtTwo.onFitL} onKeyDown={e => splitKey(v.gtTwo.onNudgeL, v.gtTwo.onFitL, e)}
          style={{ position: 'absolute', left: (v.gtGutter || 0) + v.gtTwo.l - (v.gtSavedLayout && v.gtTwo.lCols>v.gtTwo.l ? 7 : 3), top: 0, height: v.gtSavedLayout?'var(--gt-divider-height)':v.gtLinksTop + v.gtLinksH, width: 7, cursor: 'col-resize', zIndex: 45, touchAction: 'none', display: 'flex', justifyContent: 'center' }}>{v.gtSavedLayout?<SavedDividerRail split={v.gtTwo}/>:<span />}</div> : null}
              {v.gtSplit && v.gtStick !== false ? <div data-testid="gantt-splitter" role="separator" aria-orientation="vertical" tabIndex={0} aria-valuemin={40} aria-valuenow={v.gtTableW} aria-valuemax={v.gtColsW} title={tr('ws.f07.splitter_title')} className="hv-split" onPointerDown={v.gtSplit.onDown} onDoubleClick={v.gtSplit.onFit} onKeyDown={e => splitKey(v.gtSplit.onNudge, v.gtSplit.onFit, e)}
          style={{ position: 'absolute', left: v.gtTableW - 3, top: 0, height: v.gtSavedLayout?'var(--gt-divider-height)':v.gtLinksTop + v.gtLinksH, width: 7, cursor: 'col-resize', zIndex: 45, touchAction: 'none', display: 'flex', justifyContent: 'center' }}>{v.gtSavedLayout?<SavedDividerRail/>:<span />}</div> : null}
            </div> : null}
            <style>{'@keyframes gtFlash{from{background-color:var(--track)}to{background-color:transparent}}.gt-flash{animation:gtFlash 800ms ease-out}@keyframes gtGhost{from{opacity:.95}to{opacity:0}}.gt-ghostbar{border:1.5px dashed var(--line-2);background:color-mix(in srgb, var(--muted) 35%, transparent);border-radius:2px;z-index:1;pointer-events:none;animation:gtGhost 600ms ease-out forwards}@keyframes gtRowIn{from{opacity:0}to{opacity:1}}.gt-rowin{animation:gtRowIn 120ms ease-out}@media (prefers-reduced-motion:reduce){.gt-flash,.gt-ghostbar,.gt-rowin{animation:none!important}}'}</style>

            <div data-testid="gantt-chart-bg" style={{ position: 'absolute', left: v.gtTableW, top: 0, bottom: 0, width: v.gtChartW + (v.gtLead || 0), background:v.gtSavedLayout?'linear-gradient(to bottom,transparent '+(v.gtRowH-1)+'px,#ccc 0) 0 52px / 100% '+v.gtRowH+'px repeat-y':undefined, zIndex: 0, pointerEvents: 'none', overflow: 'hidden' }}>
              {v.gtBands.map(b => (
                <div key={b.key} style={{ position: 'absolute', left: b.x + (v.gtLead || 0), top: 0, bottom: 0, width: b.w, background: v.gtThemeActive ? 'var(--gt-weekend)' : 'var(--card-2)' }} />
              ))}
              {v.gtVLines.map(vl => (
                <div key={vl.key} style={{ position: 'absolute', left: vl.x, top: 0, bottom: 0, width: 1, background: v.gtSavedLayout ? '#cccccc' : v.gtP6Mode && v.gtActMode ? 'var(--gt-grid-line)' : vl.color }} />
              ))}
              {v.gtSavedExceptions?.map(e=><div key={e.key} data-testid="saved-calendar-band" style={{position:'absolute',top:51,bottom:0,left:e.x+(v.gtLead||0),width:e.w,background:e.color,borderInline:'1px solid #999',boxSizing:'border-box'}}/>)}
              {v.gtSavedEdges?.map((x,i)=><div key={i} data-testid="saved-project-bound" style={{position:'absolute',top:51,bottom:0,left:x+(v.gtLead||0),borderLeft:'1px dashed #111'}}/>)}
              {(v.gtMarkers || []).map(mk => (
                <div key={mk.key} data-testid="gantt-marker" title={mk.name} style={{ position: 'absolute', left: mk.x + (v.gtLead || 0), top: 0, bottom: 0, width: mk.bar ? mk.w : 0, opacity: mk.bar ? 0.55 : 0.9, ...mk.style }} />
              ))}
            </div>

            <div role={v.gtActMode ? 'row' : undefined} aria-rowindex={v.gtActMode ? 1 : undefined} data-saved-header={v.gtSavedLayout || undefined} style={{ position: 'sticky', top: 0, zIndex: 30, display: 'flex', width: v.gtTotalW, height: v.gtSavedLayout ? 51 : 46, background: 'var(--card)', borderBottom: v.gtSavedLayout ? '1px solid #696969' : '1px solid var(--line-2)' }}>
              <div dir={td} data-gt-table="1" style={{ position: v.gtStick === false ? 'relative' : 'sticky', left: 0, zIndex: 40, width: v.gtTableW, flex: 'none', display: 'flex', alignItems: 'stretch', background: 'var(--card)', borderRight: '2px solid var(--line-2)', ...(v.gtSavedLayout ? savedHeaderFace : {}) }}>
              <TSplit v={v} n={3} al="stretch">
                {v.gtHeadCols.map((c,i) => {
                  const gt = glossaryTermForColumn(c.k);
                  const heading = v.gtSavedLayout ? <SavedHeading label={c.label} width={c.w}/> : c.label;
                  return (
                  <div key={c.key} role={v.gtActMode ? 'columnheader' : undefined} aria-sort={v.gtSort && v.gtSort.key && v.gtSort.key === c.sortKey ? (v.gtSort.dir === 'asc' ? 'ascending' : 'descending') : undefined} data-testid={'gt-head-' + c.k} data-colkey={c.sortKey || c.k} data-hideable={String(c.k).startsWith('sp_') || c.hideable ? '1' : '0'} title={c.title} style={{ width: c.w, flex: 'none', position: 'relative', boxSizing: 'border-box', display: 'flex', alignItems: 'center', justifyContent: c.just, padding: '0 6px', fontFamily: mono, fontSize: 9, letterSpacing: '.1em', color: v.gtSort && v.gtSort.key && v.gtSort.key === c.sortKey ? 'var(--text)' : 'var(--dim)', fontWeight: v.gtSort && v.gtSort.key === c.sortKey ? 700 : undefined, userSelect: 'none', borderRight: '1px solid var(--line)', overflow: 'hidden', whiteSpace: c.wrap ? 'normal' : 'nowrap', ...(c.wrap ? { lineHeight: 1.15, letterSpacing: 0, fontSize: 8.5, textAlign: 'end' } : {}), ...(v.gtSavedLayout ? {background:i===0?'#b5b5ab':'#dadad0', textAlign:'start', justifyContent:'flex-start', alignItems:'flex-start', padding:'4px 2px 4px 3px', letterSpacing:savedHeaderSpacing(c.label,c.w), fontSize:11, lineHeight:'14px', fontFamily:'Arial, sans-serif', color:'#000', borderRight:'1px solid #777',boxShadow:savedHeaderFace.boxShadow, overflowWrap:'anywhere'} : {}) }}>
                    {c.sortKey && v.gtSort ? <button type="button" style={{ ...HEAD_SORT_BTN, justifyContent: c.just, ...(v.gtSavedLayout ? {alignItems:"flex-start",justifyContent:"flex-start",overflowWrap:"anywhere",maxHeight:42,overflow:"hidden"} : {}) }} onClick={() => v.gtSort.onSort(c.sortKey)}>{heading}{v.gtSort.key === c.sortKey ? <span aria-hidden="true" style={{ marginInlineStart: 3 }}>{v.gtSort.dir === 'asc' ? '\u25B2' : '\u25BC'}</span> : null}</button> : heading}
                    {gt ? <GlossaryHint query={gt.query} label={gt.label} testid={'gt-gl-' + c.k} /> : null}
                    {v.gtColDown ? <div onPointerDown={e => v.gtColDown(c.k, c.w, e)} title={tr('gantttab.drag_to_resize_table')} className="hv-split" style={{ position: 'absolute', insetInlineEnd: -4, top: 0, bottom: 0, width: 9, cursor: 'col-resize', zIndex: 5, touchAction: 'none' }} /> : null}
                  </div>
                  );
                })}
              </TSplit>
              </div>
              <div data-testid="gantt-scale" tabIndex={0} aria-haspopup="menu" role={v.gtActMode ? 'columnheader' : undefined} aria-label={v.gtActMode ? 'Gantt' : undefined} onContextMenu={e => { e.preventDefault(); e.stopPropagation(); v.gtScaleMenuOpen(e.clientX, e.clientY); }} onKeyDown={e => { if (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) { e.preventDefault(); e.stopPropagation(); const r = e.currentTarget.getBoundingClientRect(); v.gtScaleMenuOpen(Math.max(8, r.left + 16), Math.max(8, r.bottom)); } }} style={{ width: v.gtChartW + (v.gtLead || 0), flex: 'none', position: 'relative', overflow: 'hidden' }}>
                {v.gtMonths.map(m => (
                  <div key={m.key} style={{ position: 'absolute', left: m.x, top: 0, width: m.w, height: 24, borderRight: '1px solid var(--line-2)', borderBottom: '1px solid var(--line)', display: 'flex', alignItems: 'center', paddingLeft: 7, fontFamily: mono, fontSize: 9.5, fontWeight: 600, letterSpacing: '.08em', color: 'var(--muted)', overflow: 'hidden', whiteSpace: 'nowrap', boxSizing: 'border-box', ...(v.gtSavedLayout ? {font:'11px Arial,sans-serif',boxShadow:'inset 1px 1px white',height:27,paddingLeft:0,letterSpacing:0,borderRight:'1px solid #777',borderBottom:'1px solid #555',justifyContent:'center',background:'#dadad0',color:'#000000'} : {}) }}>{m.label}</div>
                ))}
                {v.gtT2.map(t => (
                  <div key={t.key} data-nonwork={v.gtSavedLayout && t.bg!=='transparent' || undefined} style={{ position: 'absolute', left: t.x, top: 24, width: t.w, height: v.gtSavedLayout ? 26 : 22, borderRight: '1px solid var(--line)', background: v.gtSavedLayout ? t.bg === 'transparent' ? '#dadad0' : '#ffc0c0' : t.bg, display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: mono, fontSize: 8.5, color: 'var(--muted)', overflow: 'hidden', boxSizing: 'border-box', ...(v.gtSavedLayout ? {font:'11px Arial,sans-serif',boxShadow:'inset 1px 1px white',top:28,height:22,borderRight:'1px solid #777',borderBottom:'1px solid #777',color:'#000000'} : {}) }}>{t.label}</div>
                ))}
                {v.gtShowCursor ? <div ref={curTag} data-testid="gantt-cursor-tag" style={{ position: 'absolute', display: 'none', left: 0, top: 3, padding: '1px 5px', fontFamily: mono, fontSize: 8.5, color: 'var(--on-ink)', background: 'var(--ink)', borderRadius: 3, whiteSpace: 'nowrap', zIndex: 4, pointerEvents: 'none' }} /> : null}
                {v.gtDd ? <div data-dd-badge="1" style={{ position: 'absolute', left: v.gtDd.x + (v.gtLead || 0), top: 24, padding: '1px 5px', fontFamily: mono, fontSize: 8.5, color: 'var(--on-ink)', background: v.gtThemeActive ? 'var(--gt-dd-line)' : 'var(--bad)', borderRadius: 3, whiteSpace: 'nowrap', zIndex: 3 }}>{v.gtDd.label}</div> : null}
                {v.gtHasDl ? (
                  <div style={{ position: 'absolute', left: v.gtDlX + (v.gtLead || 0), top: 26, transform: 'translateX(-100%)', padding: '2px 6px', fontFamily: mono, fontSize: 8.5, color: 'var(--on-ink)', background: 'var(--bad)', borderRadius: '3px 0 0 3px', whiteSpace: 'nowrap' }}>{v.gtDlLabel}</div>
                ) : null}
              </div>
            </div>

            {v.gtActMode ? (
              <>
                {!v.gtSavedLayout && <div role="row" aria-rowindex={2} aria-level={1} data-testid="gt-sum-row" data-feature="P6C-07" style={{ display: 'flex', width: v.gtTotalW, height: v.gtSum.h || 30 }}>
                  <div role="gridcell" dir={td} data-gt-table="1" style={{ marginRight: v.gtLead, position: v.gtStick === false ? 'relative' : 'sticky', left: 0, zIndex: 20, width: v.gtTableW, flex: 'none', display: 'flex', alignItems: 'center', background: v.gtRootRow || 'var(--card)', borderRight: '2px solid var(--line-2)', borderBottom: '1px solid var(--line-2)' }}>
                  <TSplit v={v} n={2}>
                    {v.gtLayOn ? <LaySpans v={v} cells={v.gtSum.layCells} fs={11} ink={v.gtSum.ink} /> : null}
                    {v.gtLayOn ? null : <>
                    <span style={{ width: v.gtSumNameW, flex: 'none', padding: '0 6px 0 10px', fontSize: 11.5, fontWeight: 700, color: v.gtSum.ink || 'var(--text)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }} title={v.gtSum.name}>{v.gtP6Classic ? <span className="p6c-tree" data-feature="P6C-08">−</span> : '▾ '}{v.gtSum.name}</span>
                    <span style={{ width: v.gtCodeW || 48, flex: 'none' }} />
                    <span style={{ width: v.gtDurW || 52, flex: 'none', padding: '0 6px', textAlign: 'end', fontFamily: mono, fontSize: 10, fontWeight: 600, color: v.gtSum.ink || 'var(--text)' }}>{v.gtSum.dur}</span>
                    <span style={{ width: v.gtSdW || 82, flex: 'none', padding: '0 6px', textAlign: 'end', fontFamily: mono, fontSize: 9.5, color: v.gtSum.ink || 'var(--text-2)' }}>{v.gtSum.sd}</span>
                    <span style={{ width: v.gtFdW || 82, flex: 'none', padding: '0 6px', textAlign: 'end', fontFamily: mono, fontSize: 9.5, color: v.gtSum.ink || 'var(--text-2)' }} data-testid="gt-sum-fd">{v.gtSum.fd}</span>
                    <span style={{ width: v.gtTfW || 40, flex: 'none' }} />
                    {(v.gtSpCols || []).map(c => <span key={c.key} style={{ width: c.w, flex: 'none' }} />)}{(v.gtP6Cols || []).map(c => <span key={c.key} style={{ width: c.w, flex: 'none' }} />)}
                    {chgW ? <span style={{ width: chgW, flex: 'none' }} /> : null}
                    </>}
                  </TSplit>
                  </div>
                  <div role="gridcell" data-gt-chart="1" style={{ width: v.gtChartW, flex: 'none', position: 'relative', borderBottom: '1px solid var(--line)', background: v.gtP6Classic ? 'var(--p6c-tint-0)' : undefined }}>
                    <div className={v.gtP6Classic ? 'p6c-wbs-bar' : undefined} data-feature={v.gtP6Classic ? 'P6C-15' : undefined} style={sx(v.gtSum.barStyle)} />
                    {fills && fills.get('__sum') ? <FillVeil f={fills.get('__sum')} group /> : null}
                    <div style={sx(v.gtSum.lblStyle)} data-testid="gt-sum-lbl">{v.gtSum.lbl}</div>
                  </div>
                </div>}

                {!rows.length ? (
                  <div role="row" aria-rowindex={2} data-testid="gantt-empty" style={{ position: 'sticky', left: 0, zIndex: 5 }}>
                    <div role="gridcell" style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 8, padding: '24px 16px', maxWidth: 440 }}>
                    <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--text)' }}>{tr('ws.gt.empty')}</div>
                    <div style={{ fontSize: 12, color: 'var(--muted)' }}>{tr('ws.gt.empty_hint')}</div>
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                      {v.gtEdit ? <button type="button" className="btn primary" data-testid="gantt-empty-add" onClick={() => v.gtEdit.commitCreate(0)}>{tr('ws.gt.empty_add')}</button> : null}
                      {typeof app.setState === 'function' ? <button type="button" className="btn" data-testid="gantt-empty-open" onClick={() => app.setState({ tab: 'projects' })}>{tr('ws.gt.empty_open')}</button> : null}
                    </div>
                    </div>
                  </div>
                ) : null}

                {win && win.padTop ? <div style={{ height: win.padTop }} /> : null}
                {drawn.map((r, k) => r.isGroup ? (
                  // taste-ignore U02 treegrid row stays a div with role=row
                  <div key={r.key} {...rowA11y(r, k)} data-saved-group={v.gtSavedLayout && r.band ? true:undefined} data-rowkey={r.key} onClick={r.onClick} data-testid="gantt-group-row" data-gkey={r.gKey} data-wbs-lvl={r.wbsLvl || 1} data-feature="P6C-07" style={{ display: 'flex', width: v.gtTotalW, height: r.h, cursor: 'pointer' }}>
                    <div role="gridcell" dir={td} data-gt-table="1" style={{ marginRight: v.gtLead, position: v.gtStick === false ? 'relative' : 'sticky', left: 0, zIndex: 20, width: v.gtTableW, flex: 'none', display: 'flex', alignItems: 'center', background: r.band ? r.band.bg : 'var(--card-2)', paddingInlineStart: v.gtSavedLayout ? 0 : (r.lvl || 0) * 12, boxSizing: 'border-box', borderRight: '2px solid var(--line-2)', ...(v.gtSavedLayout ? savedRowRule : {borderBottom: '1px solid var(--line-2)'}) }}>
                    <TSplit v={v} n={2} index={(win?.from || 0) + k + 1} expanded={r.gOpen}>
                      {v.gtLayOn ? <LaySpans v={v} cells={r.layCells} level={r.lvl} fs={11} ink={r.band && r.band.ink} /> : <>
                      <span style={{ width: v.gtGrpNameW, flex: 'none', display: 'flex', alignItems: 'center', gap: 5, padding: '0 6px 0 10px', minWidth: 0 }}>
                        {v.gtP6Classic ? <span className="p6c-tree" data-feature="P6C-08">{r.gOpen ? '−' : '+'}</span> : null}
                        <span title={typeof r.gName === 'string' ? r.gName : undefined} style={{ fontSize: 11.5, fontWeight: 700, color: r.band ? r.band.ink : v.gtPhaseText || 'var(--text)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{r.gName}</span>
                        <span style={{ fontFamily: mono, fontSize: 8.5, color: r.band ? r.band.ink : 'var(--muted)', opacity: r.band ? 0.8 : 1, whiteSpace: 'nowrap' }}>{r.gCount}</span>
                        {phc && phc.count(r.gKey) ? <button type="button" data-testid="gantt-phase-comments" title={tr('ws.gt.phase_com', { n: phc.count(r.gKey) })} aria-label={tr('ws.gt.phase_com', { n: phc.count(r.gKey) })} onClick={e => { e.stopPropagation(); app.wsOpen('F74', { tab: 'team', kind: 'phase', phase: phc.code(r.gKey) }); }}
                          style={{ flex: 'none', border: '1px solid var(--line-2)', borderRadius: 8, background: 'var(--panel)', color: 'var(--muted)', fontFamily: mono, fontSize: 8.5, padding: '0 5px', cursor: 'pointer' }}>{phc.count(r.gKey)}</button> : null}
                      </span>
                      <span style={{ width: v.gtCodeW || 48, flex: 'none' }} />
                      <span style={{ width: v.gtDurW || 52, flex: 'none', padding: '0 6px', textAlign: 'end', fontFamily: mono, fontSize: 10, fontWeight: 600, color: r.band ? r.band.ink : 'var(--text)' }}>{r.dur}</span>
                      <span style={{ width: v.gtSdW || 82, flex: 'none', padding: '0 6px', textAlign: 'end', fontFamily: mono, fontSize: 9.5, color: r.band ? r.band.ink : 'var(--text-2)' }}>{r.sd}</span>
                      <span style={{ width: v.gtFdW || 82, flex: 'none', padding: '0 6px', textAlign: 'end', fontFamily: mono, fontSize: 9.5, color: r.band ? r.band.ink : 'var(--text-2)' }}>{r.fd}</span>
                      <span style={{ width: v.gtTfW || 40, flex: 'none' }} />
                      {(v.gtSpCols || []).map(c => <span key={c.key} style={{ width: c.w, flex: 'none' }} />)}{(v.gtP6Cols || []).map(c => <span key={c.key} style={{ width: c.w, flex: 'none' }} />)}
                      {chgW ? <span style={{ width: chgW, flex: 'none', padding: '0 6px', textAlign: 'end', fontFamily: mono, fontSize: 9.5, color: cellInk(aaInk(r.changeColor || 'var(--dim)')) }}>{r.change || '—'}</span> : null}
                      </>}
                    </TSplit>
                    </div>
                    <div role="gridcell" data-gt-chart="1" style={{ width: v.gtChartW, flex: 'none', position: 'relative', borderBottom: v.gtSavedLayout ? savedChartRule : '1px solid var(--line-2)', background: v.gtSavedLayout ? 'transparent' : v.gtP6Classic ? 'var(--p6c-tint-' + Math.min(4, Math.max(1, r.wbsLvl || 1)) + ')' : r.band ? r.band.bg + '2E' : r.tint ? 'color-mix(in srgb, var(--ink) 7%, transparent)' : undefined }}>
                      {r.compareStyle && <div data-testid="saved-comparison-bar" style={sx(r.compareStyle)}/>}{r.priorStyle && <div data-testid="saved-original-group" style={sx(r.priorStyle)}/>}
                      <div className={v.gtP6Classic ? 'p6c-wbs-bar' : undefined} data-feature={v.gtP6Classic ? 'P6C-15' : undefined} style={sx(r.gBarStyle)} />
                      {r.savedSummary && <>{r.savedSummary.blocks.map(b=><span key={b.left} style={{position:'absolute',left:b.left,width:b.right-b.left,top:6,height:9,boxSizing:"border-box",background:r.band.bar,borderLeft:b.right-b.left<=4?'1px solid #c0c0c0':undefined,borderTop:"1px solid #c0c0c0",borderBottom:"1px solid #111",borderRight:'1px solid #111',zIndex:3}}/>)}{r.savedSummary.markers.map(x=><SavedStartMarker key={'mark'+x} x={x} native={!v.gtTokenLayout}/>)}<span data-testid="saved-group-label" style={{position:'absolute',left:r.savedSummary.x,top:2,...(v.gtTokenLayout?{}:{marginInlineStart:2,top:4,fontKerning:'none',letterSpacing:savedPhaseSpacing(r.savedSummary.label)}),color:'#000',font:'bold 12px Arial,sans-serif',whiteSpace:'nowrap'}}>{r.savedSummary.label}</span></>}
                      {r.gSegs ? r.gSegs.map(sg => <div key={sg.key} style={sx(sg.style)} />) : null}
                      {fills && fills.get(r.key) ? <FillVeil f={fills.get(r.key)} group /> : null}
                    </div>
                  </div>
                ) : r.asgNew ? (
                  // taste-ignore U02 treegrid row stays a div with role=row
                  <div key={r.key} {...rowA11y(r, k)} data-saved-group={v.gtSavedLayout && r.band ? true:undefined} data-rowkey={r.key} onClick={r.onClick} onContextMenu={r.onMenu} data-testid="gantt-asg-row" data-kind={r.kind} data-parent={r.parentId} data-res={r.id} style={{ display: 'flex', width: v.gtTotalW, height: r.h, cursor: 'pointer' }}>
                    <div role="gridcell" dir={td} data-gt-table="1" style={{ marginRight: v.gtLead, position: v.gtStick === false ? 'relative' : 'sticky', left: 0, zIndex: 20, width: v.gtTableW, flex: 'none', display: 'flex', alignItems: 'center', background: asgTint(r.tint), borderRight: '2px solid var(--line-2)', borderBottom: '1px solid var(--line-2)', boxSizing: 'border-box', overflow: 'hidden' }}>
                    <TSplit v={v} n={3}>
                      {v.gtLayOn ? <LaySpans v={v} cells={(v.gtHeadCols || []).map(c => (c.k === 'name' ? r.name : ''))} fs={r.fs} /> : <>
                      <span style={{ width: v.gtIdW || 40, flex: 'none' }} />
                      <span data-ckey="name" title={r.tip} style={{ width: v.gtNameW, flex: 'none', padding: '0 6px', paddingInlineStart: 6 + (r.lvl || 0) * 12, boxSizing: 'border-box', fontSize: r.fs, color: 'var(--text)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{r.name}</span>
                      <span style={{ width: v.gtCodeW || 48, flex: 'none' }} />
                      <span style={{ width: v.gtDurW || 52, flex: 'none', padding: '0 6px', textAlign: 'end', fontFamily: mono, fontSize: r.fs, color: 'var(--muted)', boxSizing: 'border-box' }}>{r.dur}</span>
                      <span data-testid="gt-asg-sd" style={{ width: v.gtSdW || 82, flex: 'none', padding: '0 6px', textAlign: 'end', fontFamily: mono, fontSize: r.fs, color: 'var(--text-2)', boxSizing: 'border-box' }}>{r.sd}</span>
                      <span data-testid="gt-asg-fd" style={{ width: v.gtFdW || 82, flex: 'none', padding: '0 6px', textAlign: 'end', fontFamily: mono, fontSize: r.fs, color: 'var(--text-2)', boxSizing: 'border-box' }}>{r.fd}</span>
                      <span style={{ width: v.gtTfW || 40, flex: 'none' }} />
                      {(v.gtSpCols || []).map((c, i) => { const cell = (r.spCells || [])[i]; return (
                        <span key={c.key} data-testid={'gt-asg-' + c.k} style={{ width: c.w, flex: 'none', padding: '0 6px', textAlign: c.num ? 'end' : 'start', fontFamily: mono, fontSize: r.fs, color: 'var(--text-2)', boxSizing: 'border-box', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{cell ? cell.text : ''}</span>
                      ); })}
                      {(v.gtP6Cols || []).map(c => <span key={c.key} style={{ width: c.w, flex: 'none' }} />)}
                      {chgW ? <span style={{ width: chgW, flex: 'none' }} /> : null}
                      </>}
                    </TSplit>
                    </div>
                    <div role="gridcell" style={{ width: v.gtChartW, flex: 'none', position: 'relative', borderBottom: '1px solid var(--line-2)', background: asgTint(r.tint) }}>
                      <div title={r.tip} data-saved-bar={v.gtSavedLayout||undefined} data-saved-critical={r.savedCritical||undefined} style={sx(r.barStyle)} />
                    </div>
                  </div>
                ) : r.isAsg ? (
                  <div key={r.key} {...rowA11y(r, k)} data-saved-group={v.gtSavedLayout && r.band ? true:undefined} data-rowkey={r.key} data-testid={r.isMat ? 'gantt-mat-row' : 'gantt-asg-row'} data-parent={r.parentId} data-res={r.id} style={{ display: 'flex', width: v.gtTotalW, height: r.h }}>
                    <div role="gridcell" dir={td} data-gt-table="1" style={{ marginRight: v.gtLead, position: v.gtStick === false ? 'relative' : 'sticky', left: 0, zIndex: 20, width: v.gtTableW, flex: 'none', display: 'flex', alignItems: 'center', background: 'var(--card)', borderRight: '2px solid var(--line-2)', borderBottom: '1px solid var(--line-2)', boxSizing: 'border-box', overflow: 'hidden' }}>
                      <span style={{ width: v.gtIdW || 40, flex: 'none' }} />
                      <span title={r.tip} style={{ ...(r.isMat ? { width: v.gtNameW, flex: 'none', boxSizing: 'border-box' } : { flex: 1, minWidth: 0 }), display: 'flex', alignItems: 'center', gap: 6, paddingInlineStart: 6 + (r.lvl || 1) * 12, fontSize: 10.5, color: 'var(--muted)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        <span style={{ width: 8, height: 8, borderRadius: 2, background: r.color, flex: 'none' }} />{r.label}
                      </span>
                      {r.isMat ? <>
                        <span style={{ width: v.gtCodeW || 48, flex: 'none' }} />
                        <span data-testid="gt-mat-qty" style={{ width: v.gtDurW || 52, flex: 'none', padding: '0 6px', textAlign: 'end', fontFamily: mono, fontSize: 10.5, color: 'var(--muted)', boxSizing: 'border-box' }}>{r.dur}</span>
                        <span data-testid="gt-mat-total" style={{ width: v.gtSdW || 82, flex: 'none', padding: '0 6px', textAlign: 'end', fontFamily: mono, fontSize: 10.5, color: 'var(--text-2)', boxSizing: 'border-box' }}>{r.sd}</span>
                      </> : null}
                    </div>
                    <div role="gridcell" style={{ width: v.gtChartW, flex: 'none', position: 'relative', borderBottom: '1px solid var(--line-2)', background: 'color-mix(in srgb, var(--warn-soft) 50%, transparent)' }}>
                      <div title={r.tip} data-saved-bar={v.gtSavedLayout||undefined} data-saved-critical={r.savedCritical||undefined} style={sx(r.barStyle)} />
                      <div style={sx(r.lblStyle)}>{r.lbl}</div>
                    </div>
                  </div>
                ) : (
                  // taste-ignore U02 treegrid row stays a div with role=row
                  <div key={r.key} {...rowA11y(r, k)} data-saved-group={v.gtSavedLayout && r.band ? true:undefined} data-rowkey={r.key} data-ws-found={qFindSet && r.aid && qFindSet.has(r.aid) ? '1' : undefined} data-ws-find-cur={qFindCur && r.aid === qFindCur ? '1' : undefined} onClick={r.onClick} style={{ display: 'flex', width: v.gtTotalW, height: r.h, cursor: 'pointer' }}>
                    <div role="gridcell" className={'hv-rowcell' + (revealFlash && r.aid === revealFlash.id ? ' gt-flash' : '')} dir={td} data-gt-table="1" data-testid={r.aid ? 'gt-row-' + r.aid : undefined} data-aid={r.aid || undefined} style={{ marginRight: v.gtLead, position: v.gtStick === false ? 'relative' : 'sticky', left: 0, zIndex: 20, width: v.gtTableW, flex: 'none', display: 'flex', alignItems: 'center', background: v.gtP6Mode ? (r.aid ? 'var(--schedule-row)' : 'var(--gt-weekend)') : r.tblBg, borderRight: '2px solid var(--line-2)', ...(v.gtSavedLayout ? savedRowRule : {borderBottom: '1px solid var(--card)'}) }}>
                    <TSplit v={v} n={3} index={(win?.from || 0) + k + 1}>
                      {v.gtLayOn ? <LaySpans v={v} cells={r.layCells} level={r.lvl} fs={r.fs} /> : <>
                      <span data-ckey="id" style={{ width: v.gtIdW || 40, flex: 'none', textAlign: 'center', fontFamily: mono, fontSize: r.fs, fontWeight: 600, color: cellInk(aaInk(r.idColor)) }}>{r.id}</span>
                      <span data-ckey="name" title={typeof r.name === 'string' ? r.name : undefined} style={{ width: v.gtNameW, flex: 'none', padding: '0 6px', paddingInlineStart: 6 + (r.lvl || 0) * 12, boxSizing: 'border-box', fontSize: r.fs, color: cellInk(aaInk(r.nameColor || 'var(--text-2)')), whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        {r.hasAsg ? <button type="button" className="gt-asg" data-testid={'gt-asg-' + r.aid} aria-expanded={r.asgOpen} title={tr('ws.f07.asg_toggle') + (r.id ? ': ' + r.id : '')} aria-label={tr('ws.f07.asg_toggle') + (r.id ? ': ' + r.id : '')} onClick={e => { e.stopPropagation(); r.onAsgToggle(); }}
                          >{r.asgPlus ? (r.asgOpen ? '−' : '+') : r.asgOpen ? '▾' : '▸'}</button> : null}{r.actMark ? <ActMark m={r.actMark} aid={r.aid} /> : null}{r.name}</span>
                      <span title={r.codeTitle || ''} style={{ width: v.gtCodeW || 48, flex: 'none', padding: '0 4px', textAlign: 'center', boxSizing: 'border-box' }}>
                        {r.code ? (
                          <span style={{ display: 'inline-block', fontFamily: mono, fontSize: Math.max(8, (r.fs || 11) - 1.5), fontWeight: 700, letterSpacing: '.04em', padding: '1px 5px', borderRadius: 4, background: 'var(--card-2)', color: 'var(--muted)' }}>{r.code}</span>
                        ) : <span style={{ color: 'var(--dim)' }}>—</span>}
                      </span>
                      <span data-testid="gt-cell-dur" className={chg && chg.cells[r.aid] && chg.cells[r.aid].dur ? 'gt-flash' : undefined} style={{ width: v.gtDurW || 52, flex: 'none', padding: '0 6px', textAlign: 'end', fontFamily: mono, fontSize: r.fs, color: 'var(--muted)', boxSizing: 'border-box' }}>{r.dur}</span>
                      <span data-testid="gt-cell-sd" className={chg && chg.cells[r.aid] && chg.cells[r.aid].sd ? 'gt-flash' : undefined} style={{ width: v.gtSdW || 82, flex: 'none', padding: '0 6px', textAlign: 'end', fontFamily: mono, fontSize: r.fs, color: 'var(--text-2)', boxSizing: 'border-box' }}>{r.sd}</span>
                      <span data-testid="gt-cell-fd" className={chg && chg.cells[r.aid] && chg.cells[r.aid].fd ? 'gt-flash' : undefined} style={{ width: v.gtFdW || 82, flex: 'none', padding: '0 6px', textAlign: 'end', fontFamily: mono, fontSize: r.fs, color: 'var(--text-2)', boxSizing: 'border-box' }}>{r.fd}</span>
                      <span data-testid="gt-cell-tf" className={chg && chg.cells[r.aid] && chg.cells[r.aid].tf ? 'gt-flash' : undefined} style={{ width: v.gtTfW || 40, flex: 'none', padding: '0 6px', textAlign: 'end', fontFamily: mono, fontSize: r.fs, color: cellInk(aaInk(r.tfColor)), boxSizing: 'border-box' }}>{r.tf}</span>
                      {(v.gtSpCols || []).map((c, i) => { const cell = (r.spCells || [])[i]; return (
                        <span key={c.key} data-testid={'gt-cell-' + c.k} title={cell ? cell.text : ''} style={{ width: c.w, flex: 'none', padding: '0 6px', textAlign: c.num ? 'end' : 'start', fontFamily: mono, fontSize: r.fs, color: cellInk(aaInk(cell ? cell.color : 'var(--dim)')), boxSizing: 'border-box', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{cell ? cell.text : ''}</span>
                      ); })}
                      {(v.gtP6Cols || []).map((c, i) => { const cell = (r.p6Cells || [])[i]; return (
                        <span key={c.key} data-testid={'gt-cell-' + c.key} data-differs={cell && cell.differs ? '1' : undefined} title={cell ? cell.title || cell.text : ''} style={{ width: c.w, flex: 'none', padding: '0 6px', textAlign: 'end', fontFamily: mono, fontSize: r.fs, color: cellInk(aaInk(cell && cell.color ? cell.color : 'var(--text-2)')), fontWeight: cell && cell.differs ? 700 : 400, background: cell && cell.differs ? 'var(--warn-soft)' : undefined, boxSizing: 'border-box', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{cell ? cell.text : ''}</span>
                      ); })}
                      {chgW ? <span style={{ width: chgW, flex: 'none', padding: '0 6px', textAlign: 'end', fontFamily: mono, fontSize: r.fs, fontWeight: r.change && r.change !== '—' ? 700 : 400, color: cellInk(aaInk(r.changeColor || 'var(--muted)')), boxSizing: 'border-box' }}>{r.change || '—'}</span> : null}
                      </>}
                    </TSplit>
                    </div>
                    <div role="gridcell" data-gt-chart="1" aria-label={r.tip} data-aid={r.aid || undefined} data-wbs={r.wbs || undefined} style={{ width: v.gtChartW, flex: 'none', position: 'relative', borderBottom: v.gtSavedLayout ? savedChartRule : '1px solid var(--line-2)', background: v.gtP6Mode && r.aid ? 'var(--schedule-tint, transparent)' : r.chartBg }}>
                      {chg && chg.ghosts[r.aid] ? <div className="gt-ghostbar" data-testid={'gt-ghost-' + r.aid} style={{ position: 'absolute', left: chg.ghosts[r.aid].S * v.gtPpd, top: r.barTop, width: Math.max(2, (chg.ghosts[r.aid].F - chg.ghosts[r.aid].S) * v.gtPpd), height: r.barH, boxSizing: 'border-box' }} /> : null}
                      <div style={sx(r.alapStyle)} />
                      <div style={sx(r.floatStyle)} />
                      <div style={sx(r.flexStyle)} />
                      {r.compareStyle && <div data-testid="saved-comparison-bar" style={sx(r.compareStyle)}/>}{r.priorStyle && <div data-testid="saved-original-activity" style={sx(r.priorStyle)}/>}
                      {r.savedStart != null && <SavedStartMarker x={r.savedStart} native={!v.gtTokenLayout}/>}
                      <div data-feature={v.gtP6Classic ? 'P6C-14' : undefined} style={sx(r.ghostStyle)} />
                      {r.cxStyle && r.cxStyle !== 'display:none;' ? <div data-testid={'gt-cancelled-' + r.aid} title={tr('ws.switch.st_cancelled')} style={sx(r.cxStyle)} /> : null}
                      {v.gtEdit ? <div className="gt-bar" data-bar={r.aid} data-testid={r.aid ? 'gt-bar-' + r.aid : undefined} data-feature={v.gtP6Classic ? 'P6C-13' : undefined} aria-label={r.tip} data-saved-bar={v.gtSavedLayout||undefined} data-saved-critical={r.savedCritical||undefined} style={sx(r.barStyle)}>{r.canHandle ? <span className="gt-lh" data-link-handle={r.aid} /> : null}</div> : <div title={r.tip} data-feature={v.gtP6Classic ? 'P6C-13' : undefined} data-saved-bar={v.gtSavedLayout||undefined} data-saved-critical={r.savedCritical||undefined} style={sx(r.barStyle)} />}
                      {fills && fills.get(r.key) ? <FillVeil f={fills.get(r.key)} tip={r.tip} /> : null}
                      {v.gtEdit ? <div className="gt-bar" data-bar={r.aid} data-testid={r.aid ? 'gt-ms-' + r.aid : undefined} data-feature={v.gtP6Classic ? 'P6C-16' : undefined} aria-label={r.tip} data-saved-bar={v.gtSavedLayout||undefined} data-saved-critical={r.savedCritical||undefined} style={sx(r.msStyle)} /> : <div title={r.tip} data-feature={v.gtP6Classic ? 'P6C-16' : undefined} data-saved-bar={v.gtSavedLayout||undefined} data-saved-critical={r.savedCritical||undefined} style={sx(r.msStyle)} />}
                      {r.pctFillStyle ? <div style={sx(r.pctFillStyle)} data-pct={r.pct} /> : null}
                      {r.gaps ? r.gaps.map(g => <div key={g.key} data-gap={r.aid} style={sx(g.style)} />) : null}
                      {r.irr ? r.irr.map(it => <React.Fragment key={it.key}><div className={it.focus ? 'gt-stage' : undefined} data-intr={it.kind} data-intr-for={r.aid} data-testid={'gt-intr-' + it.kind + '-' + r.aid + (it.kind === 'stage' || it.kind === 'lag' ? '-' + it.key.slice(2) : '')} title={it.card ? undefined : it.title} role={it.focus ? 'img' : undefined} aria-label={it.focus || it.kind === 'lag' || it.kind === 'bad' ? it.title : undefined} aria-hidden={it.focus || it.kind === 'lag' || it.kind === 'bad' ? undefined : 'true'} style={sx(it.style)}
                        {...(it.card ? { onMouseEnter: () => setHiStage({ aid: r.aid, k: it.key.slice(2) }), onFocus: () => setHiStage({ aid: r.aid, k: it.key.slice(2) }), onMouseLeave: () => setHiStage(null), onBlur: () => setHiStage(null) } : {})}>{it.text}</div>
                        {it.card && hiStage && hiStage.aid === r.aid && hiStage.k === it.key.slice(2) ? <div data-testid="gt-intr-card" aria-hidden="true" style={sx(it.cardStyle)}><div style={{ fontWeight: 700 }}>{it.card[0]}</div><div style={{ fontFamily: mono, fontSize: 9.5 }}>{it.card[1]}</div>{it.card[2] ? <div style={{ fontFamily: mono, fontSize: 9.5 }}>{it.card[2]}</div> : null}</div> : null}</React.Fragment>) : null}
                      {r.sigMark ? <span data-testid={'gt-sig-' + r.aid} title={r.sigMark.code} style={{ position: 'absolute', left: r.sigMark.x, top: r.sigMark.top, fontSize: 12, lineHeight: '12px', color: r.sigMark.color, textShadow: '0 0 2px var(--surface), 0 0 2px var(--surface)', zIndex: 5, pointerEvents: 'none' }}>{r.sigMark.glyph}</span> : null}
                      {r.marks ? r.marks.map(m => <div key={m.key} title={m.title} style={sx(m.style)}>{m.glyph}</div>) : null}
                      <div style={v.gtSavedLayout && !v.gtTokenLayout && r.lbl ? {...sx(r.lblStyle),top:4,marginInlineStart:r.barStyle==='display:none;'?0:3,fontKerning:'none',letterSpacing:savedCellSpacing(r.lbl,false)} : sx(r.lblStyle)}>{r.lbl}</div>
                    </div>
                  </div>
                ))}
                {win && win.padBottom ? <div data-testid="gantt-row-pad" style={{ height: win.padBottom }} /> : null}
                {v.gtActMode && gs.remainGrid && !virt ? <RemainingGrid v={v} app={app} rows={drawn} /> : null}
              </>
            ) : null}

            {v.gtActMode && v.gtIntr && v.gtIntr.table ? (
              <section data-testid="gt-intr-table" aria-label={v.gtIntr.table.title} style={{ position: 'sticky', insetInlineStart: 0, width: 'min(560px, 100%)', boxSizing: 'border-box', margin: '8px 10px', padding: '8px 10px', background: 'var(--panel)', border: '1px solid var(--line)', borderRadius: 6, fontSize: 11, color: 'var(--text-2)' }}>
                <div style={{ fontWeight: 700 }}>{v.gtIntr.table.title}</div>
                {v.gtIntr.table.bad ? null : <div style={{ color: 'var(--muted)', marginBottom: 4 }}>{v.gtIntr.table.note}</div>}
                {v.gtIntr.table.bad ? <div data-testid="gt-intr-table-bad" role="alert" style={{ display: 'flex', gap: 6, alignItems: 'flex-start', margin: '6px 0', padding: '8px 10px', border: '1px solid var(--bad)', borderRadius: 6, background: 'var(--warn-soft)', color: 'var(--bad-ink)', fontWeight: 600 }}><span aria-hidden="true"><G n="alert" s={14} /></span><span>{v.gtIntr.table.bad}</span></div> : (
                  <table style={{ borderCollapse: 'collapse', width: '100%', fontFamily: mono, fontSize: 10.5 }}>
                    <thead><tr>{v.gtIntr.table.head.map((h, i) => <th key={i} scope="col" style={{ textAlign: i < 4 && i > 0 ? 'end' : 'start', padding: '2px 6px', color: 'var(--muted)', fontWeight: 600, borderBottom: '1px solid var(--line)' }}>{h}</th>)}</tr></thead>
                    <tbody>
                      {v.gtIntr.table.rows.map(r => <tr key={r.key} data-testid={'gt-intr-row-' + r.key} aria-current={hiStage && hiStage.aid === v.gtIntr.table.id && hiStage.k === String(r.key) ? 'true' : undefined} style={hiStage && hiStage.aid === v.gtIntr.table.id && hiStage.k === String(r.key) ? { background: 'var(--ok-soft)' } : undefined}>{r.cells.map((c, i) => <td key={i} style={{ textAlign: i < 4 && i > 0 ? 'end' : 'start', padding: '2px 6px' }}>{c}</td>)}</tr>)}
                      {v.gtIntr.table.sum ? <tr data-testid="gt-intr-total" style={{ fontWeight: 700, borderTop: '1px solid var(--line)' }}><td style={{ padding: '2px 6px' }}>{v.gtIntr.table.total}</td>{v.gtIntr.table.sum.map((c, i) => <td key={i} style={{ textAlign: 'end', padding: '2px 6px' }}>{c}</td>)}<td /><td /></tr> : null}
                    </tbody>
                  </table>
                )}
              </section>
            ) : null}

            {ctx && v.gtActMode && (ctx.an.timecost || {}).ganttCurve ? <GanttSCurve ctx={ctx} v={v} /> : null}


            <ResTree v={v}>{v.gtResMode ? v.gtResRows.map((rr, idx) => (rr.kind ? <MatGridRow saved={v.gtObjectCells ? <TSplit v={v} n={0} index={idx+1} expanded={rr.expandable ? <Expander saved native={!v.gtTokenLayout} rr={rr} /> : null}><LaySpans v={v} level={Math.max(0,(rr.level || 1)-1)} ink={rr.kind==="root"?"#0000ff":undefined} cells={v.gtObjectCells(rr)} /></TSplit> : null} key={rr.key} v={v} rr={rr} td={td} /> : rr.isChild ? <ResChildRow saved={v.gtObjectCells ? <TSplit v={v} n={0} index={idx+1} expanded={rr.expandable ? <Expander saved native={!v.gtTokenLayout} rr={rr} /> : null}><LaySpans v={v} level={Math.max(0,(rr.level || 1)-1)} cells={v.gtObjectCells(rr)} /></TSplit> : null} key={rr.key} v={v} rr={rr} td={td} /> : rr.isDept ? (
              <div key={rr.key} data-testid="gantt-dept-row" style={{ display: 'flex', width: v.gtTotalW, height: rr.h }}>
                <div dir={td} data-gt-table="1" style={{ marginRight: v.gtLead, position: v.gtStick === false ? 'relative' : 'sticky', left: 0, zIndex: 20, width: v.gtTableW, flex: 'none', display: 'flex', alignItems: 'center', background: 'var(--card)', borderRight: '2px solid var(--line-2)', borderBottom: '1px solid var(--line-2)' }}>
                  <span style={{ width: v.gtResNameW + v.gtCapW + v.gtPeakW + v.gtOverW, flex: 'none', padding: '0 6px 0 10px', boxSizing: 'border-box', fontSize: 11.5, fontWeight: 700, color: 'var(--text)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>▾ {rr.name} <span style={{ fontFamily: mono, fontSize: 8.5, color: 'var(--muted)', fontWeight: 400 }}>{rr.nAsg}</span></span>
                  <span style={{ width: v.gtQtyW, flex: 'none', padding: '0 6px', textAlign: 'end', fontFamily: mono, fontSize: 10, fontWeight: 600, boxSizing: 'border-box' }}>{rr.qty}</span>
                  <span style={{ width: v.gtRdurW, flex: 'none', padding: '0 6px', textAlign: 'end', fontFamily: mono, fontSize: 10, fontWeight: 600, boxSizing: 'border-box' }}>{rr.rdur}</span>
                  <span style={{ width: v.gtCostW, flex: 'none', padding: '0 6px', textAlign: 'end', fontFamily: mono, fontSize: 10, fontWeight: 600, boxSizing: 'border-box' }}>{rr.cost}</span>
                  <span style={{ width: v.gtUtilW, flex: 'none' }} />
                </div>
                <div style={{ width: v.gtChartW, flex: 'none', position: 'relative', borderBottom: '1px solid var(--line)', background: 'var(--card-2)' }}><div style={sx(rr.barStyle)} /></div>
              </div>
            ) : (
              <RxRow key={rr.key} rr={rr} v={v}><div data-testid="gantt-res-row" style={{ display: 'flex', width: v.gtTotalW, height: rr.h }}>
                <div dir={td} data-gt-table="1" role={rr.expandable ? 'gridcell' : undefined} style={{ position: v.gtStick === false ? 'relative' : 'sticky', left: 0, zIndex: 20, width: v.gtTableW, flex: 'none', display: 'flex', alignItems: 'center', background: v.gtObjectCells ? rr.savedRoot ? "#f8edc9" : "#fff" : rr.rowBg || 'var(--surface)', borderRight: '2px solid var(--line-2)', ...(v.gtObjectCells ? savedRowRule : {borderBottom:'1px solid var(--line-2)'}) }}>
                  {v.gtObjectCells ? <TSplit v={v} n={0} index={idx+1} expanded={rr.expandable ? <Expander saved native={!v.gtTokenLayout} rr={rr} /> : null}><LaySpans v={v} level={Math.max(0,(rr.level || 1)-1)} ink={rr.savedRoot?"#0000ff":undefined} cells={v.gtObjectCells(rr)} /></TSplit> : <>
                  <span style={{ width: v.gtResNameW, flex: 'none', display: 'flex', alignItems: 'center', gap: 7, padding: '0 6px 0 10px', boxSizing: 'border-box', minWidth: 0 }}>
                    <Expander rr={rr} />
                    <span style={{ width: 10, height: 10, borderRadius: 2, background: rr.color, flex: 'none' }} />
                    <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      <span style={{ display: 'block', fontSize: 11.5, fontWeight: 600, color: 'var(--text-2)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{rr.name}</span>
                      <span style={{ display: 'block', fontFamily: mono, fontSize: 8.5, color: 'var(--muted)' }}>{rr.nAsg}</span>
                    </span>
                  </span>
                  <span style={{ width: v.gtCapW || 46, flex: 'none', padding: '0 6px', textAlign: 'end', fontFamily: mono, fontSize: 10.5, color: 'var(--text-2)', boxSizing: 'border-box' }}>{rr.cap}</span>
                  <span style={{ width: v.gtPeakW || 46, flex: 'none', padding: '0 6px', textAlign: 'end', fontFamily: mono, fontSize: 10.5, fontWeight: 600, color: rr.peakColor, boxSizing: 'border-box' }}>{rr.peak}</span>
                  <span style={{ width: v.gtOverW || 52, flex: 'none', padding: '0 6px', textAlign: 'end', fontFamily: mono, fontSize: 10.5, color: rr.overColor, boxSizing: 'border-box' }}>{rr.over}</span>
                  <span style={{ width: v.gtQtyW, flex: 'none', padding: '0 6px', textAlign: 'end', fontFamily: mono, fontSize: 10, color: 'var(--muted)', boxSizing: 'border-box' }}>{rr.qty}</span>
                  <span style={{ width: v.gtRdurW, flex: 'none', padding: '0 6px', textAlign: 'end', fontFamily: mono, fontSize: 10, color: 'var(--muted)', boxSizing: 'border-box' }}>{rr.rdur}</span>
                  <span style={{ width: v.gtCostW, flex: 'none', padding: '0 6px', textAlign: 'end', fontFamily: mono, fontSize: 10, color: 'var(--muted)', boxSizing: 'border-box' }}>{rr.cost}</span>
                  <span style={{ width: v.gtUtilW || 166, flex: 'none', display: 'flex', alignItems: 'center', gap: 7, padding: '0 12px 0 10px', boxSizing: 'border-box' }}>
                    <span style={{ flex: 1, height: 5, borderRadius: 3, background: 'var(--track)', overflow: 'hidden' }}><span style={{ display: 'block', height: '100%', width: rr.utilPct + '%', borderRadius: 3, background: rr.utilColor }} /></span>
                    <span style={{ fontFamily: mono, fontSize: 9.5, color: 'var(--muted)', width: 32, textAlign: 'end' }}>{rr.util}</span>
                  </span>
                  </>}
                </div>
                <div role={rr.expandable ? 'gridcell' : undefined} style={{ width: v.gtChartW, flex: 'none', position: 'relative', borderBottom: v.gtObjectCells ? savedChartRule : '1px solid var(--line)', background: v.gtObjectCells ? 'transparent' : rr.rowBg }}>
                  {v.gtObjectCells && rr.segs ? <SavedObjectBars row={rr} lead={v.gtLead}/> : <>{rr.overBands ? rr.overBands.map(ob => <div key={ob.key} data-testid="gantt-over-band" style={{ position: 'absolute', left: ob.x, top: 0, bottom: 0, width: ob.w, background: 'color-mix(in srgb, var(--bad) 10%, transparent)' }} />) : null}
                  {rr.bars.map(b2 => (
                    <button type="button" key={b2.key} onClick={b2.onClick} title={b2.tip} aria-label={b2.tip} style={{ margin: 0, padding: 0, border: 0, font: 'inherit', ...sx(b2.style) }}>{b2.lbl}</button>
                  ))}
                  <svg width={v.gtChartW} height={rr.histH} style={{ position: 'absolute', left: 0, bottom: 3, display: 'block' }}>
                    {rr.hist.map(hh => (
                      <rect key={hh.key} x={hh.x} y={hh.y} width={hh.w} height={hh.h} fill={hh.f} fillOpacity={hh.o} />
                    ))}
                    {rr.availPath ? <path data-testid="gantt-avail" d={rr.availPath} fill="none" stroke="var(--ink)" strokeWidth="1" strokeDasharray="3 3" opacity="0.55" /> : <line x1="0" y1={rr.capY} x2={v.gtChartW} y2={rr.capY} stroke="var(--ink)" strokeWidth="1" strokeDasharray="3 3" opacity="0.45" />}
                  </svg></>}
                </div>
              </div></RxRow>
            ))) : null}</ResTree>
            {!v.gtSavedLayout && (v.gtActMode || v.gtObjectCells) && v.gtPanels ? <DiagramPanes v={v} app={app} gs={gs} td={td} maxH={scH} /> : null}

            {v.gtShowCursor && v.gtActMode ? (
              <div style={{ position: 'absolute', left: v.gtTableW + (v.gtLead || 0), top: 0, bottom: 0, width: v.gtChartW, zIndex: 28, pointerEvents: 'none' }}>
                <div ref={curLine} data-testid="gantt-cursor" style={{ position: 'absolute', display: 'none', left: 0, top: 46, bottom: 0, width: 0, borderLeft: '1px dashed var(--ink)', opacity: 0.55 }} />
              </div>
            ) : null}

            {v.gtHasDl ? (
              <div style={{ position: 'absolute', left: v.gtTableW + (v.gtLead || 0), top: 0, bottom: 0, width: v.gtChartW, zIndex: 14, pointerEvents: 'none' }}>
                <div style={{ position: 'absolute', left: v.gtDlX, top: 24, bottom: 0, width: 0, borderLeft: '1.5px dashed var(--bad)' }} />
              </div>
            ) : null}

            {v.gtDd ? (
              <div style={{ position: 'absolute', left: v.gtTableW + (v.gtLead || 0), top: 0, bottom: 0, width: v.gtChartW, zIndex: 13, pointerEvents: 'none' }}>
                <div data-testid="gantt-dd-line" data-feature={v.gtP6Classic ? 'P6C-19' : undefined} style={{ position: 'absolute', left: v.gtDd.x, top: 24, bottom: 0, width: 0, borderLeft: (v.gtP6Classic ? '2px ' : '1.5px ') + (v.gtDd.dash ? 'dashed ' : 'solid ') + (v.gtDd.color || '#C2410C'), opacity: v.gtP6Classic ? 1 : 0.8 }} />
              </div>
            ) : null}

            {v.gtCurtains && v.gtCurtains.length ? (
              <div style={{ position: 'absolute', left: v.gtTableW + (v.gtLead || 0), top: 0, bottom: 0, width: v.gtChartW, zIndex: 11, pointerEvents: 'none' }}>
                {v.gtCurtains.map((c) => (
                  <div key={c.id} data-testid="gantt-curtain" data-feature="PXO50" style={{ position: 'absolute', left: c.x, top: 24, bottom: 0, width: c.w, background: 'var(--accent-soft)', borderLeft: '1.5px dashed var(--accent)', borderRight: '1.5px dashed var(--accent)', opacity: 0.45 }}>
                    <span style={{ position: 'absolute', top: 4, left: 4, fontSize: 'var(--fs-xs, 0.75rem)', color: 'var(--accent-2)', fontWeight: 600, whiteSpace: 'nowrap' }}>{c.label}</span>
                  </div>
                ))}
              </div>
            ) : null}

            {v.gtSightLines && v.gtActMode ? (
              <div data-testid="gantt-sight-lines" data-feature="PXO50" style={{ position: 'absolute', left: 0, top: v.gtLinksTop, right: 0, height: Math.max(40, v.gtLinksH), zIndex: 11, pointerEvents: 'none' }}>
                {Array.from({ length: Math.ceil(Math.max(1, rows.length) / 5) }, (_, k) => (
                  <div key={k} style={{ position: 'absolute', left: 0, right: 0, top: (k + 1) * 5 * (v.gtRowH || 28), borderTop: '1px dashed var(--line-2)', opacity: 0.7 }} />
                ))}
              </div>
            ) : null}

            {v.gtLineNumbers && v.gtActMode ? (
              <div data-testid="gantt-line-numbers" data-feature="PXO50" style={{ position: 'absolute', left: 2, top: v.gtLinksTop, width: 26, zIndex: 18, pointerEvents: 'none' }}>
                {rows.slice(0, 80).map((r, idx) => (
                  <div key={r.key || idx} style={{ height: v.gtRowH || 28, lineHeight: (v.gtRowH || 28) + 'px', fontFamily: mono, fontSize: 'var(--fs-xs, 0.75rem)', color: 'var(--muted)', textAlign: 'right', paddingRight: 4 }}>#{idx + 1}</div>
                ))}
              </div>
            ) : null}

            {v.gtTextAttachments && v.gtTextAttachments.length && v.gtActMode ? (
              <div style={{ position: 'absolute', left: v.gtTableW + (v.gtLead || 0), top: v.gtLinksTop, width: v.gtChartW, height: 0, zIndex: 17, pointerEvents: 'none' }}>
                {v.gtTextAttachments.map((ta) => (
                  <div key={ta.id} data-testid="gantt-text-attach" data-feature="PXO50" style={{ position: 'absolute', left: ta.x, top: ta.y, padding: '2px 6px', fontSize: 'var(--fs-xs, 0.75rem)', background: 'var(--panel)', border: '1px solid var(--accent)', color: 'var(--text)', borderRadius: 4, whiteSpace: 'nowrap' }}>{ta.text}</div>
                ))}
              </div>
            ) : null}

            {v.gtSpotlight ? (
              <div style={{ position: 'absolute', left: v.gtTableW + (v.gtLead || 0), top: 0, bottom: 0, width: v.gtChartW, zIndex: 12, pointerEvents: 'none' }}>
                <div data-testid="gantt-spotlight" data-feature="PXO-26" style={{ position: 'absolute', left: v.gtSpotlight.x, top: 24, bottom: 0, width: v.gtSpotlight.w, background: 'var(--warn-soft)', borderLeft: '2px solid var(--accent)', borderRight: '1px dashed var(--warn)', opacity: 0.48 }} />
              </div>
            ) : null}

            {v.gtProgressLine ? (
              <svg data-testid="gantt-progress-line" data-feature="PXO-26" style={{ position: 'absolute', left: v.gtTableW + (v.gtLead || 0), top: v.gtLinksTop, width: v.gtChartW, height: Math.max(40, v.gtLinksH), zIndex: 15, pointerEvents: 'none', overflow: 'visible' }}>
                <polyline points={v.gtProgressLine} fill="none" stroke="var(--bad)" strokeWidth="2" strokeLinejoin="round" />
              </svg>
            ) : null}

            {v.gtNotes && v.gtNotes.length && v.gtActMode ? (
              <div style={{ position: 'absolute', left: v.gtTableW + (v.gtLead || 0), top: v.gtLinksTop, width: v.gtChartW, height: 0, zIndex: 17, pointerEvents: 'none' }}>
                {v.gtNotes.map(n => <div key={n.key} data-testid="gantt-note" style={{ position: 'absolute', left: n.x, top: n.y - 11, padding: '1px 5px', fontSize: 9, background: 'var(--warn-soft)', border: '1px solid var(--warn)', color: 'var(--warn-ink)', whiteSpace: 'nowrap', borderRadius: 3 }}>{n.text}</div>)}
              </div>
            ) : null}

            {v.gtPlay ? (
              <div style={{ position: 'absolute', left: v.gtTableW + (v.gtLead || 0), top: 0, bottom: 0, width: v.gtChartW, zIndex: 16, pointerEvents: 'none' }}>
                <div data-testid="gantt-play-line" style={{ position: 'absolute', left: v.gtPlay.x, top: 0, bottom: 0, width: 0, borderLeft: '2px solid var(--bad)', transition: 'left .25s linear' }}>
                  <span style={{ position: 'absolute', left: 4, top: 26, padding: '1px 5px', fontFamily: mono, fontSize: 8.5, color: 'var(--on-ink)', background: 'var(--bad)', borderRadius: 3, whiteSpace: 'nowrap' }}>{v.gtPlay.label}</span>
                </div>
              </div>
            ) : null}

            {v.gtSavedLayout && <SavedTableEdge />}
            {v.gtActMode ? (
              <svg width={v.gtChartW} height={v.gtLinksH} style={{ position: 'absolute', left: v.gtTableW + (v.gtLead || 0), top: v.gtLinksTop, zIndex: 15, pointerEvents: 'none', overflow: 'visible' }}>
                <defs>
                  {v.gtSavedLayout && <marker id="garrSaved" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto"><path d="M0,0 L8,4 L0,8 z" fill="#111" /></marker>}
                  <marker id="garrG" viewBox="0 0 8 8" refX="6.5" refY="4" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M0,0 L8,4 L0,8 z" fill={v.gtThemeActive ? 'var(--gt-link)' : 'var(--dim)'} /></marker>
                  <marker id="garrR" viewBox="0 0 8 8" refX="6.5" refY="4" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M0,0 L8,4 L0,8 z" fill={v.gtThemeActive ? 'var(--gt-link-crit)' : 'var(--bad)'} /></marker>
                  <marker id="garrT" viewBox="0 0 8 8" refX="6.5" refY="4" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M0,0 L8,4 L0,8 z" fill="#C27A0E" /></marker>
                </defs>
                {v.gtLinks.map(l => (
                  <path key={l.key} d={l.d} shapeRendering={v.gtSavedLayout?"crispEdges":undefined} fill="none" stroke={l.stroke} strokeWidth={l.w || 1.1} strokeDasharray={l.dash ? '3 3' : undefined} opacity={l.op} markerEnd={l.mk} data-soft={l.soft ? '1' : undefined} />
                ))}
              </svg>
            ) : null}
          </div>
        </div>
        {v.gtTwo && v.gtStick !== false ? <div data-saved-scroll={v.gtSavedLayout || undefined} style={{ flex: 'none', display: 'flex', height: v.gtSavedLayout ? 18 : undefined, background: v.gtSavedLayout ? '#eee' : undefined, borderTop: '1px solid var(--line)' }}>
          {v.gtGutter ? <span aria-hidden="true" style={{flex:'none',width:v.gtGutter}} /> : null}
          <div ref={tblBarLRef} data-testid="gantt-table-scroll-l" aria-label={tr('ws.f07.splitter_title')} onScroll={e => v.gtTwo.setXL(e.currentTarget.scrollLeft)} style={{ flex: 'none', width: v.gtTwo.l, overflowX: 'auto', overflowY: 'hidden', borderInlineEnd: '2px solid var(--line-2)', boxSizing: 'border-box' }}><div style={{ width: v.gtTwo.lCols, height: 1 }} /></div>
          <div ref={tblBarRef} data-testid="gantt-table-scroll" aria-label={tr('ws.f07.splitter_title')} onScroll={e => v.gtSetTableX(e.currentTarget.scrollLeft)} style={{ flex: 'none', width: v.gtTwo.r, overflowX: 'auto', overflowY: 'hidden' }}><div style={{ width: v.gtTwo.rCols, height: 1 }} /></div>
          {v.gtSavedLayout ? <SavedChartScroll scrollRef={scRef} label={tr("ws.f07.splitter_title")} /> : null}
        </div> : null}
        {v.gtColsW > v.gtTableW && !v.gtTwo && v.gtStick !== false ? <div ref={tblBarRef} data-testid="gantt-table-scroll" aria-label={tr('ws.f07.splitter_title')} onScroll={e => v.gtSetTableX(e.currentTarget.scrollLeft)} style={{ flex: 'none', width: v.gtTableW, overflowX: 'scroll', overflowY: 'hidden', borderTop: '1px solid var(--line)' }}><div style={{ width: v.gtColsW, height: 1 }} /></div> : null}
        {v.gtSavedLayout && v.gtPanels?.length ? <DiagramPanes v={v} app={app} gs={gs} td={td} maxH={scH} scrollRef={scRef} /> : null}
        </div>
        {splitView !== 'off' ? (
          <div data-testid="gantt-split-secondary" data-split={splitView} style={{ flex: 1, minWidth: 0, minHeight: 0, borderLeft: splitView === 'vertical' ? '2px solid var(--line-2)' : undefined, borderTop: splitView === 'horizontal' ? '2px solid var(--line-2)' : undefined, overflow: 'hidden' }}>
            <ActivityTablePane app={app} title={tr('ws.w3b.view2_title')} />
          </div>
        ) : null}
        </div>
        )}

        <div data-testid="gantt-foot" className="gt-foot">
          <button type="button" className="btn sm ghost" data-testid="gt-split-view-btn" onClick={cycleSplit}>
            {splitView === 'off' ? tr('ws.w3b.split_view') : tr('ws.w3b.split_mode', { mode: splitView })}
          </button>
          {newUi ? (
            <CoreStatusStrip app={app} v={v} criticalActive={critPathOn} onCriticalClick={() => (critPathOn ? v.gtLayoutReset() : v.gtLayoutPick('b:critical'))} testidPrefix="gantt-cs" />
          ) : null}
          <span className="gt-foot-legend">
            {legend.map(l => <span key={l.key}><span style={sx(l.swatch)} />{l.label}</span>)}
          </span>
          {v.gtActMode && v.gtStatus
            ? <span className="gt-foot-status" data-testid="gantt-status" title={v.gtStatus}><span>{v.gtStatus}</span><span ref={curStat} data-testid="gantt-status-cursor" /></span>
            : <span className="gt-foot-status" title={v.gtFootLeft}><span>{v.gtFootLeft}</span></span>}
          <span className="gt-foot-right" title={v.gtFootRight}>{String(v.gtFootRight || '').split(' · ')[0]}</span>
          <span className="gt-foot-info" role="img" tabIndex={0} data-testid="gantt-foot-info" aria-label={footInfo} title={footInfo}><G n="info" s={13} /></span>
          {matTip ? <StatusPill dot={false} title={matTip} testid={v.gtMatInfo.kind === 'locked' ? 'gantt-mat-locked' : 'gantt-mat-empty'}>{v.gtMatInfo.kind === 'locked' ? <G n="lock" s={11} /> : null}{tr(v.gtMatInfo.kind === 'locked' ? 'ws.sched.mat_locked' : 'ws.f07.lg_nomaterials')}</StatusPill> : null}
          {matTip && v.gtMatInfo.open ? <button type="button" className="btn sm" data-testid="gantt-mat-open" onClick={v.gtMatInfo.open}>{tr('ws.gt.mat_open')}</button> : null}
        </div>
      </div>
    </div>
  );
  const panel = v.gtPanelOpen ? <SettingsPanel v={v} /> : null;
  const scaleMenu = v.gtScaleMenu ? <ScaleMenu v={v} /> : null;
  // one stable wrapper: opening the panel or the criticality side panel must not remount the chart (scroll, width observer)
  return (
    <div style={{ display: 'flex', height: '100%', minHeight: 0 }}>
      <PhoneGanttList rows={v.gtRows} />
      <div style={{ flex: 1, minWidth: 0 }}>{body}</div>
      {critOn ? <crit.CritPanel ctx={ctx} src={csrc} /> : null}
      {v.gtWhy ? <aside data-testid="gantt-why" style={{ width: 360, flex: 'none', borderLeft: '1px solid var(--line)', background: 'var(--panel)', display: 'flex', flexDirection: 'column', minHeight: 0 }}><LazyBoundary name="Why?"><WhyPanel compact {...v.gtWhy} /></LazyBoundary></aside> : null}
      {panel}
      {scaleMenu}
      {chartCtx && v.gtActMode ? (
        <div className="gt-ctx-menu" role="menu" data-testid="gantt-chart-ctx-menu" data-feature="P6C-25" style={{ left: chartCtx.left, top: chartCtx.top }}>
          <div className="gt-ctx-sec">{tr('gs.zoom')}</div>
          {(v.gtZoomChips || []).map(z => (
            <button key={z.key} type="button" role="menuitem" className="gt-ctx-item" data-testid={'gt-ctx-scale-' + z.key} onClick={() => { z.onClick(); setChartCtx(null); }}>
              <span className="gt-ctx-chk">{v.gtZoomKey === z.key ? '✓' : ''}</span><span>{z.label}</span>
            </button>
          ))}
          <div className="gt-ctx-sep" />
          {v.gtP6Mode && v.gtSetP6Skin ? (
            <>
              <div className="gt-ctx-sec">{tr('ws.p6c.sec_skin')}</div>
              <button type="button" role="menuitemradio" aria-checked={v.gtP6Classic ? 'true' : 'false'} className="gt-ctx-item" data-testid="gt-ctx-skin-classic" data-feature="P6C-20" onClick={() => v.gtSetP6Skin('classic')}>
                <span className="gt-ctx-chk">{v.gtP6Classic ? '✓' : ''}</span><span>{tr('ws.p6c.classic_full')}</span>
              </button>
              <button type="button" role="menuitemradio" aria-checked={!v.gtP6Classic ? 'true' : 'false'} className="gt-ctx-item" data-testid="gt-ctx-skin-modern" data-feature="P6C-20" onClick={() => v.gtSetP6Skin('modern')}>
                <span className="gt-ctx-chk">{!v.gtP6Classic ? '✓' : ''}</span><span>{tr('ws.p6c.modern')}</span>
              </button>
              <div className="gt-ctx-sep" />
              <div className="gt-ctx-sec">{tr('ws.p6c.sec_theme')}</div>
              {(v.gtThemePresets || []).map(tp => (
                <button key={tp.id} type="button" role="menuitemradio" aria-checked={v.gtGanttTheme === tp.id ? 'true' : 'false'} className="gt-ctx-item" data-testid={'gt-ctx-theme-' + tp.id} data-feature="P6C-26" onClick={() => v.gtSetGanttTheme && v.gtSetGanttTheme(tp.id)}>
                  <span className="gt-ctx-chk">{v.gtGanttTheme === tp.id ? '✓' : ''}</span>
                  <span className="gt-ctx-sw" data-sw={tp.id} />
                  <span>{tp.label}</span>
                </button>
              ))}
              <div className="gt-ctx-sep" />
            </>
          ) : null}
          <div className="gt-ctx-sec">{tr('ws.p6c.sec_details')}</div>
          <button type="button" role="menuitemcheckbox" aria-checked={gs.showCompared ? 'true' : 'false'} className="gt-ctx-item" data-testid="gt-ctx-opt-baseline" onClick={() => app.gtSet('showCompared', !gs.showCompared)}>
            <span className="gt-ctx-chk">{gs.showCompared ? '✓' : ''}</span><span>{tr('ws.p6c.opt_baseline')}</span>
          </button>
          <button type="button" role="menuitemcheckbox" aria-checked={v.gtLinksOn ? 'true' : 'false'} className="gt-ctx-item" data-testid="gt-ctx-opt-links" onClick={v.gtLinksToggle}>
            <span className="gt-ctx-chk">{v.gtLinksOn ? '✓' : ''}</span><span>{tr('ws.p6c.opt_links')}</span>
          </button>
          <button type="button" role="menuitemcheckbox" aria-checked={gs.shadeNonWork ? 'true' : 'false'} className="gt-ctx-item" data-testid="gt-ctx-opt-weekend" onClick={() => app.gtSet('shadeNonWork', !gs.shadeNonWork)}>
            <span className="gt-ctx-chk">{gs.shadeNonWork ? '✓' : ''}</span><span>{tr('ws.p6c.opt_weekend')}</span>
          </button>
          <button type="button" role="menuitemcheckbox" aria-checked={gs.dataDateLine ? 'true' : 'false'} className="gt-ctx-item" data-testid="gt-ctx-opt-dd" onClick={() => app.gtSet('dataDateLine', !gs.dataDateLine)}>
            <span className="gt-ctx-chk">{gs.dataDateLine ? '✓' : ''}</span><span>{tr('ws.p6c.opt_dd')}</span>
          </button>
          <button type="button" role="menuitemcheckbox" aria-checked={gs.progressSpotlight ? 'true' : 'false'} className="gt-ctx-item" data-testid="gt-ctx-opt-spotlight" onClick={() => app.gtSet('progressSpotlight', !gs.progressSpotlight)}>
            <span className="gt-ctx-chk">{gs.progressSpotlight ? '✓' : ''}</span><span>{tr('ws.p6c.opt_spotlight')}</span>
          </button>
          <button type="button" role="menuitemcheckbox" aria-checked={gs.progressLine ? 'true' : 'false'} className="gt-ctx-item" data-testid="gt-ctx-opt-progline" onClick={() => app.gtSet('progressLine', !gs.progressLine)}>
            <span className="gt-ctx-chk">{gs.progressLine ? '✓' : ''}</span><span>{tr('ws.p6c.opt_progline')}</span>
          </button>
          <button type="button" role="menuitemcheckbox" aria-checked={gs.sightLines ? 'true' : 'false'} className="gt-ctx-item" data-testid="gt-ctx-opt-sight" onClick={() => app.gtSet('sightLines', !gs.sightLines)}>
            <span className="gt-ctx-chk">{gs.sightLines ? '✓' : ''}</span><span>{tr('ws.p6c.opt_sight')}</span>
          </button>
          <button type="button" role="menuitemcheckbox" aria-checked={gs.lineNumbers ? 'true' : 'false'} className="gt-ctx-item" data-testid="gt-ctx-opt-linenums" onClick={() => app.gtSet('lineNumbers', !gs.lineNumbers)}>
            <span className="gt-ctx-chk">{gs.lineNumbers ? '✓' : ''}</span><span>{tr('ws.p6c.opt_linenums')}</span>
          </button>
          <div className="gt-ctx-sep" />
          <div className="gt-ctx-sec">{tr('ws.p6c.sec_layouts')}</div>
          {(v.gtLayoutTemplates || []).map(lt => (
            <button key={lt.id} type="button" role="menuitem" className="gt-ctx-item" data-testid={'gt-ctx-layout-' + lt.id} data-feature="P6C-27" onClick={() => { v.gtApplyLayoutTemplate && v.gtApplyLayoutTemplate(lt.id); setChartCtx(null); }}>
              <span className="gt-ctx-chk" /><span>{lt.label}</span>
            </button>
          ))}
          <div className="gt-ctx-sep" />
          <button type="button" role="menuitem" className="gt-ctx-item" data-testid="gt-ctx-bar-options" onClick={() => { setChartCtx(null); if (v.gtPanelOpenFn) v.gtPanelOpenFn(); }}>
            <span className="gt-ctx-chk" /><span>{tr('ws.p6c.opt_bar_details')}</span>
          </button>
        </div>
      ) : null}
      {visPop && v.gtP6Mode && v.gtActMode ? (
        <div className="gt-vis-pop" role="dialog" aria-label={tr('ws.p6c.visual_title')} data-testid="gantt-visual-switcher" data-feature="P6C-27" style={{ left: visPop.left, top: visPop.top }}>
          <div className="gt-ctx-sec">{tr('ws.p6c.sec_skin')}</div>
          <div className="gt-vis-cards">
            <button type="button" className={'gt-vis-card' + (v.gtP6Classic ? ' on' : '')} data-testid="gt-vis-skin-classic" data-feature="P6C-20" aria-pressed={v.gtP6Classic ? 'true' : 'false'} onClick={() => v.gtSetP6Skin('classic')}>
              <span className="gt-vis-mini"><span className="b0" /><span className="b1" /><span className="b2" /></span>
              <span>{tr('ws.p6c.classic_full')}</span>
            </button>
            <button type="button" className={'gt-vis-card' + (!v.gtP6Classic ? ' on' : '')} data-testid="gt-vis-skin-modern" data-feature="P6C-20" aria-pressed={!v.gtP6Classic ? 'true' : 'false'} onClick={() => v.gtSetP6Skin('modern')}>
              <span className="gt-vis-mini mod"><span className="b0" /><span className="b1" /><span className="b2" /></span>
              <span>{tr('ws.p6c.modern')}</span>
            </button>
          </div>
          <div className="gt-ctx-sep" />
          <div className="gt-ctx-sec">{tr('ws.p6c.sec_chrome')}</div>
          <div className="gt-vis-cards" data-testid="gt-vis-chrome-group" data-feature="P6R-20">
            <button type="button" className={'gt-vis-card' + (v.gtP6ChromeClassic ? ' on' : '')} data-testid="gt-vis-chrome-classic" data-feature="P6R-20" aria-pressed={v.gtP6ChromeClassic ? 'true' : 'false'} onClick={() => v.gtSetP6Chrome && v.gtSetP6Chrome('classic')}>
              <span>{tr('ws.p6c.chrome_classic')}</span>
            </button>
            <button type="button" className={'gt-vis-card' + (!v.gtP6ChromeClassic ? ' on' : '')} data-testid="gt-vis-chrome-modern" data-feature="P6R-21" aria-pressed={!v.gtP6ChromeClassic ? 'true' : 'false'} onClick={() => v.gtSetP6Chrome && v.gtSetP6Chrome('modern')}>
              <span>{tr('ws.p6c.chrome_modern')}</span>
            </button>
          </div>
          <div className="gt-ctx-sep" />
          <div className="gt-ctx-sec">{tr('ws.p6c.sec_theme')}</div>
          {(v.gtThemePresets || []).map(tp => (
            <button key={tp.id} type="button" className="gt-ctx-item" data-testid={'gt-vis-theme-' + tp.id} data-feature="P6C-26" aria-pressed={v.gtGanttTheme === tp.id ? 'true' : 'false'} onClick={() => v.gtSetGanttTheme && v.gtSetGanttTheme(tp.id)}>
              <span className="gt-ctx-chk">{v.gtGanttTheme === tp.id ? '✓' : ''}</span>
              <span className="gt-ctx-sw" data-sw={tp.id} />
              <span>{tp.label}</span>
            </button>
          ))}
          <div className="gt-ctx-sep" />
          <div className="gt-ctx-sec">{tr('ws.p6c.sec_layouts')}</div>
          {(v.gtLayoutTemplates || []).map(lt => (
            <button key={lt.id} type="button" className="gt-ctx-item" data-testid={'gt-vis-layout-' + lt.id} data-feature="P6C-27" onClick={() => { v.gtApplyLayoutTemplate && v.gtApplyLayoutTemplate(lt.id); }}>
              <span className="gt-ctx-chk" /><span>{lt.label}</span>
            </button>
          ))}
          <div className="gt-ctx-sep" />
          <button type="button" className="gt-ctx-item" data-testid="gt-vis-open-layout" onClick={() => { setVisPop(null); const b = document.querySelector('[data-testid="hdr-layout-open-dlg"]'); if (b && b.click) b.click(); else if (v.gtPanelOpenFn) v.gtPanelOpenFn(); }}>
            <span className="gt-ctx-chk" /><span>{tr('ws.p6c.open_save_layout')}</span>
          </button>
          <button type="button" className="gt-ctx-item" data-testid="gt-vis-bar-details" onClick={() => { setVisPop(null); if (v.gtPanelOpenFn) v.gtPanelOpenFn(); }}>
            <span className="gt-ctx-chk" /><span>{tr('ws.p6c.opt_bar_details')}</span>
          </button>
        </div>
      ) : null}
    </div>
  );
}

function barBox(str) {
  const o = sx(str);
  if (!o || o.display === 'none') return null;
  const left = parseFloat(o.left), width = parseFloat(o.width);
  return width > 0 ? { left, width, top: o.top, height: o.height } : null;
}

// ponytail: percent by bar pixels, i.e. calendar days on the Gantt axis; switch to working days (playback.js progressAt) if bars span long non-work gaps.
function playFills(rows, x, date, sumStyle) {
  const out = new Map();
  let grp = null, all = 0, allDone = 0;
  const close = () => { if (grp && grp.w) out.get(grp.key).pct = Math.round(grp.done * 100 / grp.w); };
  for (const r of rows) {
    if (r.isGroup) {
      close();
      const b = barBox(r.gBarStyle);
      grp = b ? { key: r.key, w: 0, done: 0 } : null;
      if (b) out.set(r.key, { ...b, pct: Math.round(100 * Math.max(0, Math.min(1, (x - b.left) / b.width))), x, date });
      continue;
    }
    const b = barBox(r.barStyle); if (!b) continue;
    const frac = Math.max(0, Math.min(1, (x - b.left) / b.width));
    out.set(r.key, { ...b, pct: Math.round(frac * 100), x, date });
    if (grp) { grp.w += b.width; grp.done += frac * b.width; }
    all += b.width; allDone += frac * b.width;
  }
  close();
  const sb = barBox(sumStyle); // project summary row: weighted over every visible activity
  if (sb && all) out.set('__sum', { ...sb, pct: Math.round(allDone * 100 / all), x, date });
  return out;
}

function FillVeil({ f, tip, group }) {
  const cut = Math.max(0, Math.min(f.width, f.x - f.left));
  const title = (tip ? tip + '\n' : '') + tr('gantt.play_pct', { pct: f.pct, date: f.date });
  return (
    <>
      <div data-testid={group ? 'gantt-group-fill' : 'gantt-bar-fill'} data-pct={f.pct} title={title}
        style={{ position: 'absolute', left: f.left + cut, top: f.top, width: f.width - cut, height: f.height, background: 'color-mix(in srgb, var(--surface) 62%, transparent)', zIndex: 3, borderRadius: 2 }} />
      {group ? <span style={{ position: 'absolute', left: f.x + 4, top: 0, fontFamily: mono, fontSize: 9, fontWeight: 600, color: 'var(--bad-ink)', zIndex: 3, whiteSpace: 'nowrap' }}>{f.pct}%</span> : null}
    </>
  );
}

// Gantt settings slide-over (Spider parity): tabs mirror Spider's pages; every control is described as data by ganttPanelVals.
function Control({ c, legend }) {
  const [txt, setTxt] = React.useState(''), [day, setDay] = React.useState('');
  if (c.type === 'note') return <div className="gt-set-note">{c.text}</div>;
  if (c.type === 'toggle') return (
    <label className="gt-set-toggle">
      <input type="checkbox" data-testid={'gantt-set-' + c.key} checked={!!c.on} onChange={c.onClick} />{c.label}
    </label>
  );
  if (c.type === 'choice' || c.type === 'multi') return (
    <div>
      <div className="gt-set-lab">{c.label}</div>
      <div className="seg ui-seg gt-set-seg" role="group" aria-label={c.label}>
        {c.options.map(o => <button key={String(o.value)} type="button" className={'pill' + (o.on ? ' on' : '')} disabled={o.disabled} data-testid={'gantt-opt-' + c.key + '-' + o.value} aria-pressed={o.on} onClick={o.onClick}>{o.label}</button>)}
      </div>
    </div>
  );
  if (c.type === 'number') return (
    <div><div className="gt-set-lab">{c.label}</div><Input type="number" data-testid={'gantt-num-' + c.key} min={c.min} max={c.max} step={c.step} value={c.value} onChange={e => c.onChange(e.target.value)} /></div>
  );
  if (c.type === 'date') return (
    <div><div className="gt-set-lab">{c.label}</div><Input type="date" data-testid={'gantt-date-' + c.key} value={c.value} onChange={e => c.onChange(e.target.value)} /></div>
  );
  if (c.type === 'select') return (
    <div><div className="gt-set-lab">{c.label}</div>
      <Select data-testid={'gantt-sel-' + c.key} aria-label={c.label} value={c.value} onChange={e => c.onChange(e.target.value)} options={c.options} /></div>
  );
  if (c.type === 'legend') return (
    <div><div className="gt-set-lab">{c.label}</div>
      {legend.length ? legend.map(l => <div key={l.key} style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11.5, padding: '2px 0' }}><span style={sx(l.swatch)} />{l.label}</div>) : null}</div>
  );
  if (c.type === 'notes') return (
    <div data-testid="gantt-notes"><div className="gt-set-lab">{c.label}</div>
      {c.items.length ? c.items.map(n => <div key={n.id} style={{ display: 'flex', gap: 6, fontSize: 11.5, padding: '2px 0' }}><span style={{ flex: 1 }}>{n.text} <span style={{ color: 'var(--muted)' }}>{n.date}{n.row ? ' · ' + n.row : ''}</span></span><button type="button" onClick={n.onRemove} aria-label={tr('gs.delete')} style={{ border: 'none', background: 'transparent', cursor: 'pointer', color: 'var(--bad-ink)' }}>✕</button></div>) : <div style={{ fontSize: 11, color: 'var(--muted)' }}>{c.empty}</div>}
      <Input data-testid="gantt-note-text" aria-label={c.textLabel} style={{ marginTop: 6 }} placeholder={c.textLabel} value={txt} onChange={e => setTxt(e.target.value)} />
      <Input type="date" data-testid="gantt-note-date" aria-label={c.dateLabel} style={{ marginTop: 4 }} title={c.dateLabel} value={day} onChange={e => setDay(e.target.value)} />
      <button type="button" className="btn sm" data-testid="gantt-note-add" style={{ marginTop: 4 }} onClick={() => { c.add(txt, day || null); setTxt(''); }}>{c.addLabel}</button>
    </div>
  );
  return null;
}

function SettingsPanel({ v }) {
  const fileRef = React.useRef(null);
  const onTab = v.gtPanelTabs.find(t => t.on);
  return (
    <aside data-testid="gantt-settings" className="gt-set">
      <div className="gt-set-head">
        <h3>{tr('gs.title')}</h3>
        <button type="button" className="btn sm ghost" onClick={v.gtPanelClose} aria-label={tr('gs.close')}><G n="x" s={12} /></button>
      </div>
      <Tabs label={tr('gs.title')} value={onTab ? onTab.key : ''} items={v.gtPanelTabs.map(t => ({ value: t.key, label: t.label, testid: 'gantt-tab-' + t.key }))} onChange={k => v.gtPanelTabs.find(t => t.key === k).onClick()} />
      <div className="gt-set-scroll">
      <div className="gt-set-body">
        {v.gtPanelSections.map((c, i) => <Control key={(c.key || c.type) + i} c={c} legend={v.gtLegend} />)}
      </div>
      <div className="gt-set-foot">
        <div className="gt-set-lab">{tr('gs.layout')}</div>
        <Select data-testid="gantt-layout-select" aria-label={tr('gs.layout')} value={v.gtLayoutId} onChange={e => v.gtLayoutPick(e.target.value)} style={{ marginBottom: 8 }}>
          <option value="">{tr('gs.unsaved')}</option>
          {v.gtLayoutOpts.map(o => <option key={o.id} value={o.id} title={o.title}>{o.label}</option>)}
        </Select>
        <div className="gt-set-btns">
          <button type="button" data-testid="gantt-layout-save" className="btn sm ghost" onClick={v.gtLayoutSave}>{tr('gs.save')}</button>
          <button type="button" data-testid="gantt-layout-savenew" className="btn sm ghost" onClick={v.gtLayoutSaveNew}>{tr('gs.saveNew')}</button>
          <button type="button" data-testid="gantt-layout-reset" className="btn sm ghost" onClick={v.gtLayoutReset}>{tr('gs.reset')}</button>
          {v.gtLayoutMine ? <button type="button" className="btn sm ghost" onClick={v.gtLayoutDelete}>{tr('gs.delete')}</button> : null}
          {v.gtLayoutShared ? <button type="button" data-testid="gantt-layout-copy" className="btn sm ghost" onClick={v.gtLayoutCopy}>{tr('gs.copyShared')}</button> : null}
          {v.gtIsAdmin ? <button type="button" data-testid="gantt-layout-publish" className="btn sm ghost" onClick={v.gtLayoutPublish}>{tr('gs.publish')}</button> : null}
          {v.gtIsAdmin && v.gtLayoutShared ? <button type="button" className="btn sm ghost" onClick={v.gtLayoutRename}>{tr('gs.rename')}</button> : null}
          {v.gtIsAdmin && v.gtLayoutShared ? <button type="button" className="btn sm ghost" onClick={v.gtLayoutRetire}>{tr('gs.retire')}</button> : null}
          <button type="button" className="btn sm ghost" onClick={v.gtLayoutExport}>{tr('gs.exportJson')}</button>
          <button type="button" className="btn sm ghost" onClick={() => fileRef.current && fileRef.current.click()}>{tr('gs.importJson')}</button>
          <input ref={fileRef} data-testid="gantt-layout-import" type="file" accept=".json,application/json" style={{ display: 'none' }} onChange={e => { v.gtLayoutImport(e.target.files[0]); e.target.value = ''; }} />
        </div>
        <div className="gt-set-btns">
          <button type="button" className="btn sm ghost" onClick={v.gtExportSvg}>{tr('gs.exportSvg')}</button>
          <button type="button" className="btn sm ghost" onClick={v.gtExportCsv}>{tr('gs.exportCsv')}</button>
          <button type="button" className="btn sm ghost" onClick={v.gtExportXlsx}>{tr('gs.exportXlsx')}</button>
        </div>
      </div>
      </div>
    </aside>
  );
}

// Right-click on the time scale: Settings, Whole project, From the data date, and zoom presets, matching Spider.
function ScaleMenu({ v }) {
  const m = v.gtScaleMenu;
  return <TimeStripMenu menu={m} native={!!(v.gtSavedLayout && !v.gtTokenLayout)} onClose={v.gtScaleMenuClose} onSettings={v.gtOpenTimeSettings || (() => { v.gtPanelOpenFn?.(); })} onZoom={v.gtSetZoom || ((k) => v.gtZoomChips.find(z => z.key === k)?.onClick())} />;
}

// XLG-135: the open MOM actions held by this activity; red once a due passes the activity start (or no due, or overdue)
function ActMark({ m, aid }) {
  const tip = tr(m.red ? 'gt.actions_late' : 'gt.actions_tip', { n: m.n, ids: m.ids.join(', ') });
  return <span role="img" aria-label={tip} title={tip} data-testid={'gt-action-' + aid} data-red={m.red ? '1' : '0'}
    style={{ display: 'inline-block', minWidth: 14, marginInlineEnd: 4, padding: '0 3px', borderRadius: 3, fontSize: 9, lineHeight: '14px', textAlign: 'center', fontWeight: 700, color: 'var(--surface)', background: m.red ? '#B42318' : 'var(--ink)' }}>{m.n}</span>;
}
