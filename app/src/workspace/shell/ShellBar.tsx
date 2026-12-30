// The project shell's menu bar (11 groups) and toolbar (F9 / Ctrl+F9 / Ctrl+F8 / F8, Undo, Save, Dock): F02 SP-04-02.
import React, { useLayoutEffect, useRef, useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { tr } from '../../i18n/index.ts';
import { Icon as RawIcon } from '../icons.jsx';
import { G as RawG } from './glyphs.jsx';
import { FEATURES } from '../features.js';
import { buildMenuBar, toolbarModel, dockItems } from '../logic/menuBar.ts';
import { usePanels } from './adapter.js';
import { runAct } from './barActions.ts';
import { getModernAiAgentsItems } from '../p6mode/actionsAiAgents.ts';
import { LayoutChip as RawLayoutChip } from '../ShellChrome.jsx';
import * as D from '../logic/dock.js';
import { bindingsOf } from '../logic/bindingsCore.ts';
import { riskState } from '../logic/riskMenu.ts';
import { barExtras, loadBarExtras } from './barLazy.ts';
import { saveRefusal, capLockReason } from '../logic/editions.js';
import { itemIcon } from '../logic/ribbonMenus.ts';
import { useUiMode } from './useUiMode.js';
import OptionENavBar from '../nav/OptionENavBar.tsx';

const Icon = RawIcon as unknown as (props: { n: string; s?: number; fill?: boolean; style?: any }) => React.ReactElement | null;
const G = RawG as unknown as (props: { n: string; s?: number; cls?: string; style?: any }) => React.ReactElement | null;
const LayoutChip = RawLayoutChip as unknown as (props: { app: any; compact?: boolean }) => React.ReactElement | null;

export interface PopProps {
  anchor: { current: HTMLElement | null };
  items: any[];
  onPick: (item: any) => void;
  onClose?: () => void;
  testid?: string;
  width?: number;
}

export interface BarMenusProps {
  app: any;
  m: ReturnType<typeof useBar>;
  className?: string;
  extra?: React.ReactNode;
}

export interface ShellBarProps {
  app: any;
  v: any;
}

export function ctxOf(app: any, v: unknown, P: any) {
  void v;
  const ws = app.state.ws || D.emptyWs(), reg = new Map(((app._wsFeatureList && app._wsFeatureList.length ? app._wsFeatureList : FEATURES) || []).concat(app._wsExtra || []).map((f: any) => [f.id, f]));
  let h = { canUndo: !!app._undo, canRedo: false };
  try { const i = app.histInfo ? app.histInfo() : null; if (i) h = { canUndo: !!i.canUndo || !!app._undo, canRedo: !!i.canRedo }; } catch { /* history not ready */ }
  const p = P.all();
  return {
    t: tr, features: reg, nameOf: (id: string) => (reg.get(id) ? (reg.get(id) as any).name : (app.wsFeatureName ? app.wsFeatureName(id) : id)), role: app.wsRole(), noProject: !app.project, ...h, fillCell: app.gtFillReady && app.gtFillReady(), saveOff: saveRefusal(app.project), capOff: capLockReason(app.project),
    windows: (D.visibleOrder(ws) as string[]).map((k) => ({ key: k, id: ws.wins[k].id, name: app.wsFeatureName(ws.wins[k].id), on: ws.focus === k })),
    panels: { nav: p.nav.open && !p.nav.folded, insp: p.insp.open, bottom: p.bottom.open, status: ws.panels.status !== false, max: !!p.header.max }, tab: app.state.tab, focusKey: ws.focus,
    bound: bindingsOf(app.project).filter((b: any) => b.enabled && b.trigger === 'menu'), risk: riskState(app.project), script: barExtras() ? barExtras()!.scriptState(app.wsApi()) : undefined, proj: barExtras() ? barExtras()!.projectMenuState(app.wsApi()) : undefined,
  };
}

export function Pop({ anchor, items, onPick, onClose, testid, width = 260 }: PopProps) {
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  const [sub, setSub] = useState<{ key: string; left: number; top: number; focus: boolean } | null>(null);
  const box = useRef<HTMLDivElement | null>(null);
  useLayoutEffect(() => { const r = anchor.current && anchor.current.getBoundingClientRect(); if (r) setPos({ left: Math.min(r.left, window.innerWidth - width - 8), top: r.bottom + 2 }); }, []);
  useLayoutEffect(() => { if (!pos || !box.current) return; const over = box.current.getBoundingClientRect().right - (window.innerWidth - 8); if (over > 0) setPos((p) => (p ? { ...p, left: Math.max(8, p.left - over) } : p)); }, [!!pos]);
  useEffect(() => { const a = anchor.current; if (pos && a && a.matches && a.matches(':focus-visible')) { const f = box.current && box.current.querySelector<HTMLButtonElement>('button:not(:disabled)'); if (f) f.focus(); } }, [!!pos]);
  const subBox = () => box.current && box.current.querySelector(':scope > [data-sub]');
  useEffect(() => { if (sub && sub.focus) { const f = subBox() && subBox()!.querySelector<HTMLButtonElement>('button:not(:disabled)'); if (f) f.focus(); } }, [sub]);
  const openSub = (it: any, el: HTMLElement, focus: boolean): void => {
    const r = el.getBoundingClientRect(), left = r.right + width > window.innerWidth - 8 ? Math.max(8, r.left - width) : r.right - 2;
    setSub({ key: it.key, left, top: r.top - 4, focus: !!focus });
  };
  const closeSub = (): void => { const k = sub && sub.key; setSub(null); const o = k && box.current && box.current.querySelector<HTMLElement>('[data-testid="bar-item-' + k + '"]'); if (o) o.focus(); };
  const key = (e: React.KeyboardEvent<HTMLDivElement>): void => {
    const target = e.target as HTMLElement;
    const inSub = !!(target.closest && target.closest('[data-sub]'));
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); if (sub) { closeSub(); return; } if (onClose) onClose(); if (anchor.current) anchor.current.focus(); return; }
    if (e.key === 'ArrowRight' && !inSub && target.dataset && target.dataset.hasSub) { e.preventDefault(); const it = items.find((x) => 'bar-item-' + x.key === target.dataset.testid); if (it && !it.disabled) openSub(it, target, true); return; }
    if (e.key === 'ArrowLeft' && inSub) { e.preventDefault(); closeSub(); return; }
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    const menu = (document.activeElement && document.activeElement.closest ? document.activeElement.closest('[role="menu"]') : box.current) || box.current;
    if (!menu) return;
    const row = [...menu.querySelectorAll<HTMLButtonElement>(':scope > button:not(:disabled)')], i = row.indexOf(document.activeElement as HTMLButtonElement);
    if (row.length) row[(i + (e.key === 'ArrowDown' ? 1 : -1) + row.length) % row.length].focus();
  };
  if (!pos) return null;
  const rows = (list: any[], nested: boolean) => list.map((it) => (
    <React.Fragment key={it.key}>
      {it.hd ? <div className="menu-hd" role="presentation">{it.hd}</div> : null}
      {it.sep ? <div className="msep" /> : null}
      <button type="button" role="menuitem" className={'export-item' + (it.locked ? ' locked' : '')} disabled={it.disabled} aria-disabled={it.locked ? 'true' : undefined} title={it.disabled || it.locked ? it.reason : undefined} data-testid={'bar-item-' + it.key}
        {...(it.sub ? { 'aria-haspopup': 'menu' as const, 'aria-expanded': sub && sub.key === it.key ? ('true' as const) : ('false' as const), 'data-has-sub': '1' } : {})}
        onMouseEnter={nested ? undefined : (e) => { if (it.sub && !it.disabled) openSub(it, e.currentTarget, false); else if (sub) setSub(null); }}
        onClick={(e) => (it.sub ? (sub && sub.key === it.key ? setSub(null) : openSub(it, e.currentTarget, true)) : onPick(it))}>
        <span className="ck">{it.on ? <Icon n="check" s={12} /> : null}</span>
        <span className="ico"><G n={itemIcon(it)} s={16} /></span>
        <span className="lb">{it.label}{it.note ? <em>{it.note}</em> : null}</span>{it.locked ? <span className="ht lk"><G n="lock" s={10} />{it.locked}</span> : it.hint ? <span className="ht">{it.hint}</span> : null}{it.sub ? <span className="ar" aria-hidden="true">{'\u25B8'}</span> : null}
      </button>
    </React.Fragment>
  ));
  const subIt = sub && items.find((x) => x.key === sub.key);
  return createPortal(
    <div ref={box} onKeyDown={key} className="export-menu ws-barmenu" role="menu" data-testid={testid} style={{ position: 'fixed', left: pos.left, top: pos.top, right: 'auto', zIndex: 95, minWidth: width, maxHeight: window.innerHeight - pos.top - 12, overflowY: 'auto' }}>
      {rows(items, false)}
      {subIt && sub ? <div data-sub="1" className="export-menu ws-barmenu" role="menu" aria-label={subIt.label} data-testid={'bar-sub-' + subIt.key} style={{ position: 'fixed', left: sub.left, top: sub.top, right: 'auto', zIndex: 96, minWidth: width, maxHeight: window.innerHeight - sub.top - 12, overflowY: 'auto' }}>{rows(subIt.sub, true)}</div> : null}
    </div>,
    document.body,
  );
}

