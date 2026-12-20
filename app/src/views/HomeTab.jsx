// Home tab (docs/requirements/home-tab.prd.md HOM-001 to 009, canvas board HM15): the Home menu bar in the ribbon's place, the side menu
// in the left panel, the greeting and the context line. The view only renders: the menu model, the greeting and the schedule rows come
// from workspace/logic/homeMenu.js; every item runs a command of workspace/logic/commands.js, as the palette does.
// Steps 3 to 7 of docs/roadmap/home-tab.md add the composer, the starts, the recent cards and the drop area under the greeting; step 6 puts the
// import check, the error panel and the narrow drop highlight inside the composer (views/HomeImport.jsx, workspace/logic/homeImport.js).
import React from 'react';
import { tr, addStrings, useLocale, setLocale, getLocale } from '../i18n/index.js';
import { buildCommands } from '../workspace/logic/commands.js';
import { runAct } from '../workspace/shell/barActions.js';
import * as H from '../workspace/logic/homeMenu.js';
import { latestCutoff } from '../projects/store.js';
import { readAccount, isDemoSandbox } from '../projects/account.js';
import { bestEffort } from '../util/safe.js';
import { G, hueOf } from '../workspace/shell/glyphs.jsx';
import home from '../i18n/ws/home.json' with { type: 'json' };
import HomeComposer from './HomeComposer.jsx';
import HomeStarts from './HomeStarts.jsx';
import HomeLowerStrip from './HomeLowerStrip.jsx';
import HomeHistoryPane from './HomeHistoryPane.jsx';
import { initialSide, sideOnChat, sideOnHide, sideOnShow, readHistoryDefault, writeHistoryDefault, historyVisible, readHomeDensity, writeHomeDensity, panesForDensity } from '../workspace/logic/homeSide.js';
import { formFactor } from '../workspace/phone/phone-shell.js';
import { shouldAutoOpenWork } from '../workspace/logic/homeWorkTabs.js';
import { useDesk } from './homeDesk.js';
import HomeDrop from './HomeDrop.jsx';
import HomeImport from './HomeImport.jsx';
import HomeSuggest from './HomeSuggest.jsx';
import HomeFirstLook, { useFirstLookOn } from './HomeFirstLook.jsx';
import HomeKpiWarn from './HomeKpiWarn.jsx';
import * as I from '../workspace/logic/homeImport.js';
import { makeApi } from '../workspace/api.js';
import { SideFold } from './chat/ChatList.jsx';
import { SetupBox } from './chat/billing/index.js';
import './home-page.css';
import './home-cli.css';

const HomeCliTerminal = React.lazy(() => import('./HomeCliTerminal.jsx')); // HOD-035 (board HM23): the terminal loads on the first switch to CLI Terminal
const HomeThread = React.lazy(() => import('./HomeThread.jsx')); // home chat inline: the Assist message pieces load with the first thread
const OfficialUpdatesShowcase = React.lazy(() => import('./OfficialUpdatesShowcase.jsx'));

addStrings(home);
// SolvaMods (home-hub MOD-001): the band strip and the From mods menu group load only once a mod is installed (plugins/boot.js sets app._xModsAny)
const ModBands = React.lazy(() => import('./mods/ModSlots.jsx'));
const ModMenuGroup = React.lazy(() => import('./mods/ModSlots.jsx').then(m => ({ default: m.ModMenuGroup })));

const SIDE_KEY = 'solvarium.home.side.v1:'; // open or closed per user (HOM-008); a narrow window starts closed (HOM-009)
const readSide = (user, width) => { try { const v = localStorage.getItem(SIDE_KEY + user); if (v === '1' || v === '0') return v === '1'; } catch (e) { bestEffort('no storage: the side menu takes its width default')(e); } return width >= 1100; };
const WORK_KEY = 'solvarium.home.work.dismissed.v1:'; // HOD OD-Q4: closing the auto-opened Files pane stops the auto-open for this user
const workGone = (user) => { try { return localStorage.getItem(WORK_KEY + user) === '1'; } catch (e) { bestEffort('no storage: the Files pane may open again')(e); return false; } };
const saveSide = (user, open) => { try { localStorage.setItem(SIDE_KEY + user, open ? '1' : '0'); } catch (e) { bestEffort('no storage: the side menu state lasts this visit only')(e); } };

