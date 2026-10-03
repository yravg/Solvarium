// The context-menu host (U06): opens api.contextMenu({ x, y, items?, scope?, ctx? }) and, on its own, the right-click and Shift+F10 / menu key of anything that
// carries a data-ctx scope with contributions (logic/contextMenu.js). A control that has its own menu (the Gantt, the rails) calls preventDefault first and keeps it.
// Always last: "What is this?" (helpFor of the scope). Text fields keep the browser menu (copy, paste).
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { buildContextMenu } from '../logic/contextMenu.js';
import { getHotkeys, detectPlatform } from '../logic/hotkeys.js';
import { scopeOf } from '../logic/tips.js';
import { kitOn } from '../logic/kitBus.js';
import { tabsOf, isTyping } from './useKitKeys.js';
import { tr } from '../../i18n/index.js';

/** the menu model of a spec: the caller's items, then the scope's contributions, then What is this? */
export function menuFor(app, v, spec) {
  const api = app.wsApi();
  const scope = spec.scope || '';
  const ctx = { role: api.role(), t: tr, hotkeys: getHotkeys(), platform: detectPlatform(), state: { app, api, t: tr, tabs: tabsOf(v) }, el: spec.el || null, host: spec.host || '', aid: spec.aid, ...(spec.ctx || {}) };
  const own = (spec.items || []).map(it => ({ ...it, key: it.key || it.id }));
  const built = scope ? buildContextMenu(scope, ctx) : { items: [] };
  const items = [...own];
  if (built.items.length) { if (items.length) items.push({ sep: true, key: 'sep-own' }); items.push(...built.items); }
  if (scope) { if (items.length) items.push({ sep: true, key: 'sep-help' }); items.push({ key: 'what-is-this', label: tr('ws.kit.what_is'), run: () => api.tip.whatIsThis(scope) }); }
  return items;
}

export default function ContextHost({ app, vRef }) {
  const [menu, setMenu] = useState(null);
  const box = useRef(null);
  const open = (spec) => {
    const api = app.wsApi();
    const aid = spec.aid || (spec.el && spec.el.closest && (spec.el.closest('[data-aid]') || {}).dataset && spec.el.closest('[data-aid]').dataset.aid);
    // a right click on a row that is not in the selection selects it; one inside a multi-selection keeps the selection
    if (aid && !api.selection().includes(aid)) api.select([aid]);
    const items = menuFor(app, vRef.current, { ...spec, aid });
    if (items.length) setMenu({ x: spec.x, y: spec.y, items, sub: null, focus: -1 });
  };
  useEffect(() => {
    const offOpen = kitOn('ctxopen', (spec) => open(spec || {}));
    const onCtx = (e) => {
      if (e.defaultPrevented || isTyping(e.target)) return;
      const el = e.target.closest ? e.target.closest('[data-ctx]') : null;
      if (!el) return;
      const scope = scopeOf(e.target);
      if (!scope) return;
      e.preventDefault();
      open({ x: e.clientX, y: e.clientY, scope, el: e.target, host: scope.split(':')[0] });
    };
    document.addEventListener('contextmenu', onCtx);
    return () => { offOpen(); document.removeEventListener('contextmenu', onCtx); };
  }, []);
  // the menu key / Shift+F10 on the focused control (hotkey kit.context-key calls this)
  useEffect(() => {
    app._kitCtxAtFocus = () => {
      const el = document.activeElement && document.activeElement !== document.body ? document.activeElement : document.querySelector('.gt-row-sel,[data-aid][aria-selected="true"]');
      const scope = el ? scopeOf(el) : '';
      if (!el || !scope) return false;
      const r = el.getBoundingClientRect();
      open({ x: r.left + 12, y: r.bottom - 4, scope, el, host: scope.split(':')[0] });
      return true;
    };
    return () => { app._kitCtxAtFocus = null; };
  }, []);
  useLayoutEffect(() => { if (menu && box.current) { const r = box.current.getBoundingClientRect(); const x = Math.min(menu.x, window.innerWidth - r.width - 8), y = Math.min(menu.y, window.innerHeight - r.height - 8); if (x !== menu.x || y !== menu.y) setMenu(m => ({ ...m, x: Math.max(8, x), y: Math.max(8, y) })); } }, [menu && menu.items.length]);
  useEffect(() => {
    if (!menu) return undefined;
    const close = (e) => { if (!(e.target.closest && e.target.closest('.kit-ctx'))) setMenu(null); };
    const key = (e) => {
      if (e.key === 'Escape') { setMenu(null); e.stopPropagation(); return; }
      const acts = menu.items.map((it, i) => (it.sep ? -1 : i)).filter(i => i >= 0);
      const at = acts.indexOf(menu.focus);
      if (e.key === 'ArrowDown') { e.preventDefault(); setMenu(m => ({ ...m, focus: acts[(at + 1) % acts.length] })); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); setMenu(m => ({ ...m, focus: acts[(at - 1 + acts.length) % acts.length] })); }
      else if (e.key === 'Enter' && menu.focus >= 0) { e.preventDefault(); const it = menu.items[menu.focus]; if (!it.disabled && it.run) { setMenu(null); it.run(); } }
    };
    document.addEventListener('pointerdown', close, true); document.addEventListener('keydown', key, true); window.addEventListener('blur', () => setMenu(null));
    return () => { document.removeEventListener('pointerdown', close, true); document.removeEventListener('keydown', key, true); };
  }, [menu]);
  if (!menu) return null;
  return createPortal(
    <div className="kit-ctx" role="menu" ref={box} data-testid="kit-ctx" style={{ left: menu.x, top: menu.y }} onContextMenu={e => e.preventDefault()}>
      {menu.items.map((it, i) => it.sep ? <div key={it.key || i} className="kc-sep" /> : (
        <div key={it.key || i} role="menuitem" tabIndex={-1} aria-disabled={it.disabled ? 'true' : undefined} className={'kc-mi' + (it.disabled ? ' off' : '') + (menu.focus === i ? ' on' : '') + (it.danger ? ' danger' : '')} data-testid={'kit-ctx-' + (it.key || it.id)}
          title={it.disabled && it.reason ? it.reason : undefined} onMouseEnter={() => setMenu(m => ({ ...m, focus: i }))}
          onClick={() => { if (it.disabled) return; setMenu(null); if (it.run) it.run(); }}>
          <span>{it.label}</span>
          {it.disabled && it.reason ? <span className="kc-why">{it.reason}</span> : it.hint ? <span className="kc-hk">{it.hint}</span> : null}
        </div>
      ))}
    </div>,
    document.body,
  );
}
