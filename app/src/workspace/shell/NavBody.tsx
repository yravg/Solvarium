// The navigator's content (U03): WBS / OBS tree with counts and critical dots, Views (saved Gantt layouts), Recent. A lazy chunk: the docked panel
// (NavPanel.jsx) loads it when first opened, the floating window U03Window imports it directly.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { tr } from '../../i18n/index.ts';
import { G as _G } from './glyphs.jsx';
const G: any = _G;
import { usePanels, criticalIds, selectedIds, projectKey } from './adapter.js';
import * as N from '../logic/navTree.ts';
import * as NF from '../logic/navFilters.ts';
import { structures, maxLevel } from '../logic/selectorBar.ts';
import { NAV_TABS } from '../logic/panels.js';
import { bestEffort } from '../../util/safe.ts';

const TAB_KEY = { wbs: 'ws.nav.tab_wbs', obs: 'ws.nav.tab_obs', views: 'ws.nav.tab_views', recent: 'ws.nav.tab_recent' };
const TAB_IC = { wbs: 'tree', obs: 'org', views: 'views', recent: 'clock' };
// the mock's Structure options come first, worded as in the mock (WBS 1 (Code: struct_main), OBS, Resource); the other structures follow
const MOCK_STRUCT = { wbs: 'WBS 1 (Code: struct_main)', obs: 'OBS', rbs: 'Resource' }, MOCK_ORDER = Object.keys(MOCK_STRUCT);
const navStructures = (project?: any) => structures(project).filter((s?: any) => !s.tableOnly).map((s?: any) => ((MOCK_STRUCT as Record<string, any>)[s.id] ? { ...s, label: (MOCK_STRUCT as Record<string, any>)[s.id] } : s))
  .sort((a?: any, b?: any) => (MOCK_ORDER.indexOf(a.id) + 1 || 9) - (MOCK_ORDER.indexOf(b.id) + 1 || 9));

function useRecent(app?: any) {
  const key = 'recent:' + projectKey(app), pref = app.wsApi().prefs('U03');
  const [list, setList] = useState(() => pref.get(key, []));
  useEffect(() => { setList(pref.get(key, [])); }, [key]);
  const push = (item?: any) => setList((cur?: any) => { const next = N.pushRecentItem(cur, item); pref.set(key, next); return next; });
  return [list, push];
}

// v3 Scope row: the group the Navigator scoped the Gantt to (or a focus another screen set with showInGantt), shown and cleared here.
// A Level button sets the Gantt's expand level and folds the tree to it (Level 1 = Collapse all, All = Expand all).
function Scope({ app, name, onClear, onLevel }: any) {
  const g = app.state.gantt || {};
  const project = app.project, st = project && app.gtSet ? navStructures(project) : [];
  const lv = Math.max(2, project ? Math.min(4, maxLevel(project)) : 1), level = g.expandLevel == null ? null : g.expandLevel;
  return (
    <div className="ws-nav-scope" role="group" aria-label={tr('ws.v3nav.scope')} data-testid="nav-scope">
      <div className="r">
        <span className="lab" aria-hidden="true">{tr('ws.v3nav.scope')}</span>
        <span className={'ws-nav-chip' + (name ? ' on' : '')} title={name || tr('ws.v3nav.whole')} data-testid="nav-scope-chip">{name || tr('ws.v3nav.whole')}</span>
        {name ? <button type="button" className="ib" title={tr('ws.v3nav.scope_clear')} aria-label={tr('ws.v3nav.scope_clear')} data-testid="nav-scope-clear" onClick={onClear}><G n="close" s={12} /></button> : null}
      </div>
      {st.length ? (
        <div className="r">
          <span className="lab">{tr('ws.v3nav.structure')}</span>
          <select data-testid="nav-structure" aria-label={tr('ws.v3nav.structure')} value={st.some((s?: any) => s.id === g.structure) ? g.structure : 'wbs'} onChange={(e?: any) => app.gtSet('structure', e.target.value)}>
            {st.map((s?: any) => <option key={s.id} value={s.id} disabled={!s.available} title={s.available ? undefined : s.reason}>{s.label}</option>)}
          </select>
        </div>
      ) : null}
      <div className="r" data-testid="nav-level">
        <span className="lab">{tr('ws.v3nav.level')}</span>
        <span className="lv">
          {Array.from({ length: lv }, (_?: any, i?: any) => i + 1).map((n?: any) => <button type="button" key={n} className={level === n ? 'on' : ''} data-testid={'nav-level-' + n} title={n === 1 ? tr('ws.nav.collapse_all') : undefined} onClick={() => onLevel(n)}>{n}</button>)}
          <button type="button" className={level == null ? 'on' : ''} data-testid="nav-level-all" title={tr('ws.nav.expand_all')} onClick={() => onLevel(null)}>{tr('ws.v3nav.all')}</button>
        </span>
      </div>
    </div>
  );
}

