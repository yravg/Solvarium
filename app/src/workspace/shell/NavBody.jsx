// The navigator's content (U03): WBS / OBS tree with counts and critical dots, Views (saved Gantt layouts), Recent. A lazy chunk: the docked panel
// (NavPanel.jsx) loads it when first opened, the floating window U03Window imports it directly.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { tr } from '../../i18n/index.js';
import { G } from './glyphs.jsx';
import { usePanels, criticalIds, selectedIds, projectKey } from './adapter.js';
import * as N from '../logic/navTree.js';
import * as NF from '../logic/navFilters.js';
import { NAV_TABS } from '../logic/panels.js';

const TAB_KEY = { wbs: 'ws.nav.tab_wbs', obs: 'ws.nav.tab_obs', views: 'ws.nav.tab_views', recent: 'ws.nav.tab_recent' };

function useRecent(app) {
  const key = 'recent:' + projectKey(app), pref = app.wsApi().prefs('U03');
  const [list, setList] = useState(() => pref.get(key, []));
  useEffect(() => { setList(pref.get(key, [])); }, [key]);
  const push = (item) => setList(cur => { const next = N.pushRecentItem(cur, item); pref.set(key, next); return next; });
  return [list, push];
}

// v3 Scope row: the Gantt's own focus (gantt.focus, the one showInGantt sets), shown and cleared here.
function Scope({ app }) {
  const f = (app.state.gantt || {}).focus || null, name = f ? (f.label || tr('gantttab.selection')) : tr('ws.v3nav.whole');
  return (
    <div className="ws-nav-scope" role="group" aria-label={tr('ws.v3nav.scope')} data-testid="nav-scope">
      <span className="lab" aria-hidden="true">{tr('ws.v3nav.scope')}</span>
      <span className={'ws-nav-chip' + (f ? ' on' : '')} title={name} data-testid="nav-scope-chip">{name}</span>
      {f ? <button type="button" className="ib" title={tr('ws.v3nav.scope_clear')} aria-label={tr('ws.v3nav.scope_clear')} data-testid="nav-scope-clear" onClick={() => app.setState(s => ({ gantt: { ...(s.gantt || {}), focus: null } }))}><G n="close" s={12} /></button> : null}
    </div>
  );
}

// v3 Saved filters: built-in chips (real Gantt filters) and the user's, stored per project. A chip merges its settings into the Gantt settings.
function Filters({ app }) {
  const key = NF.storageKey(projectKey(app)), gantt = app.state.gantt || {};
  const read = () => { try { return NF.parse(localStorage.getItem(key)); } catch { return []; } };
  const [list, setList] = useState(read), [open, setOpen] = useState(true), [naming, setNaming] = useState(false), [name, setName] = useState('');
  useEffect(() => { setList(read()); }, [key]);
  const persist = (next) => { setList(next); try { localStorage.setItem(key, JSON.stringify(next)); } catch { /* private mode: the chips last for this session */ } };
  const toggle = (f) => app.setState(s => { const g = s.gantt || {}; return NF.isActive(g, f) ? { gantt: NF.clear(g, f) } : { tab: 'gantt', gantt: NF.apply(g, f) }; });
  const canSave = Object.keys(NF.capture(gantt)).length > 0;
  const save = () => { const next = NF.save(list, name, gantt); if (next === list) return; persist(next); setName(''); setNaming(false); };
  return (
    <section className="ws-nav-filt" aria-label={tr('ws.v3nav.filters')} data-testid="nav-filters">
      <button type="button" className="sh" aria-expanded={open ? 'true' : 'false'} data-testid="nav-filters-toggle" onClick={() => setOpen(o => !o)}>
        <span>{tr('ws.v3nav.filters')}</span><G n={open ? 'down' : 'right'} s={12} />
      </button>
      {open ? (
        <div className="sb">
          {[...NF.BUILTIN, ...list].map(f => {
            const on = NF.isActive(gantt, f), label = f.name || tr(f.key);
            return (
              <span className="fc" key={f.id}>
                <button type="button" className={'ws-nav-chip' + (on ? ' on' : '')} aria-pressed={on ? 'true' : 'false'} data-testid={'nav-filter-' + f.id} onClick={() => toggle(f)}>{label}</button>
                {f.name ? <button type="button" className="ib" title={tr('ws.v3nav.f_remove', { name: f.name })} aria-label={tr('ws.v3nav.f_remove', { name: f.name })} data-testid={'nav-filter-rm-' + f.id} onClick={() => persist(NF.remove(list, f.id))}><G n="close" s={10} /></button> : null}
              </span>
            );
          })}
          {naming ? (
            <span className="fc nm">
              <input type="text" value={name} maxLength={NF.MAX_NAME} autoFocus onChange={e => setName(e.target.value)} placeholder={tr('ws.v3nav.name_ph')} aria-label={tr('ws.v3nav.name_ph')} data-testid="nav-filter-name"
                onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); save(); } else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setNaming(false); setName(''); } }} />
              <button type="button" className="btn sm" data-testid="nav-filter-save-ok" onClick={save}>{tr('ws.v3nav.save_ok')}</button>
            </span>
          ) : (
            <button type="button" className="ws-nav-chip add" disabled={!canSave} title={canSave ? undefined : tr('ws.v3nav.nothing')} data-testid="nav-filter-save" onClick={() => setNaming(true)}>+ {tr('ws.v3nav.save')}</button>
          )}
        </div>
      ) : null}
    </section>
  );
}

