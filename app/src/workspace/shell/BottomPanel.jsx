// Docked bottom panel (U05): the dock chrome (selection strip with snap heights, maximise, float and close; tab strip with icons and badges; More menu; resize) under the main view; its content,
// BottomBody, is a lazy chunk loaded when the dock is first opened. Ctrl+J toggles it; the open tab and the height are remembered per main view.
// The DOM is the mock's #bottom: .bsel, .btabs (tabs, divider, More and its menu in one strip), .bbody. As in the mock a narrow strip clips what does not fit (keyboard focus, the Alt+Shift keys and
// a right click on the strip, which opens More, still reach every tab).
import React, { lazy, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { tr, addStrings } from '../../i18n/index.ts';
import p6bp5 from '../../i18n/ws/p6bp5.json' with { type: 'json' };
import { colsOf } from '../p6bp/w5.ts';
import { G } from './glyphs.jsx';
import { usePanels, overloadDays, selectedIds, projectKey } from './adapter.js';
import { activityFacts } from './inspectorFeed.ts';
import { problemsOf } from './problemsFeed.ts';
import { useRuns } from './runs.ts';
import { LazyBody } from './LazyBody.tsx';
import { BOTTOM_KEYS, chordTab } from './keys.ts';
import { BOTTOM_TABS, BOTTOM_MIN, SNAPS, snapBottom, resetBottom, DEFAULTS, projectPanel } from '../logic/panels.js';
import * as PB from '../logic/problems.ts';
import * as I from '../logic/inspector.ts';
import { iconOf, tabKey } from '../p6bp/tabs.ts';
import PanelSwitch from './PanelSwitch.tsx';
import BottomDockSwitcher from '../p6bp/BottomDockSwitcher.tsx';
import { normalizeDockMode } from '../p6bp/dockPanes.ts';
import { chooserFor, saveGridColumns } from '../p6bp/catalogue.ts';
import Customize from '../p6bp/Customize.tsx';
import ColumnChooser from '../p6bp/ColumnChooser.tsx';
import PanelMenu from '../p6bp/Menu.tsx';
import { bestEffort } from '../../util/safe.ts';
import { bus } from '../logic/viewBus.js';
import { dockOnTab, dockChoice } from '../logic/focusTabs.js';

addStrings(p6bp5);

const BottomBody = lazy(() => import('./BottomBody.tsx'));
const ClassicBody = lazy(() => import('./ClassicBody.tsx'));
const MORE = ['eva', 'console', 'notes']; // these tabs open from the More menu
const CLASSIC_ICON = { pred: 'predin', succ: 'succout', assign: 'users', general: 'info', status: 'check', problems: 'alert', log: 'history', report: 'doc', resources: 'bars', eva: 'trend', console: 'term', notes: 'note' };

function useDockProject(app, P) {
  const key = projectKey(app), prev = useRef(null);
  useEffect(() => {
    if (prev.current == null) { prev.current = key; return; }
    if (prev.current === key) return;
    const from = prev.current;
    prev.current = key;
    P.patch('bottom', projectPanel(P.get('bottom'), from, key));
  }, [key, P]);
}
// F05: the dock steps aside on a page screen and comes back on a schedule screen; an open or close made on a page screen is kept for it
function usePageDock(app, P) {
  const tab = app.state.tab, open = P.get('bottom').open, seen = useRef(open);
  useEffect(() => { const p = dockOnTab(P.get('bottom'), tab); if (p) P.patch('bottom', p); }, [tab, P]);
  useEffect(() => {
    if (seen.current === open) return;
    seen.current = open;
    const p = dockChoice(P.get('bottom'), tab, open);
    if (p) P.patch('bottom', p);
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
}
const KEY_OF = Object.fromEntries(Object.entries(BOTTOM_KEYS).map(([k, t]) => [t, 'Alt+Shift+' + k]));
const Badge = ({ n, tone, t }) => (n > 0 ? <span className={'bdg' + (tone === 'bad' ? ' b' : tone === 'warn' ? ' w' : '')} data-testid={t}>{n}</span> : null);

// the mock's badges and no others: the links and resources of the selected activity, and one count on Problems (orange, red when an error is among them);
// the split into errors / warnings, the over-capacity days, the log entries and the notes are in the tab's tooltip
function TabBadges({ id, pc, cnt }) {
  if (cnt[id]) return <Badge n={cnt[id]} tone="cnt" t={'bp-badge-' + id} />;
  if (id === 'problems') return <Badge n={pc.error + pc.warn} tone={pc.error ? 'bad' : 'warn'} t="bp-badge-problems" />;
  return null;
}

function Dock({ app, P, st, runs }) {
  const view = app.state.tab, mem = P.view('bottom', view);
  const panel = st.panel === 'classic' ? 'classic' : 'p6';
  const p6Mode = normalizeDockMode(st.p6 && st.p6.mode);
  const pickP6Mode = (nextMode) => P.patch('bottom', { open: true, panel: 'p6', p6: { ...st.p6, mode: normalizeDockMode(nextMode) } });
  const [live, setLive] = useState(null), [clip, setClip] = useState([]), [menu, setMenu] = useState(false), host = useRef(null), popEl = useRef(null), [popMax, setPopMax] = useState(0), [custom, setCustom] = useState(false);
  const [emptyDetailsExpanded, setEmptyDetailsExpanded] = useState(false);
  const [ctx, setCtx] = useState(null), [tabsDlg, setTabsDlg] = useState(false), [colsDlg, setColsDlg] = useState(null);
  // P6 Mode View > Bottom Layout Options (PM-030) asks for the Customize Activity Details dialog through the view bus; a request made before the dock mounted waits there
  useEffect(() => { const take = () => { if (bus.get('p6bp.customize', null)) { bus.set('p6bp.customize', undefined); setTabsDlg(true); } }; take(); return bus.sub((k) => { if (k === 'p6bp.customize') take(); }); }, []);
  const tabsEl = useRef(null);
  const shown = panel === 'classic' ? BOTTOM_TABS.filter(t => !st.hidden.includes(t)) : (st.p6.display.length ? st.p6.display : st.display);
  // never sized by the user: a sixth of the window at most, so the main view (the Gantt rows) keeps the room on a laptop screen
  const tab = panel === 'classic' ? (shown.includes(mem.tab) ? mem.tab : shown[0]) : (shown.includes(st.p6.tab) ? st.p6.tab : shown[0]);
  const defaultHeight = Math.max(BOTTOM_MIN, mem.h || (st.h === DEFAULTS.bottom.h ? Math.min(st.h, Math.round(window.innerHeight / 6)) : st.h));
  const pickPanel = (next) => { const key = projectKey(app); const mem = projectPanel({ ...st, panel: next }, key, key); P.patch('bottom', { panel: mem.panel, panelBy: mem.panelBy }); };
  const cap = (k) => tr(panel === 'classic' ? 'ws.bp.tab_' + k : tabKey(k));
  const pc = PB.counts(problemsOf(app)), over = overloadDays(app);
  let logN = 0, notesN = 0;
  try { logN = app.histInfo ? app.histInfo().count | 0 : 0; notesN = I.notesOf(app.wsApi().ext('U05'), '_project').length; } catch (e) { bestEffort('history or notes not ready')(e); }
  // the one selected activity: the selection strip and the counts on Predecessors / Successors / Assignments
  const ids = selectedIds(app), f = ids.length === 1 ? activityFacts(app, ids[0]) : null, a = f && f.a, links = a ? I.linkRows(app.project, a.id) : null;
  const selectionHint = ids.length > 1 ? tr('ws.bp.sel_many', { n: ids.length }) : tr('ws.bp.sel_none');
  const header = P.get('header');
  const compactEmpty = view === 'gantt' && header.mode === 'solvarium' && !header.simple &&
    panel === 'p6' && p6Mode === 'details' && tab === 'general' && !ids.length && !app.state.gantt?.selGroup &&
    !mem.h && st.h === DEFAULTS.bottom.h && !st.max && !live && !emptyDetailsExpanded;
  const h = compactEmpty ? 66 : defaultHeight;
  useEffect(() => {
    if (ids.length || view !== 'gantt') setEmptyDetailsExpanded(false);
  }, [ids.length, view]);
  const pickTab = (k) => { setEmptyDetailsExpanded(k === 'general' && compactEmpty); if (panel === 'classic') P.patchView('bottom', view, { tab: k }); else P.patch('bottom', { p6: { ...st.p6, tab: k } }); };
  const cnt = a ? { pred: links.preds.length, succ: links.succs.length, assign: Object.keys(a.req || {}).length } : {};
  const badges = (k) => <TabBadges id={k} pc={pc} cnt={cnt} />;
  const counts = { problems: pc.error + pc.warn ? tr('ws.bp.tt_problems', { e: pc.error, w: pc.warn }) : '', resources: over ? tr(over === 1 ? 'ws.bp.tt_over_1' : 'ws.bp.tt_over', { n: over }) : '', log: logN ? tr(logN === 1 ? 'ws.bp.tt_log_1' : 'ws.bp.tt_log', { n: logN }) : '', notes: notesN ? tr(notesN === 1 ? 'ws.bp.tt_notes_1' : 'ws.bp.tt_notes', { n: notesN }) : '' };
  const tabTitle = (k) => { const d = [...'0123456789'].find(x => chordTab(x) === k); return cap(k) + (counts[k] ? ' (' + counts[k] + ')' : '') + ' · ' + (KEY_OF[k] || '') + (d ? ' · Ctrl+J ' + d : ''); };
  const applyDisplay = (next) => {
    const display = next.display, keep = display.includes(st.p6.tab) ? st.p6.tab : (display[0] || 'general');
    P.patch('bottom', { p6: { ...st.p6, display, tab: keep } });
  };
  const strip = shown.filter(k => panel !== 'classic' || !MORE.includes(k));
  useEffect(() => { // as the mock: a click outside the strip, or Escape, closes More
    if (!menu) return undefined;
    const off = (e) => { if (e.type === 'keydown' ? e.key === 'Escape' : !(tabsEl.current && tabsEl.current.contains(e.target))) setMenu(false); };
    window.addEventListener('pointerdown', off); window.addEventListener('keydown', off);
    return () => { window.removeEventListener('pointerdown', off); window.removeEventListener('keydown', off); };
  }, [menu]);
  useLayoutEffect(() => { // tabs the strip clips (as the mock) stay reachable: the menu lists them under its divider
    if (!menu || !tabsEl.current) return;
    const lim = tabsEl.current.getBoundingClientRect().right + 1;
    setClip(strip.filter(k => { const b = tabsEl.current.querySelector('[data-testid="bp-tab-' + k + '"]'); return b && b.getBoundingClientRect().right > lim; }));
  }, [menu, strip.join()]);
  useLayoutEffect(() => { // the menu never runs past the window: what does not fit scrolls inside it, so every row stays reachable by the pointer
    if (!menu) return undefined;
    const fit = () => {
      if (!popEl.current || !tabsEl.current) return;
      const bounds = tabsEl.current.getBoundingClientRect();
      const available = compactEmpty ? bounds.top : window.innerHeight - popEl.current.getBoundingClientRect().top;
      setPopMax(Math.max(80, Math.floor(available - 8)));
    };
    fit(); window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, [menu, custom, tab, h, compactEmpty]);
  const hostH = () => { const el = host.current && host.current.parentElement; return el ? el.clientHeight : 800; };
  const classicTab = panel === 'classic' ? tab : st.tab;
  const setH = (px) => { const s = snapBottom(px, hostH()); P.patchView('bottom', view, { tab: classicTab, h: s.h }); P.patch('bottom', { h: s.h, max: false }); };
  const drag = (e) => {
    if (e.button !== 0) return; e.preventDefault();
    const y0 = e.clientY, h0 = h; let cur = null;
    const mv = (ev) => { const s = snapBottom(h0 + (y0 - ev.clientY), hostH()); cur = s.h; setLive({ h: s.h, snap: s.snap }); };
    const up = () => { window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); setLive(null); if (cur === null) return; P.patchView('bottom', view, { tab: classicTab, h: cur }); P.patch('bottom', { h: cur }); };
    window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up);
  };
  const glyph = (k) => (panel === 'classic' ? CLASSIC_ICON[k] : iconOf(k)) || 'doc';
  const item = (k, go) => <button type="button" className="mi" role="menuitemradio" aria-checked={tab === k ? 'true' : 'false'} key={k} data-testid={(go ? 'bp-menu-go-' : 'bp-tab-') + k} title={tabTitle(k)} onClick={() => { setMenu(false); pickTab(k); }}><G n={glyph(k)} s={14} />{cap(k)}{badges(k)}</button>;
  const openCtx = (x, y) => setCtx({ x: Math.max(8, Math.min(x, window.innerWidth - 280)), y: Math.max(8, Math.min(y, window.innerHeight - 120)) });
  return (
    <section className={'ws-bottom' + (st.max ? ' max' : '') + (compactEmpty ? ' is-compact-empty' : '')} ref={host} style={st.max ? undefined : { height: live ? live.h : h }} data-testid="bp-panel" data-screen="P6BP" data-panel={panel} data-p6mode={p6Mode} data-tab={tab} data-h={Math.round(live ? live.h : h)} aria-label={tr(panel === 'p6' ? 'ws.p6bp.panel' : 'ws.bp.title')}
      onKeyDown={(e) => { if (e.key === 'F10' && e.shiftKey) { e.preventDefault(); const r = e.currentTarget.getBoundingClientRect(); openCtx(r.left + 16, r.top + 48); } }}>
      <div className="ws-bp-grip" onPointerDown={drag} role="separator" aria-orientation="horizontal" aria-label={tr('ws.bp.resize')} aria-description={tr('ws.bp.grip_hint')} data-testid="bp-grip" onDoubleClick={() => { const n = Math.abs(h - Math.round(hostH() / 2)) <= 18 && !st.max ? { max: true } : { max: false, h: Math.round(hostH() / 2) }; P.patch('bottom', n); if (n.h) P.patchView('bottom', view, { tab: classicTab, h: n.h }); }}>{live && live.snap ? <span className="snap" data-testid="bp-snap">{live.snap}%</span> : null}</div>
      <div className="ws-bp-sel" data-testid="bp-sel" onContextMenu={compactEmpty ? (e) => { e.preventDefault(); openCtx(e.clientX, e.clientY); } : undefined} title={a ? [a.id, a.name, a.dur + ' ' + I.bpUnit(app, app.unit()), f.start + ' → ' + f.finish, I.pctOf(a) + '% ' + tr('ws.bp.sel_complete'), tr('ws.bp.sel_pred', { n: cnt.pred }), tr('ws.bp.sel_succ', { n: cnt.succ }), tr('ws.bp.sel_res', { n: cnt.assign })].join(' · ') : undefined}>
        <PanelSwitch panel={panel} onPick={pickPanel} />
        {panel === 'p6' ? <BottomDockSwitcher mode={p6Mode} onPick={pickP6Mode} onSplit={() => { if (app.wsOpen) app.wsOpen('F36'); }} /> : null}
        {a ? (
          <>
            <span className={'ws-bp-tag' + (f.critical ? ' c' : '')}>{f.critical ? tr('ws.bp.sel_crit') : tr('ws.bp.sel_tf', { v: f.tf })}</span>
            <span className="aid">{a.id}</span><span className="nm">{a.name}</span>
            <span className="kv"><b>{a.dur} {I.bpUnit(app, app.unit())}</b> {'·'} {f.start} {'→'} {f.finish} {'·'} <b>{I.pctOf(a)}%</b> {tr('ws.bp.sel_complete')} {'·'} {tr('ws.bp.sel_pred', { n: cnt.pred })} {'·'} {tr('ws.bp.sel_succ', { n: cnt.succ })} {'·'} {tr('ws.bp.sel_res', { n: cnt.assign })}</span>
          </>
        ) : <span className="kv" title={selectionHint}>{selectionHint}</span>}
        <span className="sp" />
        {SNAPS.map(s => <button type="button" key={s} className="ibt" title={tr('ws.bp.snap', { n: s })} aria-label={tr('ws.bp.snap', { n: s })} data-testid={'bp-snap-' + s} onClick={() => setH(Math.round(hostH() * s / 100))}>{s}</button>)}
        <button type="button" className={'ibt' + (st.max ? ' on' : '')} title={st.max ? tr('ws.win.restore') : tr('ws.win.maximise')} aria-label={st.max ? tr('ws.win.restore') : tr('ws.win.maximise')} data-testid="bp-max" onClick={() => P.patch('bottom', { max: !st.max })}><G n={st.max ? 'restore' : 'max'} s={14} /></button>
        {app.wsFeature && app.wsFeature('U05') ? <button type="button" className="ibt" title={tr('ws.bp.float')} aria-label={tr('ws.bp.float')} data-testid="bp-float" onClick={() => { P.patch('bottom', { open: false }); app.wsOpen('U05'); }}><G n="float" s={14} /></button> : null}
        <button type="button" className="ibt" title={tr('ws.nav.close') + ' (Ctrl+J)'} aria-label={tr('ws.nav.close') + ' (Ctrl+J)'} data-testid="bp-close" onClick={() => P.patch('bottom', { open: false })}><G n="close" s={14} /></button>
      </div>
      <div className="ws-bp-tabs" role="tablist" ref={tabsEl} onContextMenu={(e) => { e.preventDefault(); setCustom(false); setMenu(true); }}
        onKeyDown={(e) => {
          if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
          const i = shown.indexOf(tab); if (i < 0) return;
          e.preventDefault();
          pickTab(shown[(i + (e.key === 'ArrowRight' ? 1 : shown.length - 1)) % shown.length]);
        }}>
        {strip.map((k, i) => (
          <React.Fragment key={k}>
            {k === 'problems' && i ? <span className="dv" role="presentation" /> : null}
            <button type="button" className="t" role="tab" aria-selected={tab === k ? 'true' : 'false'} data-testid={'bp-tab-' + k} title={tabTitle(k)} onClick={() => pickTab(k)}><G n={glyph(k)} s={15} />{cap(k)}{badges(k)}</button>
          </React.Fragment>
        ))}
        <button type="button" className={'t' + (panel === 'classic' && MORE.includes(tab) ? ' on' : '')} title={tr('ws.bp.menu')} aria-haspopup="menu" aria-expanded={menu ? 'true' : 'false'} data-testid="bp-menu" onClick={() => { setCustom(false); setMenu(m => !m); }}><G n="more" s={14} />{tr('ws.bp.more')}</button>
        {menu ? (
          <div className="ws-bp-pop" role="menu" data-testid="bp-menu-list" ref={popEl} style={popMax ? { maxHeight: popMax } : undefined}>
            {panel === 'classic' ? shown.filter(k => MORE.includes(k)).map(k => item(k)) : null}
            <hr />
            {clip.length ? <>{clip.map(k => item(k, true))}<hr /></> : null}
            {panel === 'p6' ? <button type="button" className="mi" role="menuitem" data-testid="bp-menu-p6" onClick={() => { setMenu(false); setTabsDlg(true); }}>{tr('ws.p6bp.customize')}</button> : null}
            {panel === 'classic' ? <button type="button" className="mi" role="menuitem" aria-expanded={custom ? 'true' : 'false'} data-testid="bp-menu-custom" onClick={() => setCustom(c => !c)}><G n="more" s={14} />{tr('ws.bp.customise')}<span className="kb">{custom ? '▴' : '▾'}</span></button> : null}
            {panel === 'classic' && custom ? <div className="live">
              {BOTTOM_TABS.map(k => <button type="button" className="mi" role="menuitemcheckbox" aria-checked={!st.hidden.includes(k) ? 'true' : 'false'} key={k} data-testid={'bp-menu-' + k}
                onClick={() => { const hid = st.hidden.includes(k) ? st.hidden.filter(x => x !== k) : [...st.hidden, k]; P.patch('bottom', { hidden: hid }); }}>
                <span className="ck">{!st.hidden.includes(k) ? <G n="check" s={12} /> : null}</span>{cap(k)}<span className="kb">{KEY_OF[k]}</span></button>)}
              <hr />
              {[['row', 'ws.bp.follow_row'], ['cursor', 'ws.bp.follow_cursor']].map(([k, key]) => (
                <button type="button" className="mi" role="menuitemcheckbox" aria-checked={st.follow[k] ? 'true' : 'false'} key={k} data-testid={'bp-menu-follow-' + k} onClick={() => P.patch('bottom', { follow: { ...st.follow, [k]: !st.follow[k] } })}>
                  <span className="ck">{st.follow[k] ? <G n="check" s={12} /> : null}</span>{tr(key)}</button>))}
              <hr />
              {app.wsFeature && app.wsFeature('U05') ? <button type="button" className="mi" role="menuitem" data-testid="bp-menu-float" onClick={() => { setMenu(false); P.patch('bottom', { open: false }); app.wsOpen('U05'); }}>{tr('ws.bp.float')}</button> : null}
              <button type="button" className="mi" role="menuitem" data-testid="bp-menu-reset" onClick={() => { setMenu(false); P.patch('bottom', resetBottom()); }}>{tr('ws.bp.reset_dock')}</button>
              <button type="button" className="mi" role="menuitem" data-testid="bp-menu-reset-views" onClick={() => { setMenu(false); P.patch('bottom', { byView: {} }); }}>{tr('ws.bp.reset_views')}</button>
              <hr />
              <button type="button" className="mi" role="menuitem" data-testid="bp-menu-toggle" onClick={() => { setMenu(false); P.patch('bottom', { open: false }); }}>{tr('ws.bp.hide_dock')}<span className="kb">Ctrl+J</span></button>
            </div> : null}
          </div>
        ) : null}
      </div>
      {!compactEmpty && <div className="ws-bp-body" onContextMenu={panel === 'p6' ? (e) => { e.preventDefault(); openCtx(e.clientX, e.clientY); } : undefined}><LazyBody name={tr(panel === 'p6' ? 'ws.p6bp.panel' : 'ws.bp.title')}>{panel === 'classic' ? <ClassicBody app={app} tab={tab} runs={runs} /> : <BottomBody app={app} tab={tab} runs={runs} p6Mode={p6Mode} />}</LazyBody></div>}
      {ctx && panel === 'p6' ? <PanelMenu dock={tab} x={ctx.x} y={ctx.y} onClose={() => setCtx(null)} onHide={() => { setCtx(null); P.patch('bottom', { open: false }); }} onCustomize={() => { setCtx(null); setTabsDlg(true); }} onColumns={() => { setCtx(null); let prefs = null; try { prefs = app.wsApi().prefs('P6BP'); } catch { prefs = null; } const spec = chooserFor(tab, prefs); if (spec) { setColsDlg(spec); return; } const exp = colsOf(tab); if (exp && prefs) setColsDlg({ gridId: 'expenses', pref: exp.pref, catalogue: exp.catalogue, selected: prefs.get(exp.pref, exp.defaults), defaults: exp.defaults }); }} /> : null}
      {tabsDlg ? <Customize display={st.p6.display} active={st.p6.display.includes(tab) ? tab : 'general'} onClose={() => setTabsDlg(false)} onApply={applyDisplay} /> : null}
      {colsDlg ? <ColumnChooser catalogue={colsDlg.catalogue} selected={colsDlg.selected} defaults={colsDlg.defaults} onClose={() => setColsDlg(null)} onApply={(ids) => { try { const prefs = app.wsApi().prefs('P6BP'); if (colsDlg.pref) prefs.set(colsDlg.pref, ids); else saveGridColumns(prefs, colsDlg.gridId, ids); } catch (e) { bestEffort('prefs not ready')(e); } setColsDlg(null); }} /> : null}
    </section>
  );
}

export default function BottomPanel({ app }) {
  const P = usePanels(), st = P.get('bottom'), runs = useRuns(app);   // records runs even while the dock is closed
  useDockProject(app, P);
  usePageDock(app, P);
  return st.open ? <Dock app={app} P={P} st={st} runs={runs} /> : null;
}