// v3 Saved filters: the quick chips (activity predicates, applied as the Gantt focus), then the built-in chips (real Gantt filters) and the
// user's, stored per project. A built-in or saved chip merges its settings into the Gantt settings.
function Filters({ app, quick, qIds, qWhy, onQuick }: any) {
  const key = NF.storageKey(projectKey(app)), gantt = app.state.gantt || {};
  const read = () => { try { return NF.parse(localStorage.getItem(key) || ''); } catch { return []; } };
  const [list, setList] = useState(read), [open, setOpen] = useState(true), [naming, setNaming] = useState(false), [name, setName] = useState('');
  const [more, setMore] = useState(() => read().length > 0); // the mock's four chips come first; the open-end and saved chips sit behind "More"
  useEffect(() => { setList(read()); }, [key]);
  const persist = (next?: any) => { setList(next); try { localStorage.setItem(key, JSON.stringify(next)); } catch (e: any) { bestEffort('private mode: the chips last for this session')(e); } };
  const toggle = (f?: any) => app.setState((s?: any) => { const g = s.gantt || {}; return NF.isActive(g, f) ? { gantt: NF.clear(g, f) } : { tab: 'gantt', gantt: NF.apply(g, f) }; });
  const canSave = Object.keys(NF.capture(gantt)).length > 0, moreOn = !more && [...NF.BUILTIN, ...list].some((f?: any) => NF.isActive(gantt, f));
  const save = () => { const next = NF.save(list, name, gantt); if (next === list) return; persist(next); setName(''); setNaming(false); };
  return (
    <section className="ws-nav-filt" aria-label={tr('ws.v3nav.filters')} data-testid="nav-filters">
      <button type="button" className="sh" aria-expanded={open ? 'true' : 'false'} data-testid="nav-filters-toggle" onClick={() => setOpen((o?: any) => !o)}>
        <G n="filter" s={13} /><span>{tr('ws.v3nav.filters')}</span><G n={open ? 'chevd' : 'chevr'} s={12} />
      </button>
      {open ? (
        <div className="sb">
          {NF.QUICK.map((q?: any) => {
            const on = quick.includes(q), none = !on && !qIds[q].length;
            return <button type="button" key={q} className={'ws-nav-chip' + (on ? ' on' : '')} aria-pressed={on ? 'true' : 'false'} disabled={none} title={none ? tr(qWhy[q]) : undefined} data-testid={'nav-quick-' + q} onClick={() => onQuick(q)}>{tr('ws.v3nav.q_' + q)}</button>;
          })}
          <button type="button" className={'ws-nav-chip more' + (moreOn ? ' on' : '')} aria-expanded={more ? 'true' : 'false'} title={tr('ws.v3nav.more_t')} aria-label={tr('ws.v3nav.more')} data-testid="nav-filters-more" onClick={() => setMore((m?: any) => !m)}>…</button>
          {more ? (
            <div className="xf" data-testid="nav-filters-extra">
              {[...NF.BUILTIN, ...list].map((f?: any) => {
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
                  <input type="text" value={name} maxLength={NF.MAX_NAME} autoFocus onChange={(e?: any) => setName(e.target.value)} placeholder={tr('ws.v3nav.name_ph')} aria-label={tr('ws.v3nav.name_ph')} data-testid="nav-filter-name"
                    onKeyDown={(e?: any) => { if (e.key === 'Enter') { e.preventDefault(); save(); } else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setNaming(false); setName(''); } }} />
                  <button type="button" className="btn sm" data-testid="nav-filter-save-ok" onClick={save}>{tr('ws.v3nav.save_ok')}</button>
                </span>
              ) : (
                <button type="button" className="ws-nav-chip add" disabled={!canSave} title={canSave ? undefined : tr('ws.v3nav.nothing')} data-testid="nav-filter-save" onClick={() => setNaming(true)}>+ {tr('ws.v3nav.save')}</button>
              )}
            </div>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}

// scopeKey: the group the Gantt is scoped to (the root for the whole project, null for a focus set elsewhere). A click on a group scopes
// to it; its chevron (or Arrow Right / Left) opens and closes it.
function Tree({ app, structure, filter, collapsed, setCollapsed, scopeKey, onScope, plan }: any) {
  const p = app.project, api = app.wsApi();
  // the critical set follows the plan on screen; rebuilt only when the project, the CPM, the levelled plan or the profile change
  const tree = useMemo(() => N.buildTree(p, structure, criticalIds(app)), [p, structure, app.baseline, app.leveled, app.state.calcRev, app.state.display]);
  const overSet = useMemo(() => N.overKeys(p, structure, plan), [p, structure, plan]);
  const { rows, matches } = useMemo(() => N.flatten(tree, p, { collapsed, filter }), [tree, p, collapsed, filter]);
  const sel = selectedIds(app), [over, setOver] = useState<any>(null), [focusKey, setFocusKey] = useState<any>(null);
  const refs = useRef({});
  const toggle = (k?: any) => setCollapsed((c?: any) => ({ ...c, [k]: !c[k] }));
  const dropOn = (e?: any, row?: any) => {
    e.preventDefault(); setOver(null);
    let ids: any[] = []; try { ids = JSON.parse(e.dataTransfer.getData('application/x-ws-acts') || '[]'); } catch { ids = []; }
    const r = structure === 'wbs' ? N.reparent(p, ids, row.path) : null;
    if (r) api.commit(r.project, tr('ws.nav.moved', { n: r.moved, phase: row.label }));
  };
  const onKey = (e?: any, row?: any, i?: any) => {
    const go = (j?: any) => { const r = rows[Math.max(0, Math.min(rows.length - 1, j))]; if (r) { setFocusKey(r.key); const el = (refs.current as Record<string, any>)[r.key]; if (el) el.focus(); } };
    if (e.key === 'ArrowDown') { e.preventDefault(); go(i + 1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); go(i - 1); }
    else if (e.key === 'ArrowRight' && row.type === 'group' && !row.open) { e.preventDefault(); toggle(row.key); }
    else if (e.key === 'ArrowLeft' && row.type === 'group' && row.open && !filter) { e.preventDefault(); toggle(row.key); }
    else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); row.type === 'group' ? onScope(row, tree) : api.select([row.id]); }
  };
  if (!rows.length) return <div className="ws-nav-tree"><div className="ws-nav-empty" data-testid="nav-empty">{tr('ws.nav.none')}</div></div>;
  return (
    <div className="ws-nav-tree" role="tree" aria-label={tr('ws.nav.title')} title={structure === 'wbs' ? tr('ws.nav.drag_hint') : tr('ws.nav.obs_note')} data-testid="nav-tree" data-matches={matches}>
      {rows.map((r?: any, i?: any) => {
        const grp = r.type === 'group', root = r.key === N.ROOT, isSel = grp ? r.key === scopeKey : sel.includes(r.id);
        return (
          <div key={r.key} role="treeitem" aria-level={r.depth + 1} aria-expanded={grp ? (r.open ? 'true' : 'false') : undefined} aria-selected={isSel ? 'true' : 'false'}
            ref={(el?: any) => { (refs.current as Record<string, any>)[r.key] = el; }} tabIndex={focusKey ? (focusKey === r.key ? 0 : -1) : (i === 0 ? 0 : -1)} onFocus={() => setFocusKey(r.key)}
            className={'ws-nav-row ' + r.type + (isSel ? ' sel' : '') + (over === r.key ? ' over' : '')} style={{ marginLeft: grp ? r.depth * 12 : (r.depth - 1) * 12 + 28 }}
            data-testid={(grp ? 'nav-group-' : 'nav-act-') + (grp ? r.label : r.id)} data-crit={r.crit ? '1' : '0'}
            draggable={!grp && structure === 'wbs'}
            onDragStart={!grp ? (e?: any) => { const ids = sel.includes(r.id) ? sel : [r.id]; e.dataTransfer.setData('application/x-ws-acts', JSON.stringify(ids)); e.dataTransfer.effectAllowed = 'move'; } : undefined}
            onDragOver={grp && structure === 'wbs' ? (e?: any) => { if ([...e.dataTransfer.types].includes('application/x-ws-acts')) { e.preventDefault(); setOver(r.key); } } : undefined}
            onDragLeave={() => setOver((o?: any) => (o === r.key ? null : o))}
            onDrop={grp ? (e?: any) => dropOn(e, r) : undefined}
            onClick={(e?: any) => { if (grp) { onScope(r, tree); return; } const next = e.ctrlKey || e.metaKey ? (sel.includes(r.id) ? sel.filter((x?: any) => x !== r.id) : [...sel, r.id]) : [r.id]; api.select(next); }}
            onDoubleClick={!grp ? () => { api.select([r.id]); api.goTab('gantt'); } : undefined}
            onKeyDown={(e?: any) => onKey(e, r, i)}>
            {grp ? (
              <span className="cv" aria-hidden="true" onClick={root || !r.hasKids ? undefined : (e?: any) => { e.stopPropagation(); toggle(r.key); }}>
                {root ? <G n="folder" s={14} /> : r.hasKids ? <G n={r.open ? 'chevd' : 'chevr'} s={12} /> : null}
              </span>
            ) : <b className="aid">{r.id}</b>}
            <span className="lb" title={r.label}>{root ? <b>{r.label}</b> : r.label}</span>
            {grp && !root ? <>
              {overSet.has(r.key) ? <i className="dot o" title={tr('ws.v3nav.over')} data-testid="nav-over" /> : null}
              {r.crit ? <i className="dot c" title={tr('ws.nav.critical') + ' · ' + r.crit} /> : null}
              <span className="mini" title={r.pct + '%'}><i style={{ width: r.pct + '%' }} /></span>
            </> : null}
            {grp ? <span className="cnt" title={tr('ws.nav.activities')}>{r.n}</span> : null}
          </div>
        );
      })}
    </div>
  );
}

function Views({ app, filter, onApplied }: any) {
  const list = (app.gtLayouts ? app.gtLayouts() : []);
  const cur = (app.state.gantt || {}).layoutId || null;
  const [name, setName] = useState(''), [err, setErr] = useState('');
  const q = filter.trim().toLowerCase(), shown = list.filter((l?: any) => !q || String(l.name).toLowerCase().includes(q));
  // "Save current view": the Gantt settings now (and the table state of every view) as a new layout of the user, through the F20 layout actions
  const save = () => {
    setErr('');
    import('../components/layoutActions.ts').then((LA?: any) => {
      const api = app.wsApi(), rec = LA.saveAs(api, { mode: 'new', name: N.nextViewName(LA.layouts(api).map((l?: any) => l.name), name) });
      setName(''); app.setState((s?: any) => ({ gtRev: (s.gtRev || 0) + 1 })); if (rec && onApplied) onApplied({ kind: 'view', id: rec.id, label: rec.name });
    }).catch((e?: any) => setErr(String((e && e.message) || e)));
  };
  return (
    <div className="ws-nav-tree" data-testid="nav-views">
      <div className="ws-nav-tools">
        <input type="text" value={name} onChange={(e?: any) => setName(e.target.value)} placeholder={tr('ws.nav.view_name_ph')} aria-label={tr('ws.nav.view_name_ph')} data-testid="nav-view-name" onKeyDown={(e?: any) => { if (e.key === 'Enter') save(); }} />
        <button type="button" className="btn sm" data-testid="nav-view-save" onClick={save}>{tr('ws.nav.save_view')}</button>
      </div>
      {err ? <div className="ws-nav-empty" role="alert">{err}</div> : null}
      {!list.length ? <div className="ws-nav-empty">{tr('ws.nav.views_empty')}</div> : null}
      {shown.map((l?: any) => (
        <button type="button" key={l.id} className="ws-nav-row view" title={l.builtin ? tr('ws.nav.view_builtin') : l.scope === 'project' ? tr('ws.nav.view_shared') : tr('ws.nav.view_mine')} aria-current={cur === l.id ? 'true' : undefined} data-testid={'nav-view-' + l.id} onClick={() => { app.gtApplyLayout(l.id); app.setState({ tab: 'gantt' }); if (onApplied) onApplied({ kind: 'view', id: l.id, label: l.name }); }}>
          <span className="cv" aria-hidden="true"><G n="views" s={14} /></span><span className="lb">{l.name}</span>{cur === l.id ? <span className="ws-nav-tag ok">{tr('ws.v3nav.active')}</span> : null}
        </button>
      ))}
    </div>
  );
}

function Recent({ app, list, filter }: any) {
  const api = app.wsApi(), feats = (app.wsRecent ? app.wsRecent() : []).filter((id?: any) => app.wsFeature(id));
  // an activity selects and shows in the Gantt; a saved view applies; a main screen / the resource Gantt opens
  const reopen = (x?: any) => {
    if (x.kind === 'view') { app.gtApplyLayout(x.id); app.setState({ tab: 'gantt' }); }
    else if (x.kind === 'tab') { if (x.id === 'gantt:res') app.setState((s?: any) => ({ tab: 'gantt', gantt: { ...(s.gantt || {}), view: 'res' } })); else api.goTab(x.id); }
    else { api.select([x.id]); api.goTab('gantt'); }
  };
  const q = filter.trim().toLowerCase();
  const rows = [
    ...list.map((x?: any) => ({ key: x.kind + x.id, aid: x.kind === 'act' ? x.id : null, label: x.label, title: x.kind === 'act' ? '' : tr('ws.nav.kind_' + x.kind), testid: 'nav-recent-' + x.id, go: () => reopen(x) })),
    ...feats.map((id?: any) => ({ key: 'screen-' + id, aid: null, label: app.wsFeatureName(id), title: id, testid: 'nav-recent-screen-' + id, go: () => app.wsOpen(id) })),
  ].filter((r?: any) => !q || (String(r.aid || '') + ' ' + r.label).toLowerCase().includes(q));
  if (!rows.length) return <div className="ws-nav-tree"><div className="ws-nav-empty" data-testid="nav-recent-empty">{tr('ws.nav.recent_empty')}</div></div>;
  return (
    <div className="ws-nav-tree" data-testid="nav-recent"><div className="ws-nav-recent">
      {rows.map((r?: any) => (
        <button type="button" key={r.key} className="ws-nav-rc" title={r.title || undefined} data-testid={r.testid} onClick={r.go}>
          {r.aid ? <b className="aid">{r.aid}</b> : null}<span className="lb">{r.label}</span>
        </button>
      ))}
    </div></div>
  );
}

export interface NavBodyProps {
  app: any;
  tabOverride?: string;
  onCount?: (n: number) => void;
}

export default function NavBody({ app, tabOverride, onCount }: NavBodyProps) {
  const P = usePanels(), st = P.get('nav'), tab = tabOverride || st.tab;
  const [filter, setFilter] = useState(''), [collapsed, setCollapsed] = useState<Record<string, any>>({});
  const [recent, pushRecent] = useRecent(app);
  const find = useRef<any>(null);
  const sel = selectedIds(app), only = sel.length === 1 ? sel[0] : null;
  useEffect(() => { // the activity you select (anywhere) becomes a recent item
    if (!only || !app.project) return;
    const a = app.project.activities.find((x?: any) => x.id === only);
    if (a) pushRecent({ kind: 'act', id: a.id, label: a.name });
  }, [only]);
  const view = app.state.tab, ganttView = (app.state.gantt || {}).view;
  useEffect(() => { // the report and resource views you visit become recent items as well
    if (view === 'reports') pushRecent({ kind: 'tab', id: 'reports', label: tr('ws.nav.tab_reports') });
    else if (view === 'gantt' && ganttView === 'res') pushRecent({ kind: 'tab', id: 'gantt:res', label: tr('ws.nav.tab_resgantt') });
  }, [view, ganttView]);
  useEffect(() => { // "/" jumps to the filter field (not while typing somewhere)
    const key = (e?: any) => {
      const t = e.target, typing = t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));
      if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey || typing || !find.current) return;
      e.preventDefault(); find.current.focus();
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, []);
  const tree = tab === 'wbs' || tab === 'obs';
  const structure = tab === 'obs' ? 'obs' : 'wbs';
  const t0 = useMemo(() => (app.project ? N.buildTree(app.project, structure, new Set<any>()) : null), [app.project, structure]);
  // The Gantt's focus is the one state: a Navigator scope and its quick filters ride in focus.nav, any other focus (showInGantt) shows as the scope name.
  const focus = (app.state.gantt || {}).focus || null, nav = focus && focus.nav ? focus.nav : null, quick = nav ? nav.quick : [];
  const scopeKey = !focus ? N.ROOT : nav ? (nav.scope ? nav.scope.key : N.ROOT) : null;
  const scopeName = nav ? (nav.scope ? nav.scope.label : null) : focus ? (focus.label || tr('gantttab.selection')) : null;
  const plan = useMemo(() => { try { return app.displayData ? app.displayData() : null; } catch { return null; } }, [app.project, app.baseline, app.leveled, app.state.calcRev, app.state.display]);
  useEffect(() => { if (app.teamLoad) app.teamLoad(); }, []); // eslint-disable-line react-hooks/exhaustive-deps -- My activities needs the signed-in name
  const team = app.teamState ? app.teamState() : null, user = team && team.me ? team.me.name : '';
  const qIds = useMemo(() => {
    const ctx = { critical: criticalIds(app), plan, user };
    return Object.fromEntries(NF.QUICK.map((q?: any) => [q, app.project ? NF.quickIds(q, app.project, ctx) : []]));
  }, [app.project, plan, user]);
  const qWhy = useMemo(() => Object.fromEntries(NF.QUICK.map((q?: any) => [q, NF.quickWhy(q, app.project, { user })])), [app.project, user]);
  const setNav = (scope?: any, q?: any) => app.setState((s?: any) => {
    const f = NF.navFocus(scope, q.map((id?: any) => [id, tr('ws.v3nav.q_' + id)]), (id?: any) => qIds[id]), g = s.gantt || {};
    return f ? { tab: 'gantt', gantt: { ...g, view: 'act', focus: f } } : { gantt: { ...g, focus: null } };
  });
  const onQuick = (q?: any) => setNav(nav ? nav.scope : null, quick.includes(q) ? quick.filter((x?: any) => x !== q) : [...quick, q]);
  const onScope = (row?: any, from?: any) => {
    const node = from.groups.get(row.key);
    if (!node) return;
    if (row.key === N.ROOT) setNav(null, quick);
    else { setNav({ key: row.key, label: row.label, ids: NF.groupIds(node) }, quick); setCollapsed((c?: any) => (c[row.key] ? { ...c, [row.key]: false } : c)); }
  };
  const onClear = () => (nav ? setNav(null, quick) : app.setState((s?: any) => ({ gantt: { ...(s.gantt || {}), focus: null } })));
  const onLevel = (n?: any) => { app.gtSet('expandLevel', n); if (t0) setCollapsed(n == null ? N.expandAll() : N.collapseAll(t0, n)); };
  const shown = tree ? filter : '';
  useEffect(() => { if (onCount) onCount(N.visibleCount(app.project, focus ? focus.ids : null, shown)); }, [app.project, focus, shown]);
  return (
    <div className="ws-nav-body" data-testid="nav-body">
      <div className="ws-nav-tabs" role="tablist" aria-label={tr('ws.a11y.sections')}>
        {NAV_TABS.map((k?: any) => <button type="button" key={k} role="tab" aria-selected={tab === k ? 'true' : 'false'} data-testid={'nav-tab-' + k} onClick={() => P.patch('nav', { tab: k })}><G n={(TAB_IC as Record<string, any>)[k]} s={14} />{tr((TAB_KEY as Record<string, any>)[k])}</button>)}
      </div>
      <div className="ws-nav-find"><G n="search" s={14} />
        <input type="text" ref={find} value={filter} onChange={(e?: any) => setFilter(e.target.value)} placeholder={tr('ws.v3nav.find_ph')} aria-label={tr('ws.v3nav.find_ph')} aria-keyshortcuts="/" data-testid="nav-filter" onKeyDown={(e?: any) => { if (e.key === 'Escape' && filter) { e.preventDefault(); e.stopPropagation(); setFilter(''); } }} />
        <kbd className="ws-nav-tag" aria-hidden="true">/</kbd>
      </div>
      <Scope app={app} name={scopeName} onClear={onClear} onLevel={onLevel} />
      {tree ? (app.project ? <Tree app={app} structure={structure} filter={filter} collapsed={collapsed} setCollapsed={setCollapsed} scopeKey={scopeKey} onScope={onScope} plan={plan} /> : null)
        : tab === 'views' ? <Views app={app} filter={filter} onApplied={pushRecent} /> : <Recent app={app} list={recent} filter={filter} />}
      <Filters app={app} quick={quick} qIds={qIds} qWhy={qWhy} onQuick={onQuick} />
    </div>
  );
}
