// Header Quick strip (ui-v3): the commands the user pinned, one 30 px icon button each, then a dashed "+".
import React from 'react';
import { createPortal } from 'react-dom';
import { tr } from '../../i18n/index.ts';
import { ICONS } from '../logic/ribbon.ts';
import { useRibbonPref, setRibbon, MAX_PINS } from '../logic/ribbonPref.js';
import { DEFAULT_PINS, PIN_LOOK, PIN_COMBOS, pinCatalog, hotkeyOf, togglePin, movePin } from '../logic/quickPins.ts';
import { useBar } from './ShellBar.tsx';
import { itemClick } from './barActions.ts';
import * as K from '../logic/keys.js';
import { p6OwnsEvent } from '../p6mode/keys.js';
import ContextMenu from '../quick/LazyContextMenu.tsx';
import { useFavs, patchFavs, quickCur, quickPins, saveQuick, QUICK_MAX, QUICK_TEMPLATES } from '../logic/favs.ts';
import { G as RawG } from './glyphs.jsx';
import { p6IconOf } from '../logic/p6Icons.ts';

const G = RawG as unknown as (props: { n: string; s?: number; cls?: string; style?: any }) => React.ReactElement | null;

export interface QuickPinsProps {
  app: any;
  v: any;
  tabs: Record<string, any>;
  layoutKey?: string;
}

const slug = (k: string): string => k.replace(/[^a-z0-9]+/gi, '-');

function usePinKeys(): void {
  React.useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      const target = e.target as Element | null;
      if (e.isComposing || e.defaultPrevented || !target || !target.closest) return;
      if (p6OwnsEvent(e)) return;
      const combo = K.fromEvent(e);
      if (!PIN_COMBOS.includes(combo) || K.isTypingTarget(target) || (combo === 'Alt+C' && target.closest('[data-testid="f24"]'))) return;
      const b = document.querySelector<HTMLElement>('[data-pin-combo="' + combo + '"]');
      if (!b) return;
      e.preventDefault(); e.stopPropagation();
      if (b.getAttribute('aria-disabled') !== 'true') b.click();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, []);
}
const full = (): string => tr('ws.v3q.full', { n: MAX_PINS });

const savePins = (favs: any, rp: any, next: string[]): void => {
  const p = saveQuick(favs, rp, next);
  if (p) patchFavs(p); else setRibbon({ pins: next });
};

export function usePinMenu(): [(e: React.MouseEvent) => void, React.ReactNode] {
  const [menu, set] = React.useState<any>(null), rp = useRibbonPref(), favs = useFavs();
  const open = (e: React.MouseEvent): void => {
    const target = e.target as HTMLElement | null;
    const b = target && target.closest ? target.closest<HTMLElement>('[data-pin]') : null;
    if (!b) return;
    e.preventDefault();
    const key = b.dataset.pin!, pins = quickPins(favs, rp) || DEFAULT_PINS, on = pins.includes(key), max = quickCur(favs, rp) ? QUICK_MAX : MAX_PINS, blocked = !on && pins.length >= max;
    set({ x: e.clientX, y: e.clientY, label: tr('ws.v3q.pin'), testid: 'rb-ctx-menu', items: [{ type: 'item', key: 'pin', testid: 'rb-ctx-pin', label: tr(on ? 'ws.v3q.unpin' : 'ws.v3q.pin'), disabled: blocked, reason: blocked ? full() : '', run: () => savePins(favs, rp, togglePin(pins, key, max)) }] });
  };
  return [open, menu ? createPortal(<ContextMenu menu={menu} onClose={() => set(null)} />, document.body) : null];
}

