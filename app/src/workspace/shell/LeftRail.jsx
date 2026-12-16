// The left rail (U03): icon slots for the Navigator, one per registry category (click opens a flyout of its screens) and the pinned screens;
// reorder by drag or Alt+Shift+Up/Down, Hide / Unpin in a context menu, Alt+1..9 jump to a slot, badges for warnings, overload and
// unsaved work. Replaces the W1 stub (same data-testids: ws-rail, ws-rail-pin-<id>, ws-rail-slot, drop an entry from the Project Window to pin).
import React, { Suspense, lazy, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import cssLeft from './shell-left.css?inline';
import { isFocusTab } from '../logic/focusTabs.js';
import cssRight from './shell-right.css?inline';
import cssBottom from './shell-bottom.css?inline';
import cssTop from './shell-top.css?inline';
import cssCommon from './shell-common.css?inline';
import { injectCss } from '../windows/injectCss.js';
import { tr } from '../../i18n/index.js';
import { CATEGORIES } from '../registry.js';
import { getPins } from '../logic/pins.js';
import * as R from '../logic/rail.js';
import { G } from './glyphs.jsx';
import NavPanel from './NavPanel.jsx';
import { usePanels, overloadDays, unsavedEdits } from './adapter.js';
import { getPanels } from '../logic/panels.js';
import { problemCounts } from './problemsFeed.js';
import { toggleNav, toggleBottom, useShellKeys } from './keys.js';
import './viewSections.js';
import './viewSectionsRes.js';
import { FavIcons, FavPane, FavToast } from './Favs.jsx';

// the shell styles ride inside the app script (gzipped there) instead of the uncompressed stylesheet of the single-file build
// one <style>, one panel file each; this order keeps the cascade of the old shell.css (rules of different panels never meet on one element)
injectCss('w2shell', cssLeft + cssRight + cssBottom + cssTop + cssCommon);
const Flyout = lazy(() => import('./Flyout.jsx'));
const catName = (id) => (CATEGORIES.find(c => c.id === id) || { name: id }).name;

function Ctx({ at, items, onClose }) {
  useEffect(() => {
    const off = (e) => { if (e.type === 'keydown' && e.key !== 'Escape') return; onClose(); };
    window.addEventListener('pointerdown', off); window.addEventListener('keydown', off);
    return () => { window.removeEventListener('pointerdown', off); window.removeEventListener('keydown', off); };
  }, []);
  return (
    <div className="ws-ctx" role="menu" style={{ left: at.x, top: at.y }} onPointerDown={e => e.stopPropagation()} data-testid="ws-rail-menu">
      {items.map((it, i) => it.sep ? <div key={i} className="sep" /> : (
        <button type="button" role="menuitem" key={it.key} disabled={it.disabled} data-testid={'ws-rail-menu-' + it.key} onClick={() => { onClose(); it.run(); }}>
          <span>{it.label}</span>{it.hint ? <span className="kb">{it.hint}</span> : null}
        </button>
      ))}
    </div>
  );
}

// Customize rail: every slot in order with move up / down and hide / show (pins unpin), N of 16 used, Reset. Same stores as the context menu.
function Customise({ app, onClose }) {
  const P = usePanels(), pins = getPins();
  useSyncExternalStore(pins.subscribe, pins.version, pins.version);
  const rail = P.get('rail'), c = R.customiseRows({ order: rail.order, hidden: rail.hidden, pins: pins.list() });
  const name = (r) => (r.kind === 'nav' ? tr('ws.nav.title') : r.kind === 'cat' ? catName(r.id) : app.wsFeatureName(r.id));
  const step = (r, dir) => { if (r.kind === 'pin') pins.move(r.id, Math.max(0, pins.list().indexOf(r.id) + dir)); else P.patch('rail', { order: R.stepKey(R.systemOrder(rail.order), r.key, dir) }); };
  useEffect(() => { const k = (e) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } }; window.addEventListener('keydown', k, true); return () => window.removeEventListener('keydown', k, true); }, []);
  return createPortal(
    <div className="ws-modal-scrim" data-testid="ws-rail-customise" onPointerDown={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="ws-modal" role="dialog" aria-modal="true" aria-label={tr('ws.rail.customise')}>
        <h3>{tr('ws.rail.customise')}</h3>
        <p className="note" data-testid="ws-rail-count">{tr('ws.rail.customise_note', { used: c.used, max: c.max, hidden: c.hidden })}</p>
        <div className="ws-rail-rows">
          {c.rows.map((r, i) => (
            <div className={'row' + (r.hidden ? ' off' : '')} key={r.key} data-testid={'ws-rail-row-' + r.key.replace(':', '-')}>
              <span className="n">{String(i + 1).padStart(2, '0')}</span><span className="lb">{name(r)}</span>
              <button type="button" className="ib" aria-label={tr('ws.rail.up')} title={tr('ws.rail.up')} disabled={i === 0} onClick={() => step(r, -1)}>{'\u25b2'}</button>
              <button type="button" className="ib" aria-label={tr('ws.rail.down')} title={tr('ws.rail.down')} disabled={i === c.rows.length - 1} onClick={() => step(r, 1)}>{'\u25bc'}</button>
              {r.kind === 'pin'
                ? <button type="button" className="btn sm" onClick={() => pins.unpin(r.id)}>{tr('ws.rail.unpin_menu')}</button>
                : <button type="button" className="btn sm" data-testid={'ws-rail-toggle-' + r.key.replace(':', '-')} disabled={r.hidden && R.railFull(c)} title={r.hidden && R.railFull(c) ? tr('ws.rail.full') : undefined}
                  onClick={() => P.patch('rail', { hidden: r.hidden ? R.showKey(rail.hidden, r.key) : R.hideKey(rail.hidden, r.key) })}>{r.hidden ? tr('ws.rail.show_btn') : tr('ws.rail.hide')}</button>}
            </div>
          ))}
        </div>
        <div className="acts"><button type="button" className="btn" data-testid="ws-rail-reset" onClick={() => P.patch('rail', { hidden: [], order: [] })}>{tr('ws.rail.reset')}</button><button type="button" className="btn primary" onClick={onClose}>{tr('ws.rail.done')}</button></div>
      </div>
    </div>,
    document.body,
  );
}

