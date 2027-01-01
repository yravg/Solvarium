// Project shell chrome (F02): the header's Project Window button and View menu, the status bar, and a left rail stub that shows the
// rail pins (logic/pins.js) and their drop slot. W2 owns the real left rail; until it lands this stub keeps the pin contract visible.
import { readEdition, capOf, capState, capHint, countOf, capLockReason } from './logic/editions.js';
import { SavedStatus } from '../views/SavedStatus.tsx';
import { PLAYBOOKS_DIR } from './windows/f215Model.ts';
import { readLicence, statusLine } from './logic/licenceStore.js';
import { LoginItem, LoginUsers } from './shell/LoginGate.jsx';
import React, { useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { tr, useLocale, setLocale, addStrings } from '../i18n/index.js';
import p6s from '../i18n/ws/p6bp6.json' with { type: 'json' };
import { barContext, p6Segments } from './p6bp/statusBar.js';
import { APP_VERSION, APP_COMMIT } from '../version.js';
import { buildViewMenu } from './logic/viewMenu.js';
import './logic/viewGroups.ts'; // registers the twelve screen groups in the View menu
import { getPins } from './logic/pins.js';
import { getPanels, INSP_PANES, INSP_KEYS, togglePane } from './logic/panels.js';
import { setRibbon, useRibbonPref } from './logic/ribbonPref.js';
import { useLayoutSync, exportLayoutJson, importLayoutJson } from './logic/layoutPrefsSync.js';
import { toggleNav, toggleBottom } from './shell/keys.ts';
import { PANE_KEY } from './shell/InspectorPanel.jsx';
import { ROLE_PRESETS, presetForRole } from './logic/layouts.js';
import { canUnlockLayout, unlockLayout } from './logic/presetOps.js';
import { Icon } from './icons.jsx';
import { G, hueOf } from './shell/glyphs.jsx';
import { EngineChip } from './shell/HeaderNav.jsx';
import { makeApi } from './api.js';
import { applyAppearance } from './logic/appearance.js';
import { themeToggle } from './logic/headerChip.js';
import hx from '../i18n/ws/headerx.json' with { type: 'json' };
import { getQuick } from './logic/quick.js';
import { ActivityBell } from './shell/ActivityCentre.jsx';
import CalcIndicator from './shell/CalcIndicator.jsx';
import { useBus } from './components/useBus.js';
import { usePanels } from './shell/adapter.js';
import { runAct } from './shell/barActions.ts';
import { KpiChips, kpiFive, MetaBar } from './shell/Ribbon.jsx';
import TourLaunch from '../onboarding/TourLaunch.jsx';
import { bestEffort } from '../util/safe.js';
import { openSettings } from '../views/settings/open.ts';
import { openHelp } from '../help/open.js';

addStrings(p6s);
addStrings(hx);

// SolvaMods (home-hub MOD-001 statusItem): loaded only once a mod is installed (plugins/boot.js sets app._xModsAny)
const FeedbackButton = React.lazy(() => import('./shell/FeedbackButton.jsx')); // F204: point at an element and send a note
const PersonChip = React.lazy(() => import('../views/PersonChip.tsx')); // F205: who is signed in, sign out, People & Access for owners
const ModStatus = React.lazy(() => import('../views/mods/ModSlots.tsx').then(m => ({ default: m.ModStatus })));
const usePins = () => { const p = getPins(); useSyncExternalStore(p.subscribe, p.version, p.version); return p; };

function sysDark() {
  try { return !!(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches); } catch { return false; }
}

function ThemeGlyph({ dark }) {
  const color = hueOf(dark ? 'moon' : 'sun');
  return (
    <svg width={13} height={13} viewBox="0 0 24 24" aria-hidden="true" style={{ color }}>
      {dark
        ? <path fill="currentColor" d="M14 3a8 8 0 1 0 7 12 7 7 0 1 1-7-12z" />
        : <g fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><circle cx="12" cy="12" r="4" /><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2" /></g>}
    </svg>
  );
}

function ThemeToggle({ app }) { // Same F56 setter the Themes window uses (api.prefs('F56').set) and the same applyAppearance refresh.
  const api = React.useMemo(() => makeApi(app), [app]);
  const [, bump] = useState(0);
  const theme = api.prefs('F56').get('theme', 'light');
  const t = themeToggle(theme, sysDark());
  React.useEffect(() => {
    const on = (e) => {
      if (e && e.key && e.key !== 'airl.ws.F56.theme') return;
      applyAppearance();
      bump(n => n + 1);
    };
    window.addEventListener('storage', on);
    return () => window.removeEventListener('storage', on);
  }, []);
  const flip = () => {
    api.prefs('F56').set('theme', t.next);
    applyAppearance();
    bump(n => n + 1);
    try { window.dispatchEvent(new Event('solvarium:f56-theme')); } catch (e) { bestEffort('theme sync event: no window')(e); }
    if (app && app.forceUpdate) app.forceUpdate();
  };
  return (
    <button type="button" className="it sb-icon-btn" data-testid="ws-sb-theme" aria-pressed={t.pressed ? 'true' : 'false'}
      title={tr(t.pressed ? 'ws.hdrx.theme_dark' : 'ws.hdrx.theme_light')} aria-label={tr(t.pressed ? 'ws.hdrx.theme_dark' : 'ws.hdrx.theme_light')} onClick={flip}>
      <ThemeGlyph dark={t.pressed} />
    </button>
  );
}

// The mock's View popover (four-panel-layout-mock.html, popHtml 'view'): the same rows in the same order, each one doing the real thing.
// The registry sections below it (windows, layouts, panels, views ...) stay after a divider.
function MockViewRows({ app, close }) {
  const rp = useRibbonPref(), loc = useLocale(), P = getPanels(), nav = P.get('nav'), bottom = P.get('bottom'), insp = P.get('insp');
  const paneOpen = (k) => insp.open && insp.panes.includes(k);
  const paneClick = (k) => { // same as the icon column of the inspector
    if (paneOpen(k)) { P.patch('insp', togglePane(insp, k)); return; }
    if (!insp.open) P.patch('insp', { panes: [k], fold: [] });
    P.patchView('insp', app.state.tab, { tab: k });
    P.patch('insp', { open: true, folded: false });
  };
  const row = (key, label, hint, on, run) => (
    <button type="button" role="menuitem" key={key} className="export-item" data-testid={'ws-view-m-' + key} onClick={() => { close(); run(); }}>
      <span className="ck">{on ? <Icon n="check" s={12} /> : null}</span><span className="lb">{label}</span>{hint ? <span className="ht">{hint}</span> : null}
    </button>
  );
  return (
    <>
      <div className="menu-hd">{tr('ws.view.m_hd')}</div>
      {row('nav', tr('ws.view.m_nav'), '', nav.open && !nav.folded, () => toggleNav(P))}
      {row('det', tr('ws.view.m_det'), 'Ctrl+J', bottom.open, () => toggleBottom(P))}
      {row('fold', tr('ws.view.m_fold'), '', rp.collapsed, () => setRibbon({ collapsed: !rp.collapsed }))}
      <div className="msep" />
      {row('lab', tr('ws.view.m_lab'), '', !rp.icons, () => setRibbon({ icons: false }))}
      {row('ico', tr('ws.view.m_ico'), '', rp.icons, () => setRibbon({ icons: true }))}
      <div className="msep" />
      {INSP_PANES.map(k => { const key = Object.keys(INSP_KEYS).find(x => INSP_KEYS[x] === k); return row('pane-' + k, tr(PANE_KEY[k]), key ? 'Ctrl+Alt+' + key : '', paneOpen(k), () => paneClick(k)); })}
      <div className="msep" />
      {row('lang', tr('ws.view.m_lang'), loc.slice(0, 2).toUpperCase(), false, () => setLocale(loc === 'en' ? 'id' : 'en'))}
      {row('pres', tr('ws.view.m_pres'), tr('ws.view.m_esc'), false, () => window.dispatchEvent(new CustomEvent('ws-apply-layout', { detail: 'presenting' })))}
      <div className="msep" />
    </>
  );
}

function ViewMenu({ app, v, anchor }) {
  const [pos, setPos] = useState(null);
  useLayoutEffect(() => { const r = anchor.current && anchor.current.getBoundingClientRect(); if (r) setPos({ left: r.left, top: r.bottom + 6 }); }, []);
  const views = [...(v.mainTabs || []), ...(v.labTabs || [])].map(t => ({ key: t.key, label: t.label }));
  const menu = buildViewMenu({ app, t: tr, views });
  const close = () => app.setState({ menu: null });
  if (!pos) return null;
  return createPortal(
    <div className="export-menu ws-viewmenu" role="menu" data-testid="ws-view-menu" style={{ position: 'fixed', left: pos.left, top: pos.top, right: 'auto', zIndex: 95, maxHeight: 'calc(100vh - 80px)', overflowY: 'auto' }}>
      <button type="button" role="menuitem" className="export-item" data-testid="ws-pw-open" title={tr('ws.view.pw_title')} onClick={() => { close(); app.wsOpen('U01'); }}>
        <span className="ck">{app.wsIsOpen('U01') ? <Icon n="check" s={12} /> : null}</span><span className="lb">{tr('ws.view.project_window')}</span><span className="ht">F2</span>
      </button>
      <div className="msep" />
      <MockViewRows app={app} close={close} />
      {menu.map(sec => (
        <React.Fragment key={sec.id}>
          <div className="menu-hd">{sec.title}</div>
          {sec.items.map(it => (
            <React.Fragment key={it.key}>
              {it.sep ? <div className="msep" /> : null}
              <button type="button" role="menuitem" className="export-item" disabled={it.disabled} title={it.disabled ? it.reason : undefined} data-testid={'ws-view-' + it.key}
                onClick={() => { close(); if (it.onClick) it.onClick(); }}>
                <span className="ck">{it.on ? <Icon n="check" s={12} /> : null}</span>
                <span className="lb">{it.label}</span>
                {it.hint ? <span className="ht">{it.hint}</span> : null}
              </button>
            </React.Fragment>
          ))}
        </React.Fragment>
      ))}
      <div className="msep" />
      <TourLaunch app={app} />
    </div>,
    document.body,
  );
}

// Header Layout menu (U02): "Layout: <name>" chip -> saved layouts, role presets, Save current (Ctrl+Alt+S), Save as new, Reset, Restore the last auto-save.
function LayoutMenu({ app, anchor, compact }) {
  const [pos, setPos] = useState(null), [name, setName] = useState(''), impRef = useRef(null);
  const sync = useLayoutSync();
  useLayoutEffect(() => { const r = anchor.current && anchor.current.getBoundingClientRect(); if (r) setPos({ left: Math.max(compact ? 8 : -Infinity, Math.min(r.left, window.innerWidth - 330)), top: r.bottom + 6 }); }, []);
  if (!pos) return null;
  const close = () => app.setState({ menu: null });
  const layouts = app.wsLayouts(), cur = app.wsLayoutName(), auto = app.wsAutoInfo(), prev = app.wsLastAuto(), role = app.wsRole(), mine = presetForRole(role);
  const when = (at) => (at ? new Date(at).toLocaleString([], { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : '');
  const act = (fn) => () => { close(); fn(); };
  const doExport = () => {
    const json = exportLayoutJson();
    try {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
      a.download = 'solvarium-layout.json';
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    } catch { /* ignore */ }
    if (app.wsToast) app.wsToast(tr('ws.lay.exported'));
  };
  const doImport = (e) => {
    const f = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!f) return;
    f.text().then((txt) => {
      const r = importLayoutJson(txt);
      if (app.wsToast) app.wsToast(r.ok ? tr('ws.lay.imported') : r.error);
      if (r.ok) close();
    }).catch(() => {});
  };
  // the mock's rows (Layout of the Gantt) first, each on the real Gantt layout command; the window layouts follow after the divider
  const gl = (app.state.gantt || {}).layoutId || '';
  const gApply = (id) => { app.gtApplyLayout(id); app.setState({ tab: 'gantt' }); };
  const gRow = (k, label, on, run, disabled) => (
    <button type="button" role="menuitem" key={k} className="export-item" disabled={!!disabled} data-testid={'ws-glayout-' + k} onClick={act(run)}>
      <span className="ck">{on ? <Icon n="check" s={12} /> : null}</span><span className="lb">{label}</span>
    </button>
  );
  const saveNew = () => { const n = name.trim(); if (!n) return; if (app.wsSaveLayout(n)) { app.wsToast(tr('ws.lay.saved', { name: n })); setName(''); close(); } };
  return createPortal(
    <div className={'export-menu ws-layoutmenu' + (compact ? ' ws-deck-pop' : '')} role="menu" data-testid="ws-layout-menu" style={{ position: 'fixed', left: pos.left, top: pos.top, right: 'auto', zIndex: 95, width: 320 }}>
      <div className="menu-hd">{tr('ws.lay.g_hd')}</div>
      {gRow('auto', tr('ws.lay.g_auto'), !gl, () => gApply(''))}
      {gRow('planner', tr('ws.lay.g_planner'), gl === 'b:planner', () => gApply('b:planner'))}
      {gRow('crit', tr('ws.lay.g_crit'), gl === 'b:critical', () => gApply('b:critical'))}
      {gRow('res', tr('ws.lay.g_res'), gl === 'b:resource', () => gApply('b:resource'))}
      {gRow('look', tr('ws.lay.g_look'), false, () => app.wsOpen('F24'))}
      <div className="msep" />
      {gRow('save', tr('ws.lay.g_save'), false, () => app.gtSaveLayout(false))}
      {gRow('pub', tr('ws.lay.g_pub'), false, () => app.gtPublish(), !app.gtIsAdmin())}
      {gRow('reset', tr('ws.lay.g_reset'), false, () => app.gtResetSettings())}
      <div className="msep" />
      <div className="menu-hd">{tr('ws.lay.hd_saved', { role: tr('ws.lay.p_' + mine) })}</div>
      <div className="export-item cur" aria-disabled="true" data-testid="ws-layout-sync-status"><span className="lb">{tr(sync.scope === 'account' ? 'ws.lay.sync_account' : 'ws.lay.sync_browser')}</span><span className="ht">{sync.savedAt ? when(sync.savedAt) : ''}</span></div>
      <div className="export-item cur" aria-disabled="true"><span className="lb">{cur || tr('ws.lay.auto')}</span><span className="ht">{auto ? tr('ws.lay.auto').toLowerCase() + ' ' + when(auto.at) : ''}</span></div>
      {layouts.map(l => (
        <button type="button" role="menuitem" key={l.name} className="export-item" data-testid={'ws-layout-' + l.name} onClick={act(() => app.wsRestoreLayout(l.name))}>
          <span className="ck">{l.name === cur ? <Icon n="check" s={12} /> : null}</span><span className="lb">{l.name}</span><span className="ht">{when(Date.parse(l.at))}</span>
        </button>
      ))}
      {!layouts.length ? <div className="note">{tr('ws.lay.none_saved')}</div> : null}
      <div className="msep" />
      <button type="button" role="menuitem" className="export-item" data-testid="ws-layout-save" onClick={act(() => { if (cur) app.wsSaveCurrentLayout(); else app.wsSaveLayoutPrompt(); })}><span className="lb">{tr('ws.lay.save_current')}</span><span className="ht">Ctrl+Alt+S</span></button>
      <div className="row" style={{ display: 'flex', gap: 6, padding: '2px 10px 6px' }}>
        <input type="text" value={name} placeholder={tr('ws.lay.name_ph')} data-testid="ws-layout-name" onChange={e => setName(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') saveNew(); e.stopPropagation(); }} style={{ flex: 1, minWidth: 0 }} />
        <button type="button" className="btn sm" disabled={!name.trim()} data-testid="ws-layout-savenew" onClick={saveNew}>{tr('ws.lay.save_new')}</button>
      </div>
      <button type="button" role="menuitem" className="export-item" data-testid="ws-layout-reset" onClick={act(() => app.wsResetLayout())}><span className="lb">{tr('ws.lay.reset')}</span></button>
      <button type="button" role="menuitem" className="export-item" data-testid="ws-layout-export" onClick={act(doExport)}><span className="lb">{tr('ws.lay.export_prefs')}</span></button>
      <button type="button" role="menuitem" className="export-item" data-testid="ws-layout-import" onClick={() => impRef.current && impRef.current.click()}><span className="lb">{tr('ws.lay.import_prefs')}</span></button>
      <input ref={impRef} type="file" accept=".json,application/json" style={{ display: 'none' }} data-testid="ws-layout-import-input" onChange={doImport} />
      <div className="msep" />
      <div className="export-item cur" aria-disabled="true" data-testid="ws-layout-last"><span className="lb">{tr('ws.lay.last')}</span><span className="ht">{prev ? when(prev.at) + ' · ' + tr('ws.lay.panels', { n: prev.count }) : ''}</span></div>
      {prev ? <button type="button" role="menuitem" className="export-item" data-testid="ws-layout-restore" onClick={act(() => app.wsRestorePrevious())}><span className="lb">{tr('ws.lay.restore')}</span></button> : <div className="note">{tr('ws.lay.none_prev')}</div>}
      <div className="menu-hd">{tr('ws.lay.hd_presets')}</div>
      {ROLE_PRESETS.map(p => (
        <button type="button" role="menuitem" key={p.id} className="export-item" data-testid={'ws-preset-' + p.id} onClick={act(() => app.wsApplyPreset(p.id))}>
          <span className="lb">{tr('ws.lay.p_' + p.id)}</span><span className="ht">{p.id === mine ? tr('ws.lay.current') : p.readOnly ? tr('ws.lay.readonly') : ''}</span>
        </button>
      ))}
      <div className="note">{tr('ws.lay.note')}</div>
    </div>,
    document.body,
  );
}

// The "Layout: <name>" chip (U02), shown in the menu bar row.
export function LayoutChip({ app, compact }) {
  const lanchor = useRef(null), lopen = app.state.menu === 'ws-layout';
  const sync = useLayoutSync();
  const scopeTag = sync.scope === 'account' ? 'Account' : 'Browser';
  const tip = tr(sync.scope === 'account' ? 'ws.lay.chip_account' : 'ws.lay.chip_browser');
  const name = app.wsLayoutName() || (tr('ws.lay.auto') + ' · ' + scopeTag);
  const full = tr('ws.lay.chip', { name });
  return (
    <>
      <button type="button" ref={lanchor} className={'ws-hbtn tchip' + (lopen ? ' open' : '')} data-testid="ws-layout-chip" data-sync-scope={sync.scope} title={tip} aria-label={full} aria-haspopup="menu" aria-expanded={lopen ? 'true' : 'false'}
        onClick={() => app.setState(s => ({ menu: s.menu === 'ws-layout' ? null : 'ws-layout', exportOpen: false, twOpen: false }))}>
        <G n="views" s={14} />
      </button>
      {lopen ? <LayoutMenu app={app} anchor={lanchor} compact={compact} /> : null}
    </>
  );
}

// Left of the group tabs: one Views menu. Its first row is the Project Window (F2).
export function HeaderButtons({ app, v }) {
  const anchor = useRef(null);
  if (!app || !app.wsOpen) return null;
  const open = app.state.menu === 'ws-view';
  return (
    <>
      <button type="button" ref={anchor} className={'ws-hbtn' + (open ? ' open' : '')} data-testid="ws-view-toggle" title={tr('ws.view.pw_title')} aria-haspopup="menu" aria-expanded={open ? 'true' : 'false'}
        onClick={() => app.setState(s => ({ menu: s.menu === 'ws-view' ? null : 'ws-view', exportOpen: false, twOpen: false }))}>
        <Icon n="grid" s={14} />{tr('ws.hdr.views')}<Icon n="down" s={11} />
      </button>
      {open ? <ViewMenu app={app} v={v} anchor={anchor} /> : null}
      <span className="ws-hsep" />
    </>
  );
}

// Title-bar fold and Focus: on the title row next to the window controls, and on the tab row when that row is hidden.
export function ChromeToggles({ where = 'tabs' }) {
  const q = getQuick();
  useSyncExternalStore(q.subscribe, q.version, q.version);
  const { focusMode, chromeMin } = q.get();
  const titleHidden = !!(focusMode || chromeMin);
  if (where === 'row' && titleHidden) return null;
  if (where === 'tabs' && !titleHidden) return null;
  return (
    <>
      <button type="button" className={'btn icon' + (chromeMin && !focusMode ? ' on' : '')} data-testid="hdr-chrome-fold"
        aria-pressed={chromeMin ? 'true' : 'false'} title={tr(chromeMin ? 'ws.ps.chrome_show' : 'ws.ps.chrome_hide')}
        aria-label={tr(chromeMin ? 'ws.ps.chrome_show' : 'ws.ps.chrome_hide')} onClick={() => q.chromeMin()}>
        <G n={chromeMin ? 'chevd' : 'chevu'} s={14} />
      </button>
      <button type="button" className={'btn icon' + (focusMode ? ' on' : '')} data-testid="hdr-focus"
        aria-pressed={focusMode ? 'true' : 'false'} title={tr('ws.ps.focus_tip')} aria-label={tr('ws.ps.focus_on')} onClick={() => q.focus()}>
        <Icon n={focusMode ? 'restore' : 'max'} s={14} />
      </button>
    </>
  );
}

// The status bar (SP-17-08): project [version] name, data date, selection, unsaved flag, engine state, calculation stamp, app version.
// E-01: the edition and licence on this device (nothing under the open edition, which enforces nothing). Click opens Licence and activation.
function EditionItem({ app }) {
  const store = typeof localStorage !== 'undefined' ? localStorage : null, rec = readEdition(store), st = statusLine(rec, readLicence(store));
  if (!st) return null;
  const to = st.expires || '', who = st.holder || '', keyed = st.edition !== 'free' && st.edition !== 'viewer'; // Free and Viewer need no key
  const lic = !keyed ? '' : ' · ' + (!who ? tr('ws.ed.sb_nolic') : !to ? tr('ws.ed.sb_lic_perp', { who }) : tr(st.expired ? 'ws.ed.sb_lic_exp' : 'ws.ed.sb_lic', { who, to }));
  const cap = capOf(rec), n = countOf(rec, app.project);
  const near = capHint(capState(rec, app.project)); // E-03: from 90 % of the cap, a quiet hint
  return <button type="button" className="it" data-testid="ws-sb-edition" title={near ? tr('ws.cap.hint', near) : tr('ws.ed.sb_t')} onClick={() => app.wsOpen('F97')}>{tr('ws.ed.sb', { ed: tr('ws.ed.tag_' + st.edition) })}{lic}{cap != null ? ' · ' + tr('ws.cap.sb', { n, cap }) + (near ? ' (' + tr('ws.cap.near') + ')' : '') : ''}</button>;
}

function p6Env(app) {
  let edition = '', user = '';
  try {
    const ed = readEdition(typeof localStorage !== 'undefined' ? localStorage : null).edition;
    edition = ed ? tr('ws.ed.tag_' + ed) : '';
  } catch (e) { bestEffort('no storage')(e); }
  try { const m = app.teamState && app.teamState().me; if (m && m.name) user = m.name; } catch (e) { bestEffort('unsigned')(e); }
  const store = typeof document !== 'undefined' && document.documentElement.dataset.store === 'remote' ? 'server' : 'local';
  const width = typeof window !== 'undefined' && window.innerWidth ? window.innerWidth : 1280;
  return { edition, user, store, width };
}

export function StatusBar({ app, v }) {
  const [filter] = useBus('filter', null), [navN] = useBus('navcounts', null), dirtyAt = useRef(0); // hooks first: the early return below must not change their number
  const ver = tr('app.version', { version: APP_VERSION, commit: APP_COMMIT });
  const hdr = usePanels().get('header');
  const ws = app.state.ws, groups = hdr.nav === 'groups', kpis = v.kpiVisible && groups ? <KpiChips v={kpiFive(v)} compact={hdr.kpi === 'line'} /> : null; // the Tabs header keeps its KPI strip
  const meta = groups ? <MetaBar app={app} v={v} /> : null; // project start and the calculation chip: the status bar has the width the tab row lacks
  if ((ws && ws.panels && ws.panels.status === false) || !app.state.ready) {
    return <div className="ws-status-off" style={{ flex: 'none', display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '2px 12px', fontFamily: "var(--font-mono)", fontSize: 9.5, color: 'var(--muted)', borderTop: '1px solid var(--line)' }}>{kpis || <span />}{meta}<ThemeToggle app={app} /><span data-testid="app-version">{ver}</span></div>;
  }
  const roWhy = capLockReason(app.project); // E-03: over the edition cap the project is read-only and Save is off
  const i = app.wsShellInfo(), stamp = v.calcStamp || i.stamp, nWin = ws ? Object.keys(ws.wins).length : 0;
  if (!i.dirty) dirtyAt.current = 0; else if (!dirtyAt.current) dirtyAt.current = Date.now();
  const hms = (ms) => new Date(ms).toLocaleTimeString([], { hour12: false });
  const filterText = filter ? (filter.label || (filter.chips && filter.chips[0] && filter.chips[0].label) || tr('ws.sb.filter')) : '';
  const simpleOn = !!(app && app.state && app.state.simple && app.state.simple.on);
  const status = (
    <div className="ws-status" data-testid="ws-status" data-simple={simpleOn ? '1' : '0'} aria-label={tr('ws.sb.aria')}>
      <button type="button" className="it sb-icon-btn" data-testid="ws-sb-settings" title={tr('ws.sb.settings_btn')} aria-label={tr('ws.sb.settings_btn')} onClick={() => openSettings(app, 'general')}>
        <G n="gear" s={13} />
      </button>
      <button type="button" className="it sb-icon-btn" data-testid="ws-sb-help" title={tr('ws.sb.help_btn')} aria-label={tr('ws.sb.help_btn')} onClick={() => openHelp('help')}>
        <G n="help" s={13} />
      </button>
      <ThemeToggle app={app} />
      <React.Suspense fallback={null}><FeedbackButton app={app} /></React.Suspense>
      <React.Suspense fallback={null}><PersonChip app={app} /></React.Suspense>
      <span className="it" data-testid="ws-sb-project" title={i.name}><b>{i.code ? i.code + (i.version ? ' [' + i.version + ']' : '') : i.name}</b>{i.code ? <span>{i.name}</span> : null}</span>
      <button type="button" className="it" data-testid="ws-sb-date" title={tr('ws.ph.fric_datadate_tip')} onClick={() => app.wsOpen && app.wsOpen('F218')}>{tr('ws.sb.data_date', { d: i.dataDate || i.start })}</button>
      {!simpleOn ? p6Segments(barContext(app, p6Env(app)), tr).map(s => <span key={s.id} className="it" data-testid={'ws-sb-p6-' + s.id}>{s.text}</span>) : null}
      {!simpleOn ? <span className="it" data-testid="ws-sb-sel">{tr('ws.sb.selected', { n: i.selected })}</span> : null}
      {kpis}
      {!simpleOn && navN ? <span className="it" data-testid="ws-sb-navcounts">{tr(navN.projects === 1 ? 'ws.tree.sb_p1' : 'ws.tree.sb_pn', { n: navN.projects })} · {tr(navN.portfolios === 1 ? 'ws.tree.sb_f1' : 'ws.tree.sb_fn', { n: navN.portfolios })}</span> : null}
      {!simpleOn ? <EditionItem app={app} /> : null}
      {!simpleOn ? <LoginItem app={app} /> : null}
      {filter ? <span className="it" data-testid="ws-sb-filter" title={filterText}>{filterText}</span> : null}
      {filter && filter.links ? <span className="it" data-testid="ws-sb-linkfilter">{tr('ws.sb.link_filter', { n: filter.links.length })}</span> : null}
      {!simpleOn && i.links ? <span className="it" data-testid="ws-sb-ganttlinks" title={i.links}>{tr('ws.sb.gantt_links', { f: i.links })}</span> : null}
      <button type="button" className={'it' + (i.dirty ? '' : ' ok')} data-testid="ws-sb-dirty" data-dirty={i.dirty ? '1' : '0'} data-save-state={i.saveState || (i.dirty ? 'dirty' : 'saved')} title={tr('ws.sb.rerun')} onClick={() => runAct(app, { do: 'calc', cmd: 'cpm' })}>{i.dirty ? tr('ws.sb.dirty') + (dirtyAt.current ? ' ' + hms(dirtyAt.current) : '') : (i.saveState === 'draft' ? tr('ws.sb.draft') : tr('ws.sb.clean'))}</button>
      {!simpleOn ? <span className="it" data-testid="ws-sb-engine">{v.statusText}</span> : null}
      {!simpleOn ? <EngineChip app={app} v={v} variant="status" /> : null}
      {!simpleOn && app._xModsAny ? <React.Suspense fallback={null}><ModStatus app={app} /></React.Suspense> : null}
      {!simpleOn && canUnlockLayout(app) ? <button type="button" className="it" data-testid="ws-sb-lock" title={tr('ws.ps.lock_sb_tip')} onClick={() => unlockLayout(app)}>{tr('ws.ps.lock_sb')}</button> : null}
      {!simpleOn && nWin ? <button type="button" className="it" data-testid="ws-sb-windows" onClick={() => app.wsOpen('U02')}>{tr('ws.sb.windows', { n: nWin })}</button> : null}
      {!simpleOn ? meta : null}
      {!simpleOn ? (
      <span className="xtra">
        {v.classText ? <span className="it" data-testid="ws-sb-class" title={'Detected problem class: ' + v.classText}>{v.classText}</span> : null}
        <CalcIndicator app={app} />
        <ActivityBell app={app} v={v} />
        <span className="ver" data-testid="app-version" title={ver}>{ver}</span>
      </span>
      ) : null}
      <span className="sp" />
      {!simpleOn ? <LoginUsers app={app} /> : null}
      {roWhy ? <span className="it" data-testid="ws-sb-readonly" title={roWhy}>{tr('ws.cap.sb_ro')}</span> : null}
      <span className="it" data-testid="ws-sb-shown">{tr('ws.sb.shown', { n: filter && filter.ids ? filter.ids.length : i.count, m: i.count })}</span>
      {!simpleOn ? <button type="button" className="it" data-testid="ws-status-playbooks" data-feature="AHR29" title={PLAYBOOKS_DIR} onClick={() => app.wsOpen('F206')}>{PLAYBOOKS_DIR}</button> : null}
      {!simpleOn ? <button type="button" className="it" data-testid="ws-sb-stamp" title={stamp + (v.calcHelp ? '\n' + v.calcHelp : '') + '\n' + tr('ws.sb.rerun')} aria-label={String(stamp) + ' ' + String(tr('ws.sb.q_stamp'))} onClick={() => runAct(app, { do: 'calc', cmd: 'cpm' })}><span className="stamp">{stamp}</span></button> : null}
    </div>
  );
  if (simpleOn || app.state.tab !== 'gantt' || hdr.mode !== 'spider' || !v.gtSavedLayout) return status;
  return <SavedStatus key={app.state.gantt.layoutId} activity={v.gtActMode} selected={i.selected}
    filter={v.gtFocus?.label || filterText} links={i.links || ''} attention={roWhy || (i.dirty ? tr('ws.sb.rerun') : '')}>{status}</SavedStatus>;
}

// Left rail stub: pinned screens (click opens, x unpins) and, while an entry is dragged, the drop slot. Hidden when nothing is pinned.
export function LeftRailHost({ app }) {
  const pins = usePins();
  const [over, setOver] = useState(false);
  const list = pins.list(), dragging = pins.dragging();
  if (!list.length && !dragging) return null;
  const accept = (e) => { if (pins.dragging() || [...(e.dataTransfer.types || [])].includes('application/x-ws-feature')) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; setOver(true); } };
  const drop = (e) => {
    e.preventDefault(); setOver(false);
    const id = e.dataTransfer.getData('application/x-ws-feature') || pins.dragging();
    pins.setDragging(null);
    if (id) pins.pin(id);
  };
  return (
    <nav className="ws-rail" data-testid="ws-rail" aria-label={tr('ws.rail.aria')} onDragOver={accept} onDragLeave={() => setOver(false)} onDrop={drop}>
      <button type="button" className="pin pwbtn" title={tr('ws.view.project_window') + ' (F2)'} aria-label={tr('ws.view.project_window')} onClick={() => app.wsOpen('U01')}><Icon n="grid" s={14} /></button>
      <span className="sep" />
      {list.map(id => (
        <button type="button" key={id} className="pin" data-testid={'ws-rail-pin-' + id} title={app.wsFeatureName(id)} onClick={() => app.wsOpen(id)}>
          {id}
          <span className="unpin" role="button" aria-label={tr('ws.rail.unpin', { name: app.wsFeatureName(id) })} onClick={e => { e.stopPropagation(); pins.unpin(id); }}>×</span>
        </button>
      ))}
      {dragging || over ? <div className={'slot' + (over ? ' over' : '')} data-testid="ws-rail-slot" title={tr('ws.rail.drop')}>+</div> : null}
    </nav>
  );
}