export default function QuickPins({ app, v, tabs, layoutKey }: QuickPinsProps) {
  usePinKeys();
  const m = useBar(app, v), rp = useRibbonPref(), favs = useFavs(), [menu, setMenu] = React.useState<any>(null);
  const ctx = { ...(m.ctx || { t: tr, features: new Map(), nameOf: (id: string) => id, role: app.wsRole ? app.wsRole() : 'planner' }), tab: app.state.tab, sub: app.state.sub };
  const cat = pinCatalog(ctx, tabs) as Map<string, { item: any; gid: string }>;
  const pins = (quickPins(favs, rp) || DEFAULT_PINS) as string[];
  const shown = pins.filter((k) => cat.has(k));
  const maxPins = quickCur(favs, rp) ? QUICK_MAX : MAX_PINS;
  const save = (next: string[]): void => savePins(favs, rp, next);
  const box = React.useRef<HTMLDivElement | null>(null);
  const wrapped = React.useCallback((row: HTMLElement): boolean => {
    const kids = ([...row.children] as HTMLElement[]).filter((el) => !el.classList.contains('hdr-right-extras') && el.offsetWidth > 0 && el.offsetHeight > 0);
    if (kids.length < 2) return false;
    const top0 = kids[0].getBoundingClientRect().top;
    return kids.some((el) => el.getBoundingClientRect().top - top0 > 8);
  }, []);
  const fit = React.useCallback((): void => {
    const q = box.current, row = q && q.parentElement;
    if (!row || !q) return;
    const pinEls = [...q.querySelectorAll<HTMLElement>('.qa-pin')], over = (): boolean => row.scrollWidth > row.clientWidth || wrapped(row);
    q.classList.remove('clip', 'none');
    pinEls.forEach((b) => { b.hidden = false; });
    const shed = (): void => { for (let i = pinEls.length - 1; i >= 0 && over(); i--) { pinEls[i].hidden = true; q.classList.add('clip'); } };
    shed();
    if (over()) q.classList.add('clip', 'none');
  }, [wrapped]);
  const raf = React.useRef(0);
  React.useLayoutEffect(() => {
    cancelAnimationFrame(raf.current);
    raf.current = requestAnimationFrame(() => { const q = box.current, row = q && q.parentElement; if (row && q && (row.scrollWidth > row.clientWidth || wrapped(row) || q.classList.contains('clip'))) fit(); });
  });
  React.useLayoutEffect(() => () => cancelAnimationFrame(raf.current), []);
  React.useLayoutEffect(() => {
    const q = box.current, row = q && q.parentElement;
    if (!row || typeof ResizeObserver === 'undefined') return undefined;
    let frame = 0;
    const ro = new ResizeObserver(() => { cancelAnimationFrame(frame); frame = requestAnimationFrame(fit); });
    ro.observe(row);
    fit();
    return () => { ro.disconnect(); cancelAnimationFrame(frame); };
  }, [fit, shown.length, layoutKey]);

  const pinMenu = (e: React.MouseEvent, key: string): void => {
    e.preventDefault();
    const i = shown.indexOf(key);
    setMenu({
      x: e.clientX, y: e.clientY, label: tr('ws.v3q.aria'), testid: 'hdr-pin-menu',
      items: [
        { type: 'item', key: 'unpin', testid: 'hdr-pin-menu-unpin', label: tr('ws.v3q.unpin'), run: () => save(togglePin(pins, key)) },
        { type: 'item', key: 'left', testid: 'hdr-pin-menu-left', label: tr('ws.v3q.left'), disabled: i <= 0, run: () => save((movePin as any)(pins, key, -1, (k: string) => cat.has(k))) },
        { type: 'item', key: 'right', testid: 'hdr-pin-menu-right', label: tr('ws.v3q.right'), disabled: i >= shown.length - 1, run: () => save((movePin as any)(pins, key, 1, (k: string) => cat.has(k))) },
      ],
    });
  };
  const addMenu = (e: { currentTarget: HTMLElement }): void => {
    if (menu && menu.kind === 'add') { setMenu(null); return; }
    const r = e.currentTarget.getBoundingClientRect(), items: any[] = [];
    let gid: string | null = null;
    for (const [key, { item, gid: g }] of cat) {
      if (g !== gid) { gid = g; items.push({ type: 'head', title: tr('ws.hdr.g_' + g) }); }
      const on = pins.includes(key);
      items.push({ type: 'item', key, testid: 'hdr-pin-menu-' + slug(key), label: item.label, on, disabled: !on && pins.length >= maxPins, reason: full(), run: () => save(togglePin(pins, key, maxPins)) });
    }
    setMenu({ kind: 'add', x: r.left, y: r.bottom + 4, label: tr('ws.v3q.add'), testid: 'hdr-pin-menu', scroll: true, anchor: e.currentTarget, items });
  };

  const tplMenu = (e: React.MouseEvent<HTMLButtonElement>): void => {
    if (menu && menu.kind === 'tpl') { setMenu(null); return; }
    const r = e.currentTarget.getBoundingClientRect(), c = quickCur(favs, rp);
    setMenu({
      kind: 'tpl', x: r.left, y: r.bottom + 4, label: tr('ws.fav.q_title'), testid: 'hdr-quick-tpl-menu', anchor: e.currentTarget,
      items: [
        { type: 'head', title: tr('ws.fav.q_title') },
        ...(QUICK_TEMPLATES as unknown as Array<{ id: string }>).map((t) => ({ type: 'item', key: t.id, testid: 'hdr-quick-tpl-' + t.id, label: tr('ws.fav.q_' + t.id), on: c === t.id, run: () => patchFavs({ quick: t.id }) })),
        ...(rp.pins ? [{ type: 'item', key: 'mine', testid: 'hdr-quick-tpl-mine', label: tr('ws.fav.q_mine'), on: !c, run: () => patchFavs({ quick: null }) }] : []),
      ],
    });
  };
  const moreMenu = (e: React.MouseEvent<HTMLButtonElement>): void => {
    if (menu && menu.kind === 'more') { setMenu(null); return; }
    const r = e.currentTarget.getBoundingClientRect();
    setMenu({
      kind: 'more', x: r.left, y: r.bottom + 4, label: tr('ws.v3q.aria'), testid: 'hdr-pin-menu', anchor: e.currentTarget,
      items: [
        ...shown.map((k) => { const it = cat.get(k)!.item; return { type: 'item', key: k, testid: 'hdr-pin-more-' + slug(k), label: it.label, on: it.on, disabled: it.disabled, reason: it.reason, run: itemClick(it, app, m.tabs) }; }),
        { type: 'item', key: 'add', testid: 'hdr-pin-more-add', label: tr('ws.v3q.add'), run: () => addMenu({ currentTarget: e.currentTarget }) },
      ],
    });
  };

  return (
    <div className="hdr-quick" ref={box} data-testid="hdr-quick" role="toolbar" aria-label={tr('ws.v3q.aria')}>
      <span className="qa-lbl" aria-hidden="true">{tr('ws.v3q.label')}</span>
      <button type="button" className="qa-tpl" data-testid="hdr-quick-tpl" aria-label={tr('ws.fav.q_title')} title={tr('ws.fav.q_title')} aria-haspopup="menu" aria-expanded={menu && menu.kind === 'tpl' ? 'true' : 'false'} onClick={tplMenu}><G n="chevd" s={12} /></button>
      {shown.map((k) => {
        const it = cat.get(k)!.item, look = (PIN_LOOK as Record<string, any>)[k], combo = look && look[2], hk = combo || hotkeyOf(it, ctx), name = (look ? tr('ws.v3q.' + look[1]) : it.label) + ' ' + tr('ws.v3q.q_strip'), tip = it.disabled ? name + ' · ' + it.reason : name + (hk ? ' (' + hk + ')' : '');
        return (
          <button type="button" key={k} className={'qa-pin' + (it.on ? ' on' : '')} data-testid={'hdr-pin-' + slug(k)} data-pin-combo={combo || undefined} aria-label={tip} title={tip} aria-disabled={it.disabled ? 'true' : undefined} aria-current={it.on ? 'page' : undefined}
            onClick={it.disabled ? undefined : itemClick(it, app, m.tabs)} onContextMenu={(e: any) => pinMenu(e, k)}>
            {p6IconOf(it) || look ? <G n={p6IconOf(it) || look[0]} s={16} /> : <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={(ICONS as Record<string, string>)[it.icon] || ICONS.fx} /></svg>}
          </button>
        );
      })}
      <button type="button" className="qa-add" data-testid="hdr-pin-add" aria-label={tr('ws.v3q.add')} title={tr('ws.v3q.add_tip')} aria-haspopup="menu" aria-expanded={menu && menu.kind === 'add' ? 'true' : 'false'} onClick={addMenu}>
        <G n="plus" s={14} />
      </button>
      <button type="button" className="qa-more" data-testid="hdr-pin-more" aria-label={tr('ws.v3q.aria') + ' ' + tr('ws.v3q.q_all')} title={tr('ws.v3q.aria') + ' ' + tr('ws.v3q.q_all')} aria-haspopup="menu" aria-expanded={menu && menu.kind === 'more' ? 'true' : 'false'} onClick={moreMenu}>
        <svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 6l4 4 4-4" /></svg>
      </button>
      {menu ? createPortal(<ContextMenu menu={menu} onClose={() => setMenu(null)} />, document.body) : null}
    </div>
  );
}