function useWidth() {
  const [w, setW] = React.useState(() => (typeof window === 'undefined' ? 1528 : window.innerWidth));
  React.useEffect(() => { const on = () => setW(window.innerWidth); window.addEventListener('resize', on); return () => window.removeEventListener('resize', on); }, []);
  return w;
}
// home-hub: the work pane and the Session rail take room from Home, so the menu bar folds on the page's own width, not the window's
function usePageWidth(ref, fallback) {
  const [w, setW] = React.useState(0);
  React.useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(() => setW(el.clientWidth)); ro.observe(el); setW(el.clientWidth);
    return () => ro.disconnect();
  }, [ref]);
  return w ? Math.min(w, fallback) : fallback;
}

const TAB_ICON = { file: 'project-open', conn: 'link', skedy: 'hints', view: 'layout-open', help: 'help', quick: 'find' }; // the ribbon's full-colour set (p6Icons.js)
// ribbon look (icon over a small label): one mono glyph per item key (glyphs.jsx); an unknown key falls back to the menu glyph
const MI_ICON = { new_project: 'plus', folders: 'folder', open_storage: 'folder', open_file: 'doc', windows: 'panes', import_wizard: 'dl', import_text: 'note',
  save_version: 'save', export: 'share', print: 'print', close_project: 'x', p6_import: 'dl', p6_export: 'share', msp_import: 'dl', msp_export: 'share',
  spider_tables: 'tree', script: 'term', xl_link: 'link', xl_sync: 'sparksync', gridcraft: 'views', models: 'spark', mcp: 'route', assist: 'spark', team: 'users',
  first_look: 'eye', health: 'check', critical: 'cpm', kb: 'layers', skills: 'tag', themes: 'display', colours: 'sliders', lang_en: 'note', lang_id: 'note',
  locale: 'clock', status_bar: 'bars', focus: 'max', presets: 'pin', palette: 'search', hotkeys: 'key', overlay: 'help', help: 'help', tutorials: 'play',
  tour: 'flag', whats_new: 'bell', about: 'info', licence: 'doc', back: 'arrowl', forward: 'arrowr', projects: 'menu', find: 'search', favourites: 'pin' };
