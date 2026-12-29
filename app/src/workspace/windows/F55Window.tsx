// F55 Diagrams hub: the View > Diagrams list, the activity network with a layered layout and drag-to-link proposals, the predecessor / successor diagram of
// one activity, and the WBS and OBS org charts with roll-ups. The scenes come from workspace/logic/diagrams.js; Export SVG writes the same scene.
// A dragged link is a PROPOSAL (Accept / Reject card with before and after); nothing changes until Accept, and Accept goes through api.commit.
import React from 'react';
import SceneSvgRaw from './SceneSvg.tsx';
const SceneSvg = SceneSvgRaw as any;
import { DIAGRAMS, aoaLayout, layeredLayout, neighbourhood, wbsTree, obsTree, defaultObs, proposeLink, phaseMove, planNeighbour, sceneSvg } from '../logic/diagrams.js';
import { addObsNode, removeObsNode } from '../logic/obsNodes.js';
import { linkTypeFor, planDelete } from '../logic/ganttEdit.js';
import { download } from '../../analysis/quality/xlsx.ts';
import { Seg, Badge, Section, WinFrame, inputStyle, C, mono, useAppRev, useViewer, thStyle, tdStyle } from './c03ui.tsx';
import NotCalculated from './NotCalculated.tsx';
import type { WinApi, WinWindowProps } from './winApi.ts';

const SVG_MIME = 'image/svg+xml';
const safeName = (s: any) => String(s || 'diagram').replace(/[^A-Za-z0-9._-]+/g, '_').slice(0, 60);