function Tree({ app, structure, filter, collapsed, setCollapsed }) {
  const p = app.project, api = app.wsApi();
  // the critical set follows the plan on screen; rebuilt only when the project, the CPM, the levelled plan or the profile change
  const tree = useMemo(() => N.buildTree(p, structure, criticalIds(app)), [p, structure, app.baseline, app.leveled, app.state.calcRev, app.state.display]);
  const { rows, matches } = useMemo(() => N.flatten(tree, p, { collapsed, filter }), [tree, p, collapsed, filter]);
  const sel = selectedIds(app), [over, setOver] = useState(null), [focusKey, setFocusKey] = useState(null);
  const refs = useRef({});
  const toggle = (k) => setCollapsed(c => ({ ...c, [k]: !c[k] }));
  const dropOn = (e, row) => {
    e.preventDefault(); setOver(null);
    let ids = []; try { ids = JSON.parse(e.dataTransfer.getData('application/x-ws-acts') || '[]'); } catch { ids = []; }
    const r = structure === 'wbs' ? N.reparent(p, ids, row.path) : null;
    if (r) api.commit(r.project, tr('ws.nav.moved', { n: r.moved, phase: row.label }));
  };
  const onKey = (e, row, i) => {
    const go = (j) => { const r = rows[Math.max(0, Math.min(rows.length - 1, j))]; if (r) { setFocusKey(r.key); const el = refs.current[r.key]; if (el) el.focus(); } };
    if (e.key === 'ArrowDown') { e.preventDefault(); go(i + 1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); go(i - 1); }
    else if (e.key === 'ArrowRight' && row.type === 'group' && !row.open) { e.preventDefault(); toggle(row.key); }
    else if (e.key === 'ArrowLeft' && row.type === 'group' && row.open && !filter) { e.preventDefault(); toggle(row.key); }
    else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); row.type === 'group' ? toggle(row.key) : api.select([row.id]); }
  };
  if (!rows.length) return <div className="ws-nav-empty" data-testid="nav-empty">{tr('ws.nav.none')}</div>;
  return (
    <div className="ws-nav-tree" role="tree" aria-label={tr('ws.nav.title')} data-testid="nav-tree" data-matches={matches}>
      {rows.map((r, i) => {
        const isSel = r.type === 'act' && sel.includes(r.id);
        return (
          <div key={r.key} role="treeitem" aria-level={r.depth + 1} aria-expanded={r.type === 'group' ? (r.open ? 'true' : 'false') : undefined} aria-selected={isSel ? 'true' : 'false'}
            ref={el => { refs.current[r.key] = el; }} tabIndex={focusKey ? (focusKey === r.key ? 0 : -1) : (i === 0 ? 0 : -1)} onFocus={() => setFocusKey(r.key)}
            className={'ws-nav-row ' + r.type + (isSel ? ' sel' : '') + (over === r.key ? ' over' : '')} style={{ paddingLeft: 8 + r.depth * 14 }}
            data-testid={(r.type === 'group' ? 'nav-group-' : 'nav-act-') + (r.type === 'group' ? r.label : r.id)} data-crit={r.crit ? '1' : '0'}
            draggable={r.type === 'act' && structure === 'wbs'}
            onDragStart={r.type === 'act' ? (e) => { const ids = sel.includes(r.id) ? sel : [r.id]; e.dataTransfer.setData('application/x-ws-acts', JSON.stringify(ids)); e.dataTransfer.effectAllowed = 'move'; } : undefined}
            onDragOver={r.type === 'group' && structure === 'wbs' ? (e) => { if ([...e.dataTransfer.types].includes('application/x-ws-acts')) { e.preventDefault(); setOver(r.key); } } : undefined}
            onDragLeave={() => setOver(o => (o === r.key ? null : o))}
            onDrop={r.type === 'group' ? (e) => dropOn(e, r) : undefined}
            onClick={(e) => { if (r.type === 'group') { toggle(r.key); return; } const next = e.ctrlKey || e.metaKey ? (sel.includes(r.id) ? sel.filter(x => x !== r.id) : [...sel, r.id]) : [r.id]; api.select(next); }}
            onDoubleClick={r.type === 'act' ? () => { api.select([r.id]); api.goTab('gantt'); } : undefined}
            onKeyDown={(e) => onKey(e, r, i)}>
            {r.type === 'group' ? <span className="tw" aria-hidden="true">{r.hasKids ? (r.open ? '▾' : '▸') : ''}</span> : <span className="tw" />}
            {r.type === 'act' ? <b className="aid">{r.id}</b> : null}
            <span className="lb" title={r.label}>{r.label}</span>
            {r.type === 'group' && r.key !== N.ROOT ? <button type="button" className="ib scp" title={tr('ws.v3nav.scope_to', { name: r.label })} aria-label={tr('ws.v3nav.scope_to', { name: r.label })} data-testid={'nav-scopeto-' + r.label}
              onClick={(e) => { e.stopPropagation(); app.showInGantt(NF.groupIds(tree.groups.get(r.key)), r.label); }}
              onKeyDown={(e) => e.stopPropagation()}><G n="search" s={12} /></button> : null}
            {r.type === 'group'
              ? <span className="cnt"><span title={tr('ws.nav.activities')}>{r.n}</span>{r.crit ? <span className="cr" title={tr('ws.nav.critical')}>{r.crit}</span> : null}</span>
              : (r.crit ? <i className="dot" title={tr('ws.nav.critical')} /> : null)}
          </div>
        );
      })}
    </div>
  );
}

