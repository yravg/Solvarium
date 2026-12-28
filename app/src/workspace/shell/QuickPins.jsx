// Header Quick strip (ui-v3): the commands the user pinned, one 30 px icon button each, then a dashed "+". A pin is the key of a ribbon item; the
// item is looked up in the ribbon's own model and clicked through barActions.itemClick, so a pin and its ribbon button always do the same thing.
// Right-click a ribbon button (Ribbon.jsx, via usePinMenu) to pin it; right-click a pin to unpin or move it.
import React from 'react';
import { createPortal } from 'react-dom';
import { tr } from '../../i18n/index.js';
import { ICONS } from '../logic/ribbon.js';
import { useRibbonPref, setRibbon, MAX_PINS } from '../logic/ribbonPref.js';
import { DEFAULT_PINS, PIN_LOOK, PIN_COMBOS, pinCatalog, hotkeyOf, togglePin, movePin } from '../logic/quickPins.js';
import { useBar } from './ShellBar.jsx';
import { itemClick } from './barActions.js';
import * as K from '../logic/keys.js';
import { p6OwnsEvent } from '../p6mode/keys.js';
import ContextMenu from '../quick/LazyContextMenu.jsx';
import { useFavs, patchFavs, quickCur, quickPins, saveQuick, QUICK_MAX, QUICK_TEMPLATES } from '../logic/favs.js';
import { G } from './glyphs.jsx';
import { p6IconOf } from '../logic/p6Icons.js';