export function useBar(app: any, v: any) {
  const P = usePanels(), refs = useRef<Record<string, HTMLButtonElement | null>>({}), [, bump] = useState(0);
  useEffect(() => { let on = true; if (!barExtras()) loadBarExtras().then(() => { if (on) bump((n) => n + 1); }); return () => { on = false; }; }, []);
  const ready = !!(app && app.wsOpen && app.state.ready);
  const ctx = ready ? ctxOf(app, v, P) : null, open = app.state.menu, tabs = [...(v.mainTabs || [])];
  const toggle = (k: string): void => { const go = () => app.setState((s: any) => ({ menu: s.menu === k ? null : k, exportOpen: false, twOpen: false })); if (barExtras()) go(); else loadBarExtras().then(go); };
  const close = (): void => app.setState({ menu: null });
  const pick = (it: any): void => { close(); runAct(app, it.act, { tabs }); };
  const hover = (k: string): void => { if (open && String(open).startsWith('bar:') && open !== k) app.setState({ menu: k }); };
  return { ready, ctx, bar: ready ? buildMenuBar(ctx) : [], tb: ready ? toolbarModel(ctx) : [], open, tabs, toggle, pick, close, hover, refs };
}

export function BarMenus({ app, m, className = 'mb', extra }: BarMenusProps) {
  void app;
  const { bar, open, toggle, pick, hover, refs } = m;
  return (
    <div className={className} role="menubar" aria-label={tr('ws.bar.aria')}>
      {bar.map((g: any) => {
        const k = 'bar:' + g.id;
        return (
          <React.Fragment key={g.id}>
            <button type="button" ref={(el) => { refs.current[g.id] = el; }} role="menuitem" className={'mbtn' + (open === k ? ' open' : '')} aria-haspopup="menu" aria-expanded={open === k ? 'true' : 'false'} data-testid={'bar-' + g.id}
              onClick={() => toggle(k)} onMouseEnter={() => hover(k)}>{g.label}</button>
            {open === k ? <Pop anchor={{ current: refs.current[g.id] }} items={g.items} onPick={pick} onClose={m.close} testid={'bar-menu-' + g.id} /> : null}
          </React.Fragment>
        );
      })}
      <button type="button" ref={(el) => { refs.current.aiAgents = el; }} role="menuitem" className={'mbtn' + (open === 'bar:aiAgents' ? ' open' : '')} aria-haspopup="menu" aria-expanded={open === 'bar:aiAgents' ? 'true' : 'false'} data-testid="bar-ai-agents" data-feature="AHR21"
        onClick={() => toggle('bar:aiAgents')} onMouseEnter={() => hover('bar:aiAgents')}>{tr('ws.ai.menu_label')}</button>
      {open === 'bar:aiAgents' ? <Pop anchor={{ current: refs.current.aiAgents }} items={getModernAiAgentsItems()} onPick={pick} onClose={m.close} testid="bar-menu-ai-agents" /> : null}
      {extra}
    </div>
  );
}