function Views({ app, onApplied }) {
  const list = (app.gtLayouts ? app.gtLayouts() : []);
  const cur = (app.state.gantt || {}).layoutId || null;
  const [name, setName] = useState(''), [err, setErr] = useState('');
  // "Save current view": the Gantt settings now (and the table state of every view) as a new layout of the user, through the F20 layout actions
  const save = () => {
    setErr('');
    import('../components/layoutActions.js').then(LA => {
      const api = app.wsApi(), rec = LA.saveAs(api, { mode: 'new', name: N.nextViewName(LA.layouts(api).map(l => l.name), name) });
      setName(''); app.setState(s => ({ gtRev: (s.gtRev || 0) + 1 })); if (rec && onApplied) onApplied({ kind: 'view', id: rec.id, label: rec.name });
    }).catch(e => setErr(String((e && e.message) || e)));
  };
  return (
    <div className="ws-nav-list" data-testid="nav-views">
      <div className="ws-nav-tools" style={{ padding: '0 0 6px' }}>
        <input type="text" value={name} onChange={e => setName(e.target.value)} placeholder={tr('ws.nav.view_name_ph')} aria-label={tr('ws.nav.view_name_ph')} data-testid="nav-view-name" onKeyDown={e => { if (e.key === 'Enter') save(); }} />
        <button type="button" className="btn sm" data-testid="nav-view-save" onClick={save}>{tr('ws.nav.save_view')}</button>
      </div>
      {err ? <div className="ws-nav-empty" role="alert">{err}</div> : null}
      {!list.length ? <div className="ws-nav-empty">{tr('ws.nav.views_empty')}</div> : null}
      {list.map(l => (
        <button type="button" key={l.id} className={'ws-nav-item' + (cur === l.id ? ' sel' : '')} data-testid={'nav-view-' + l.id} onClick={() => { app.gtApplyLayout(l.id); app.setState({ tab: 'gantt' }); if (onApplied) onApplied({ kind: 'view', id: l.id, label: l.name }); }}>
          <span className="lb">{l.name}</span><span className="sub">{l.builtin ? tr('ws.nav.view_builtin') : l.scope === 'project' ? tr('ws.nav.view_shared') : tr('ws.nav.view_mine')}</span>
        </button>
      ))}
    </div>
  );
}

