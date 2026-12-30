import {useDiagramMenu} from './DiagramMenu.tsx';
import {seriesColor} from './SavedPresentation.tsx';
// The diagram strip under the Activity Gantt, drawn like Spider's: per pane a title cell, a legend cell (coloured square, name, end value, axis labels
// right-aligned) and a chart aligned to the Gantt time axis with the data-date line. Plus the "Diagrams" toolbar menu (a checkbox per pane kind,
// "Add all Spider panes", "Hide all", the switch "Show diagrams under the Gantt"). Dumb renderers of v.gtPanels / v.gtDiagrams (state/ganttView.js).
import React from 'react';
import { projectStroke, savedAxisWidth, savedPlot } from '../analysis/gantt/spiderAxis.ts';
import { SavedPaneStack, SavedRibbon } from './SavedRibbon.tsx';
import { SpiderSource } from './SpiderSource.tsx';
import { tr } from '../i18n/index.js';
import { G } from '../workspace/shell/glyphs.jsx';
import { PANELS } from '../analysis/gantt/settings.js';
import { PANE_ICON, MAX_PANES, SPIDER_SET } from '../analysis/gantt/diagrams.js';
import { modesOf } from '../dashboard/panes.js';
import { Select } from '../design/ui/index.jsx';

const mono = 'var(--font-mono)';
const GS_OWN = ['trendscen', 'trendprob', 'trendmc', 'material', 'userfield', 'cashflow', 'acwp'];
const HIDE_EMPTY_KEY = 'solv.gantt.hideEmptyTrends';
const HIDE_EMPTY_EVT = 'solv:gantt-hide-empty-trends';
const readHideEmpty = () => { try { return typeof localStorage !== 'undefined' && localStorage.getItem(HIDE_EMPTY_KEY) === '1'; } catch { return false; } };
const writeHideEmpty = (v) => { try { if (typeof localStorage !== 'undefined') localStorage.setItem(HIDE_EMPTY_KEY, v ? '1' : '0'); if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(HIDE_EMPTY_EVT, { detail: !!v })); } catch { /* ignore */ } };
function useHideEmptyTrends() {
  const [on, setOn] = React.useState(readHideEmpty);
  React.useEffect(() => {
    const h = () => setOn(readHideEmpty());
    window.addEventListener(HIDE_EMPTY_EVT, h);
    return () => window.removeEventListener(HIDE_EMPTY_EVT, h);
  }, []);
  return [on, (next) => { writeHideEmpty(next); setOn(!!next); }];
}
const isEmptyTrendPane = (pn) => (pn.key === 'trendscen' || pn.key === 'trendmc') && !!pn.note && (!pn.legend || !pn.legend.length);
/** label of a pane kind in the menu */
export const paneLabel = (k, spider) => (spider && ['eva', 'trendscen', 'trendmc'].includes(k) ? tr('ws.panes.t_' + k) : GS_OWN.includes(k) ? tr('ws.f07.pane_' + k) : k === 'overload' ? tr('ws.wc.ov_pane') : tr('gs.pn.' + k));