export default function ShellBar({ app, v }: ShellBarProps) {
  const m = useBar(app, v), grouped = usePanels().get('header').nav === 'groups', uiMode = useUiMode();
  if (!m.ready || grouped) return null;
  if (uiMode === 'new') return <OptionENavBar app={app} v={v} />;
  const { tb, open, tabs, toggle, pick, refs, ctx } = m;
  return (
    <div className="ws-shellbar" data-testid="ws-shellbar">
      <BarMenus app={app} m={m} />
      <div className="lay"><LayoutChip app={app} /></div>
      <div className="tbx" role="toolbar" aria-label={tr('ws.bar.tb_aria')}>
        {tb.map((b: any) => b.sep ? <span key={b.key} className="tsep" /> : b.menu ? (
          <React.Fragment key={b.key}>
            <button type="button" ref={(el) => { refs.current.dock = el; }} className={'tbtn' + (open === 'bar:dock' ? ' open' : '')} disabled={b.disabled} title={b.disabled ? b.reason : undefined} aria-haspopup="menu" data-testid="bar-tb-dock" onClick={() => toggle('bar:dock')}>{b.label}<Icon n="down" s={9} /></button>
            {open === 'bar:dock' ? <Pop anchor={{ current: refs.current.dock }} items={dockItems(ctx)} onPick={pick} testid="bar-menu-dock" width={170} /> : null}
          </React.Fragment>
        ) : (
          <button type="button" key={b.key} className="tbtn" disabled={b.disabled} aria-disabled={b.locked ? 'true' : undefined} title={b.disabled || b.locked ? b.reason : (b.hint ? b.label + ' (' + b.hint + ')' : b.label)} data-testid={'bar-tb-' + b.key.replace(':', '-')} onClick={() => { if (!b.locked) runAct(app, b.act, { tabs }); }}>
            {b.label}{b.hint && b.act.do === 'calc' ? <kbd>{b.hint}</kbd> : null}
          </button>
        ))}
      </div>
    </div>
  );
}
