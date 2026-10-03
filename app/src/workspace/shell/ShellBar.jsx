// The project shell's menu bar (11 groups) and toolbar (F9 / Ctrl+F9 / Ctrl+F8 / F8, Undo, Save, Dock): F02 SP-04-02. One compact row under
// the header. Entries come from logic/menuBar.js, actions from barActions.js; a disabled entry carries its reason as the tooltip.
import React, { useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { tr } from '../../i18n/index.js';
import { Icon } from '../icons.jsx';
import { FEATURES } from '../features.js';
import { buildMenuBar, toolbarModel, dockItems } from '../logic/menuBar.js';
import { usePanels } from './adapter.js';
import { runAct } from './barActions.js';
import { LayoutChip } from '../ShellChrome.jsx';
import * as D from '../logic/dock.js';

export function ctxOf(app, v, P) {
  const ws = app.state.ws || D.emptyWs(), reg = new Map(((app._wsFeatureList && app._wsFeatureList.length ? app._wsFeatureList : FEATURES) || []).concat(app._wsExtra || []).map(f => [f.id, f]));
  let h = { canUndo: !!app._undo, canRedo: false };
  try { const i = app.histInfo ? app.histInfo() : null; if (i) h = { canUndo: !!i.canUndo || !!app._undo, canRedo: !!i.canRedo }; } catch { /* history not ready */ }
  const p = P.all();
  return {
    t: tr, features: reg, nameOf: (id) => (reg.get(id) ? reg.get(id).name : (app.wsFeatureName ? app.wsFeatureName(id) : id)), role: app.wsRole(), ...h,
    windows: D.visibleOrder(ws).map(k => ({ key: k, id: ws.wins[k].id, name: app.wsFeatureName(ws.wins[k].id), on: ws.focus === k })),
    panels: { nav: p.nav.open && !p.nav.folded, insp: p.insp.open, bottom: p.bottom.open, status: ws.panels.status !== false, max: !!p.header.max }, tab: app.state.tab, focusKey: ws.focus,
  };
}

export function Pop({ anchor, items, onPick, testid, width = 260 }) {
  const [pos, setPos] = useState(null);
  useLayoutEffect(() => { const r = anchor.current && anchor.current.getBoundingClientRect(); if (r) setPos({ left: Math.min(r.left, window.innerWidth - width - 8), top: r.bottom + 2 }); }, []);
  if (!pos) return null;
  return createPortal(
    <div className="export-menu ws-barmenu" role="menu" data-testid={testid} style={{ position: 'fixed', left: pos.left, top: pos.top, right: 'auto', zIndex: 95, minWidth: width }}>
      {items.map(it => (
        <React.Fragment key={it.key}>
          {it.sep ? <div className="msep" /> : null}
          <button type="button" role="menuitem" className="export-item" disabled={it.disabled} title={it.disabled ? it.reason : undefined} data-testid={'bar-item-' + it.key} onClick={() => onPick(it)}>
            <span className="ck">{it.on ? <Icon n="check" s={12} /> : null}</span><span className="lb">{it.label}</span>{it.hint ? <span className="ht">{it.hint}</span> : null}
          </button>
        </React.Fragment>
      ))}
    </div>,
    document.body,
  );
}

/** The model every menu-bar view shares (flat menu row and the ribbon's Menus cluster). */
export function useBar(app, v) {
  const P = usePanels(), refs = useRef({});
  const ready = !!(app && app.wsOpen && app.state.ready);
  const ctx = ready ? ctxOf(app, v, P) : null, open = app.state.menu, tabs = [...(v.mainTabs || [])];
  const toggle = (k) => app.setState(s => ({ menu: s.menu === k ? null : k, exportOpen: false, twOpen: false }));
  const pick = (it) => { app.setState({ menu: null }); runAct(app, it.act, { tabs }); };
  const hover = (k) => { if (open && String(open).startsWith('bar:') && open !== k) app.setState({ menu: k }); };
  return { ready, ctx, bar: ready ? buildMenuBar(ctx) : [], tb: ready ? toolbarModel(ctx) : [], open, tabs, toggle, pick, hover, refs };
}

/** The 11 menu-bar groups (Project ... Help) with their pop-up menus. */
export function BarMenus({ app, m, className = 'mb' }) {
  const { bar, open, toggle, pick, hover, refs } = m;
  return (
    <div className={className} role="menubar" aria-label={tr('ws.bar.aria')}>
      {bar.map(g => {
        const k = 'bar:' + g.id;
        return (
          <React.Fragment key={g.id}>
            <button type="button" ref={el => { refs.current[g.id] = el; }} role="menuitem" className={'mbtn' + (open === k ? ' open' : '')} aria-haspopup="menu" aria-expanded={open === k ? 'true' : 'false'} data-testid={'bar-' + g.id}
              onClick={() => toggle(k)} onMouseEnter={() => hover(k)}>{g.label}</button>
            {open === k ? <Pop anchor={{ current: refs.current[g.id] }} items={g.items} onPick={pick} testid={'bar-menu-' + g.id} /> : null}
          </React.Fragment>
        );
      })}
    </div>
  );
}

export default function ShellBar({ app, v }) {
  const m = useBar(app, v), grouped = usePanels().get('header').nav === 'groups';
  if (!m.ready || grouped) return null; // grouped navigation: the menus and the toolbar live in the ribbon (Ribbon.jsx)
  const { tb, open, tabs, toggle, pick, refs, ctx } = m;
  return (
    <div className="ws-shellbar" data-testid="ws-shellbar">
      <BarMenus app={app} m={m} />
      <div className="lay"><LayoutChip app={app} /></div>
      <div className="tbx" role="toolbar" aria-label={tr('ws.bar.tb_aria')}>
        {tb.map(b => b.sep ? <span key={b.key} className="tsep" /> : b.menu ? (
          <React.Fragment key={b.key}>
            <button type="button" ref={el => { refs.current.dock = el; }} className={'tbtn' + (open === 'bar:dock' ? ' open' : '')} disabled={b.disabled} title={b.disabled ? b.reason : undefined} aria-haspopup="menu" data-testid="bar-tb-dock" onClick={() => toggle('bar:dock')}>{b.label}<Icon n="down" s={9} /></button>
            {open === 'bar:dock' ? <Pop anchor={{ current: refs.current.dock }} items={dockItems(ctx)} onPick={pick} testid="bar-menu-dock" width={170} /> : null}
          </React.Fragment>
        ) : (
          <button type="button" key={b.key} className="tbtn" disabled={b.disabled} title={b.disabled ? b.reason : (b.hint ? b.label + ' (' + b.hint + ')' : b.label)} data-testid={'bar-tb-' + b.key.replace(':', '-')} onClick={() => runAct(app, b.act, { tabs })}>
            {b.label}{b.hint && b.act.do === 'calc' ? <kbd>{b.hint}</kbd> : null}
          </button>
        ))}
      </div>
    </div>
  );
}
