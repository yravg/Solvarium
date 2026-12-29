// The selector bar (F20): object view, structure, layout (with its menu), time scale, current phase, level.
import React, { useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { normalizeSettings } from '../../analysis/gantt/settings.js';
import { objectViews, structures, maxLevel, currentPhase, SCALE, scaleIndex } from '../logic/selectorBar.js';
import { bus } from '../logic/viewBus.js';
import { DEFAULT_COLS } from '../logic/tableEngine.js';
import * as LA from './layoutActions.ts';
import type { LayoutActionsApi } from './layoutActions.ts';
import { formatToolbarTip } from '../../onboarding/p6Tooltips.js';
import { promptDialog } from '../../util/appDialog.ts';

export interface SelectorBarProps {
  api: LayoutActionsApi & Record<string, any>;
  compact?: boolean;
  inline?: boolean;
  tableView?: string;
  onTableView?: (view: string) => void;
  onManage?: () => void;
  onMsg?: (msg: string) => void;
}

const tableOf: Record<string, string | null> = { act: 'activities', res: 'assignments', mat: null };

export default function SelectorBar({ api, compact, inline, tableView, onTableView, onManage, onMsg }: SelectorBarProps) {
  const T = (k: string, v?: Record<string, any>): string => api.t('ws.f20.' + k, v);
  const [menu, setMenu] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const project = api.project();
  if (!project) return null;
  const app: Record<string, any> = api.app || {}, gs = normalizeSettings((app.state && app.state.gantt) || {});
  const view: string = tableView ? (tableView === 'assignments' ? 'res' : 'act') : (app.state && app.state.gantt && app.state.gantt.view) || 'act';
  const st: any[] = structures(project), lv: number = maxLevel(project);
  const prefs = api.prefs('F09');
  const tblKey = 'table.' + (tableView || 'activities');
  const tbl = bus.get(tblKey) || prefs.get(tblKey, null) || {};
  const structure: string = tableView ? (tbl.structure || 'wbs') : gs.structure;
  const level: number | null | undefined = tableView ? tbl.level : gs.expandLevel;
  const ls: any[] = LA.layouts(api), curId: string = LA.currentId(api), cur = ls.find((l: any) => l.id === curId);
  const msg = (m: string) => onMsg && onMsg(m);
  const setTable = (patch: Record<string, any>) => {
    for (const v of ['activities', 'assignments', 'links']) {
      const key = 'table.' + v, t = bus.get(key) || prefs.get(key, null) || (v === 'activities' ? { cols: DEFAULT_COLS.activities.map((id: string) => ({ id })), structure: 'wbs' } : null);
      if (!t) continue;
      const next = { ...t, ...patch }; prefs.set(key, next); bus.set(key, next);
    }
  };
  const setView = (v: string) => { if (app.gtSet) app.gtSet('view', v); const tv = tableOf[v]; if (onTableView && tv) onTableView(tv); };
  const setStructure = (id: string) => { const s = st.find((x: any) => x.id === id); if (!s || !s.available) return; if (!s.tableOnly && app.gtSet) app.gtSet('structure', id); setTable({ structure: id, collapsed: {} }); };
  const setLevel = (n: number | null) => { if (app.gtSet) app.gtSet('expandLevel', n); setTable({ level: n, collapsed: {} }); };
  const zi = scaleIndex(gs.zoom);
  const setZoom = (i: number) => { const z = SCALE[Math.max(0, Math.min(SCALE.length - 1, i))]; if (app.gtSetZoom) app.gtSetZoom(z.id); };
  const phase = currentPhase(project, api.cpm(), api.selection()[0], app.actMap && app.actMap());
  const run = async <R,>(fn: () => R | Promise<R>): Promise<R | null> => { try { const r = await fn(); setMenu(false); return r; } catch (e: any) { msg(e.message); setMenu(false); return null; } };
  const ask = (q: string, d: string) => promptDialog({ title: api.t('ws.dlg.layout_name_title'), message: q, defaultValue: d, confirmLabel: api.t('ws.dlg.save'), testid: 'f20-name' });
  const admin = LA.isAdmin(api);
  const box = (label: string, node: ReactNode, testid?: string) => (<div className="c01-sel" data-testid={testid}><span className="c01-lbl">{label}</span>{node}</div>);
  const moved = compact && !tableView;
  return (
    <div className={'c01-selbar' + (compact ? ' compact' : '') + (inline ? ' inline' : '')} data-testid={compact ? 'f20-bar-compact' : 'f20-bar'}>
      {moved ? null : box(T('object_view'), <select className="c01-in" value={view} data-testid="f20-view" aria-label={T('object_view')} onChange={e => setView(e.target.value)}>{objectViews(project).map((v: any) => <option key={v.id} value={v.id} disabled={!v.available}>{T('ov_' + v.id) + (v.available ? '' : ' — ' + v.reason)}</option>)}</select>)}
      {moved ? null : box(T('structure'), <select className="c01-in" value={structure} data-testid="f20-structure" aria-label={T('structure')} onChange={e => setStructure(e.target.value)}>{st.map((s: any) => <option key={s.id} value={s.id} disabled={!s.available}>{s.label + (s.available ? '' : ' — ' + s.reason)}</option>)}</select>)}
      {box(T('layout'), (
        <span className="c01-row" style={{ flexWrap: 'nowrap', gap: 4, position: 'relative' }}>
          <select className="c01-in" value={curId} data-testid="f20-layout" title={api.t('ws.tipfix.layout')} onChange={e => { if (e.target.value) { LA.applyLayout(api, e.target.value); msg(T('loaded')); } }}>
            <option value="">{T('current_view')}</option>
            {ls.map((l: any) => <option key={l.id} value={l.id}>{l.name + (l.builtin ? ' · ' + T('builtin') : l.scope === 'project' ? ' · ' + T('project') : '')}</option>)}
          </select>
          {cur ? <span className={'c01-chip' + (cur.scope === 'project' ? ' ink' : '')}>{cur.builtin ? T('builtin') : T(cur.scope)}</span> : null}
          <button type="button" className="btn sm" aria-haspopup="menu" aria-expanded={menu ? 'true' : 'false'} aria-label={formatToolbarTip('f20:layout-menu', api.t('ws.a11y.layout_menu'))} title={formatToolbarTip('f20:layout-menu', api.t('ws.a11y.layout_menu'))} data-testid="f20-layout-menu" onClick={() => setMenu(!menu)}>▾</button>
          {menu ? <div className="c01-menu" role="menu" style={{ top: 34, right: 0, minWidth: 280 }} onMouseLeave={() => setMenu(false)} data-testid="f20-menu">
            <div className="c01-muted" style={{ padding: '4px 9px' }}>{cur ? T('owner', { o: cur.owner }) : T('current_view')}</div>
            <button type="button" disabled={!cur || cur.builtin || cur.scope !== 'user'} data-testid="f20-save-current" onClick={() => run(() => { LA.saveAs(api, { mode: 'current' }); msg(T('saved')); })}>{T('save_current')}<kbd>Ctrl+S</kbd></button>
            <button type="button" data-testid="f20-save-new" onClick={() => run(async () => { const n = await ask(T('name_prompt'), cur ? cur.name + ' (copy)' : 'My layout'); if (n) { LA.saveAs(api, { mode: 'new', name: n }); msg(T('saved')); } })}>{T('save_new')}</button>
            {ls.filter((l: any) => !l.builtin && l.scope === 'user' && l.owner === LA.scopeOf(api).user && l.id !== curId).map((l: any) => <button type="button" key={l.id} onClick={() => run(() => { LA.saveAs(api, { mode: 'existing', targetId: l.id }); msg(T('saved')); })}>{T('save_existing', { n: l.name })}</button>)}
            <hr />
            <button type="button" onClick={() => { setMenu(false); fileRef.current && fileRef.current.click(); }}>{T('load_file')}</button>
            <button type="button" data-testid="f20-save-file" onClick={() => run(() => { LA.toFile(api, curId); msg(T('file_saved')); })}>{T('save_file')}<kbd>.json</kbd></button>
            <hr />
            <button type="button" disabled={!cur || cur.builtin || (cur.scope === 'project' && !admin)} data-testid="f20-rename" onClick={() => run(async () => { const n = await ask(T('name_prompt'), cur.name); if (n) { LA.rename(api, cur.id, n); msg(T('renamed')); } })}>{T('rename')}<kbd>F2</kbd></button>
            <button type="button" disabled={!cur || cur.builtin || cur.scope !== 'user'} data-testid="f20-delete" onClick={() => run(() => { LA.remove(api, cur.id); msg('Deleted'); })}>Delete layout</button>
            <button type="button" disabled={!admin} title={admin ? '' : T('admin_only')} data-testid="f20-publish" onClick={() => run(async () => { const n = await ask(T('name_prompt'), cur ? cur.name : 'Team layout'); if (n) { LA.saveAs(api, { scope: 'project', name: n }); msg(T('published')); } })}>{T('publish')}</button>
            {onManage ? <><hr /><button type="button" onClick={() => { setMenu(false); onManage(); }}>{T('manage')}</button></> : null}
          </div> : null}
          <input ref={fileRef} type="file" accept=".json,application/json" style={{ display: 'none' }} data-testid="f20-file" onChange={e => { const f = e.target.files && e.target.files[0]; if (f) f.text().then((t: string) => { try { LA.fromFile(api, t); msg(T('file_loaded')); } catch (er: any) { msg(er.message); } }); e.target.value = ''; }} />
        </span>), 'f20-layout-box')}
      {inline ? box(T('level'), <select className="c01-in" value={level == null ? '' : level} data-testid="f20-level-select" aria-label={T('level')} title={T('level') + ' (Alt+1..9)'} onChange={e => setLevel(e.target.value ? +e.target.value : null)}>
        {Array.from({ length: Math.min(9, lv) }, (_, i) => i + 1).map(n => <option key={n} value={n}>{n}</option>)}<option value="">{T('all')}</option>
      </select>, 'f20-level-box') : null}
      {!compact ? box(T('time_scale'), (
        <span className="c01-row" style={{ flexWrap: 'nowrap', gap: 4 }}>
          <button type="button" className="btn sm ghost" aria-label={formatToolbarTip('f20:zoom-in', T('finer'))} title={formatToolbarTip('f20:zoom-in', T('finer'))} onClick={() => setZoom(zi - 1)}>◀</button>
          <input type="range" min={0} max={SCALE.length - 1} value={zi} aria-label={T('time_scale')} data-testid="f20-scale" onChange={e => setZoom(+e.target.value)} style={{ width: 110 }} />
          <button type="button" className="btn sm ghost" aria-label={formatToolbarTip('f20:zoom-out', T('coarser'))} title={formatToolbarTip('f20:zoom-out', T('coarser'))} onClick={() => setZoom(zi + 1)}>▶</button>
          <b data-testid="f20-zoom">{T('z_' + (SCALE[zi] || SCALE[2]).id)}</b>
        </span>)) : null}
      {!compact ? box(T('phase'), <b className="c01-phase" data-testid="f20-phase" title={phase}>{phase || '—'}</b>) : null}
      {moved ? null : box(T('level'), (
        <span className="c01-row" style={{ flexWrap: 'nowrap', gap: 3 }}>
          {Array.from({ length: Math.min(9, lv) }, (_, i) => i + 1).map(n => {
            const lbl = formatToolbarTip('f20:level', T('level') + ' ' + n + ' (Alt+' + n + ')');
            return <button key={n} type="button" className={'c01-lvl' + (level === n ? ' on' : '')} data-testid={'f20-level-' + n} onClick={() => setLevel(n)} aria-label={lbl} title={lbl}>{n}</button>;
          })}
          <button type="button" className={'c01-lvl' + (level == null ? ' on' : '')} data-testid="f20-level-all" aria-label={formatToolbarTip('f20:level-all', T('all'))} title={formatToolbarTip('f20:level-all', T('all'))} onClick={() => setLevel(null)}>{T('all')}</button>
        </span>))}
    </div>
  );
}
