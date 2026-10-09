// Header Quick strip (ui-v3): the commands the user pinned, one 30 px icon button each, then a dashed "+". A pin is the key of a ribbon item; the
// item is looked up in the ribbon's own model and clicked through barActions.itemClick, so a pin and its ribbon button always do the same thing.
// Right-click a ribbon button (Ribbon.jsx, via usePinMenu) to pin it; right-click a pin to unpin or move it.
import React from 'react';
import { createPortal } from 'react-dom';
import { tr } from '../../i18n/index.js';
import { ICONS } from '../logic/ribbon.js';
import { useRibbonPref, setRibbon, MAX_PINS } from '../logic/ribbonPref.js';
import { DEFAULT_PINS, pinCatalog, hotkeyOf, togglePin, movePin } from '../logic/quickPins.js';
import { useBar } from './ShellBar.jsx';
import { itemClick } from './barActions.js';
import ContextMenu from '../quick/ContextMenu.jsx';

const slug = (k) => k.replace(/[^a-z0-9]+/gi, '-');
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
  const m = useBar(app, v), rp = useRibbonPref(), [menu, setMenu] = React.useState(null);
  const ctx = { ...(m.ctx || { t: tr, features: new Map(), nameOf: (id) => id, role: app.wsRole ? app.wsRole() : 'planner' }), tab: app.state.tab, sub: app.state.sub };
  const cat = pinCatalog(ctx, tabs), pins = rp.pins || DEFAULT_PINS, shown = pins.filter(k => cat.has(k));
  const save = (next) => setRibbon({ pins: next });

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

  return (
    <div className="hdr-quick" data-testid="hdr-quick" role="toolbar" aria-label={tr('ws.v3q.aria')}>
      <span className="qa-lbl" aria-hidden="true">{tr('ws.v3q.label')}</span>
      <span className="qa-pins">{shown.map(k => {
        const it = cat.get(k).item, hk = hotkeyOf(it, ctx), tip = it.disabled ? it.label + ' · ' + it.reason : it.label + (hk ? ' (' + hk + ')' : '');
        return (
          <button type="button" key={k} className={'qa-pin' + (it.on ? ' on' : '')} data-testid={'hdr-pin-' + slug(k)} aria-label={tip} title={tip} aria-disabled={it.disabled ? 'true' : undefined} aria-current={it.on ? 'page' : undefined}
            onClick={it.disabled ? undefined : itemClick(it, app, m.tabs)} onContextMenu={(e) => pinMenu(e, k)}>
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={ICONS[it.icon] || ICONS.fx} /></svg>
          </button>
        );
      })}</span>
      <button type="button" className="qa-add" data-testid="hdr-pin-add" aria-label={tr('ws.v3q.add')} title={tr('ws.v3q.add')} aria-haspopup="menu" aria-expanded={menu && menu.kind === 'add' ? 'true' : 'false'} onClick={addMenu}>
        <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true"><path d="M8 3v10M3 8h10" /></svg>
      </button>
      {menu ? createPortal(<ContextMenu menu={menu} onClose={() => setMenu(null)} />, document.body) : null}
    </div>
  );
}
