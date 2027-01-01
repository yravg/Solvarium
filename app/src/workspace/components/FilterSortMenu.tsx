// "Filters" and "Sort" menus of the Gantt and Data toolbars (F24 on the real screens).
import React, { useState, useEffect } from 'react';
import { tr } from '../../i18n/index.ts';
import { useC01Css } from './c01css.ts';
import { useBus, bus } from './useBus.js';
import { savedRows, filterState, hiddenCount, GANTT_SORT, DATA_SORT } from '../logic/filterMenu.ts';
import { recordFilter, undoFilter, redoFilter, clearAllFilters, useFilterHistory } from '../logic/filterHistory.ts';
import { G } from '../shell/glyphs.jsx';
import { usePanels } from '../shell/adapter.js';
import { INSP_PANES } from '../logic/panels.js';
import { dockCount } from '../logic/dockFilter.ts';
import { formatToolbarTip } from '../../onboarding/p6Tooltips.ts';

const Glyph = G as (props: { n: string; s?: number; style?: React.CSSProperties; cls?: string }) => React.ReactElement | null;

export interface FilterSortMenuProps {
  api: Record<string, any>;
  mode?: string;
}

export default function FilterSortMenu({ api, mode }: FilterSortMenuProps) {
  useC01Css();
  const P = usePanels();
  const [fdef] = useBus('filterDef', null);
  const T = (k: string, v?: Record<string, any>): string => api.t('ws.f24.' + k, v);
  const [open, setOpen] = useState<string | null>(null);
  const [filter] = useBus('filter', null);
  const [dataSort] = useBus('sort.activities', null);
  const app = api.app || {}, gantt = mode === 'gantt';
  const hist = useFilterHistory(app);
  const focus = (app.state && app.state.gantt && app.state.gantt.focus) || null;
  useEffect(() => { recordFilter(app); }, [filter, fdef, focus]);
  const project = api.project();
  if (!project) return null;
  const ctx = { E: api.engine(), cpm: api.cpm(), day0: app.startUTC ? app.startUTC() : Date.UTC(2024, 6, 15) };
  const sort: { key: string | null; dir: string } | null = gantt
    ? { key: (app.state && app.state.gantt && app.state.gantt.sortKey) || null, dir: (app.state && app.state.gantt && app.state.gantt.sortDir) || 'asc' }
    : ([] as any[]).concat(dataSort || [])[0] || null;
  const keys: string[][] = gantt ? GANTT_SORT : DATA_SORT;
  const use = (s: any) => {
    const fs = filterState(project, s.def, ctx, s.name); setOpen(null);
    if (!fs) { api.toast(T('nothing')); return; }
    bus.set('filter', fs); bus.set('filterDef', { ...s.def });
  };
  const cancel = () => {
    clearAllFilters(app); setOpen(null);
  };
  const setSort = (key: string | null, dir?: string) => {
    setOpen(null);
    if (gantt) { if (app.gtSet) { app.gtSet('sortKey', key); app.gtSet('sortDir', dir || 'asc'); } } else bus.set('sort.activities', key ? { key, dir: dir || 'asc', col: {} } : null);
  };
  const saved: any[] = savedRows(project, ctx);
  const hidden = hiddenCount(filter, project.activities.length);
  const btn = (id: string, label: string, extra: boolean, ic: string | null) => {
    // the toolbar seat owns the region qualifier so its name never collides with the favourites or inspector controls of the same word
    const tip = formatToolbarTip(id === 's' ? 'fs:sort' : 'fs:filters', label + ' ' + T(id === 's' ? 'q_sort' : 'q_bar'));
    return <button type="button" className={gantt ? 'btn' + (extra ? ' on' : '') : 'btn sm' + (extra ? ' ink' : '')} aria-haspopup="menu" aria-expanded={open === id} title={tip} aria-label={tip} data-testid={'fs-' + id + '-open'} onClick={() => setOpen(open === id ? null : id)}>{ic ? <Glyph n={ic} s={14} /> : null}<span className="lbl">{label}</span>{id === 's' ? <> <Glyph n="chevd" s={11} /></> : null}</button>;
  };
  const insp = P.get('insp'), tab = P.view('insp', app.state && app.state.tab).tab, front = !insp.tabbed || (insp.panes.includes(tab) ? tab : insp.panes[insp.panes.length - 1]) === 'filters', dockOn = insp.open && insp.panes.includes('filters') && front, nf = dockCount(fdef);
  const fTip = formatToolbarTip('fs:filters', T('menu_filters') + ' ' + T('q_bar'));
  const dockBtn = <button type="button" className={'btn' + (filter ? ' on' : '')} aria-pressed={dockOn} title={fTip} aria-label={fTip} data-testid="fs-f-open" onClick={() => app._wsPaneToggle && app._wsPaneToggle(INSP_PANES.indexOf('filters') + 1)}><Glyph n="filter" s={14} /><span className="lbl">{T('menu_filters')}</span>{nf ? <span className="bdg a" data-testid="fs-f-badge">{nf}</span> : null}</button>;
  const clearTip = formatToolbarTip('fs:clear', tr('ws.dk.clear_all'));
  const undoTip = formatToolbarTip('fs:undo', tr('ws.undo.undo'));
  const redoTip = formatToolbarTip('fs:redo', tr('ws.undo.redo'));
  return (
    <span className="c01" style={{ position: 'relative', display: 'inline-flex', gap: 6, alignItems: 'center', height: 'auto', background: 'transparent', flexDirection: 'row' }} data-testid="fs-bar">
      <span style={{ position: 'relative', display: 'inline-flex', alignItems: 'center', gap: 2 }}>
        {gantt ? dockBtn : btn('f', T('menu_filters'), !!filter, 'filter')}
        <button type="button" className="btn icon sm fs-btn-icon" data-testid="fs-f-clear" aria-label={clearTip} title={clearTip} disabled={!hist.canClear} onClick={() => clearAllFilters(app)}><Glyph n="clearf" s={13} /></button>
        <button type="button" className="btn icon sm fs-btn-icon" data-testid="fs-f-undo" aria-label={undoTip} title={undoTip} disabled={!hist.canUndo} onClick={() => undoFilter(app)}><Glyph n="undo" s={13} /></button>
        <button type="button" className="btn icon sm fs-btn-icon" data-testid="fs-f-redo" aria-label={redoTip} title={redoTip} disabled={!hist.canRedo} onClick={() => redoFilter(app)}><Glyph n="redo" s={13} /></button>
        {!gantt && open === 'f' ? (
          <div className="c01-menu" role="menu" style={{ top: 30, left: 0, minWidth: 260, zIndex: 90 }} onMouseLeave={() => setOpen(null)} data-testid="fs-f-menu">
            <button type="button" role="menuitem" data-testid="fs-builder" onClick={() => { setOpen(null); api.open('F24', {}); }}>{T('builder')}<kbd>Alt+F</kbd></button>
            <button type="button" role="menuitem" data-testid="fs-cancel" disabled={!filter} onClick={cancel}>{T('cancel_all')}<kbd>Alt+C</kbd></button>
            <hr />
            <div className="c01-muted" style={{ padding: '2px 9px' }}>{T('saved')}</div>
            {saved.length ? saved.map((s: any) => <button type="button" role="menuitem" key={s.name} data-testid="fs-saved" onClick={() => use(s)}><span>{s.name}</span><span className="c01-muted">{T('n_rows', { n: s.count })}</span></button>) : <div className="c01-muted" style={{ padding: '4px 9px' }}>{T('none_saved')}</div>}
          </div>
        ) : null}
      </span>
      <span style={{ position: 'relative', display: 'flex' }}>
        {btn('s', T('menu_sort'), !!(sort && sort.key), gantt ? 'sort' : null)}
        {open === 's' ? (
          <div className="c01-menu" role="menu" style={{ top: 30, left: 0, minWidth: 220, zIndex: 90 }} onMouseLeave={() => setOpen(null)} data-testid="fs-s-menu">
            <button type="button" role="menuitem" data-testid="fs-sort-initial" onClick={() => setSort(null)}>{T('initial_order')}<kbd>Alt+Shift+O</kbd></button>
            <hr />
            {keys.map(([k, label]) => [
              <button type="button" role="menuitem" key={k + 'a'} data-testid={'fs-sort-' + k + '-asc'} onClick={() => setSort(k, 'asc')}>{label + ' ' + T('asc')}{sort && sort.key === k && sort.dir !== 'desc' ? <span>{'✓'}</span> : null}</button>,
              <button type="button" role="menuitem" key={k + 'd'} data-testid={'fs-sort-' + k + '-desc'} onClick={() => setSort(k, 'desc')}>{label + ' ' + T('desc')}{sort && sort.key === k && sort.dir === 'desc' ? <span>{'✓'}</span> : null}</button>])}
          </div>
        ) : null}
      </span>
      {filter ? <span className="c01-chip ink" data-testid="fs-hidden">{T('hidden', { n: hidden })}<button type="button" aria-label={T('clear')} title={T('clear')} onClick={cancel}>{'×'}</button></span> : null}
    </span>
  );
}