export default function F55Window({ api, props }: WinWindowProps) {
  const t = api.t, app = api.app;
  const [liveProject] = useAppRev(api);
  const viewer = useViewer(api);
  const prefs = api.prefs('F55');
  const [view, setView] = React.useState((props && props.view) || 'network');
  const [critOnly, setCritOnly] = React.useState(false);
  const [byPhase, setByPhase] = React.useState(false); // Show WBS: one frame per phase, Shift-drag moves an activity between phases
  const [notation, setNotation] = React.useState(prefs.get('notation', 'aon')); // AON (activity on node) or AOA (activity on arrow)
  const [traceOn, setTraceOn] = React.useState(true);
  const [scale, setScale] = React.useState(1);
  const [coll, setColl] = React.useState({ wbs: prefs.get('collapsed.wbs', []), obs: prefs.get('collapsed.obs', []) });
  const [proposal, setProposal] = React.useState<any>(null);
  const [refusal, setRefusal] = React.useState<any>(null);
  const [focus, setFocus] = React.useState<any>(null);
  const [editObs, setEditObs] = React.useState(false);
  const [nbId, setNbId] = React.useState(props && props.id ? props.id : null);
  const scRef = React.useRef<any>(null);
  const ext = (liveProject && (liveProject as any).ext && (liveProject as any).ext.F55) || {};
  // "Recalculate diagrams automatically" off: the diagrams show the last calculation until the next one (app._calcSnap, set by wsCommit)
  const snap = app._calcSnap || null, project = snap ? snap.project : liveProject;
  const cpm = snap ? snap.cpm : api.cpm();
  const fmt = (d: any) => app.fmtDate(d);
  const sel = (() => { const s = (app as any)!.state.selection; return Array.isArray(s) ? s[0] : s; })();
  const critical = project && cpm ? (snap ? snap.cpm.critical : app.critSet({ kind: 'cpm' })) : new Set();
  const nb = nbId || sel || (project && project.activities[0] && project.activities[0].id);

  React.useEffect(() => { if (props && props.view) setView(props.view); if (props && props.id) { setNbId(props.id); api.select([props.id]); } }, [props && props.view, props && props.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const setCollapsed = (kind: any, ids?: any) => { setColl((c: any) => ({ ...c, [kind]: ids })); prefs.set('collapsed.' + kind, ids); };

  // the trace of the selected activity: its driving chain, the same one the Why? panel shows
  const trace = React.useMemo(() => { try { const m = sel && traceOn ? app.whyModel(sel, 'start') : null; return m ? m.upstream.map((n: any) => n.id) : []; } catch { return []; } }, [sel, traceOn, project, cpm, app.whyReady()]); // eslint-disable-line react-hooks/exhaustive-deps

  const model = React.useMemo(() => {
    if (!project || !cpm || cpm.ok === false) return null;
    if (view === 'network' && notation === 'aoa') return aoaLayout(project, { cpm, critical, fmt, selected: sel });
    if (view === 'network') return layeredLayout(project, ({ cpm: (cpm as any), critical, criticalOnly: critOnly, fmt, selected: sel, trace, byPhase } as any));
    if (view === 'neighbours') return neighbourhood(project, cpm, nb, { fmt, critical });
    if (view === 'wbs') return wbsTree(project, cpm, { fmt, critical, collapsed: new Set((coll as any).wbs), selected: sel });
    if (view === 'obs') return obsTree(project, cpm, ext.obs || null, { fmt, critical, collapsed: new Set((coll as any).obs), selected: sel });
    return null;
  }, [project, cpm, view, critOnly, byPhase, notation, sel, nb, coll, ext.obs, trace]); // eslint-disable-line react-hooks/exhaustive-deps

  const open = (d: any) => {
    if (!d.built) return;
    const o = d.opens;
    if (o.startsWith('F55:')) { setView(o.slice(4)); setProposal(null); setRefusal(null); setFocus(null); }
    else if (o === 'tab:gantt') { app.setState((s: any) => ({ tab: 'gantt', gantt: { ...(s.gantt || {}), view: 'act' } })); }
    else if (o === 'gantt:res') { app.setState((s: any) => ({ tab: 'gantt', gantt: { ...(s.gantt || {}), view: 'res' } })); }
    else if (o === 'tab:dash') api.goTab('dash');
    else if (o === 'F72' || o === 'F72:2d') { if (app.wsOpen) api.open('F72', o === 'F72' ? {} : { tab: '2d' }); else api.toast(t('ws.f55.no_host')); }
  };
  const toTimeScaled = () => app.setState((s: any) => ({ tab: 'timecost', sub: { ...s.sub, timecost: 'network' } }));

  const aoa = view === 'network' && notation === 'aoa';
  const onBox = (b: any) => {
    if (aoa) return; // an AOA box is an event, not an activity
    if (view === 'network' || view === 'neighbours') api.select([b.id]);
    else setFocus(b.meta ? b.meta : null);
  };
  const onDouble = (b: any) => { if (aoa) return; if (view === 'network' || view === 'neighbours') { api.select([b.id]); setNbId(b.id); setView('neighbours'); } };
  const onFold = (b: any) => {
    const kind = view === 'wbs' ? 'wbs' : 'obs', cur = new Set((coll as any)[kind]);
    if (cur.has(b.id)) cur.delete(b.id); else cur.add(b.id);
    setCollapsed(kind, [...cur]);
  };
  const allFold = (collapse: any) => {
    const kind = view === 'wbs' ? 'wbs' : 'obs', root = model && (model as any).root;
    if (!root) return;
    const ids: any = []; const walk = (n: any) => { if (n.children.length) { ids.push(n.id); n.children.forEach(walk); } }; root.children.forEach(walk);
    setCollapsed(kind, collapse ? ids : []);
  };

  const onDragLink = (from: any, to?: any, mods?: any) => {
    setRefusal(null);
    if (viewer) { setRefusal({ reason: 'viewer' }); return; }
    if (byPhase && mods && mods.shift) {
      const m = phaseMove(liveProject, from, to);
      if (!m.ok) { if (m.reason !== 'same') api.toast(t('ws.f55.phase_bad')); return; }
      const res = api.commit(m.project, m.label);
      if (res && res.ok === false) setRefusal({ reason: 'commit', error: res.error }); else api.toast(t('ws.f55.phase_moved', { id: from, phase: m.phase || '·' }));
      return;
    }
    const r = proposeLink(liveProject, from, to, linkTypeFor(mods), { role: api.role() });
    if (r.ok) setProposal(r); else { setProposal(null); setRefusal({ ...r, from, to }); }
  };
  // Preceding and succeeding activities diagram: right-click an activity (Properties, Delete) or empty space (Create preceding / succeeding activity)
  const onContext = (b: any, e?: any) => {
    const done = (r: any) => { if (!r.ok) { api.toast(t('ws.f55.menu_refused')); return null; } const res = api.commit(r.edited, r.label); if (res && res.ok === false) { api.toast(res.error || t('ws.f55.menu_refused')); return null; } return r; };
    const items = b
      ? [{ id: 'props', label: t('ws.f55.m_props'), run: () => api.open('F01', { id: b.id }) },
        ...(viewer ? [] : [{ id: 'color', label: t('ws.f55.m_color'), run: () => setLookId(b.id) }, { id: 'form', label: t('ws.f55.m_form'), run: () => setLookId(b.id) }]),
        { id: 'del', label: t('ws.f55.m_delete'), run: () => { done(planDelete(liveProject, b.id, { role: api.role() })); } }]
      : [{ id: 'pred', label: t('ws.f55.m_pred'), run: () => { const r = done(planNeighbour(liveProject, nb, 'pred', { role: api.role() })); if (r) api.select([r.id]); } },
        { id: 'succ', label: t('ws.f55.m_succ'), run: () => { const r = done(planNeighbour(liveProject, nb, 'succ', { role: api.role() })); if (r) api.select([r.id]); } }];
    api.contextMenu({ x: e.clientX, y: e.clientY, items });
  };
  const accept = () => {
    if (!proposal) return;
    const res = api.commit(proposal.edited, proposal.label);
    if (res && res.ok === false) { setRefusal({ reason: 'commit', error: res.error }); return; }
    setProposal(null);
  };

  const exportSvg = () => {
    if (!model) return;
    const name = ({ network: aoa ? 'activity-network-aoa' : 'activity-network', neighbours: 'predecessors-successors-' + nb, wbs: 'wbs-chart', obs: 'obs-chart' } as any)[view];
    download(safeName(project.name) + '-' + name + '.svg', sceneSvg(model.scene, { title: (project.name || '') + ' · ' + t('ws.f55.v_' + view) }), SVG_MIME);
  };
  const fit = () => { const el = scRef.current; if (!el || !model) return; const w = el.clientWidth - 8; setScale(Math.max(0.15, Math.min(1.5, Math.round((w / (model.scene.width + 40)) * 100) / 100))); };
  // a view opens at a readable size: the tree and neighbour diagrams fit the window (never above 100 %), the wide network opens at half size and scrolls
  const fitKey = React.useRef('');
  React.useEffect(() => {
    const el = scRef.current; if (!el || !model || !model.scene.boxes.length) return;
    if (fitKey.current === view) return; fitKey.current = view;
    const w = el.clientWidth - 8, f = Math.round((w / (model.scene.width + 40)) * 100) / 100;
    setScale(view === 'network' ? Math.max(0.5, Math.min(1, f)) : Math.max(0.4, Math.min(1, f)));
  }, [view, !!model]); // eslint-disable-line react-hooks/exhaustive-deps

  // OBS structure editing: the nodes are saved on the project (ext.F55.obs)
  const obsNodes = (ext.obs && ext.obs.nodes) || null;
  const saveObs = (nodes: any, label?: any) => { if (!viewer) api.setExt('F55', { ...ext, obs: { nodes } }, label || t('ws.f55.obs_edit')); };
  const startObs = () => { if (!obsNodes) saveObs(defaultObs(liveProject).nodes, t('ws.f55.obs_make')); setEditObs(true); };
  const patchNode = (id: any, patch?: any) => saveObs(obsNodes.map((n: any) => (n.id === id ? { ...n, ...patch } : n)));
  const addNode = (opts: any = {}) => { const r = addObsNode(obsNodes, { name: t('ws.f55.obs_new') + ' ' + (obsNodes.length), ...opts }); if (r.ok) saveObs(r.nodes); return r; };
  const delNode = (id: any) => { const r = removeObsNode(obsNodes, id); if (r.ok) saveObs(r.nodes); };
  // OBS chart: right-click a department (New department same level / one level lower, Properties, Delete)
  const onObsContext = (b: any, e?: any) => {
    if (!b || !obsNodes || viewer) return;
    const root = b.id === obsNodes[0].id;
    const items = [{ id: 'obs-same', label: t('ws.f55.m_dept_same'), run: () => addNode({ sameLevelAs: b.id }) },
      { id: 'obs-sub', label: t('ws.f55.m_dept_sub'), run: () => addNode({ under: b.id }) },
      { id: 'obs-props', label: t('ws.f55.m_props'), run: () => { setEditObs(true); setTimeout(() => { const el = document.querySelector('[data-testid="f55-obs-name-' + b.id + '"]'); if (el) (el as any).focus(); }, 0); } },
      ...(root ? [] : [{ id: 'obs-del', label: t('ws.f55.m_delete'), run: () => delNode(b.id) }])];
    api.contextMenu({ x: e.clientX, y: e.clientY, items });
  };
  const toggleRes = (id: any, rid?: any) => patchNode(id, { resources: (() => { const n = obsNodes.find((x: any) => x.id === id); const has = (n.resources || []).includes(rid); return has ? n.resources.filter((x: any) => x !== rid) : [...(n.resources || []), rid]; })() });
  const resetObs = () => { if (!viewer) { const e = { ...ext }; delete e.obs; api.setExt('F55', e, t('ws.f55.obs_reset')); setEditObs(false); } };

  const entries = DIAGRAMS;
  const active = (d: any) => d.opens && d.opens.startsWith('F55:') && d.opens.slice(4) === (view === 'neighbours' ? 'network' : view);
  const th = { ...thStyle, textAlign: 'left' }, td = { ...tdStyle, textAlign: 'left', fontFamily: 'inherit', fontSize: 12 };
  // Color / Form of an activity box on the network and the preceding / succeeding diagrams: ext.F55.look[id] = { fill, form } (Spider help: activity pop-up menu)
  const look = ext.look || {}, [lookId, setLookId] = React.useState<any>(null), [grid, setGrid] = React.useState(false);
  const FORMS = { round: 6, square: 0, pill: 14 };
  const setLook = (id: any, patch?: any) => { const o = { ...(look[id] || {}), ...patch }, l = { ...look }; if (!o.fill && !o.form) delete l[id]; else l[id] = o; api.setExt('F55', { ...ext, look: l }, t('ws.f55.look_label')); };
  const sc0 = model ? model.scene : null;
  const sc = sc0 && Object.keys(look).length ? { ...sc0, boxes: sc0.boxes.map((b: any) => (look[b.id] && !b.frame ? { ...b, fill: look[b.id].fill, rx: look[b.id].form ? (FORMS as any)[look[b.id].form] : undefined } : b)) } : sc0;
  const fmtDelta = (n: any) => (n > 0 ? '+' : '') + n;

  return (
    <WinFrame testid="f55-window">
      <div style={{ flex: 1, minHeight: 0, display: 'grid', gridTemplateColumns: '216px 1fr' }}>
        <nav data-testid="f55-list" style={{ borderRight: '1px solid ' + C.line, background: C.card, overflow: 'auto', padding: '10px 8px' }}>
          <div style={{ fontFamily: mono, fontSize: 9.5, letterSpacing: '.12em', color: C.muted, padding: '2px 8px 6px' }}>{t('ws.f55.list_title')}</div>
          {entries.map((d: any, i?: any) => (d.sep ? <div key={'s' + i} style={{ borderTop: '1px solid ' + C.line2, margin: '6px 8px' }} /> : (
            <button key={d.id} type="button" data-testid={'f55-d-' + d.id} data-built={d.built ? '1' : '0'} data-active={active(d) ? '1' : '0'} disabled={!d.built} onClick={() => open(d)}
              title={d.built ? '' : t('ws.f55.gated_' + d.gated, { story: d.story })}
              style={{ display: 'flex', width: '100%', alignItems: 'center', gap: 8, textAlign: 'left', padding: '6px 8px', border: 'none', borderRadius: 6, cursor: d.built ? 'pointer' : 'default', background: active(d) ? 'var(--track)' : 'transparent', color: d.built ? C.text : C.dim, font: 'inherit', fontSize: 12.5 }}>
              <span style={{ flex: 1 }}>{t('ws.f55.d_' + d.id)}</span>
              <span style={{ fontFamily: mono, fontSize: 9, color: d.built ? C.green : C.dim }}>{d.built ? (d.opens && d.opens.startsWith('F55:') ? t('ws.f55.here') : t('ws.f55.opens')) : t('ws.f55.gated')}</span>
            </button>)))}
          <div style={{ fontSize: 11, color: C.muted, padding: '10px 8px 0', lineHeight: 1.4 }}>{t('ws.f55.list_note')}</div>
          <div data-testid="f55-selection" style={{ margin: '12px 8px 0', padding: '8px 10px', background: 'var(--surface)', border: '1px solid ' + C.line2, borderRadius: 6, fontSize: 11.5 }}>
            <div style={{ fontFamily: mono, fontSize: 9.5, letterSpacing: '.1em', color: C.muted }}>{t('ws.f55.selection')}</div>
            {sel ? <div><b style={{ fontFamily: mono }}>{sel}</b> {((project && project.activities.find((a: any) => a.id === sel)) || {}).name}</div> : <div style={{ color: C.muted }}>{t('ws.f55.no_selection')}</div>}
            <div style={{ color: C.muted, marginTop: 3 }}>{t('ws.f55.selection_note')}</div>
          </div>
        </nav>

        <div style={{ display: 'flex', flexDirection: 'column', minWidth: 0, minHeight: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 12px', background: C.card, borderBottom: '1px solid ' + C.line, flexWrap: 'wrap' }}>
            <Seg testid="f55-view" value={view} onChange={(v: any) => { setView(v); setProposal(null); setRefusal(null); setFocus(null); }} options={[{ value: 'network', label: t('ws.f55.v_network') }, { value: 'neighbours', label: t('ws.f55.v_neighbours') }, { value: 'wbs', label: t('ws.f55.v_wbs') }, { value: 'obs', label: t('ws.f55.v_obs') }]} />
            {view === 'network' ? (
              <>
                <Seg testid="f55-layout" value="layered" onChange={(v: any) => { if (v === 'time') toTimeScaled(); }} options={[{ value: 'layered', label: t('ws.f55.layout_layered') }, { value: 'time', label: t('ws.f55.layout_time'), title: t('ws.f55.layout_time_title') }]} />
                <Seg testid="f55-notation" value={notation} onChange={(v: any) => { setNotation(v); prefs.set('notation', v); setProposal(null); setRefusal(null); }} options={[{ value: 'aon', label: 'AON', title: t('ws.f55.aon_title') }, { value: 'aoa', label: 'AOA', title: t('ws.f55.aoa_title') }]} />
                <button type="button" className={'pill' + (byPhase ? ' on' : '')} aria-pressed={byPhase} disabled={aoa} data-testid="f55-show-wbs" title={t('ws.f55.show_wbs_title')} onClick={() => setByPhase((v: any) => !v)}>{t('ws.f55.show_wbs')}</button>
                <button type="button" className={'pill' + (critOnly ? ' on' : '')} aria-pressed={critOnly} disabled={aoa} data-testid="f55-crit-only" onClick={() => setCritOnly((v: any) => !v)}>{t('ws.f55.crit_only')}</button>
                <button type="button" className={'pill' + (traceOn ? ' on' : '')} aria-pressed={traceOn} disabled={aoa || !sel} data-testid="f55-trace" title={t('ws.f55.trace_title')} onClick={() => setTraceOn((v: any) => !v)}>{t('ws.f55.trace', { id: sel || '' })}</button>
              </>
            ) : null}
            {view === 'neighbours' ? (
              <select data-testid="f55-nb" style={{ ...inputStyle, maxWidth: 260 }} value={nb || ''} onChange={(e: any) => { setNbId(e.target.value); api.select([e.target.value]); }}>
                {(project ? project.activities : []).map((a: any) => <option key={a.id} value={a.id}>{a.id} {a.name}</option>)}
              </select>
            ) : null}
            {view === 'neighbours' ? (
              <>
                <button type="button" className="btn" data-testid="f55-general" title={t('ws.f55.general_title')} onClick={() => { setLookId(null); fit(); }}>{t('ws.f55.general')}</button>
                <button type="button" className="btn" data-testid="f55-unselect" onClick={() => api.select([])}>{t('ws.f55.unselect')}</button>
                <button type="button" className={'pill' + (grid ? ' on' : '')} aria-pressed={grid} data-testid="f55-grid" onClick={() => setGrid((v: any) => !v)}>{t('ws.f55.grid')}</button>
              </>
            ) : null}
            {view === 'wbs' || view === 'obs' ? (
              <>
                <button type="button" className="btn" data-testid="f55-collapse" onClick={() => allFold(true)}>{t('ws.f55.collapse_all')}</button>
                <button type="button" className="btn" data-testid="f55-expand" onClick={() => allFold(false)}>{t('ws.f55.expand_all')}</button>
              </>
            ) : null}
            {view === 'obs' ? <button type="button" className={'pill' + (editObs ? ' on' : '')} data-testid="f55-obs-edit" aria-pressed={editObs} onClick={() => (editObs ? setEditObs(false) : startObs())} disabled={viewer && !obsNodes}>{t('ws.f55.obs_edit')}</button> : null}
            <span style={{ flex: 1 }} />
            {viewer ? <Badge tone="warn" testid="f55-viewer">{t('ws.f55.viewer')}</Badge> : null}
            <button type="button" className="btn" data-testid="f55-zoom-out" onClick={() => setScale((s: any) => Math.max(0.15, Math.round((s - 0.1) * 100) / 100))}>−</button>
            <span data-testid="f55-zoom" style={{ fontFamily: mono, fontSize: 11, minWidth: 38, textAlign: 'center' }}>{Math.round(scale * 100)}%</span>
            <button type="button" className="btn" data-testid="f55-zoom-in" onClick={() => setScale((s: any) => Math.min(3, Math.round((s + 0.1) * 100) / 100))}>+</button>
            <button type="button" className="btn" data-testid="f55-fit" onClick={fit}>{t('ws.f55.fit')}</button>
            <button type="button" className="btn ink" data-testid="f55-export" onClick={exportSvg} disabled={!model}>↓ SVG</button>
          </div>

          {lookId ? (
            <div data-testid="f55-look" role="group" aria-label={t('ws.f55.look_title', { id: lookId })} style={{ padding: '6px 14px', background: C.card, borderBottom: '1px solid ' + C.line2, display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', fontSize: 12 }}>
              <b style={{ fontFamily: mono }}>{lookId}</b>
              <label>{t('ws.f55.look_color')} <input type="color" data-testid="f55-look-color" value={(look[lookId] && look[lookId].fill) || '#ffffff'} onChange={(e: any) => setLook(lookId, { fill: e.target.value })} /></label>
              <label>{t('ws.f55.look_form')} <select data-testid="f55-look-form" style={inputStyle} value={(look[lookId] && look[lookId].form) || ''} onChange={(e: any) => setLook(lookId, { form: e.target.value })}><option value="">{t('ws.f55.form_default')}</option>{Object.keys(FORMS).map((k: any) => <option key={k} value={k}>{t('ws.f55.form_' + k)}</option>)}</select></label>
              <button type="button" className="btn" data-testid="f55-look-reset" onClick={() => setLook(lookId, { fill: '', form: '' })}>{t('ws.f55.look_reset')}</button>
              <button type="button" className="btn ghost" onClick={() => setLookId(null)}>{t('ws.f55.look_close')}</button>
            </div>
          ) : null}
          {snap ? (
            <div data-testid="f55-stale" role="status" style={{ padding: '6px 14px', background: 'var(--warn-soft)', color: 'var(--warn-ink)', borderBottom: '1px solid ' + C.line2, fontSize: 12, display: 'flex', gap: 10, alignItems: 'center' }}>
              <span>{t('ws.f55.stale')}</span>
              <button type="button" className="btn" data-testid="f55-recalc" onClick={() => import('./F10Window.jsx').then((m: any) => m.calcCommand(api, 'cpm'))}>{t('ws.f55.recalc')}</button>
            </div>
          ) : null}
          <div ref={scRef} data-testid="f55-canvas" style={{ flex: 1, minHeight: 0, overflow: 'auto', background: 'var(--panel)', padding: 4 }}>
            {sc && sc.boxes.length ? (<SceneSvg scene={sc} scale={scale} prefix="dg" onClick={onBox} onDouble={onDouble} onFold={onFold} onDragLink={view === 'network' && !aoa ? onDragLink : null} onContext={view === 'neighbours' || view === 'network' ? onContext : view === 'obs' && obsNodes && !viewer ? onObsContext : null} canDrag={!viewer} title={null} grid={grid} /> as any) : !cpm && project ? <NotCalculated api={api} /> : <div style={{ padding: 20, color: C.muted }} data-testid="f55-empty">{t('ws.f55.empty')}</div>}
          </div>

          {proposal ? (
            <div data-testid="f55-proposal" style={{ borderTop: '1px solid ' + C.line2, background: 'var(--surface)', padding: '10px 14px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
                <b>{t('ws.f55.proposal')}</b>
                <span data-testid="f55-proposal-text" style={{ fontFamily: mono, fontSize: 12 }}>{t(proposal.changed ? 'ws.f55.change_link' : 'ws.f55.add_link', { from: proposal.from, to: proposal.to, type: proposal.type })}</span>
                <span style={{ flex: 1 }} />
                <button type="button" className="btn primary" data-testid="f55-accept" onClick={accept}>{t('ws.f55.accept')}</button>
                <button type="button" className="btn" data-testid="f55-reject" onClick={() => setProposal(null)}>{t('ws.f55.reject')}</button>
              </div>
              <table style={{ borderCollapse: 'collapse', marginTop: 6 }}>
                <thead><tr><th style={th} /><th style={th}>{t('ws.f55.before')}</th><th style={th}>{t('ws.f55.after')}</th><th style={th} /></tr></thead>
                <tbody>
                  <tr data-testid="f55-p-start"><td style={td}>{proposal.to} {t('ws.f55.start')}</td><td style={{ ...td, fontFamily: mono }}>{fmt(proposal.before.start)}</td><td style={{ ...td, fontFamily: mono, fontWeight: 700 }}>{fmt(proposal.after.start)}</td><td style={{ ...td, color: C.muted }}>{proposal.delta.start ? fmtDelta(proposal.delta.start) + ' d' : ''}</td></tr>
                  <tr data-testid="f55-p-tf"><td style={td}>{proposal.to} {t('ws.f55.tf')}</td><td style={{ ...td, fontFamily: mono }}>{proposal.before.tf} wd</td><td style={{ ...td, fontFamily: mono, fontWeight: 700 }}>{proposal.after.tf} wd</td><td style={td} /></tr>
                  <tr data-testid="f55-p-finish"><td style={td}>{t('ws.f55.finish')}</td><td style={{ ...td, fontFamily: mono }}>{fmt(proposal.before.finish)}</td><td style={{ ...td, fontFamily: mono, fontWeight: 700 }}>{fmt(proposal.after.finish)}</td><td style={{ ...td, color: C.muted }}>{proposal.delta.finishWd ? fmtDelta(proposal.delta.finishWd) + ' wd' : ''}</td></tr>
                </tbody>
              </table>
              <div style={{ fontSize: 11.5, color: C.green, marginTop: 4 }}>✓ {t('ws.f55.no_cycle')}</div>
            </div>
          ) : null}
          {refusal ? (
            <div data-testid="f55-refusal" role="alert" style={{ borderTop: '1px solid ' + C.line2, background: 'var(--bad-soft)', color: 'var(--bad-ink)', padding: '8px 14px', fontSize: 12 }}>
              {refusal.reason === 'loop' ? t('ws.f55.r_loop', { path: refusal.path.join(' → ') }) : t('ws.f55.r_' + refusal.reason, { from: refusal.from, to: refusal.to, error: refusal.error || '' })}
              <button type="button" className="btn ghost sm" style={{ marginLeft: 10 }} onClick={() => setRefusal(null)}>×</button>
            </div>
          ) : null}

          <div style={{ borderTop: '1px solid ' + C.line, padding: '6px 14px', fontSize: 11.5, color: C.soft, display: 'flex', gap: 14, flexWrap: 'wrap', alignItems: 'center', background: C.card }} data-testid="f55-status">
            {aoa && model ? <><span data-testid="f55-aoa-note">{t('ws.f55.aoa_note', { events: (model as any).events.length, arrows: (model as any).arrows.length - (model as any).dummies, dummies: (model as any).dummies })}</span><span style={{ color: 'var(--bad-ink)' }}>■ {t('ws.f55.legend_crit')}</span><span>- - {t('ws.f55.legend_dummy')}</span></> : null}
            {view === 'network' && !aoa && model ? <><span data-testid="f55-shown">{t('ws.f55.shown', { n: (model as any).shown, total: (model as any).total })}</span><span>{t('ws.f55.rank_note')}</span><span style={{ color: '#B4451F' }}>■ {t('ws.f55.legend_crit')}</span><span>■ {t('ws.f55.legend_normal')}</span><span>- - {t('ws.f55.legend_ss')}</span><span>{t('ws.f55.drag_hint')}</span></> : null}
            {view === 'neighbours' && model ? <span data-testid="f55-notes">{(model as any).notes.join(' · ')}</span> : null}
            {view === 'wbs' && model ? <span data-testid="f55-wbs-note">{t('ws.f55.wbs_note', { n: (model as any).phases, cost: String(Math.round((model as any).root.roll.cost)) })}</span> : null}
            {view === 'obs' && model ? <span data-testid="f55-obs-note">{t('ws.f55.obs_note', { n: (model as any).root.children.length })}{(model as any).orphans.length ? ' · ' + t('ws.f55.obs_orphans', { list: (model as any).orphans.join(', ') }) : ''}</span> : null}
          </div>

          {(view === 'wbs' || view === 'obs') && focus && focus.ids ? (
            <div data-testid="f55-focus" style={{ borderTop: '1px solid ' + C.line, padding: '6px 14px', background: 'var(--surface)', fontSize: 12 }}>
              <b>{focus.name}</b> · {focus.ids.length} {t('ws.f55.activities')}:{' '}
              {focus.ids.slice(0, 40).map((id: any) => <button key={id} type="button" className="btn ghost sm" data-testid={'f55-chip-' + id} style={{ fontFamily: mono, padding: '0 5px', marginRight: 2 }} onClick={() => api.select([id])}>{id}</button>)}
            </div>
          ) : null}

          {view === 'obs' && editObs && obsNodes ? (
            <div data-testid="f55-obs-editor" style={{ borderTop: '1px solid ' + C.line2, background: 'var(--surface)', padding: '8px 14px', maxHeight: 230, overflow: 'auto' }}>
              <Section title={t('ws.f55.obs_structure')} hint={t('ws.f55.obs_hint')} right={<><button type="button" className="btn" data-testid="f55-obs-add" disabled={viewer} onClick={() => addNode()}>+ {t('ws.f55.obs_add')}</button> <button type="button" className="btn ghost" data-testid="f55-obs-reset" disabled={viewer} onClick={resetObs}>{t('ws.f55.obs_reset')}</button></>}>
                <table style={{ borderCollapse: 'collapse', width: '100%' }}>
                  <thead><tr><th style={th}>{t('ws.f55.obs_name')}</th><th style={th}>{t('ws.f55.obs_person')}</th><th style={th}>{t('ws.f55.obs_parent')}</th><th style={th}>{t('ws.f55.obs_resources')}</th><th style={th} /></tr></thead>
                  <tbody>{obsNodes.map((n: any, i?: any) => (
                    <tr key={n.id} data-testid={'f55-obs-row-' + n.id}>
                      <td style={td}><input style={{ ...inputStyle, width: 170 }} data-testid={'f55-obs-name-' + n.id} defaultValue={n.name} key={n.id + n.name} disabled={viewer} onBlur={(e: any) => { if (e.target.value && e.target.value !== n.name) patchNode(n.id, { name: e.target.value }); }} /></td>
                      <td style={td}><input style={{ ...inputStyle, width: 170 }} data-testid={'f55-obs-person-' + n.id} placeholder={t('ws.f55.obs_person_ph')} defaultValue={n.person || ''} key={n.id + (n.person || '')} disabled={viewer} onBlur={(e: any) => { if (e.target.value !== (n.person || '')) patchNode(n.id, { person: e.target.value }); }} /></td>
                      <td style={td}>{i === 0 ? '—' : <select style={inputStyle} data-testid={'f55-obs-parent-' + n.id} value={n.parent || obsNodes[0].id} disabled={viewer} onChange={(e: any) => patchNode(n.id, { parent: e.target.value })}>{obsNodes.filter((x: any) => x.id !== n.id).map((x: any) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>}</td>
                      <td style={td}>{project.resources.map((r: any) => <label key={r.id} style={{ marginRight: 6, fontFamily: mono, fontSize: 10.5, whiteSpace: 'nowrap' }}><input type="checkbox" data-testid={'f55-obs-res-' + n.id + '-' + r.id} checked={(n.resources || []).includes(r.id)} disabled={viewer} onChange={() => toggleRes(n.id, r.id)} /> {r.id}</label>)}</td>
                      <td style={td}>{i === 0 ? null : <button type="button" className="btn ghost" data-testid={'f55-obs-del-' + n.id} disabled={viewer} onClick={() => delNode(n.id)} title={t('ws.f55.obs_del')}>×</button>}</td>
                    </tr>))}</tbody>
                </table>
              </Section>
            </div>
          ) : null}
        </div>
      </div>
    </WinFrame>
  );
}
