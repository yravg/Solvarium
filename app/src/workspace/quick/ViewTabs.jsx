import React, { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { tr } from '../../i18n/index.js';
import { getQuick } from '../logic/quick.js';
import { getTabIsolationStore } from '../logic/tabIsolation.js';
import { filterPickerViews } from '../logic/viewTabs.js';
import { buildNewTabUrl, openUrlInNewTab } from '../logic/projectSwitcher.js';
import { tabFNumber } from '../logic/tabFNumbers.js';

const frontWin = (ws) => {
  const w = ws && ws.focus && ws.wins && ws.wins[ws.focus];
  return w && w.id !== 'U01' ? w.id : null;
};

export default function ViewTabs({ app }) {
  const store = getTabIsolationStore();
  useSyncExternalStore(store.subscribe, store.version, store.version);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [cat, setCat] = useState('all');
  const addRef = useRef(null);
  const searchRef = useRef(null);

  const st = store.get();
  const tabs = st.openViewTabs || [];
  const activeId = st.activeViewId;
  const dirty = app && app.wsDirty ? app.wsDirty() : false;
  const curTab = app && app.state ? app.state.tab : 'gantt';
  const rightWin = app && app.state ? frontWin(app.state.ws) : null;
  const actProj = app && app.projActive ? app.projActive() : null;

  useEffect(() => {
    const feat = rightWin && app && app.wsFeature ? app.wsFeature(rightWin) : null;
    store.syncFromRoute({ tab: curTab, right: rightWin, rightLabel: feat ? feat.name : '' });
  }, [curTab, rightWin]);

  useEffect(() => {
    if (!pickerOpen) return undefined;
    if (searchRef.current) searchRef.current.focus();
    const onKey = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setPickerOpen(false);
        if (addRef.current) addRef.current.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [pickerOpen]);

  const popTabInNewBrowser = (t) => {
    if (typeof window === 'undefined') return;
    const project = actProj ? actProj.project.code : (st.projectCode || null);
    const version = actProj ? actProj.cutoff.label : (st.versionLabel || null);
    const url = buildNewTabUrl(window.location.href, {
      project,
      version,
      tab: t.kind === 'tab' ? t.target : (curTab === 'projects' || curTab === 'home' ? 'gantt' : curTab),
      right: t.kind === 'win' ? t.target : null,
    });
    openUrlInNewTab(url, window);
  };

  const activateTab = (t) => {
    store.openView(t);
    if (!app) return;
    if (t.kind === 'win' && typeof app.wsOpen === 'function') {
      app.wsOpen(t.target);
    } else if (typeof app.setState === 'function') {
      app.setState({ tab: t.target, tour: -1 });
    }
  };

  const handleClose = (t) => {
    if (tabs.length <= 1) return;
    const wasActive = t.id === activeId;
    const next = store.closeView(t.id);
    if (t.kind === 'win' && app && typeof app.wsClose === 'function') {
      app.wsClose(t.target);
    }
    if (wasActive && next.activeViewId) {
      const target = next.openViewTabs.find(x => x.id === next.activeViewId);
      if (target) activateTab(target);
    }
  };

  const openTabMenu = (e, t, idx) => {
    e.preventDefault();
    const q = getQuick();
    const b = e.currentTarget.getBoundingClientRect();
    const x = e.clientX || b.left;
    const y = e.clientY || b.bottom;
    const canClose = tabs.length > 1;
    const canCloseRight = idx < tabs.length - 1;
    const items = [
      { type: 'item', key: 'newbrowser', label: tr('ws.cps.tab_open_new_browser'), run: () => popTabInNewBrowser(t) },
      ...(t.kind === 'win' && app && typeof app.wsOpen === 'function' ? [
        { type: 'item', key: 'float', label: tr('ws.cps.tab_float'), run: () => app.wsOpen(t.target, undefined, 'float') },
      ] : []),
      { type: 'item', key: 'close', label: tr('ws.cps.tab_close_item'), disabled: !canClose, run: () => handleClose(t) },
      { type: 'item', key: 'others', label: tr('ws.cps.tab_close_others'), disabled: !canClose, run: () => { store.closeOtherViews(t.id); activateTab(t); } },
      { type: 'item', key: 'right', label: tr('ws.cps.tab_close_right'), disabled: !canCloseRight, run: () => { const next = store.closeRightViews(t.id); const a = next.openViewTabs.find(v => v.id === next.activeViewId); if (a) activateTab(a); } },
    ];
    q.menu({ x, y, title: t.code + ' · ' + t.label, items });
  };

  const pickerItems = filterPickerViews(query, cat, tabs.map(t => t.id));

  return (
    <div className="wq-vtabs" data-testid="wq-viewtabs" data-screen="S02" data-feature="CPS09">
      <div className="wq-vtabs-scroll" role="tablist" aria-label={tr('ws.cps.viewtabs_aria')}>
        {tabs.map((t, idx) => {
          const on = t.id === activeId;
          return (
            <div
              key={t.id}
              role="tab"
              aria-selected={on ? 'true' : 'false'}
              tabIndex={0}
              className={'vtab' + (on ? ' on' : '')}
              data-testid={'wq-vtab-' + t.id}
              data-feature="CPS11"
              title={t.code + ' · ' + t.label}
              onClick={(e) => {
                if (e.metaKey || e.ctrlKey) {
                  e.preventDefault();
                  popTabInNewBrowser(t);
                  return;
                }
                activateTab(t);
              }}
              onAuxClick={(e) => {
                if (e.button === 1) {
                  e.preventDefault();
                  handleClose(t);
                }
              }}
              onMouseDown={(e) => { if (e.button === 1) e.preventDefault(); }}
              onContextMenu={(e) => openTabMenu(e, t, idx)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  activateTab(t);
                } else if (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) {
                  openTabMenu(e, t, idx);
                }
              }}
            >
              <span className={'vtab-code ' + t.tone}>{t.code}</span>
              <span className="vtab-lbl">{t.label}</span>
              {t.kind === 'tab' ? <span className="vtab-fid" data-testid={'wq-vtab-fid-' + t.id} style={{ opacity: 0.72, fontFamily: 'var(--font-mono)', fontSize: 'var(--fs-xs)', marginInlineStart: 4 }}>{tabFNumber(t.target)}</span> : null}
              {on && dirty && t.kind === 'tab' ? <i className="dot" data-testid="wq-vtab-dirty" aria-label={tr('ws.dt.unsaved')} title={tr('ws.dt.unsaved')} /> : null}
              {tabs.length > 1 ? (
                <button
                  type="button"
                  className="x"
                  data-testid={'wq-vtab-x-' + t.id}
                  aria-label={tr('ws.cps.tab_close', { name: t.label })}
                  title={tr('ws.cps.tab_close', { name: t.label })}
                  onClick={(e) => { e.stopPropagation(); handleClose(t); }}
                >
                  &times;
                </button>
              ) : null}
            </div>
          );
        })}
      </div>

      <div className="wq-vtabs-addwrap">
        <button
          ref={addRef}
          type="button"
          className={'vtab-add' + (pickerOpen ? ' open' : '')}
          data-testid="wq-vtab-add"
          data-feature="CPS14"
          aria-haspopup="dialog"
          aria-expanded={pickerOpen ? 'true' : 'false'}
          aria-label={tr('ws.cps.add_view_tab')}
          title={tr('ws.cps.add_view_tab')}
          onClick={() => { setQuery(''); setCat('all'); setPickerOpen(o => !o); }}
        >
          +
        </button>

        {pickerOpen ? (
          <>
            <div className="menu-backdrop" onClick={() => setPickerOpen(false)} />
            <div className="wq-vtab-picker" role="dialog" aria-label={tr('ws.cps.add_view_tab')} data-testid="wq-vtab-picker">
              <div className="vtp-top">
                <input
                  ref={searchRef}
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={tr('ws.cps.picker_placeholder')}
                  aria-label={tr('ws.cps.picker_placeholder')}
                  data-testid="wq-vtab-search"
                />
                <div className="vtp-cats">
                  {[['all', 'ws.cps.picker_all'], ['views', 'ws.cps.picker_views'], ['ai', 'ws.cps.picker_ai']].map(([k, key]) => (
                    <button
                      key={k}
                      type="button"
                      className={'vtp-cat' + (cat === k ? ' on' : '')}
                      data-testid={'wq-vtab-cat-' + k}
                      onClick={() => setCat(k)}
                    >
                      {tr(key)}
                    </button>
                  ))}
                </div>
              </div>
              <div className="vtp-list">
                {pickerItems.map(item => (
                  <button
                    key={item.id}
                    type="button"
                    className={'vtp-item' + (item.open ? ' open' : '')}
                    data-testid={'wq-vtab-pick-' + item.id}
                    onClick={(e) => {
                      setPickerOpen(false);
                      if (e.metaKey || e.ctrlKey) popTabInNewBrowser(item);
                      else activateTab(item);
                    }}
                  >
                    <span className={'vtab-code ' + item.tone}>{item.code}</span>
                    <span className="vtp-lbl">{item.label}</span>
                    {item.open ? <span className="vtp-open">{tr('ws.cps.picker_open_badge')}</span> : null}
                  </button>
                ))}
              </div>
              <div className="vtp-foot">
                <button
                  type="button"
                  className="vtp-close-others"
                  data-testid="wq-vtab-close-others"
                  disabled={tabs.length <= 1}
                  onClick={() => {
                    const cur = tabs.find(t => t.id === activeId) || tabs[0];
                    if (cur) store.closeOtherViews(cur.id);
                    setPickerOpen(false);
                  }}
                >
                  {tr('ws.cps.picker_close_others')}
                </button>
              </div>
            </div>
          </>
        ) : null}
      </div>
    </div>
  );
}