function Rail({ app }) {
  const P = usePanels(), pins = getPins();
  useSyncExternalStore(pins.subscribe, pins.version, pins.version);
  const rail = P.get('rail'), nav = P.get('nav'), bottom = P.get('bottom');
  const [fly, setFly] = useState(null), [ctx, setCtx] = useState(null), [cust, setCust] = useState(false), [over, setOver] = useState(null), [dropPin, setDropPin] = useState(false);
  const refs = useRef({});
  const pc = problemCounts(app);
  const badges = R.railBadges({ warnings: pc.warn, errors: pc.error, overload: overloadDays(app), unsaved: unsavedEdits(app), alerts: R.openAlerts(app.project) });
  const items = R.railItems({ order: rail.order, hidden: rail.hidden, pins: pins.list(), badges });
  const groupsOpen = !!rail.groups, catBadge = items.filter(i => i.kind === 'cat' && i.badge).reduce((n, i) => n + i.badge.n, 0);
  const dragging = pins.dragging();
  const label = (it) => (it.kind === 'nav' ? tr('ws.nav.title') : it.kind === 'cat' ? catName(it.id) : app.wsFeatureName(it.id));
  const badgeText = (it) => (it.badge ? ' · ' + tr(it.badge === badges['cat:risk'] ? 'ws.rail.badge_alerts' : it.key === 'cat:plan' ? 'ws.rail.badge_warn' : it.key === 'cat:resources' ? 'ws.rail.badge_over' : 'ws.rail.badge_unsaved', { n: it.badge.n }) : '');
  const anchorOf = (key) => {
    const el = refs.current[key], r = el && el.getBoundingClientRect();
    if (!r) return { top: 80, left: 56 };
    const width = 330, maxH = Math.min(470, Math.round(window.innerHeight * 0.7));
    return { top: Math.max(8, Math.min(r.top, window.innerHeight - maxH - 8)), left: Math.max(8, Math.min(r.right + 4, window.innerWidth - width)) };
  };
  const showFly = (it) => setFly({ key: it.key, id: it.id, anchor: anchorOf(it.key) });
  const hideFly = () => setFly(null);

  const activate = (it) => {
    if (it.kind === 'nav') toggleNav(P);
    else if (it.kind === 'cat') { if (!groupsOpen) P.patch('rail', { groups: true }); fly && fly.key === it.key ? hideFly() : showFly(it); }
    else app.wsOpen(it.id);
  };
  // a category flyout opens on a click and goes away on Esc or a click outside it (another category slot swaps it in its own click)
  useEffect(() => {
    if (!fly) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') setFly(null); };
    const out = (e) => { if (!e.target.closest('.ws-fly, .ws-rail2 [data-kind="cat"]')) setFly(null); };
    window.addEventListener('keydown', onKey); window.addEventListener('pointerdown', out);
    return () => { window.removeEventListener('keydown', onKey); window.removeEventListener('pointerdown', out); };
  }, [fly]);
  // Alt+1..9: useShellKeys (keys.js) calls the activator the rail registers on the app
  useEffect(() => { app._wsRailGo = (n) => { const it = R.itemForDigit(items, n); if (it) activate(it); return !!it; }; return () => { app._wsRailGo = null; }; });

  const move = (it, dir) => {
    if (it.kind === 'pin') pins.move(it.id, Math.max(0, pins.list().indexOf(it.id) + dir));
    else P.patch('rail', { order: R.stepKey(R.systemOrder(rail.order), it.key, dir) });
  };
  const menuFor = (it) => [
    { key: 'up', label: tr('ws.rail.up'), hint: 'Alt+Shift+↑', run: () => move(it, -1) },
    { key: 'down', label: tr('ws.rail.down'), hint: 'Alt+Shift+↓', run: () => move(it, 1) },
    it.kind === 'pin' ? { key: 'unpin', label: tr('ws.rail.unpin_menu'), hint: 'Del', run: () => pins.unpin(it.id) } : { key: 'hide', label: tr('ws.rail.hide'), hint: 'Del', run: () => P.patch('rail', { hidden: R.hideKey(rail.hidden, it.key) }) },
    { sep: true },
    ...rail.hidden.map(k => ({ key: 'show-' + k, label: tr('ws.rail.show', { name: k === R.NAV_KEY ? tr('ws.nav.title') : catName(k.slice(4)) }), run: () => P.patch('rail', { hidden: R.showKey(rail.hidden, k) }) })),
    ...(it.kind === 'cat' ? [{ key: 'open-pw', label: tr('ws.rail.open_pw'), run: () => app.wsOpen('U01') }] : []),
    { key: 'customise', label: tr('ws.rail.customise'), run: () => setCust(true) },
  ];
  const onSlotKey = (e, it, i) => {
    const focusAt = (j) => { const n = items[Math.max(0, Math.min(items.length - 1, j))]; const el = n && refs.current[n.key]; if (el) el.focus(); };
    if (e.altKey && e.shiftKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) { e.preventDefault(); e.stopPropagation(); move(it, e.key === 'ArrowUp' ? -1 : 1); setTimeout(() => { const el = refs.current[it.key]; if (el) el.focus(); }, 0); }
    else if (e.key === 'ArrowDown' && !e.altKey) { e.preventDefault(); focusAt(i + 1); }
    else if (e.key === 'ArrowUp' && !e.altKey) { e.preventDefault(); focusAt(i - 1); }
    else if (e.key === 'Delete') { e.preventDefault(); menuFor(it).find(m => m.key === 'hide' || m.key === 'unpin').run(); }
    else if (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) { e.preventDefault(); const r = e.currentTarget.getBoundingClientRect(); setCtx({ at: { x: r.right + 6, y: r.top }, it }); }
  };
  const drop = (e, it) => {
    if (![...e.dataTransfer.types].includes('application/x-ws-rail')) return; // a screen dragged from the Project Window: the rail's own drop pins it
    e.preventDefault(); e.stopPropagation(); setOver(null);
    const src = items.find(x => x.key === e.dataTransfer.getData('application/x-ws-rail'));
    if (!src || src.key === it.key || (src.kind === 'pin') !== (it.kind === 'pin')) return; // pins reorder among pins, the other slots among themselves
    if (it.kind === 'pin') pins.move(src.id, pins.list().indexOf(it.id));
    else { const o = R.systemOrder(rail.order); P.patch('rail', { order: R.moveKey(o, src.key, o.indexOf(it.key)) }); }
  };
  const acceptFeature = (e) => { if (pins.dragging() || [...(e.dataTransfer.types || [])].includes('application/x-ws-feature')) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; setDropPin(true); } };
  const dropRail = (e) => {
    if ([...e.dataTransfer.types].includes('application/x-ws-rail')) return;
    e.preventDefault(); setDropPin(false);
    const id = e.dataTransfer.getData('application/x-ws-feature') || pins.dragging();
    pins.setDragging(null);
    if (id) pins.pin(id);
  };
  const allBtn = (
    <button type="button" key="all" className={'pin slot2' + (groupsOpen ? ' active' : '')} data-testid="ws-rail-all" aria-expanded={groupsOpen ? 'true' : 'false'} title={tr('ws.fav.all')} aria-label={tr('ws.fav.all')} onClick={() => P.patch('rail', { groups: !groupsOpen })}>
      <G n="views" s={16} />{!groupsOpen && catBadge ? <b className="ws-allbd" data-testid="ws-rail-all-badge">{catBadge > 99 ? '99+' : catBadge}</b> : null}
    </button>
  );

  return (
    <nav className="ws-rail ws-rail2" data-testid="ws-rail" aria-label={tr('ws.rail.aria')} aria-orientation="vertical" onDragOver={acceptFeature} onDragLeave={() => setDropPin(false)} onDrop={dropRail}>
      {[...items].sort((a, b) => (a.kind === 'nav' ? 0 : a.kind === 'pin' ? 2 : 3) - (b.kind === 'nav' ? 0 : b.kind === 'pin' ? 2 : 3)).map((it, i, sorted) => { // Navigator, its favourite icons, pinned screens, All features with the ten groups
        if (it.kind === 'cat' && !groupsOpen) return it === sorted.find(x => x.kind === 'cat') ? allBtn : null;
        const active = it.kind === 'nav' ? nav.open && !nav.folded : fly && fly.key === it.key;
        // the mock's wording: "Navigator (Alt+0)", "<Category>: its features"; a category keeps its shortcut and warning count after it
        const tip = it.kind === 'nav' ? label(it) + ' (Alt+0)' : (it.kind === 'cat' ? tr('ws.v3nav.rail_cat', { name: label(it) }) : label(it)) + (it.hotkey ? ' (' + it.hotkey + ')' : '') + badgeText(it);
        return (
          <React.Fragment key={it.key}>
            {it.kind === 'cat' && it === sorted.find(x => x.kind === 'cat') ? allBtn : null}
            <button type="button" ref={el => { refs.current[it.key] = el; }} className={'pin slot2' + (active ? ' active' : '') + (over === it.key ? ' dropover' : '')} data-kind={it.kind} data-active={active ? '1' : '0'} aria-pressed={it.kind === 'nav' ? (active ? 'true' : 'false') : undefined}
              aria-haspopup={it.kind === 'cat' ? 'menu' : undefined} data-testid={it.kind === 'pin' ? 'ws-rail-pin-' + it.id : 'ws-rail-' + (it.kind === 'nav' ? 'nav' : 'cat-' + it.id)}
              title={tip} aria-label={tip} draggable
              onDragStart={e => { e.dataTransfer.setData('application/x-ws-rail', it.key); e.dataTransfer.effectAllowed = 'move'; }}
              onDragOver={e => { if ([...e.dataTransfer.types].includes('application/x-ws-rail')) { e.preventDefault(); setOver(it.key); } }} onDragLeave={() => setOver(o => (o === it.key ? null : o))} onDrop={e => drop(e, it)}
              onClick={() => activate(it)} onContextMenu={e => { e.preventDefault(); setCtx({ at: { x: e.clientX, y: e.clientY }, it }); }} onKeyDown={e => onSlotKey(e, it, i)}
              onFocus={() => { if (it.kind !== 'cat') hideFly(); }}>
              {it.kind === 'pin' ? <span className="code">{it.id}</span> : <G n={it.kind === 'nav' ? 'nav' : it.id} s={20} />}
              {it.num <= 9 ? <i className="num">{it.num}</i> : null}
              {it.badge ? <b className={'badge ' + it.badge.tone} data-testid={'ws-rail-badge-' + it.key.replace(':', '-')}>{it.badge.n > 99 ? '99+' : it.badge.n}</b> : null}
              {it.kind === 'pin' ? <span className="unpin" role="button" aria-label={tr('ws.rail.unpin', { name: app.wsFeatureName(it.id) })} onClick={e => { e.stopPropagation(); pins.unpin(it.id); }}>{'×'}</span> : null}
            </button>
            {it.kind === 'nav' ? <FavIcons app={app} /> : null}
          </React.Fragment>
        );
      })}
      {dragging || dropPin ? <div className={'slot' + (dropPin ? ' over' : '')} data-testid="ws-rail-slot" title={tr('ws.rail.drop')}>+</div> : null}
      <span className="sep" />
      <button type="button" className={'pin slot2' + (bottom.open ? ' active' : '')} data-testid="ws-rail-bottom" aria-pressed={bottom.open ? 'true' : 'false'} title={tr('ws.v3nav.rail_bottom') + ' (Ctrl+J)'} aria-label={tr('ws.v3nav.rail_bottom')} onClick={() => toggleBottom(P)}><G n="panesH" s={20} /></button>
      {rail.hidden.length ? <button type="button" className="cnt lnk" data-testid="ws-rail-hidden" title={tr('ws.rail.hidden_restore', { n: rail.hidden.length })} onClick={() => setCust(true)}>+{rail.hidden.length}</button> : null}
      {cust ? <Customise app={app} onClose={() => setCust(false)} /> : null}
      {fly ? <Suspense fallback={null}><Flyout app={app} id={fly.id} anchor={fly.anchor} onClose={hideFly} /></Suspense> : null}
      {ctx ? <Ctx at={ctx.at} items={menuFor(ctx.it)} onClose={() => setCtx(null)} /> : null}
    </nav>
  );
}

export function LeftRailHost({ app }) {
  useShellKeys(app);
  // header options (U10): density is an attribute on <html> for the CSS; a change re-renders the app so the Gantt rows follow it too
  useEffect(() => {
    const P = getPanels();
    let last = JSON.stringify(P.get('header'));
    const apply = () => { try { document.documentElement.dataset.density = P.get('header').density; document.documentElement.dataset.mode = P.get('header').mode; document.documentElement.dataset.uimax = P.get('header').max ? '1' : ''; } catch { /* no DOM */ } };
    apply();
    return P.subscribe(() => { apply(); const cur = JSON.stringify(P.get('header')); if (cur !== last) { last = cur; app.forceUpdate(); } });
  }, []);
  return <><Rail app={app} /><FavPane app={app} />{app.state.tab === 'home' || isFocusTab(app.state.tab) ? null : <NavPanel app={app} />}<FavToast app={app} /></>;
}
export default LeftRailHost;