/** The toolbar button + popover (`add`: the same menu as the "+ Pane" button of the pane strip). Esc / click away close; arrow keys move between the items; Space / Enter act. */
export function DiagramsMenu({ v, add }) {
  const d = v.gtDiagrams, [open, setOpen] = React.useState(false), root = React.useRef(null);
  const [hideEmpty, setHideEmpty] = useHideEmptyTrends();
  React.useEffect(() => {
    if (!open) return undefined;
    const away = (e) => { if (root.current && !root.current.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', away);
    return () => document.removeEventListener('mousedown', away);
  }, [open]);
  React.useEffect(() => { if (open && root.current) { const f = root.current.querySelector('[role^="menuitem"]'); if (f) f.focus(); } }, [open]);
  if (!d) return null;
  const items = () => Array.from(root.current ? root.current.querySelectorAll('[role^="menuitem"]') : []);
  const onKey = (e) => {
    if (e.key === 'Escape') { e.stopPropagation(); setOpen(false); const b = root.current && root.current.querySelector('button'); if (b) b.focus(); return; }
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) return;
    e.preventDefault();
    const l = items(), i = l.indexOf(document.activeElement), n = e.key === 'Home' ? 0 : e.key === 'End' ? l.length - 1 : (i + (e.key === 'ArrowDown' ? 1 : -1) + l.length) % l.length;
    if (l[n]) l[n].focus();
  };
  const shown = d.on ? d.panes : [], full = shown.filter(k => typeof k === 'string').length >= MAX_PANES;
  const item = (key, role, on, testid, label, icon, onClick, disabled, title) => (
    <button key={key} type="button" role={role} aria-checked={role === 'menuitemcheckbox' ? !!on : undefined} data-testid={testid} disabled={disabled} title={title} onClick={onClick}
      style={{ display: 'flex', alignItems: 'center', gap: 8, width: '100%', textAlign: 'start', padding: '5px 10px', border: 'none', background: 'transparent', color: disabled ? 'var(--dim)' : 'var(--text)', cursor: disabled ? 'default' : 'pointer', fontSize: 12, borderRadius: 4 }}>
      <span aria-hidden="true" style={{ width: 14, flex: 'none', fontFamily: mono, color: 'var(--accent-ink)' }}>{role === 'menuitemcheckbox' ? (on ? '✓' : '') : ''}</span>
      {icon ? <G n={icon} s={14} /> : null}<span style={{ flex: 1 }}>{label}</span>
    </button>);
  return (
    <span ref={root} style={{ position: 'relative', display: 'inline-block' }} onKeyDown={onKey}>
      {add ? <button type="button" className="btn" data-testid="gantt-pane-add" aria-haspopup="menu" aria-expanded={open} title={tr('ws.panes.menu_t')} onClick={() => setOpen(o => !o)}>{tr('ws.panes.add')}</button> : (
      <button type="button" className={'btn' + (shown.length ? ' on' : '')} data-testid="gantt-diagrams" aria-haspopup="menu" aria-expanded={open} title={tr('ws.panes.menu_t')} aria-label={tr('ws.panes.menu_t')} onClick={() => setOpen(o => !o)}>
        <G n="bars" s={13} /><span className="lbl">{tr('ws.panes.diagrams')}</span>{shown.length ? <span data-testid="gantt-diagrams-count" style={{ fontFamily: mono, fontSize: 10 }}>{paneCount(shown)}</span> : null}<G n="chevd" s={11} />
      </button>)}
      {open ? (
        <div role="menu" aria-label={tr('ws.panes.menu_t')} data-testid="gantt-diagrams-menu" style={{ position: 'absolute', insetInlineStart: 0, top: '100%', zIndex: 80, minWidth: 290, marginTop: 4, padding: 6, background: 'var(--panel)', color: 'var(--text)', border: '1px solid var(--line-2)', borderRadius: 8, boxShadow: 'var(--shadow-pop)' }}>
          {item('switch', 'menuitemcheckbox', d.on, 'gantt-diagrams-switch', tr('ws.panes.switch'), null, () => d.edit('switch', !d.on), false, tr('ws.panes.switch_t'))}
          <div style={{ padding: '0 10px 6px 32px', fontSize: 10.5, color: 'var(--muted)', lineHeight: 1.35 }}>{tr('ws.panes.switch_t')}</div>
          <div role="separator" style={{ height: 1, background: 'var(--line)', margin: '2px 0 4px' }} />
          {PANELS.map(k => item(k, 'menuitemcheckbox', shown.includes(k), 'gantt-diagrams-kind-' + k, paneLabel(k, d.spider), PANE_ICON[k], () => d.edit('toggle', k), full && !shown.includes(k), full && !shown.includes(k) ? tr('ws.panes.max', { n: MAX_PANES }) : undefined))}
          <div role="separator" style={{ height: 1, background: 'var(--line)', margin: '4px 0' }} />
          {item('spider', 'menuitem', false, 'gantt-diagrams-spider', tr('ws.panes.add_spider'), 'peaks', () => d.edit('spider'), false)}
          {item('hideEmpty', 'menuitemcheckbox', hideEmpty, 'gantt-diagrams-hide-empty', 'Hide empty trend panes', 'eye', () => setHideEmpty(!hideEmpty), false)}
          {item('hide', 'menuitem', false, 'gantt-diagrams-hide', tr('ws.panes.hide_all'), 'x', () => d.edit('hide'), !shown.length && !d.on)}
        </div>
      ) : null}
    </span>
  );
}

/** "Panes N · no cap" (DSH-014: description panes have no cap) or "N / 4" */
const paneCount = (shown) => (shown.some(k => typeof k !== 'string') ? tr('ws.panes.count_nocap', { n: shown.length }) : tr('ws.gt.panes_of', { n: shown.length, max: MAX_PANES }));

/** DSH step 3 (D05): the pane strip above the Gantt: the Mode picker (Gantt layouts that carry panes and the project's Spider Modes), + Pane (the
 *  Diagrams menu), the pane count and Place in dashboard (every pane shown). Shown while panes show or a Mode can load some; else the toolbar's Diagrams adds the first. */
export function PaneStrip({ v, app }) {
  const d = v.gtDiagrams; if (!d) return null;
  const lays = (app.gtLayouts ? app.gtLayouts() : []).filter(l => l.settings.panels.length), modes = modesOf(app.project).filter(m => m.gantt.view !== 'table');
  const cur = (app.state.gantt || {}).layoutId || '', pick = (id) => (id.startsWith('m:') ? app.gtApplyMode(id.slice(2)) : app.gtApplyLayout(id)), shown = d.on ? d.panes : [];
  if (!shown.length && !lays.length && !modes.length) return null;
  return (
    <div role="toolbar" data-testid="gantt-pane-strip" aria-label={tr('ws.panes.strip')} style={{ flex: 'none', display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 6, paddingInlineEnd: 26 }}>
      {lays.length || modes.length ? <Select data-testid="gantt-pane-mode" aria-label={tr('ws.panes.mode_t')} title={tr('ws.panes.mode_t')} value={lays.some(l => l.id === cur) || modes.some(m => 'm:' + m.code === cur) ? cur : ''} onChange={e => pick(e.target.value)} style={{ flex: 'none', minWidth: 190, maxWidth: 280 }}>
        <option value="">{tr('ws.panes.mode') + ': ' + tr('ws.panes.mode_none')}</option>
        {lays.length ? <optgroup label={tr('ws.panes.mode_layouts')}>{lays.map(l => <option key={l.id} value={l.id}>{tr('ws.panes.mode') + ' ' + l.name}</option>)}</optgroup> : null}
        {modes.length ? <optgroup label={tr('ws.panes.mode_spider')}>{modes.map(m => <option key={m.code} value={'m:' + m.code}>{m.name}</option>)}</optgroup> : null}
      </Select> : null}
      {v.gtSavedLayout && cur.startsWith('m:') ? <SavedRibbon key={cur} /> : null}
      <SpiderSource app={app} />
      <DiagramsMenu v={v} add />
      {shown.length ? <span data-testid="gantt-pane-count" role="status" style={{ fontFamily: mono, fontSize: 11, padding: '2px 8px', borderRadius: 12, border: '1px solid var(--line-2)', whiteSpace: 'nowrap' }}>{paneCount(shown)}</span> : null}
      <span style={{ flex: 1 }} />
      <button type="button" className="btn primary" data-testid="gantt-place-dashboard" title={tr('ws.panes.place_t')} disabled={!shown.length} onClick={() => app.gtPlacePanes()}>{tr('ws.panes.place')}</button>
    </div>
  );
}

/** One pane height step on the keyboard (px) and the limits settings.js clamps to */
const STEP = 8;

function MonthEndGrid({ x, top, bottom }) {
  const line=React.useRef(null);
  React.useLayoutEffect(()=>{
    const chart=line.current?.ownerSVGElement;
    if(!chart)return;
    let frame=0;
    const align=()=>{
      const matrix=chart.getScreenCTM();
      if(!matrix?.a)return;
      const scale=window.devicePixelRatio || 1;
      const edge=Math.round((matrix.e+matrix.a*x)*scale)/scale;
      chart.style.setProperty('--saved-month-end',((edge-matrix.e)/matrix.a)+'px');
      chart.style.setProperty('--saved-month-pixel',(1/(scale*matrix.a))+'px');
    };
    const refresh=()=>{cancelAnimationFrame(frame);frame=requestAnimationFrame(align);};
    align();
    const observer=new ResizeObserver(refresh);
    observer.observe(chart);
    window.addEventListener('resize',refresh);
    window.addEventListener('scroll',refresh,true);
    return ()=>{
      cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener('resize',refresh);
      window.removeEventListener('scroll',refresh,true);
      chart.style.removeProperty('--saved-month-end');
      chart.style.removeProperty('--saved-month-pixel');
    };
  },[x]);
  return <rect ref={line} data-testid="saved-month-close" x={x} y={top} width={1} height={bottom-top}
    style={{x:'var(--saved-month-end, '+x+'px)',width:'var(--saved-month-pixel, 1px)'}} fill="#ccc" shapeRendering="crispEdges"/>;
}

/** The panes, sticky at the bottom of the Gantt scroller (same width as the rows, so they scroll sideways with them). */
export function DiagramPanes({ v, app, gs, td, maxH, scrollRef }) {
  const [hideEmpty] = useHideEmptyTrends();
  const [activeTitle,setActiveTitle]=React.useState(null);
  const rawAll = v.gtPanels || [], all = hideEmpty ? rawAll.filter(pn => !isEmptyTrendPane(pn)) : rawAll;
  const sum = all.reduce((a, q) => a + q.h, 0), cap = maxH ? Math.max(120, v.gtSavedLayout ? maxH - 120 : Math.floor(maxH * 0.45)) : 0;
  // the stack never takes more than 45 % of the scroller, so the rows stay in reach on a short window; a height the owner set by hand is kept
  const own = (q) => !!(gs.panelHs || {})[q.key], fixedSum = all.reduce((a, q) => a + (own(q) ? q.h : 0), 0), freeSum = sum - fixedSum, room = Math.max(40 * all.filter(q => !own(q)).length, cap - fixedSum);
  // DSH-014: more panes than the cap allows (description panes have none) do not squeeze: they keep their height and flow under the rows, the Gantt scrolls to them
  const flow = !!cap && sum > cap && all.length > MAX_PANES;
  const list = !v.gtSavedLayout && !flow && cap && sum > cap && freeSum > room ? all.map(q => (own(q) ? q : { ...q, h: Math.max(40, Math.floor(q.h * room / freeSum)) })) : all;
  const setH = (key, height) => app.gtUpdatePaneOptions(key,{height:Math.round(height)});
  const ref=app._custom?.proj;
  const scope=JSON.stringify([ref?.id,ref?.cutoffId,ref?.code,app.gtProjectKey(),gs.layoutId]);
  const menu=useDiagramMenu(list.map((pane,i)=>({...pane,fullHeight:all[i].h})),scope,!!(v.gtSavedLayout&&!v.gtTokenLayout),{
    save:(key,patch)=>app.gtUpdatePaneOptions(key,patch),
    recalculate:()=>app.gtBump(),
    deleteAll:()=>app.gtPaneEdit(!!app.project?.spiderSource,'hide')
  });
  const panes = list.map((pn, pi) => {
    const fullHeight = all[pi].h, plot = savedPlot(fullHeight, !!pn.periods, v.gtSavedLayout && app.state.gantt?.layoutId?.startsWith('m:'));
    const standardSpiderPane=!v.gtSavedLayout && app.project?.spiderSource && SPIDER_SET.includes(pn.key);
    const themeColor=seriesColor(pn,v.gtTokenLayout || !!standardSpiderPane);
    const overrides=[gs.panelColors?.[pn.key],...Object.values(pn.opts?.seriesColors || {})];
    const color=value=>overrides.includes(value)?value:themeColor(value);
    const query=pn.desc?.query;
    const fixedStroke=v.gtSavedLayout && !v.gtTokenLayout && query?.source==='cost' && query.cumulative && query.raw?.stepped;
    const lead=v.gtLead || 0, grid=v.gtVLines || [];
    const endsAtMonth=b=>!b.capacity && b.x+b.w>=b.closingEdge-1e-6 && b.w>1;
    const close=v.gtSavedLayout && !v.gtTokenLayout && query?.period==='month' && !query.cumulative &&
      pn.opts?.showGraphs!==false && pn.bars?.find(endsAtMonth);
    const closeLine=close && grid.find(l=>Math.abs(l.x-lead-close.closingEdge)<=0.5);
    const closeX=closeLine && closeLine.x-lead;
    const gridTop=v.gtSavedLayout && pn.axis?.length?plot.y(pn.axis[0].y):0;
    const gridBottom=v.gtSavedLayout && pn.axis?.length?plot.y(pn.axis.at(-1).y):pn.h;
    const drawBar = b => {
      const inset=closeLine && b.closingEdge===close.closingEdge && endsAtMonth(b);
      const style=inset?{width:'clamp(0px, calc(var(--saved-month-end, '+closeX+'px) - var(--saved-month-pixel, 1px) - '+b.x+'px), '+b.w+'px)'}:undefined;
      return <rect key={b.key} data-testid={'gantt-panel-bar-' + pn.key} x={b.x} y={b.y} width={b.w} height={b.h} style={style}
        fill={v.gtTokenLayout && b.capacity?'var(--ok-soft)':color(b.color)} transform={plot.barOffset ? "translate(0 "+plot.barOffset+")":undefined} shapeRendering={v.gtSavedLayout?"crispEdges":undefined} />;
    };
    const periodValues = <>
          {pn.periods?.map(b=><svg key={b.key} data-testid="saved-period-value" x={b.x} y={0} width={b.w} height={19} overflow="hidden"><rect width={b.w} height={19} fill="#fff"/><text x={2} y={14} fill="#000080" fontFamily="Arial" fontSize={12} textAnchor="start">{b.text}</text><rect x={Math.max(0,b.w-2)} width={2} height={19} fill="white" shapeRendering="crispEdges"/><path d="M0.5,0 V19" stroke="#ccc" shapeRendering="crispEdges"/></svg>)}
          {pn.periods?.length>0 && <path d={`M0,18.5 H${v.gtChartW}`} stroke={pn.capacityLine?"#c0c0c0":"#000"} shapeRendering="crispEdges"/>}
    </>;
    const sticky = v.gtStick === false ? 'relative' : 'sticky', titleW = v.gtSavedLayout && !v.gtTokenLayout && v.gtTwo ? Math.min(v.gtTableW-80,v.gtTwo.l+v.gtGutter) : Math.round(v.gtTableW * 0.42), below = list.slice(pi + 1).reduce((a, q) => a + q.h, 0);
    const axisWidth=v.gtSavedLayout ? savedAxisWidth(pn.axis || [], !!pn.periods?.length) : 86;
    const resizeDown = (e) => {
      const y0 = e.clientY, h0 = pn.h, el = e.currentTarget; let h = h0;
      el.setPointerCapture(e.pointerId);
      const mv = (m) => { h = h0 + (y0 - m.clientY); el.style.borderTopColor = 'var(--accent)'; el.setAttribute('aria-valuenow', String(Math.round(h))); };
      const up = () => { el.removeEventListener('pointermove', mv); el.removeEventListener('pointerup', up); el.style.borderTopColor = ''; if (h !== h0) setH(pn.key, h); };
      el.addEventListener('pointermove', mv); el.addEventListener('pointerup', up);
    };
    const btn = { border: 'none', background: 'transparent', cursor: 'pointer', fontSize: 12, color: 'var(--muted)', padding: '0 2px', lineHeight: 1 };
    return (
      <div key={pn.key} {...menu.bind(pn.key,pn.title)} data-saved-panel={v.gtSavedLayout||undefined} data-testid={'gantt-panel-' + pn.key} style={{ position: v.gtSavedLayout || flow ? 'relative' : 'sticky', bottom: v.gtSavedLayout || flow ? undefined : below, zIndex: 24, display: 'flex', width: v.gtTotalW, height: pn.h, background: v.gtSavedLayout ? '#fff' : 'var(--panel)', borderTop: v.gtSavedLayout ? pi>0 && pn.periods?.length ? '1px solid #000' : '1px solid transparent' : '2px solid var(--line-2)' }}>
        <div role="separator" aria-orientation="horizontal" aria-label={tr('ws.panes.resize')} title={tr('ws.panes.resize')} tabIndex={0} data-testid={'gantt-panel-resize-' + pn.key} aria-valuenow={pn.h} aria-valuemin={20} aria-valuemax={600}
          onPointerDown={resizeDown} onKeyDown={e => { if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); setH(pn.key, pn.h + (e.key === 'ArrowUp' ? STEP : -STEP)); } }}
          style={{ position: 'absolute', insetInlineStart: 0, insetInlineEnd: 0, top: -4, height: 6, cursor: 'ns-resize', zIndex: 27, touchAction: 'none', borderTop: '2px solid transparent' }} />
        <div dir={td} style={{ position: sticky, left: 0, zIndex: 26, width: v.gtTableW, flex: 'none', display:'flex',boxShadow:v.gtSavedLayout && pi>0?'0 -1px #000':undefined, background:v.gtSavedLayout?'#fff':'var(--card)', borderRight:v.gtSavedLayout?'2px solid #777':'2px solid var(--line-2)', overflow:'hidden',fontSize:11, color:v.gtSavedLayout?'#000080':'var(--text)' }}>
          {v.gtSavedLayout && <div aria-hidden="true" style={{position:'absolute',insetInlineStart:0,top:0,bottom:0,width:v.gtGutter,background:'#dadad0',boxSizing:'border-box',borderInline:'1px solid #777',boxShadow:'inset 1px 1px white'}}/>}
          <div onPointerEnter={()=>setActiveTitle(pn.key)} onPointerLeave={e=>{if(!e.currentTarget.contains(document.activeElement))setActiveTitle(null)}} onFocus={()=>setActiveTitle(pn.key)} onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget))setActiveTitle(null)}} data-testid={'gantt-panel-title-' + pn.key} style={{ width: titleW, flex: 'none', boxSizing: 'border-box', padding: v.gtSavedLayout ? '1px 5px 3px '+(v.gtGutter+5)+'px' : '4px 6px', borderRight: v.gtSavedLayout ? '7px solid #dadad0' : '1px solid var(--line)', overflow: 'hidden' }}>
            <div style={{ display: 'flex', alignItems: 'flex-start', gap: 2 }}>
              <span style={{ flex: 1, minWidth: 0, fontSize:v.gtSavedLayout?12:11.5,fontFamily:v.gtSavedLayout?'Arial':undefined, fontWeight: 500, lineHeight: 1.25, overflowWrap: 'anywhere' }}>{pn.title}{pn.badge ? <span data-testid={'gantt-panel-badge-' + pn.key} style={{ marginInlineStart: 6, padding: '0 6px', borderRadius: 8, border: '1px solid var(--line-2)', color: 'var(--accent-ink)', fontSize: 9.5, fontWeight: 600 }}>{pn.badge}</span> : null}</span>
              <span style={{display:'inline-flex',...(v.gtSavedLayout?{position:'absolute',insetInlineStart:titleW-70,background:'#fff',opacity:activeTitle===pn.key?1:0}:null)}}>
              {pn.onMove ? [[-1, '↑', 'ws.f07.pane_up', pi === 0], [1, '↓', 'ws.f07.pane_down', pi === list.length - 1]].map(([d, g, k, off]) => <button key={d} type="button" data-testid={'gantt-panel-' + (d < 0 ? 'up-' : 'down-') + pn.key} title={tr(k)} aria-label={tr(k)} disabled={off} onClick={() => pn.onMove(d)} style={{ ...btn, cursor: off ? 'default' : 'pointer', color: off ? 'var(--line-2)' : 'var(--muted)' }}>{g}</button>) : null}
              {pn.onPlace ? <button type="button" data-testid={'gantt-panel-place-' + pn.key} title={tr('ws.panes.place_one')} aria-label={tr('ws.panes.place_one')} onClick={pn.onPlace} style={btn}>⊞</button> : null}
              <button type="button" data-testid={'gantt-panel-close-' + pn.key} title={tr('ws.f07.pane_close')} aria-label={tr('ws.f07.pane_close')} onClick={pn.onClose} style={btn}>✕</button></span>
            </div>
            {pn.warn ? <div role="alert" data-testid={'gantt-panel-warn-' + pn.key} style={{ marginTop: 4, padding: '3px 6px', border: '1px solid var(--warn)', borderRadius: 4, color: 'var(--warn-ink)', fontSize: 10.5 }}><span aria-hidden="true"><G n="alert" s={14} /></span>{' '}{pn.warn}</div> : null}
            {pn.note ? <div data-testid="gantt-panel-note" style={{ marginTop: 4, color: 'var(--muted)', fontSize: 10.5, ...(pn.badge ? { padding: '4px 6px', border: '1px dashed var(--line-2)', borderRadius: 6 } : null) }}>{pn.note}</div> : null}
            {pn.note && pn.onNote ? <button type="button" className="btn" data-testid="gantt-panel-note-open" onClick={pn.onNote} style={{ marginTop: 4, padding: '2px 8px', fontSize: 10.5 }}>{pn.noteLabel || tr('ws.gt.acwp_open')}</button> : null}
            {pn.readout ? <div data-testid="gantt-panel-readout" style={{ marginTop: 4, fontSize: 10.5, lineHeight: 1.4 }}><div>{pn.readout.nums}</div><div style={{ fontWeight: 600 }}>{pn.readout.cv}</div>{pn.readout.over ? <div data-testid="gantt-panel-over-budget" style={{ color: 'var(--bad-ink)' }}><span aria-hidden="true"><G n="alert" s={14} /></span>{' '}{pn.readout.over}</div> : null}</div> : null}
          </div>
          <div data-testid={'gantt-panel-legend-' + pn.key} style={{ position: 'relative', flex: 1, minWidth: 0, ...(v.gtSavedLayout?{overflow:'hidden',color:'#000080',borderInlineStart:'1px solid #777',boxSizing:'border-box'}:{}) }}>
            {pn.legend && pn.legend.length ? <div style={{ position: 'absolute', top: v.gtSavedLayout ? 1 : 2, insetInlineStart: 0, insetInlineEnd: axisWidth, display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: v.gtSavedLayout?4.5:2, fontSize:v.gtSavedLayout?12:10.5,fontFamily:v.gtSavedLayout?'Arial':undefined,lineHeight: 1.2 }}>
              {pn.legend.map((l, i) => <span key={i} data-testid={'gantt-panel-legend-item-' + pn.key} style={{ display: 'inline-flex', alignItems: 'center', gap: 4, maxWidth: v.gtSavedLayout ? 'none' : '100%' }}>
                <span title={l.name} style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{l.name}</span>
                {l.dash ? <svg width="12" height="8" aria-hidden="true"><line x1="0" x2="12" y1="4" y2="4" stroke={color(l.color)} strokeWidth="2" strokeDasharray={l.dash} /></svg> : <span aria-hidden="true" style={{ width: v.gtSavedLayout?12:10, height: v.gtSavedLayout?12:10, flex: 'none', background: color(l.color), border: v.gtSavedLayout?'1px solid #222':'1px solid var(--line-2)' }} />}
                {l.end ? <span data-testid="gantt-panel-legend-end" style={{ fontFamily: mono, fontSize: 10 }}>{l.end}</span> : null}
              </span>)}
            </div> : null}
            {v.gtSavedLayout && pn.opts?.showScale!==false && pn.axis?.length>0 && <svg aria-hidden="true" width={8} height={pn.h} viewBox={'0 0 8 '+fullHeight} preserveAspectRatio="none" style={{position:'absolute',insetInlineEnd:8,top:0}} shapeRendering="crispEdges">
              <line x1={6} x2={6} y1={pn.axis.length>1?plot.y(pn.axis[0].y):plot.y(6)} y2={plot.y(pn.axis.at(-1).y)} stroke="#111"/>
              {pn.axis.map((t,i)=><line key={i} x1={1} x2={6} y1={plot.y(plot.tick(t.y))} y2={plot.y(plot.tick(t.y))} stroke="#111"/>)}
            </svg>}
            {pn.opts?.showScale!==false && (pn.axis || []).map((t, i) => <span key={i} data-testid={'gantt-panel-axis-label-' + pn.key} style={{ position: 'absolute', insetInlineEnd:v.gtSavedLayout?16:4, top: Math.max(0, Math.min(pn.h - 14, plot.y(t.y) * pn.h / fullHeight - 7)), fontFamily: v.gtSavedLayout?'Arial':mono, fontSize: v.gtSavedLayout?12:10, color:v.gtSavedLayout?'#000080':'var(--text)', whiteSpace: 'nowrap' }}>{t.label}</span>)}
          </div>
        </div>
        <svg width={v.gtChartW} height={pn.h} viewBox={`0 0 ${v.gtChartW} ${fullHeight}`} preserveAspectRatio="none" role="img" aria-label={pn.title} style={{ marginLeft: v.gtLead, flex: 'none', display: 'block' }}>
          {grid.map(vl=>vl===closeLine?<MonthEndGrid key={vl.key} x={closeX} top={gridTop} bottom={gridBottom}/>:
            <line key={vl.key} x1={vl.x + 0.5 - lead} x2={vl.x + 0.5 - lead} y1={gridTop} y2={gridBottom} stroke={v.gtSavedLayout?"#ccc":vl.color} strokeWidth="1" opacity={v.gtSavedLayout?1:0.7} shapeRendering={v.gtSavedLayout?"crispEdges":undefined} />)}
          {(pn.overBands || []).map(ob => <rect key={ob.key} data-testid="gantt-panel-over" x={ob.x} y="0" width={ob.w} height={pn.h} fill="color-mix(in srgb, var(--bad) 10%, transparent)" />)}
          {pn.overBars ? <OverBars pn={pn} /> : null}
          <g transform={plot.transform}>
          {v.gtSavedExceptions?.map(e=><rect key={e.key} data-testid="saved-panel-calendar-band" x={e.x} y={6} width={e.w} height={Math.max(0,pn.h-12)} fill={e.color} stroke="#999"/>)}
          </g>
          {pn.capacityLine && pn.opts?.showValues!==false && periodValues}
          <g transform={plot.transform}>
          {(pn.axis || []).map((t, i) => <g key={'ax' + i} data-testid={'gantt-panel-axis-' + pn.key}><line x1="0" x2={v.gtChartW} y1={plot.tick(t.y)} y2={plot.tick(t.y)} vectorEffect={v.gtSavedLayout?"non-scaling-stroke":undefined} shapeRendering={v.gtSavedLayout?"crispEdges":undefined} stroke={v.gtSavedLayout?(i===0 && !(pn.capacityLine && pn.periods))||i===pn.axis.length-1?"#000":"#c0c0c0":"var(--text)"} strokeWidth={v.gtSavedLayout?1:0.5} opacity={v.gtSavedLayout?1:0.14} /></g>)}
          {pn.capY != null ? <line x1="0" x2={v.gtChartW} y1={pn.capY} y2={pn.capY} stroke="var(--text)" strokeDasharray="3 3" opacity="0.4" /> : null}
          {pn.budgetLine ? <g data-testid={'gantt-panel-budget-' + pn.key}><line x1="0" x2={v.gtChartW} y1={pn.budgetLine.y} y2={pn.budgetLine.y} stroke="var(--text)" strokeWidth="0.5" strokeDasharray="1 3" opacity="0.35" /><text x={v.gtChartW - 4} y={Math.max(10, pn.budgetLine.y - 3)} textAnchor="end" fontFamily={mono} fontSize="9.5" fill="var(--muted)">{pn.budgetLine.text}</text></g> : null}
          {pn.band && !v.gtSavedLayout && pn.opts?.showGraphs!==false ? <path data-testid={'gantt-panel-band-' + pn.key} d={pn.band.d} fill={pn.band.color} opacity="0.15" stroke="none" /> : null}
          {pn.opts?.showGraphs!==false && pn.capacityLine && pn.bars.filter(b=>b.capacity).map(drawBar)}
          {pn.opts?.showGraphs!==false && pn.capacityLine && <path data-testid="saved-capacity-line" d={pn.capacityLine} fill="none" stroke="#ff0000" strokeWidth="3" vectorEffect="non-scaling-stroke" shapeRendering="crispEdges" />}
          {pn.opts?.showGraphs!==false && pn.bars?.filter(b=>!b.capacity).map(drawBar)}
          {pn.opts?.showGraphs!==false && pn.paths.map(q => (q.bar ? null : q.d ? <path key={q.key} d={fixedStroke?projectStroke(q.d,plot.strokeY):q.d} vectorEffect={fixedStroke?'non-scaling-stroke':undefined} fill="none" stroke={color(q.color)} shapeRendering={v.gtSavedLayout?"crispEdges":undefined} strokeLinecap={v.gtSavedLayout && !v.gtTokenLayout?"round":undefined} strokeLinejoin={v.gtSavedLayout?"round":undefined} strokeWidth={pn.opts?.lineWidth ?? (v.gtSavedLayout?3:1.6)} strokeDasharray={q.dash || undefined} /> : <circle key={q.key} cx={q.dot.x} cy={q.dot.y} r="4" fill={color(q.color)} />))}
          {pn.opts?.showGraphs!==false && pn.ddLabel ? <g data-testid={'gantt-panel-ddlabel-' + pn.key}><circle cx={pn.ddLabel.x} cy={pn.ddLabel.y} r="3.5" fill={pn.paths[0] && pn.paths[0].color} /><text x={pn.ddLabel.x - 6} y={Math.max(10, pn.ddLabel.y - 6)} textAnchor="end" fontFamily={mono} fontSize="9.5" fontWeight="600" fill="var(--text)">{pn.ddLabel.text}</text></g> : null}
          </g>
          {!pn.capacityLine && pn.opts?.showValues!==false && periodValues}
          {v.gtSavedEdges?.map((x,i)=><line key={i} data-testid="saved-panel-bound" x1={x} x2={x} y1={0} y2={pn.h} stroke="#d00" strokeDasharray="5 4" shapeRendering="crispEdges"/>)}
          {v.gtDd ? <line data-testid={'gantt-panel-dd-' + pn.key} x1={v.gtDd.x} x2={v.gtDd.x} y1="0" y2={pn.h} stroke="var(--bad)" strokeWidth="1" strokeDasharray="4 3" /> : null}
        </svg>
      </div>
    );
  });
  if(!v.gtSavedLayout || !panes.length)return <>{panes}{menu.popup}</>;
  return <>{menu.popup}<SavedPaneStack key={app.state.gantt.layoutId} scrollRef={scrollRef} total={sum}>{panes}</SavedPaneStack></>;
}

