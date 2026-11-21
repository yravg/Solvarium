// "Filters" and "Sort" menus of the Gantt and Data toolbars (F24 on the real screens): the saved filters of the project with their row
// counts, the filter builder (F24 window), Cancel filters, and the sort of the table. One filter state for every view: the view bus
// 'filter' (F09 table, Data tab) plus the Gantt's own focus (app.showInGantt), so the hidden-rows chip of the Gantt stays the way out.
import React, { useState, useEffect } from 'react';
import { tr } from '../../i18n/index.js';
import { useC01Css } from './c01css.js';
import { useBus, bus } from './useBus.js';
import { savedRows, filterState, hiddenCount, GANTT_SORT, DATA_SORT } from '../logic/filterMenu.js';
import { recordFilter, undoFilter, redoFilter, clearAllFilters, useFilterHistory } from '../logic/filterHistory.js';
import { G } from '../shell/glyphs.jsx';
import { usePanels } from '../shell/adapter.js';
import { INSP_PANES } from '../logic/panels.js';
import { dockCount } from '../logic/dockFilter.js';

export default function FilterSortMenu({ api, mode }) {
  useC01Css();
  const P = usePanels();
  const [fdef] = useBus('filterDef', null);
  const T = (k, v) => api.t('ws.f24.' + k, v);
  const [open, setOpen] = useState(null);
  const [filter] = useBus('filter', null);
  const [dataSort] = useBus('sort.activities', null);
  const app = api.app || {}, gantt = mode === 'gantt';
  const hist = useFilterHistory(app);
  const focus = (app.state && app.state.gantt && app.state.gantt.focus) || null;
  useEffect(() => { recordFilter(app); }, [filter, fdef, focus]);
  const project = api.project();
  if (!project) return null;
  const ctx = { E: api.engine(), cpm: api.cpm(), day0: app.startUTC ? app.startUTC() : Date.UTC(2024, 6, 15) };
  const sort = gantt ? { key: (app.state && app.state.gantt && app.state.gantt.sortKey) || null, dir: (app.state && app.state.gantt && app.state.gantt.sortDir) || 'asc' } : [].concat(dataSort || [])[0] || null; // F09 Then by stores a list: the menu shows its first key
  const keys = gantt ? GANTT_SORT : DATA_SORT;
  const use = (s) => {
    const fs = filterState(project, s.def, ctx, s.name); setOpen(null);
    if (!fs) { api.toast(T('nothing')); return; }
    bus.set('filter', fs); bus.set('filterDef', { ...s.def });
  };
  const cancel = () => {
    clearAllFilters(app); setOpen(null);
  };
  const setSort = (key, dir) => {
    setOpen(null);
    if (gantt) { if (app.gtSet) { app.gtSet('sortKey', key); app.gtSet('sortDir', dir || 'asc'); } } else bus.set('sort.activities', key ? { key, dir: dir || 'asc', col: {} } : null);
  };
  const saved = savedRows(project, ctx);
  const hidden = hiddenCount(filter, project.activities.length);
  const btn = (id, label, extra, ic) => <button type="button" className={gantt ? 'btn' + (extra ? ' on' : '') : 'btn sm' + (extra ? ' ink' : '')} aria-haspopup="menu" aria-expanded={open === id} aria-label={label} data-testid={'fs-' + id + '-open'} onClick={() => setOpen(open === id ? null : id)}>{ic ? <G n={ic} s={14} /> : null}<span className="lbl">{label}</span>{id === 's' ? <> <G n="chevd" s={11} /></> : null}</button>;
  // the Gantt's Filters button is the docked Filters pane's toggle (the rail button); the saved filters, builder (F24) and Cancel stay in that pane
  const insp = P.get('insp'), tab = P.view('insp', app.state && app.state.tab).tab, front = !insp.tabbed || (insp.panes.includes(tab) ? tab : insp.panes[insp.panes.length - 1]) === 'filters', dockOn = insp.open && insp.panes.includes('filters') && front, nf = dockCount(fdef);
  const dockBtn = <button type="button" className={'btn' + (filter ? ' on' : '')} aria-pressed={dockOn} title={T('menu_filters')} aria-label={T('menu_filters')} data-testid="fs-f-open" onClick={() => app._wsPaneToggle && app._wsPaneToggle(INSP_PANES.indexOf('filters') + 1)}><G n="filter" s={14} /><span className="lbl">{T('menu_filters')}</span>{nf ? <span className="bdg a" data-testid="fs-f-badge">{nf}</span> : null}</button>;
  return (
    <span className="c01" style={{ position: 'relative', display: 'inline-flex', gap: 6, alignItems: 'center', height: 'auto', background: 'transparent', flexDirection: 'row' }} data-testid="fs-bar">
      <span style={{ position: 'relative', display: 'inline-flex', alignItems: 'center', gap: 2 }}>
        {gantt ? dockBtn : btn('f', T('menu_filters'), !!filter, 'filter')}
        <button type="button" className="btn icon sm fs-btn-icon" data-testid="fs-f-clear" aria-label={tr('ws.dk.clear_all')} title={tr('ws.dk.clear_all')} disabled={!hist.canClear} onClick={() => clearAllFilters(app)}><G n="clearf" s={13} /></button>
        <button type="button" className="btn icon sm fs-btn-icon" data-testid="fs-f-undo" aria-label={tr('ws.undo.undo')} title={tr('ws.undo.undo')} disabled={!hist.canUndo} onClick={() => undoFilter(app)}><G n="undo" s={13} /></button>
        <button type="button" className="btn icon sm fs-btn-icon" data-testid="fs-f-redo" aria-label={tr('ws.undo.redo')} title={tr('ws.undo.redo')} disabled={!hist.canRedo} onClick={() => redoFilter(app)}><G n="redo" s={13} /></button>
        {!gantt && open === 'f' ? (
          <div className="c01-menu" role="menu" style={{ top: 30, left: 0, minWidth: 260, zIndex: 90 }} onMouseLeave={() => setOpen(null)} data-testid="fs-f-menu">
            <button type="button" role="menuitem" data-testid="fs-builder" onClick={() => { setOpen(null); api.open('F24', {}); }}>{T('builder')}<kbd>Alt+F</kbd></button>
            <button type="button" role="menuitem" data-testid="fs-cancel" disabled={!filter} onClick={cancel}>{T('cancel_all')}<kbd>Alt+C</kbd></button>
            <hr />
            <div className="c01-muted" style={{ padding: '2px 9px' }}>{T('saved')}</div>
            {saved.length ? saved.map(s => <button type="button" role="menuitem" key={s.name} data-testid="fs-saved" onClick={() => use(s)}><span>{s.name}</span><span className="c01-muted">{T('n_rows', { n: s.count })}</span></button>) : <div className="c01-muted" style={{ padding: '4px 9px' }}>{T('none_saved')}</div>}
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
      {filter ? <span className="c01-chip ink" data-testid="fs-hidden">{T('hidden', { n: hidden })}<button type="button" aria-label={T('clear')} onClick={cancel}>{'×'}</button></span> : null}
    </span>
  );
}