function Recent({ app, list }) {
  const api = app.wsApi(), feats = (app.wsRecent ? app.wsRecent() : []).filter(id => app.wsFeature(id));
  const now = Date.now();
  // an activity selects and shows in the Gantt; a saved view applies; a main screen / the resource Gantt opens
  const reopen = (x) => {
    if (x.kind === 'view') { app.gtApplyLayout(x.id); app.setState({ tab: 'gantt' }); }
    else if (x.kind === 'tab') { if (x.id === 'gantt:res') app.setState(s => ({ tab: 'gantt', gantt: { ...(s.gantt || {}), view: 'res' } })); else api.goTab(x.id); }
    else { api.select([x.id]); api.goTab('gantt'); }
  };
  if (!list.length && !feats.length) return <div className="ws-nav-empty" data-testid="nav-recent-empty">{tr('ws.nav.recent_empty')}</div>;
  return (
    <div className="ws-nav-list" data-testid="nav-recent">
      {list.length ? <div className="ws-nav-sub">{tr('ws.nav.recent_acts')}</div> : null}
      {list.map(x => (
        <button type="button" key={x.kind + x.id} className="ws-nav-item" data-testid={'nav-recent-' + x.id} onClick={() => reopen(x)}>
          <span className="lb">{x.kind === 'act' ? <b className="aid">{x.id}</b> : <small className="kd">{tr('ws.nav.kind_' + x.kind)}</small>} {x.label}</span><span className="sub">{N.ago(x.at, now)}</span>
        </button>
      ))}
      {feats.length ? <div className="ws-nav-sub">{tr('ws.nav.recent_screens')}</div> : null}
      {feats.map(id => <button type="button" key={id} className="ws-nav-item" data-testid={'nav-recent-screen-' + id} onClick={() => app.wsOpen(id)}><span className="lb">{app.wsFeatureName(id)}</span><span className="sub">{id}</span></button>)}
    </div>
  );
}

export default function NavBody({ app, tabOverride }) {
  const P = usePanels(), st = P.get('nav'), tab = tabOverride || st.tab;
  const [filter, setFilter] = useState(''), [collapsed, setCollapsed] = useState({});
  const [recent, pushRecent] = useRecent(app);
  const sel = selectedIds(app), only = sel.length === 1 ? sel[0] : null;
  useEffect(() => { // the activity you select (anywhere) becomes a recent item
    if (!only || !app.project) return;
    const a = app.project.activities.find(x => x.id === only);
    if (a) pushRecent({ kind: 'act', id: a.id, label: a.name });
  }, [only]);
  const view = app.state.tab, ganttView = (app.state.gantt || {}).view;
  useEffect(() => { // the report and resource views you visit become recent items as well
    if (view === 'reports') pushRecent({ kind: 'tab', id: 'reports', label: tr('ws.nav.tab_reports') });
    else if (view === 'gantt' && ganttView === 'res') pushRecent({ kind: 'tab', id: 'gantt:res', label: tr('ws.nav.tab_resgantt') });
  }, [view, ganttView]);
  const tree = tab === 'wbs' || tab === 'obs';
  const structure = tab === 'obs' ? 'obs' : 'wbs';
  const t0 = useMemo(() => (app.project ? N.buildTree(app.project, structure, new Set()) : null), [app.project, structure]);
  return (
    <div className="ws-nav-body" data-testid="nav-body">
      <div className="ws-nav-tabs" role="tablist">
        {NAV_TABS.map(k => <button type="button" key={k} role="tab" aria-selected={tab === k ? 'true' : 'false'} data-testid={'nav-tab-' + k} onClick={() => P.patch('nav', { tab: k })}>{tr(TAB_KEY[k])}</button>)}
      </div>
      {tree ? (
        <>
          <div className="ws-nav-tools">
            <input type="search" value={filter} onChange={e => setFilter(e.target.value)} placeholder={tr('ws.nav.filter_ph')} aria-label={tr('ws.nav.filter_ph')} data-testid="nav-filter" onKeyDown={e => { if (e.key === 'Escape' && filter) { e.preventDefault(); e.stopPropagation(); setFilter(''); } }} />
            <button type="button" className="ib" title={tr('ws.nav.collapse_all')} aria-label={tr('ws.nav.collapse_all')} data-testid="nav-collapse-all" onClick={() => t0 && setCollapsed(N.collapseAll(t0))}><G n="collapse" s={14} /></button>
            <button type="button" className="ib" title={tr('ws.nav.expand_all')} aria-label={tr('ws.nav.expand_all')} data-testid="nav-expand-all" onClick={() => setCollapsed(N.expandAll())}><G n="expand" s={14} /></button>
          </div>
          <Scope app={app} />
          {app.project ? <Tree app={app} structure={structure} filter={filter} collapsed={collapsed} setCollapsed={setCollapsed} /> : null}
          <Filters app={app} />
          <div className="ws-nav-hint">{tab === 'wbs' ? tr('ws.nav.drag_hint') : tr('ws.nav.obs_note')}</div>
        </>
      ) : tab === 'views' ? <Views app={app} onApplied={pushRecent} /> : <Recent app={app} list={recent} />}
    </div>
  );
}