const slug = (k) => k.replace(/[^a-z0-9]+/gi, '-');
// The pins' own keys (Alt+C, Alt+T, Alt+M, Ctrl+E): click the pin that carries the combo, so the key and the button run one action. Not while typing.
function usePinKeys() {
  React.useEffect(() => {
    const onKey = (e) => {
      if (e.isComposing || e.defaultPrevented || !e.target || !e.target.closest) return;
      if (p6OwnsEvent(e)) return; // Ctrl+E is Fill Down in P6 Mode (PM-020)
      const combo = K.fromEvent(e);
      if (!PIN_COMBOS.includes(combo) || K.isTypingTarget(e.target) || (combo === 'Alt+C' && e.target.closest('[data-testid="f24"]'))) return; // the filter window runs Alt+C itself
      const b = document.querySelector('[data-pin-combo="' + combo + '"]');
      if (!b) return;
      e.preventDefault(); e.stopPropagation();
      if (b.getAttribute('aria-disabled') !== 'true') b.click();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, []);
}
const full = () => tr('ws.v3q.full', { n: MAX_PINS });

// A template keeps its own pins (logic/favs.js); the user's own list stays in the ribbon preference.
const savePins = (favs, rp, next) => { const p = saveQuick(favs, rp, next); if (p) patchFavs(p); else setRibbon({ pins: next }); };

// Ribbon: onContextMenu for the ribbon box (buttons carry data-pin) and the open menu to render once beside it.
export function usePinMenu() {
  const [menu, set] = React.useState(null), rp = useRibbonPref(), favs = useFavs();
  const open = (e) => {
    const b = e.target.closest && e.target.closest('[data-pin]');
    if (!b) return;
    e.preventDefault();
    const key = b.dataset.pin, pins = quickPins(favs, rp) || DEFAULT_PINS, on = pins.includes(key), max = quickCur(favs, rp) ? QUICK_MAX : MAX_PINS, blocked = !on && pins.length >= max;
    set({ x: e.clientX, y: e.clientY, label: tr('ws.v3q.pin'), testid: 'rb-ctx-menu', items: [{ type: 'item', key: 'pin', testid: 'rb-ctx-pin', label: tr(on ? 'ws.v3q.unpin' : 'ws.v3q.pin'), disabled: blocked, reason: blocked ? full() : '', run: () => savePins(favs, rp, togglePin(pins, key, max)) }] });
  };
  return [open, menu ? createPortal(<ContextMenu menu={menu} onClose={() => set(null)} />, document.body) : null];
}

export default function QuickPins({ app, v, tabs, layoutKey }) {
  usePinKeys();
  const m = useBar(app, v), rp = useRibbonPref(), favs = useFavs(), [menu, setMenu] = React.useState(null);
  const ctx = { ...(m.ctx || { t: tr, features: new Map(), nameOf: (id) => id, role: app.wsRole ? app.wsRole() : 'planner' }), tab: app.state.tab, sub: app.state.sub };
  const cat = pinCatalog(ctx, tabs), pins = quickPins(favs, rp) || DEFAULT_PINS, shown = pins.filter(k => cat.has(k)), maxPins = quickCur(favs, rp) ? QUICK_MAX : MAX_PINS;
  const save = (next) => savePins(favs, rp, next);
  // Narrow header: when the row would overflow (after the project switcher shrank), pins are shed from the end (hidden, the chevron menu runs the same clicks); at the very
  // narrowest only the chevron is left ('none'). Imperative on purpose: the class and `hidden` are measured, so React must not own them.
  const box = React.useRef(null);
  const wrapped = React.useCallback((row) => {
    const kids = [...row.children].filter(el => !el.classList.contains('hdr-right-extras') && el.offsetWidth > 0 && el.offsetHeight > 0);
    if (kids.length < 2) return false;
    const top0 = kids[0].getBoundingClientRect().top;
    return kids.some(el => el.getBoundingClientRect().top - top0 > 8);
  }, []);
  const fit = React.useCallback(() => {
    const q = box.current, row = q && q.parentElement;
    if (!row) return;
    const pinEls = [...q.querySelectorAll('.qa-pin')], over = () => row.scrollWidth > row.clientWidth || wrapped(row);
    q.classList.remove('clip', 'none');
    pinEls.forEach(b => { b.hidden = false; });
    const shed = () => { for (let i = pinEls.length - 1; i >= 0 && over(); i--) { pinEls[i].hidden = true; q.classList.add('clip'); } };
    shed();
    if (over()) q.classList.add('clip', 'none');
  }, [wrapped]);
  // After every render (a sibling may have grown), but measured once per frame in rAF, not in the commit: reading scrollWidth right after a commit forces a full
  // layout, and the app commits dozens of times while its lazy chunks arrive (57 forced layouts, about 900 ms, on the SP-ROAD-5 deep link).
  const raf = React.useRef(0);
  React.useLayoutEffect(() => {
    cancelAnimationFrame(raf.current);
    raf.current = requestAnimationFrame(() => { const q = box.current, row = q && q.parentElement; if (row && (row.scrollWidth > row.clientWidth || wrapped(row) || q.classList.contains('clip'))) fit(); });
  });
  React.useLayoutEffect(() => () => cancelAnimationFrame(raf.current), []);
  React.useLayoutEffect(() => {
    const q = box.current, row = q && q.parentElement;
    if (!row || typeof ResizeObserver === 'undefined') return undefined;
    let raf = 0;
    const ro = new ResizeObserver(() => { cancelAnimationFrame(raf); raf = requestAnimationFrame(fit); });
    ro.observe(row);
    fit();
    return () => { ro.disconnect(); cancelAnimationFrame(raf); };
  }, [fit, shown.length, layoutKey]);

  const pinMenu = (e, key) => {
    e.preventDefault();
    const i = shown.indexOf(key);
    setMenu({ x: e.clientX, y: e.clientY, label: tr('ws.v3q.aria'), testid: 'hdr-pin-menu', items: [
      { type: 'item', key: 'unpin', testid: 'hdr-pin-menu-unpin', label: tr('ws.v3q.unpin'), run: () => save(togglePin(pins, key)) },
      { type: 'item', key: 'left', testid: 'hdr-pin-menu-left', label: tr('ws.v3q.left'), disabled: i <= 0, run: () => save(movePin(pins, key, -1, k => cat.has(k))) },
      { type: 'item', key: 'right', testid: 'hdr-pin-menu-right', label: tr('ws.v3q.right'), disabled: i >= shown.length - 1, run: () => save(movePin(pins, key, 1, k => cat.has(k))) },
    ] });
  };
  const addMenu = (e) => {
    if (menu && menu.kind === 'add') { setMenu(null); return; }
    const r = e.currentTarget.getBoundingClientRect(), items = [];
    let gid = null;
    for (const [key, { item, gid: g }] of cat) {
      if (g !== gid) { gid = g; items.push({ type: 'head', title: tr('ws.hdr.g_' + g) }); }
      const on = pins.includes(key);
      items.push({ type: 'item', key, testid: 'hdr-pin-menu-' + slug(key), label: item.label, on, disabled: !on && pins.length >= maxPins, reason: full(), run: () => save(togglePin(pins, key, maxPins)) });
    }
    setMenu({ kind: 'add', x: r.left, y: r.bottom + 4, label: tr('ws.v3q.add'), testid: 'hdr-pin-menu', scroll: true, anchor: e.currentTarget, items });
  };

  const tplMenu = (e) => { // Quick favourites templates, as the Spider toolbar
    if (menu && menu.kind === 'tpl') { setMenu(null); return; }
    const r = e.currentTarget.getBoundingClientRect(), c = quickCur(favs, rp);
    setMenu({ kind: 'tpl', x: r.left, y: r.bottom + 4, label: tr('ws.fav.q_title'), testid: 'hdr-quick-tpl-menu', anchor: e.currentTarget, items: [{ type: 'head', title: tr('ws.fav.q_title') },
      ...QUICK_TEMPLATES.map(t => ({ type: 'item', key: t.id, testid: 'hdr-quick-tpl-' + t.id, label: tr('ws.fav.q_' + t.id), on: c === t.id, run: () => patchFavs({ quick: t.id }) })),
      ...(rp.pins ? [{ type: 'item', key: 'mine', testid: 'hdr-quick-tpl-mine', label: tr('ws.fav.q_mine'), on: !c, run: () => patchFavs({ quick: null }) }] : [])] });
  };
  const moreMenu = (e) => { // narrow header: the pins live behind one chevron (same clicks as the buttons)
    if (menu && menu.kind === 'more') { setMenu(null); return; }
    const r = e.currentTarget.getBoundingClientRect();
    setMenu({ kind: 'more', x: r.left, y: r.bottom + 4, label: tr('ws.v3q.aria'), testid: 'hdr-pin-menu', anchor: e.currentTarget, items: [
      ...shown.map(k => { const it = cat.get(k).item; return { type: 'item', key: k, testid: 'hdr-pin-more-' + slug(k), label: it.label, on: it.on, disabled: it.disabled, reason: it.reason, run: itemClick(it, app, m.tabs) }; }),
      { type: 'item', key: 'add', testid: 'hdr-pin-more-add', label: tr('ws.v3q.add'), run: () => addMenu({ currentTarget: e.currentTarget }) },
    ] });
  };

  return (
    <div className="hdr-quick" ref={box} data-testid="hdr-quick" role="toolbar" aria-label={tr('ws.v3q.aria')}>
      <span className="qa-lbl" aria-hidden="true">{tr('ws.v3q.label')}</span>
      <button type="button" className="qa-tpl" data-testid="hdr-quick-tpl" aria-label={tr('ws.fav.q_title')} title={tr('ws.fav.q_title')} aria-haspopup="menu" aria-expanded={menu && menu.kind === 'tpl' ? 'true' : 'false'} onClick={tplMenu}><G n="chevd" s={12} /></button>
      {shown.map(k => {
        const it = cat.get(k).item, look = PIN_LOOK[k], combo = look && look[2], hk = combo || hotkeyOf(it, ctx), name = look ? tr('ws.v3q.' + look[1]) : it.label, tip = it.disabled ? name + ' · ' + it.reason : name + (hk ? ' (' + hk + ')' : '');
        return (
          <button type="button" key={k} className={'qa-pin' + (it.on ? ' on' : '')} data-testid={'hdr-pin-' + slug(k)} data-pin-combo={combo || undefined} aria-label={tip} title={tip} aria-disabled={it.disabled ? 'true' : undefined} aria-current={it.on ? 'page' : undefined}
            onClick={it.disabled ? undefined : itemClick(it, app, m.tabs)} onContextMenu={(e) => pinMenu(e, k)}>
            {p6IconOf(it) || look ? <G n={p6IconOf(it) || look[0]} s={16} /> : <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={ICONS[it.icon] || ICONS.fx} /></svg>}
          </button>
        );
      })}
      <button type="button" className="qa-add" data-testid="hdr-pin-add" aria-label={tr('ws.v3q.add')} title={tr('ws.v3q.add_tip')} aria-haspopup="menu" aria-expanded={menu && menu.kind === 'add' ? 'true' : 'false'} onClick={addMenu}>
        <G n="plus" s={14} />
      </button>
      <button type="button" className="qa-more" data-testid="hdr-pin-more" aria-label={tr('ws.v3q.aria')} title={tr('ws.v3q.aria')} aria-haspopup="menu" aria-expanded={menu && menu.kind === 'more' ? 'true' : 'false'} onClick={moreMenu}>
        <svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 6l4 4 4-4" /></svg>
      </button>
      {menu ? createPortal(<ContextMenu menu={menu} onClose={() => setMenu(null)} />, document.body) : null}
    </div>
  );
}
