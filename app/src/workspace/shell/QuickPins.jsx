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
import ContextMenu from '../quick/ContextMenu.jsx';
import { G } from './glyphs.jsx';

const slug = (k) => k.replace(/[^a-z0-9]+/gi, '-');
// The pins' own keys (Alt+C, Alt+T, Alt+M, Ctrl+E): click the pin that carries the combo, so the key and the button run one action. Not while typing.
function usePinKeys() {
  React.useEffect(() => {
    const onKey = (e) => {
      if (e.isComposing || e.defaultPrevented || !e.target || !e.target.closest) return;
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

// Ribbon: onContextMenu for the ribbon box (buttons carry data-pin) and the open menu to render once beside it.
export function usePinMenu() {
  const [menu, set] = React.useState(null), rp = useRibbonPref();
  const open = (e) => {
    const b = e.target.closest && e.target.closest('[data-pin]');
    if (!b) return;
    e.preventDefault();
    const key = b.dataset.pin, pins = rp.pins || DEFAULT_PINS, on = pins.includes(key), blocked = !on && pins.length >= MAX_PINS;
    set({ x: e.clientX, y: e.clientY, label: tr('ws.v3q.pin'), testid: 'rb-ctx-menu', items: [{ type: 'item', key: 'pin', testid: 'rb-ctx-pin', label: tr(on ? 'ws.v3q.unpin' : 'ws.v3q.pin'), disabled: blocked, reason: blocked ? full() : '', run: () => setRibbon({ pins: togglePin(pins, key) }) }] });
  };
  return [open, menu ? createPortal(<ContextMenu menu={menu} onClose={() => set(null)} />, document.body) : null];
}

export default function QuickPins({ app, v, tabs }) {
  usePinKeys();
  const m = useBar(app, v), rp = useRibbonPref(), [menu, setMenu] = React.useState(null);
  const ctx = { ...(m.ctx || { t: tr, features: new Map(), nameOf: (id) => id, role: app.wsRole ? app.wsRole() : 'planner' }), tab: app.state.tab, sub: app.state.sub };
  const cat = pinCatalog(ctx, tabs), pins = rp.pins || DEFAULT_PINS, shown = pins.filter(k => cat.has(k));
  const save = (next) => setRibbon({ pins: next });
  // Narrow header: when the row would overflow (after the project switcher shrank), the layout pill drops its name, then (only if pins must go anyway) shows a short clickable name, then pins are shed from the end (hidden, the chevron menu runs the same clicks); at the very
  // narrowest only the chevron is left ('none'). Imperative on purpose: the class and `hidden` are measured, so React must not own them.
  const box = React.useRef(null);
  const fit = React.useCallback(() => {
    const q = box.current, row = q && q.parentElement;
    if (!row) return;
    const pinEls = [...q.querySelectorAll('.qa-pin')], over = () => row.scrollWidth > row.clientWidth;
    q.classList.remove('clip', 'none');
    row.classList.remove('hdr-tight', 'hdr-name');
    pinEls.forEach(b => { b.hidden = false; });
    const shed = () => { for (let i = pinEls.length - 1; i >= 0 && over(); i--) { pinEls[i].hidden = true; q.classList.add('clip'); } };
    if (over()) row.classList.add('hdr-tight'); // the layout pill drops its name (the caret stays, its title names the layout) before a pin is shed
    shed();
    if (q.classList.contains('clip')) { // pins are going anyway: give the pill a short clickable name back (click = next layout) and shed again
      row.classList.add('hdr-name');
      pinEls.forEach(b => { b.hidden = false; });
      q.classList.remove('clip');
      shed();
    }
    if (over()) q.classList.add('clip', 'none');
  }, []);
  React.useLayoutEffect(() => { const q = box.current, row = q && q.parentElement; if (row && (row.scrollWidth > row.clientWidth || q.classList.contains('clip'))) fit(); });
  React.useLayoutEffect(() => {
    const q = box.current, row = q && q.parentElement;
    if (!row || typeof ResizeObserver === 'undefined') return undefined;
    let raf = 0;
    const ro = new ResizeObserver(() => { cancelAnimationFrame(raf); raf = requestAnimationFrame(fit); });
    ro.observe(row);
    fit();
    return () => { ro.disconnect(); cancelAnimationFrame(raf); };
  }, [fit, shown.length]);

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
      items.push({ type: 'item', key, testid: 'hdr-pin-menu-' + slug(key), label: item.label, on, disabled: !on && pins.length >= MAX_PINS, reason: full(), run: () => save(togglePin(pins, key)) });
    }
    setMenu({ kind: 'add', x: r.left, y: r.bottom + 4, label: tr('ws.v3q.add'), testid: 'hdr-pin-menu', scroll: true, anchor: e.currentTarget, items });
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
      {shown.map(k => {
        const it = cat.get(k).item, look = PIN_LOOK[k], combo = look && look[2], hk = combo || hotkeyOf(it, ctx), name = look ? tr('ws.v3q.' + look[1]) : it.label, tip = it.disabled ? name + ' · ' + it.reason : name + (hk ? ' (' + hk + ')' : '');
        return (
          <button type="button" key={k} className={'qa-pin' + (it.on ? ' on' : '')} data-testid={'hdr-pin-' + slug(k)} data-pin-combo={combo || undefined} aria-label={tip} title={tip} aria-disabled={it.disabled ? 'true' : undefined} aria-current={it.on ? 'page' : undefined}
            onClick={it.disabled ? undefined : itemClick(it, app, m.tabs)} onContextMenu={(e) => pinMenu(e, k)}>
            {look ? <G n={look[0]} s={16} /> : <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={ICONS[it.icon] || ICONS.fx} /></svg>}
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