const MB_KEY = 'solvarium.home.mb.v1:'; // the menu panel shown or hidden, per user
function MenuBar({ app, v, on, setOn, side, toggleSide, toggleRef, hist, toggleHist, histRef, width, hasProject, thread }) {
  const user = app.wsUser ? app.wsUser() : 'local';
  const [shut, setShut] = React.useState(() => { try { const v = localStorage.getItem(MB_KEY + user); return v == null ? true : v === '1'; } catch { return true; } });
  const setShutSaved = (x) => { setShut(x); try { localStorage.setItem(MB_KEY + user, x ? '1' : '0'); } catch (e) { bestEffort('no storage: the menu panel state lasts this visit only')(e); } };
  const shutWas = React.useRef(false);
  React.useEffect(() => { // chat: fold the 92 px menu panel for height; restore it if this visit folded it
    if (thread) { if (!shut) { shutWas.current = true; setShutSaved(true); } }
    else if (shutWas.current) { shutWas.current = false; setShutSaved(false); }
  }, [thread]); // eslint-disable-line react-hooks/exhaustive-deps
  const pick = (id) => { setOn(id); if (shut) setShutSaved(false); };
  const views = [...((v && v.mainTabs) || []), ...((v && v.labTabs) || [])].map(t => ({ key: t.key, label: t.label })); // as the palette builds them (QuickCore)
  const cmds = React.useMemo(() => {
    try { return buildCommands({ app, features: app.wsFeatures ? app.wsFeatures() : [], views, role: app.wsRole ? app.wsRole() : 'planner', projects: app.state.projRows || [] }); } catch { return []; }
  }, [app, app.state.projRows]); // eslint-disable-line react-hooks/exhaustive-deps
  const byId = React.useMemo(() => new Map(cmds.map(c => [c.id, c])), [cmds]);
  const known = React.useMemo(() => new Set(byId.keys()), [byId]);
  const fold = H.menuTabs(width), [moreOpen, setMoreOpen] = React.useState(false);
  const tab = H.MENU.find(t => t.id === on) || H.MENU[0];
  // owner 2026-11-09: an item whose window is showing (in the work pane or floating) closes it on the next click, as a toggle
  const shownWin = (c) => { const ws = app.state.ws, fid = c && c.featureId; if (!ws || !fid) return null; const k = Object.keys(ws.wins || {}).find(x => ws.wins[x].id === fid); const g = k && (ws.groups || []).find(x => x.keys.includes(k)); return g && !g.min ? k : null; };
  const run = (item) => {
    if (item.act) { runAct(app, item.act); return; }
    const c = byId.get(item.cmd), why = c && c.enabled ? c.enabled(app) : null;
    if (!c || !c.run) return;
    if (shownWin(c) && app.wsClose) { app.wsClose(c.featureId); return; }
    if (why) { if (app.wsToast) app.wsToast(why); return; }
    c.run(app);
  };
  const tabKey = (e) => { // HOM-009: Left and Right move between the shown tabs
    const ids = fold.shown, i = ids.indexOf(on);
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    e.preventDefault();
    const next = ids[(i + (e.key === 'ArrowRight' ? 1 : -1) + ids.length) % ids.length];
    setOn(next);
    const b = e.currentTarget.parentNode.querySelector('[data-testid="home-mt-' + next + '"]'); if (b) b.focus();
  };
  const keep = width < 800 ? 2 : 3; // home-hub: with the work pane open Home can be narrower than 800 px; the rest stay live under More
  const groups = width < 1100 ? tab.groups.slice(0, keep) : tab.groups, folded = width < 1100 ? tab.groups.slice(keep) : [];
  const prefs = { firstLook: useFirstLookOn() }; // the on / off items (homeMenu.js `pref`) show their state
  const itemBtn = (item) => { const st0 = H.itemState(item, { hasProject, known, prefs }), st = st0.pressed == null && shownWin(byId.get(item.cmd)) ? { ...st0, pressed: true } : st0; return ( // folded or not, every item stays a live control (no control removed for a look)
    <button key={item.key} type="button" className="home-mi" style={{ '--ic': hueOf(item.key) }} data-testid={'home-mi-' + tab.id + '-' + item.key} aria-disabled={st.disabled || undefined} aria-pressed={st.pressed}
      title={st.reason ? tr(st.reason) : (item.tip ? tr(item.tip) : tr(item.label)) + (item.keys ? ' (' + item.keys + ')' : '')} onClick={() => { if (!st.disabled) run(item); }}>
      <G n={MI_ICON[item.key] || 'menu'} s={18} /><span>{tr(item.label)}</span>
    </button>); };
  return (
    <div className="home-mb" data-testid="home-menubar">
      <div className="home-mbt" role="tablist" aria-label={tr('ws.home.menu')}>
        <button type="button" ref={toggleRef} className="home-tg" aria-expanded={side} aria-controls="home-side" data-testid="home-side-toggle" title={tr('ws.home.side_tip')} onClick={toggleSide}>
          <span aria-hidden="true" className="home-tg-ic" />{width >= 1100 ? tr('ws.home.side') : <span className="sr-only">{tr('ws.home.side')}</span>}
        </button>
        {fold.shown.map(id => { const t = H.MENU.find(x => x.id === id); return (
          <button key={id} type="button" role="tab" aria-selected={on === id} tabIndex={on === id ? 0 : -1} data-testid={'home-mt-' + id} onKeyDown={tabKey} onClick={() => pick(id)}><G n={'p6:' + TAB_ICON[id]} s={16} />{tr(t.label)}</button>); })}
        {fold.more.length ? (
          <span className="home-more">
            <button type="button" aria-haspopup="menu" aria-expanded={moreOpen} data-testid="home-mt-more" onClick={() => setMoreOpen(o => !o)}
              onKeyDown={e => { if (e.key === 'Escape') setMoreOpen(false); }}>{tr('ws.home.more')}</button>
            {moreOpen ? <span className="home-more-menu" role="menu">{fold.more.map(id => (
              <button key={id} type="button" role="menuitem" data-testid={'home-mt-' + id} onClick={() => { pick(id); setMoreOpen(false); }}><G n={'p6:' + TAB_ICON[id]} s={16} />{tr(H.MENU.find(x => x.id === id).label)}</button>))}</span> : null}
          </span>) : null}
        <button type="button" ref={histRef} className={'home-tg home-hist-tg' + (hist ? ' on' : '')} aria-expanded={hist} aria-controls="home-history-pane" data-testid="home-hist-toggle" title={tr('ws.home.od.hist_tip')} onClick={toggleHist}>
          <G n="clock" s={14} />{width >= 1100 ? tr('ws.home.od.hist_title') : <span className="sr-only">{tr('ws.home.od.hist_title')}</span>}
        </button>
        <button type="button" className="home-mb-fold" aria-expanded={!shut} aria-controls={'home-panel-' + tab.id} title={tr(shut ? 'ws.home.mb_expand' : 'ws.home.mb_collapse')} aria-label={tr(shut ? 'ws.home.mb_expand' : 'ws.home.mb_collapse')} data-testid="home-mb-collapse" onClick={() => setShutSaved(!shut)}><G n={shut ? 'chevd' : 'chevu'} s={14} /></button>
      </div>
      {shut ? null : <>
      <div className={'home-mbp' + (width < 1100 ? ' narrow' : '')} role="tabpanel" aria-label={tr(tab.label)} data-testid={'home-panel-' + tab.id}>
        {groups.map(g => (
          <div key={g.id} className="home-grp">
            <div className="home-items">{g.items.map(itemBtn)}</div>
            <span className="home-gl">{tr(g.label)}</span>
          </div>))}
        {app._xModsAny ? <React.Suspense fallback={null}><ModMenuGroup app={app} tab={tab.id} /></React.Suspense> : null}
        {folded.length ? (
          <div className="home-grp">
            <div className="home-items">{folded.flatMap(g => g.items).map(itemBtn)}</div>
            <span className="home-gl">{tr('ws.home.more')}</span>
          </div>) : null}
        <p className="home-about" title={width < 1100 ? tr(tab.about) : undefined}>
          {!hasProject && tab.groups.some(g => g.items.some(i => i.needs)) ? <b>{tr('ws.home.greyed')}</b> : null}
          {width >= 1100 ? <span>{tr(tab.about)}</span> : null}
          <button type="button" className="home-link" data-testid="home-about" onClick={() => { const c = byId.get('help'); if (c && c.run) c.run(app); }}>{tr(width >= 1100 ? 'ws.home.more_about' : 'ws.home.about_tab')}</button>
        </p>
      </div></>}
    </div>
  );
}