/** The red bars of the Resource overloads indicator: right-click (or the context-menu key) on a bar offers the Resource overloads report of that period. */
function OverBars({ pn }) {
  const [menu, setMenu] = React.useState(null);
  React.useEffect(() => { if (!menu) return undefined; const away = () => setMenu(null); document.addEventListener('mousedown', away); return () => document.removeEventListener('mousedown', away); }, [menu]);
  const open = (b, x, y) => setMenu({ b, x, y });
  return (
    <g>
      {pn.overNote ? <text x="8" y={pn.h / 2 + 4} fontSize="10.5" fill="var(--muted)">{pn.overNote}</text> : null}
      {pn.overBars.map(b => (
        <rect key={b.from} data-testid="gantt-over-bar" data-from={b.from} data-to={b.to} x={b.x} y="4" width={b.w} height={pn.h - 8} fill="var(--bad)" tabIndex={0} role="button" aria-label={tr('ws.wc.ov_report')} style={{ cursor: 'context-menu' }}
          onContextMenu={e => { e.preventDefault(); const r = e.currentTarget.ownerSVGElement.getBoundingClientRect(); open(b, e.clientX - r.left, e.clientY - r.top); }}
          onKeyDown={e => { if (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10') || e.key === 'Enter') { e.preventDefault(); pn.onOverMenu(b); } }}><title>{tr('ws.wc.ov_tip')}</title></rect>))}
      {menu ? <foreignObject x={Math.max(0, menu.x)} y={Math.max(0, menu.y - 4)} width="220" height="34"><div role="menu" style={{ background: 'var(--panel)', border: '1px solid var(--line-2)', borderRadius: 6, padding: 3, boxShadow: '0 4px 14px color-mix(in srgb, var(--ink) 20%, transparent)' }}>
        <button type="button" role="menuitem" data-testid="gantt-over-report" className="btn" style={{ width: '100%', textAlign: 'start' }} onMouseDown={e => e.stopPropagation()} onClick={() => { pn.onOverMenu(menu.b); setMenu(null); }}>{tr('ws.wc.ov_report')}</button></div></foreignObject> : null}
    </g>
  );
}