function SideMenu({ app, v, close, onNewChat }) {
  const user = app.wsUser ? app.wsUser() : 'local', api = React.useMemo(() => makeApi(app), [app]);
  const rows = H.sideSchedules((app.state.projRows || []).map(p => { const last = latestCutoff(p); return { id: p.id, name: p.name, activities: last ? last.activity_count : null, opened: Date.parse(p.updated_at || '') || 0 }; }));
  const go = (tab) => app.setState({ tab, menu: null });
  const open = (id) => { const p = (app.state.projRows || []).find(x => x.id === id); if (p && app.projGo) app.projGo(p).then(ok => { if (ok) go('dash'); }); };
  const win = (id) => { if (app.wsOpen) app.wsOpen(id); };
  const loc = getLocale();
  return (
    <nav className="home-side" id="home-side" aria-label={tr('ws.home.side_label')} data-testid="home-side" onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); close(); } }}>
      <button type="button" className="home-new" data-testid="home-side-new-chat-btn" onClick={() => { if (v.onAgSessionNew) v.onAgSessionNew(); onNewChat(); }}><G n="plus" s={15} style={{ color: hueOf('plus') }} />{tr('ws.home.side_new_chat')}</button>
      <SideFold id="schedules" user={user} label={tr('ws.home.side_schedules')} defaultOpen={true} className="home-sc hc-fold">
        {rows.length ? rows.map(r => (
          <button key={r.id} type="button" className="home-sr" data-testid={'home-side-p-' + r.id} onClick={() => open(r.id)} title={r.name}>
            <G n="gantt" s={15} style={{ color: hueOf('gantt') }} /><span>{r.name}</span>{r.count != null ? <i aria-label={tr('ws.home.side_count', { n: r.count })}>{r.count}</i> : null}
          </button>)) : <div className="home-empty">{tr('ws.home.side_none')}</div>}
        <button type="button" className="home-sr home-va" data-testid="home-side-all" onClick={() => go('projects')}><G n="menu" s={15} style={{ color: hueOf('menu') }} />{tr('ws.home.side_view_all')}</button>
      </SideFold>
      <SideFold id="places" user={user} label={tr('ws.home.side_places')}>
      <button type="button" className="home-sr" data-testid="home-side-projects" onClick={() => go('projects')}><G n="folder" s={15} style={{ color: hueOf('folder') }} />{tr('ws.home.side_projects')}</button>
      <button type="button" className="home-sr" data-testid="home-side-assist" onClick={() => go('agent')}><G n="spark" s={15} style={{ color: hueOf('spark') }} />{tr('ws.home.side_assist')}</button>
      <button type="button" className="home-sr" data-testid="home-side-models" onClick={() => go('models')}><G n="route" s={15} style={{ color: hueOf('route') }} />{tr('ws.home.side_models')}</button>
      </SideFold>
      <SideFold id="addins" user={user} label={tr('ws.home.side_addins')}>
      <button type="button" className="home-sr" data-testid="home-side-gridcraft" onClick={() => win('F182')}><G n="views" s={15} style={{ color: hueOf('views') }} />{tr('ws.home.side_gridcraft')}</button>
      <button type="button" className="home-sr" data-testid="home-side-excel" onClick={() => win('F144')}><G n="calc" s={15} style={{ color: hueOf('calc') }} />{tr('ws.home.side_excel')}</button>
      <button type="button" className="home-sr" data-testid="home-side-store" onClick={() => win('F171')}><G n="tag" s={15} style={{ color: hueOf('tag') }} />{tr('ws.home.side_store')}</button>
      <button type="button" className="home-sr" data-testid="home-side-scenarios" onClick={() => win('F80')}><G n="flag" s={15} style={{ color: hueOf('flag') }} />{tr('ws.home.side_scenarios')}</button>
      <button type="button" className="home-sr" data-testid="home-side-compare" onClick={() => win('F153')}><G n="views" s={15} style={{ color: hueOf('views') }} />{tr('ws.home.side_compare')}</button>
      </SideFold>
      <SideFold id="alerts" user={user} label={tr('ws.home.side_alerts')}>
      <button type="button" className="home-sr" data-testid="home-side-alerts" onClick={() => win('F76')}><G n="bell" s={15} style={{ color: hueOf('bell') }} />{tr('ws.home.side_alerts_open')}</button>
      <button type="button" className="home-sr" data-testid="home-side-whats-new" onClick={() => win('F102')}><G n="note" s={15} style={{ color: hueOf('note') }} />{tr('ws.home.side_whats_new')}</button>
      </SideFold>
      <SetupBox api={api} />
      <div className="home-sf">
        <span className="home-ws">{tr('ws.home.side_workspace')}</span>
        <span className="home-seg" role="group" aria-label={tr('ws.home.g_language')}>
          <button type="button" aria-pressed={loc === 'en'} data-testid="home-side-en" onClick={() => setLocale('en')}>EN</button>
          <button type="button" aria-pressed={loc === 'id'} data-testid="home-side-id" onClick={() => setLocale('id')}>ID</button>
        </span>
        <button type="button" className="home-sr home-theme" data-testid="home-side-theme" onClick={() => win('F56')}><G n="display" s={15} style={{ color: hueOf('display') }} />{tr('ws.home.side_theme')}</button>
      </div>
    </nav>
  );
}

export default function HomeTab({ app, v }) {
  useLocale(); // re-render on a language switch
  const width = useWidth(), user = app.wsUser ? app.wsUser() : 'local';
  const [on, setOn] = React.useState('file');
  const store = typeof localStorage === 'undefined' ? null : localStorage;
  const [density, setDensity] = React.useState(() => readHomeDensity(store, user));
  const simple = density !== 'desk';
  const [sideSt, setSideSt] = React.useState(() => (readHomeDensity(store, user) === 'desk' ? initialSide(readSide(user, width) ? '0' : '1', formFactor(width) === 'phone') : sideOnHide())); // simple starts with the side closed
  const side = !sideSt.hidden;
  const [name, setName] = React.useState('');
  const seed = React.useRef(Math.random()).current; // one greeting line per visit (HOM-006)
  const toggleRef = React.useRef(null), histRef = React.useRef(null), pageRef = React.useRef(null), refocus = React.useRef(false);
  const [threadOn, setThreadOn] = React.useState(false);
  const [histDef, setHistDef] = React.useState(() => readHomeDensity(store, user) === 'desk' && readHistoryDefault(store, user));
  const [histOpen, setHistOpen] = React.useState(() => readHomeDensity(store, user) === 'desk' && readHistoryDefault(store, user));
  const [histManual, setHistManual] = React.useState(false);
  const pageW = usePageWidth(pageRef, width);
  const askRef = React.useRef(null); // the suggestions panel asks through the composer's Send
  React.useEffect(() => { let live = true; readAccount().then(a => { if (live && a.me && a.me.user) setName(a.me.user.name || ''); }); return () => { live = false; }; }, []);
  React.useEffect(() => { if (app.projLoad && !app.state.projRows) app.projLoad().catch(bestEffort('the side menu lists no schedules until the Projects store answers')); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const setSideSaved = (open) => { setSideSt(s => (open ? sideOnShow(s, threadOn) : sideOnHide())); saveSide(user, open); };
  const close = () => { setSideSaved(false); if (toggleRef.current) toggleRef.current.focus(); }; // HOM-009: Esc closes, focus returns to the toggle
  const hi = H.greeting({ hour: new Date().getHours(), name, seed });
  let info = null; try { info = app.wsShellInfo ? app.wsShellInfo() : null; } catch { info = null; }
  const custom = app.state.datasetKey === 'custom' ? app._custom : null; // WF-T07: an import not filed yet (parent prompt, store saving) is open too
  const ctx = H.openOf({ active: !!(app.projActive && app.projActive()), custom: !!custom, project: app.project, fileDataDate: custom && custom.meta && custom.meta.dataDate, dataDate: info && info.dataDate })
    || (app.project && Array.isArray(app.project.activities) && app.project.activities.length ? H.contextLine(app.project, info && info.dataDate) : null); // sync with the active schedule in the top-left header switcher
  const open = !!ctx;
  const imp = app.state.homeImport; // step 6: the read, a failure, the check and the drop highlight in the composer (HOM-022, 023, 060, 080)
  const iv = I.homeView({ narrow: width < 1100, over: !!v.dropOver, phase: imp && imp.phase, preview: !!v.importPreview });
  const down = I.modelDown(v.agChat, app.state.agent && app.state.agent.msgs); // HOM-063: the chip reads Skedy · Rules and a note says why
  // home chat inline: after a send the centre column is the thread of the active session; the composer keeps its place in the tree (its turn
  // tracking survives the switch) and moves under the thread. Back shows the hub and keeps the session; the focus goes back to the composer.
  const msgs = v.agMsgs || [], thread = threadOn; // empty open chats still show the thread (composer + empty log)
  React.useEffect(() => { setSideSt(s => sideOnChat(s, thread)); }, [thread]); // auto-hide is never saved; a manual Hide or Show wins
  const desk = useDesk(), autoWork = React.useRef(false), wsNow = app.state.ws;
  const [mode, setMode] = React.useState('chat'), [termRun, setTermRun] = React.useState(null), [cliPick, setCliPick] = React.useState('');
  const hg = wsNow && (wsNow.groups || []).find(g => g.mode === 'dock' && g.zone === 'home'), paneOpen = !!(hg && !hg.min && hg.keys.length);
  const showHist = histManual ? histOpen : historyVisible({ open: histOpen, width: pageW, paneOpen, simple });
  const setDensityTo = (next) => {
    const saved = writeHomeDensity(store, user, next);
    setDensity(saved);
    const panes = panesForDensity(saved);
    setSideSt(panes.side ? sideOnShow({}, threadOn) : sideOnHide());
    setHistManual(false);
    setHistOpen(panes.history && readHistoryDefault(store, user));
    setHistDef(panes.history && readHistoryDefault(store, user));
  };
  const toggleHist = () => { setHistManual(true); setHistOpen(!showHist); };
  const closeHist = () => { setHistManual(true); setHistOpen(false); if (histRef.current) histRef.current.focus(); };
  const toggleHistDefault = () => { const next = writeHistoryDefault(typeof localStorage === 'undefined' ? null : localStorage, user, !histDef); setHistDef(next); setHistOpen(next); setHistManual(false); };
  const openCliTerm = (id) => { if (id) setCliPick(id); setMode('cli'); };
  React.useEffect(() => {
    if (!simple && desk.local && app.wsOpen && shouldAutoOpenWork({ width, chatStarted: thread, dismissed: workGone(user), open: paneOpen })) { autoWork.current = true; app.wsOpen('F202'); }
  }, [thread, desk.local, simple]); // eslint-disable-line react-hooks/exhaustive-deps
  React.useEffect(() => { if (autoWork.current && !paneOpen) { autoWork.current = false; try { localStorage.setItem(WORK_KEY + user, '1'); } catch (e) { bestEffort('no storage: the Files pane may open again')(e); } } }, [paneOpen]); // eslint-disable-line react-hooks/exhaustive-deps
  React.useEffect(() => {
    const emptyEnter = thread && !msgs.length;
    if (!refocus.current && !emptyEnter) return;
    refocus.current = false;
    const t = pageRef.current && pageRef.current.querySelector('.home-cmp-tx');
    if (t) t.focus();
  }, [thread]); // eslint-disable-line react-hooks/exhaustive-deps
  const leave = () => { refocus.current = true; setThreadOn(false); };
  const first = msgs.find(m => m.role === 'user');
  const cli = desk.local && mode === 'cli';
  const cliReady = desk.clis.filter(c => c.installed).length;
  const openWorkPane = () => {
    if (hg && hg.min && app.wsMin) { app.wsMin(hg.gid, false); return; }
    if (app.wsOpen) app.wsOpen(desk.local ? 'F202' : 'F203');
  };
  const modeBar = desk.local ? (
    <div className="home-mode-row">
      <div className="home-mode" data-testid="home-mode">
        <span className="home-seg" role="group" aria-label={tr('ws.home.od.mode')}>
          <button type="button" aria-pressed={!cli} data-testid="home-mode-chat" onClick={() => setMode('chat')}><G n="spark" s={13} />{tr('ws.home.od.mode_chat')}</button>
          <button type="button" aria-pressed={cli} data-testid="home-mode-cli" onClick={() => setMode('cli')}><G n="term" s={13} />{tr('ws.home.od.mode_cli')}{termRun ? <i className="hct-dot on" aria-hidden="true" /> : null}</button>
        </span>
        <span className="home-mode-meta">
          {termRun ? <button type="button" className="home-strip-pill ok home-mode-pill" title={tr('ws.home.od.mode_jump')} data-testid="home-mode-running" onClick={() => setMode('cli')}><i className="hct-dot on" aria-hidden="true" />{tr('ws.home.od.term_running', { name: termRun })}</button>
            : cliReady > 0 ? <span className="home-strip-mu" data-testid="home-mode-cli-count">{cliReady === 1 ? tr('ws.home.od.mode_ready_1') : tr('ws.home.od.mode_ready_n', { n: cliReady })}</span> : null}
        </span>
      </div>
    </div>) : null;
  const col = (
    <div className={'home-col' + (thread ? ' home-thr' : ' home-spk-hero') + (cli ? ' home-cli' : '')}>
      {app._xModsAny ? <React.Suspense fallback={null}><ModBands app={app} /></React.Suspense> : null}
      {thread ? (
        <>
          {modeBar}
          <div className="home-thr-bar">
            <button type="button" className="home-thr-btn" data-testid="home-thread-back" title={tr('ws.hub.thread_back_tip')} onClick={leave}><G n="chevl" s={14} />{tr('ws.hub.thread_back')}</button>
            <b className="home-thr-t" title={first ? first.text : undefined}>{first ? first.text : tr('ws.hub.thread')}</b>
            <button type="button" className="home-link" data-testid="home-thread-assist" onClick={() => app.setState({ tab: 'agent', menu: null })}>{tr('ws.hub.thread_assist')}</button>
            <button type="button" className="home-thr-btn" data-testid="home-density" title={tr('ws.home.od.density_tip')} aria-pressed={simple} onClick={() => setDensityTo(simple ? 'desk' : 'simple')}>{simple ? tr('ws.home.od.density_simple') : tr('ws.home.od.density_desk')}</button>
            <button type="button" className="home-thr-btn" data-testid="home-thread-new" disabled={!!v.agBusy} onClick={() => { if (v.onAgSessionNew) v.onAgSessionNew(); leave(); }}>{tr('ws.hub.thread_new')}</button>
          </div>
        </>
      ) : <>
        <div className="home-eyebrow" data-testid="home-context-pill">
          {ctx && app.wsOpen ? (
            <button type="button" className="home-ctx home-ctx-btn" data-testid="home-ctx" title={tr('ws.home.od.ctx_open_gantt')} onClick={() => app.wsOpen('F203', { view: 'gantt' })}>
              {ctx.dataDate ? tr('ws.home.ctx', { name: ctx.name, n: ctx.activities, date: ctx.dataDate }) : tr('ws.home.ctx_nodate', { name: ctx.name, n: ctx.activities })}
            </button>
          ) : (
            <span className="home-ctx" data-testid="home-ctx">{ctx
              ? (ctx.dataDate ? tr('ws.home.ctx', { name: ctx.name, n: ctx.activities, date: ctx.dataDate }) : tr('ws.home.ctx_nodate', { name: ctx.name, n: ctx.activities }))
              : tr('ws.home.no_schedule')}</span>
          )}
          {isDemoSandbox() && app._demoResume && !(app._custom && app._custom.proj) ? (
            <button type="button" className="home-link" data-testid="home-demo-restore" onClick={() => { const r = app._demoResume; app._demoResume = null; if (app.projResume) app.projResume(r.project, r.cutoffId); }}>{tr('ws.home.demo_restore')}</button>
          ) : null}
        </div>
        <button type="button" className="home-link" data-testid="home-density" title={tr('ws.home.od.density_tip')} aria-pressed={simple} onClick={() => setDensityTo(simple ? 'desk' : 'simple')}>{simple ? tr('ws.home.od.density_simple') : tr('ws.home.od.density_desk')}</button>
        <h1 className="home-hi" data-testid="home-greeting">{tr(hi.key, hi.vals)}</h1>
        <p className="home-sub">{tr('ws.home.od.hero_sub')}</p>
        {modeBar}
        {ctx ? <HomeKpiWarn app={app} ask={(q) => { if (askRef.current) askRef.current(q); }} /> : null}
      </>}
      {thread && !cli ? <React.Suspense fallback={null}><HomeThread v={v} app={app} /></React.Suspense> : null}
      {desk.local && (cli || termRun) ? <React.Suspense fallback={null}><div hidden={!cli}><HomeCliTerminal app={app} scheduleName={ctx ? ctx.name : ''} initialCli={cliPick} onRunning={setTermRun} onToChat={() => setMode('chat')} /></div></React.Suspense> : null}
      <HomeComposer app={app} v={down ? { ...v, agChat: { ...v.agChat, value: 'rules' } } : v} top={<HomeImport app={app} v={v} slot={iv.slot} />} onSent={() => setThreadOn(true)} onOpenCli={openCliTerm} askRef={askRef} open={ctx} />
      {thread || cli ? null : <>
        {msgs.length ? <p className="home-thr-resume"><button type="button" className="home-link" data-testid="home-thread-resume" onClick={() => setThreadOn(true)}>{tr('ws.hub.thread_resume', { n: msgs.length })}</button></p> : null}
        <HomeFirstLook app={app} />
        <React.Suspense fallback={null}><OfficialUpdatesShowcase app={app} variant="home" onAskSkedy={(q) => { if (askRef.current) askRef.current(q); }} /></React.Suspense>
      </>}
      {down ? <p className="home-cmp-down" role="status" data-testid="home-cmp-down">{tr('ws.home.cmp_model_down', { model: v.agChat.model || v.agChat.value })}</p> : null}
      {thread || cli ? null : isDemoSandbox() ? <>
        {iv.recent ? <HomeLowerStrip app={app} v={v} open={open} ask={(q) => { if (askRef.current) askRef.current(q); }} onReview={() => setThreadOn(true)} /> : null}
        <HomeDrop app={app} v={v} />
        <HomeStarts app={app} v={v} open={open} />
      </> : <>
        <HomeDrop app={app} v={v} />
        <HomeStarts app={app} v={v} open={open} />
        {iv.recent ? <HomeLowerStrip app={app} v={v} open={open} ask={(q) => { if (askRef.current) askRef.current(q); }} onReview={() => setThreadOn(true)} /> : null}
      </>}
    </div>
  );
  return (
    <div className="home" data-testid="home-page" ref={pageRef}>
      <MenuBar app={app} v={v} on={on} setOn={setOn} side={side} toggleSide={() => setSideSaved(!side)} toggleRef={toggleRef} hist={showHist} toggleHist={toggleHist} histRef={histRef} width={pageW} hasProject={open} thread={thread} />
      <div className="home-body">
        {side ? <SideMenu app={app} v={v} close={close} onNewChat={leave} /> : null}
        <main className={'home-pg' + (thread ? ' home-pg-thr' : '')}>
          {!paneOpen && app.wsOpen ? (
            <button type="button" className="home-work-edge" data-testid="home-work-edge-open" title={tr('ws.home.od.open_workpane_tip')} aria-label={tr('ws.home.od.open_workpane_tip')} onClick={openWorkPane}>◫</button>
          ) : null}
          {thread ? null : <HomeSuggest app={app} v={v} open={open} ask={(q) => { if (askRef.current) askRef.current(q); }} />}
          <div className={thread ? 'home-thr-split' : 'home-thr-none'} data-testid={thread ? 'home-thread' : undefined}>{col}</div>
        </main>
        {showHist ? <HomeHistoryPane app={app} v={v} defaultOpen={histDef} onToggleDefault={toggleHistDefault} onClose={closeHist} onChat={() => setThreadOn(true)} onNewChat={leave} /> : null}
      </div>
    </div>
  );
}
