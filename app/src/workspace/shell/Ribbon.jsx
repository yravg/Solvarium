// Option A top panel pieces: the KPI chips of the dark row, the group tabs, the right side of the tab row (start date, status, stages, calc stamp,
// layout) and the 76 px ribbon of the active group. Data from logic/ribbon.js; actions run through barActions.runAct, so nothing is re-implemented.
import React from 'react';
import { createPortal } from 'react-dom';
import { tr } from '../../i18n/index.js';
import * as HN from '../logic/headerNav.js';
import { ribbonModel, fuseStrip, barOrder, moveBar, dropEdge } from '../logic/ribbon.js';
import { G } from './glyphs.jsx';
import { dockItems } from '../logic/menuBar.js';
import { runAct, itemClick } from './barActions.js';
import { usePinMenu } from './QuickPins.jsx';
import { useBar, Pop } from './ShellBar.jsx';
import { LayoutChip } from '../ShellChrome.jsx';
import { LayoutMenu } from './HeaderNav.jsx';
import UndoMenu from '../../views/UndoMenu.jsx';
import { StartDate } from '../../views/KpiStrip.jsx';
import { useFuse } from '../logic/fusePref.js';
import { useRibbonPref, setRibbon, setPeek } from '../logic/ribbonPref.js';
import { getPanels } from '../logic/panels.js';
import { menusDropdown } from '../logic/ribbonMenus.js';
import { reportsGroup } from '../logic/reportsMenu.js';
import ContextMenu from '../quick/ContextMenu.jsx';

// The group whose ribbon shows: the one picked on the tab row (valid while you stay on that screen), else the active screen's group.
export const ribbonGroup = (app) => {
  const r = app.state.ribbonGrp, cur = app.state.tab;
  return r && r.tab === cur ? r.g : HN.groupOf(cur) || 'plan';
};

const IC = {
  cpm: 'cpm', level: 'level', peaks: 'peaks', costs: 'dollar', opt: 'spark', reset: 'history', gantt: 'gantt', tl: 'clock', sim: 'play',
  res: 'users', proj: 'folder', dash: 'bars', data: 'doc', drag: 'trend', valid: 'check', cmp: 'sort', mc: 'shield', ag: 'spark', mod: 'sliders',
  how: 'help', rep: 'doc', lay: 'views', und: 'undo', rdo: 'redo', save: 'save', dock: 'panes', all: 'layers', fx: 'clip', m_project: 'folder',
  m_gantt: 'gantt', m_action: 'flag', m_filter: 'filter', m_calc: 'calc', m_view: 'eye', m_window: 'panes', m_help: 'help', feat: 'layers',
};
const Ico = ({ n, s = 18 }) => <G n={IC[n] || 'clip'} s={s} />;

// the tiles' dark-on-cream value colours, lightened for the dark row (the neutral dark ink takes the row's default)
const KC = { '#2F6B4F': '#8FD6B0', '#B4451F': '#FFA27F', '#C88A2D': '#E9B866', '#D9482B': '#FF8A6B' };

// UX-09: short chip labels (DUR, COST, OVERLOAD, Δ CPM, FINISH); the full label stays in the tooltip and the accessible name
const KSHORT = { dur: 'ws.rvux.kpi_dur', cost: 'ws.rvux.kpi_cost', over: 'ws.rvux.kpi_over', cpm: 'ws.rvux.kpi_cpm', finish: 'ws.rvux.kpi_finish', crash: 'ws.rvux.kpi_crash' };
// Five KPI chips (same data, test ids and click targets as the old KPI tiles); the next-step cue marks the chip whose action is suggested.
export function KpiChips({ v }) {
  return (
    <div className="kpis kpis-chips" data-testid="kpi-chips">
      {v.kpis.map(k => (
        <button type="button" key={k.key} className={'kc' + (k.action ? ' next' : '')} data-testid={'kpi-' + k.key} aria-label={k.label + ': ' + k.value + (k.unit || '')} title={k.label + ' · ' + k.sub + (k.p6 ? ' · ' + k.p6.text : '') + (k.action ? ' · ' + tr('ws.rb.next_step') + ': ' + k.action.label : '')} onClick={k.onClick}>
          <span className="k">{KSHORT[k.key] ? tr(KSHORT[k.key]) : k.label}</span><span className="v" style={KC[k.color] ? { color: KC[k.color] } : undefined}>{k.value}<small>{k.unit}</small></span>
          {k.p6 ? <span className="v" data-testid={'kpi-' + k.key + '-p6'} data-differs={k.p6.differs ? '1' : '0'} style={{ fontSize: '0.72em', fontWeight: 600, color: k.p6.differs ? '#F2B38F' : undefined, marginInlineStart: 6 }}>{k.p6.short}</span> : null}
        </button>
      ))}
    </div>
  );
}

export function GroupTabs({ app, v, tabs }) {
  const [width, setWidth] = React.useState(() => (typeof window === 'undefined' ? 1340 : window.innerWidth));
  React.useEffect(() => { const f = () => setWidth(window.innerWidth); window.addEventListener('resize', f); return () => window.removeEventListener('resize', f); }, []);
  const { shown, more } = HN.visibleGroups(width), cur = ribbonGroup(app), open = app.state.menu;
  const rp = useRibbonPref();
  const pick = (gid) => {
    if (rp.collapsed) setPeek(true);
    const last = getPanels().get('header').last || {};
    const next = HN.groupPick(gid, app.state.tab, last);
    app.setState({ ribbonGrp: { g: next.g, tab: next.tab }, menu: null, exportOpen: false, twOpen: false });
    if (next.tab !== app.state.tab && tabs[next.tab]) tabs[next.tab].onClick();
  };
  const key = (e) => {
    const row = [...e.currentTarget.closest('.hdr-groups').querySelectorAll('button.grp')], i = row.indexOf(e.currentTarget);
    if (e.key === 'ArrowRight') { e.preventDefault(); row[(i + 1) % row.length].focus(); } else if (e.key === 'ArrowLeft') { e.preventDefault(); row[(i - 1 + row.length) % row.length].focus(); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); pick(e.currentTarget.dataset.gid); setTimeout(() => { const f = document.querySelector('.ribbon .rb-cmd'); if (f) f.focus(); }, 30); }
  };
  return (
    <div className="hdr-groups" role="tablist" aria-label={tr('ws.hdr.groups')}>
      {shown.map(gid => (
        <button type="button" key={gid} data-gid={gid} role="tab" className="gtab grp" aria-selected={cur === gid ? 'true' : 'false'} data-testid={'hdr-group-' + gid} onClick={() => pick(gid)} onKeyDown={key}>{tr('ws.hdr.g_' + gid)}</button>
      ))}
      {more.length ? (
        <div className="hdr-grp" style={{ position: 'relative' }}>
          <button type="button" className="gtab grp" data-gid={more[0]} aria-haspopup="menu" aria-expanded={open === 'grp-more' ? 'true' : 'false'} aria-selected={more.includes(cur) ? 'true' : 'false'} data-testid="hdr-more" onClick={() => app.setState(s => ({ menu: s.menu === 'grp-more' ? null : 'grp-more' }))} onKeyDown={key}>{tr('ws.hdr.more')} {'▾'}</button>
          {open === 'grp-more' ? (
            <div className="export-menu left hdr-menu" role="menu" data-testid="hdr-menu-grp-more">
              {more.map(gid => (
                <React.Fragment key={gid}>
                  <div className="menu-hd">{tr('ws.hdr.g_' + gid)}</div>
                  {HN.GROUPS.find(x => x.id === gid).tabs.map(k => tabs[k] ? <button type="button" role="menuitem" key={k} className={'export-item grp-item' + (tabs[k].on ? ' on' : '')} data-testid={'hdr-item-' + k} onClick={tabs[k].onClick}><b>{tabs[k].label}</b><small>{tr('ws.hdr.h_' + k)}</small></button> : null)}
                </React.Fragment>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

// Ribbon / Icons and the fold, after the status chips (the mock's tab row: groups, chips, then the switch).
export function RibbonMode() {
  const rp = useRibbonPref();
  return (
    <>
      <span className="rb-mode" role="group" aria-label={tr('ws.rb.mode')}>
        <button type="button" className={!rp.icons ? 'on' : ''} data-testid="rb-mode-ribbon" aria-pressed={!rp.icons ? 'true' : 'false'} title={tr('ws.rb.mode_ribbon_tip')} onClick={() => setRibbon({ icons: false })}>{tr('ws.rb.mode_ribbon')}</button>
        <button type="button" className={rp.icons ? 'on' : ''} data-testid="rb-mode-icons" aria-pressed={rp.icons ? 'true' : 'false'} title={tr('ws.rb.mode_icons_tip')} onClick={() => setRibbon({ icons: true, collapsed: false })}>{tr('ws.rb.mode_icons')}</button>
      </span>
      <button type="button" className="gtab rb-collapse" data-testid="rb-collapse" aria-pressed={rp.collapsed ? 'true' : 'false'} title={rp.collapsed ? tr('ws.rb.expand') : tr('ws.rb.collapse')} aria-label={rp.collapsed ? tr('ws.rb.expand') : tr('ws.rb.collapse')} onClick={() => setRibbon({ collapsed: !rp.collapsed })}><G n={rp.collapsed ? 'chevd' : 'chevu'} s={14} /></button>
    </>
  );
}

// Right side of the tab row: project start (the KPI date picker), status, stages, calculation stamp, workspace layout and header layout options.
export function MetaBar({ app, v }) {
  return (
    <div className="hdr-meta">
      <StartDate v={v} />
      <span className="sep" />
      <span className="st" data-testid="hdr-status" title={v.refChip || v.engineStatus} style={{ background: v.statusBg, color: v.statusColor }}>{v.statusText}</span>
      {v.replaying && !v.simVisible ? <button type="button" className="st" data-testid="hdr-skip-replay" onClick={v.onSkipPhase} style={{ cursor: 'pointer', border: 'none' }}>{tr('shell.level_skip')}</button> : null}
      {v.stages.length ? (
        <span className="stages" data-testid="stages">
          {v.stages.map((g, i) => <React.Fragment key={g.key}>{i ? <span className="arr">{'→'}</span> : null}<span className={g.on ? 'on' : g.done ? 'done' : ''}>{g.label}</span></React.Fragment>)}
        </span>
      ) : null}
      {v.calcStamp ? <><span className="sep" /><span className="stamp" data-testid="calc-stamp" title={v.calcStamp}>{v.calcStamp}</span></> : null}
      <span className="sep" />
      {app && app.wsOpen ? <LayoutChip app={app} /> : null}
      {app && app.wsOpen ? <LayoutMenu app={app} iconOnly /> : null}
    </div>
  );
}

function Cmd({ it, app, tabs, dis, m }) {
  if (it.rows) {
    const k = 'rb:' + it.key, open = m.open === k;
    return (
      <React.Fragment>
        <button type="button" ref={el => { m.refs.current[k] = el; }} className={'cmd rb-cmd rb-sub' + (open ? ' on' : '')} data-testid={it.testid} title={it.tip} aria-haspopup="menu" aria-expanded={open ? 'true' : 'false'} onClick={() => m.toggle(k)}>
          <Ico n={it.icon} /><span>{it.label} {'▾'}</span>
        </button>
        {open ? <Pop anchor={{ current: m.refs.current[k] }} items={it.rows} onPick={m.pick} onClose={m.close} testid={'rb-menu-' + it.key} width={250} /> : null}
      </React.Fragment>
    );
  }
  const click = itemClick(it, app, tabs);
  return (
    <button type="button" className={'cmd rb-cmd' + (it.on ? ' on' : '')} data-testid={it.testid} data-pin={it.key.startsWith('sub:') ? undefined : it.key} aria-selected={it.on ? 'true' : undefined} aria-current={it.on ? 'page' : undefined} disabled={it.disabled || dis} title={it.disabled ? it.reason : it.tip} onClick={click}>
      <Ico n={it.icon} /><span>{it.label}</span>{it.hint ? <kbd>{it.hint}</kbd> : null}
    </button>
  );
}

// T-02-08 (UX-12): the 11 classic menus (and the group's Features submenu) behind ONE '☰ Menus' button. The dropdown is the shared
// keyboard menu (quick/ContextMenu.jsx): Enter / Space / Down open it, arrows walk the menus and their submenus, Esc closes and gives
// focus back to the button. Entries keep their bar-* test ids and run through the same pick -> runAct path.
function MenusButton({ m, featItem }) {
  const btn = React.useRef(null), open = m.open === 'rb:menus';
  const menu = React.useMemo(() => {
    if (!open || !btn.current) return null;
    const r = btn.current.getBoundingClientRect();
    return { x: Math.max(8, r.right - 250), y: r.bottom + 2, items: menusDropdown(m.bar, featItem, m.pick, reportsGroup({ t: tr, features: (m.ctx && m.ctx.features) || new Map(), role: (m.ctx && m.ctx.role) || 'planner', pick: (act) => m.pick({ act }) })), label: tr('ws.rb.menus_aria'), testid: 'rb-menus-menu', anchor: btn.current };
  }, [open]); // built when it opens: a re-render of the ribbon never moves focus out of the open menu
  const key = (e) => { if ((e.key === 'ArrowDown' || e.key === 'Enter' || e.key === ' ') && !open) { e.preventDefault(); m.toggle('rb:menus'); } };
  return (
    <>
      <button type="button" ref={btn} className={'rb-menus-btn' + (open ? ' open' : '')} data-testid="rb-menus-btn" title={tr('ws.rb.menus_tip')} aria-label={tr('ws.rb.menus_aria')} aria-haspopup="menu" aria-expanded={open ? 'true' : 'false'} onClick={() => m.toggle('rb:menus')} onKeyDown={key}>
        <G n="menu" s={14} /> {tr('ws.rb.c_menus')} <G n="chevd" s={10} />
      </button>
      {menu ? createPortal(<ContextMenu menu={menu} onClose={m.close} />, document.body) : null}
    </>
  );
}

// `extra` = the conditional project chips (parity, profile, units, playback, version ...) that sit at the end of the ribbon.
// Icons mode: every group is its own toolbar (Primavera), dragged by the grip, with a chevron to hide buttons and a Toolbars list to hide groups.
function IconBars({ app, tabs, m, ctx, rp, special, gid }) {
  const [menu, setMenu] = React.useState(null);
  const [hosts, setHosts] = React.useState(null);
  React.useLayoutEffect(() => {
    const q = (edge) => document.querySelector('[data-edge="' + edge + '"]');
    const next = { left: q('left'), right: q('right'), bottom: q('bottom') };
    if (next.left && next.right && next.bottom) setHosts(next);
  }, []);
  const order = barOrder(rp.order), edges = rp.edges || {}, shown = order.filter(id => !rp.hidden.includes(id) && !edges[id] && (id === gid || id === 'edit'));
  const itemsOf = (gid) => (gid === 'edit' ? ribbonModel('schedule', ctx, tabs).filter(c => c.id === 'edit') : ribbonModel(gid, ctx, tabs).filter(c => c.id !== 'edit')).flatMap(c => c.items);
  const drag = (id) => (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const box = document.querySelector('.ribbon.icons') || e.currentTarget.closest('.ribbon');
    if (!box) return;
    let tgt = null, after = false;
    const mv = (ev) => {
      let best = null, bd = 1e12;
      box.querySelectorAll('.tbx').forEach(x => {
        if (x.dataset.tb === id) return;
        const r = x.getBoundingClientRect(), dx = ev.clientX < r.left ? r.left - ev.clientX : ev.clientX > r.right ? ev.clientX - r.right : 0, dy = ev.clientY < r.top ? r.top - ev.clientY : ev.clientY > r.bottom ? ev.clientY - r.bottom : 0, d = dx * dx + dy * dy * 4;
        if (d < bd) { bd = d; best = x; }
      });
      box.querySelectorAll('.tbx').forEach(x => x.classList.remove('drop-before', 'drop-after'));
      if (!best) { tgt = null; return; }
      tgt = best.dataset.tb; const r = best.getBoundingClientRect(); after = ev.clientX > r.left + r.width / 2; best.classList.add(after ? 'drop-after' : 'drop-before');
    };
    const up = (ev) => {
      window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up);
      box.querySelectorAll('.tbx').forEach(x => x.classList.remove('drop-before', 'drop-after'));
      const edge = dropEdge({ x: ev.clientX, y: ev.clientY }, box.getBoundingClientRect(), window.innerWidth);
      const next = { ...edges };
      if (edge) { next[id] = edge; setRibbon({ edges: next }); return; }
      if (next[id]) delete next[id];
      if (tgt) setRibbon({ order: moveBar(rp.order, id, tgt, after), edges: next });
      else if (edges[id]) setRibbon({ edges: next });
    };
    window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up);
  };
  React.useEffect(() => {
    if (!menu) return undefined;
    const away = (e) => { if (!e.target.closest || !e.target.closest('.rb-tb-pop, .tbd')) setMenu(null); };
    document.addEventListener('mousedown', away);
    return () => document.removeEventListener('mousedown', away);
  }, [menu]);
  const seen = new Set();
  const rows = menu && menu.id !== 'all' ? itemsOf(menu.id) : [];
  return (
    <>
      {shown.map(gid => {
        const items = itemsOf(gid).filter(it => { const k = gid + '|' + it.key; if (rp.off.includes(k) || seen.has(it.key)) return false; seen.add(it.key); return true; });
        return (
          <div className="tbx" key={gid} data-tb={gid} data-testid={'rb-tb-' + gid}>
            <span className="grip" title={tr('ws.rb.drag', { name: gid === 'edit' ? tr('ws.rb.c_edit') : tr('ws.hdr.g_' + gid) })} onPointerDown={drag(gid)} />
            {items.map(it => (it.special ? special(it) : <Cmd key={it.key} it={it} app={app} tabs={m.tabs} m={m} />))}
            <button type="button" className={'tbd' + (menu && menu.id === gid ? ' on' : '')} data-testid={'rb-tb-menu-' + gid} title={tr('ws.rb.buttons')} aria-label={tr('ws.rb.buttons')} onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); setMenu(menu && menu.id === gid ? null : { id: gid, x: r.left, y: r.bottom + 4 }); }}><G n="chevd" s={10} /></button>
          </div>
        );
      })}
      <button type="button" className={'tbd all' + (menu && menu.id === 'all' ? ' on' : '')} data-testid="rb-toolbars" title={tr('ws.rb.toolbars')} onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); setMenu(menu && menu.id === 'all' ? null : { id: 'all', x: r.left, y: r.bottom + 4 }); }}><G n="sliders" s={14} />{tr('ws.rb.toolbars')} <G n="chevd" s={10} /></button>
      {menu ? createPortal(
        <div className="export-menu rb-tb-pop" role="menu" data-testid="rb-tb-pop" style={{ position: 'fixed', left: Math.min(menu.x, window.innerWidth - 240), top: menu.y, zIndex: 80, maxHeight: 360, overflow: 'auto' }}>
          {(menu.id === 'all' ? order.map(id => ({ k: id, label: id === 'edit' ? tr('ws.rb.c_edit') : tr('ws.hdr.g_' + id), on: !rp.hidden.includes(id) })) : rows.map(it => ({ k: menu.id + '|' + it.key, label: it.label || it.key, on: !rp.off.includes(menu.id + '|' + it.key) }))).map(r => (
            <button type="button" role="menuitem" key={r.k} className="export-item" data-testid={'rb-tb-item-' + r.k.replace(/[^a-z0-9]+/gi, '-')} onClick={() => (menu.id === 'all' ? setRibbon({ hidden: r.on ? [...rp.hidden, r.k] : rp.hidden.filter(x => x !== r.k) }) : setRibbon({ off: r.on ? [...rp.off, r.k] : rp.off.filter(x => x !== r.k) }))}>{r.on ? '✓ ' : ''}{r.label}</button>
          ))}
        </div>, document.body) : null}
      {hosts ? ['left', 'right', 'bottom'].map(edge => {
        const ids = order.filter(id => edges[id] === edge && !rp.hidden.includes(id));
        if (!ids.length) return null;
        return createPortal(ids.map(id => {
          const items = itemsOf(id).filter(it => !rp.off.includes(id + '|' + it.key));
          return (
            <div className="tbx" key={id} data-tb={id} data-testid={'rb-edge-tb-' + id}>
              <span className="grip" title={tr('ws.rb.drag', { name: id === 'edit' ? tr('ws.rb.c_edit') : tr('ws.hdr.g_' + id) })} onPointerDown={drag(id)} />
              {items.map(it => (it.special ? special(it) : <Cmd key={it.key} it={it} app={app} tabs={m.tabs} m={m} />))}
            </div>
          );
        }), hosts[edge]);
      }) : null}
    </>
  );
}

export function Ribbon({ app, v, tabs, extra }) {
  const m = useBar(app, v), gid = ribbonGroup(app), ready = m.ready, fuse = useFuse(), rp = useRibbonPref();
  const [pinCm, pinMenu] = usePinMenu();
  const slim = rp.collapsed && !rp.peek;
  React.useEffect(() => {
    if (!rp.peek) return undefined;
    const away = (e) => { if (!e.target.closest || !e.target.closest('.ribbon, .hdr-groups, .pop, [role=menu]')) setPeek(false); };
    const esc = (e) => { if (e.key === 'Escape') setPeek(false); };
    document.addEventListener('mousedown', away); document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', away); document.removeEventListener('keydown', esc); };
  }, [rp.peek]);
  const ctx = m.ctx || { t: tr, features: new Map(), nameOf: (id) => id, role: app.wsRole ? app.wsRole() : 'planner', tab: app.state.tab };
  const model = ribbonModel(gid, { ...ctx, tab: app.state.tab, sub: app.state.sub }, tabs);
  const tbOf = (k) => m.tb.find(b => b.key === k) || {};
  const rd = ready && ctx.canRedo, save = tbOf('save'), dock = tbOf('dock');
  const special = (it) => {
    if (it.special === 'undo') return app ? <UndoMenu key="undo" app={app} ribbon /> : null;
    if (it.special === 'redo') return <button key="redo" type="button" className="cmd rb-cmd" data-testid="rb-redo" disabled={!rd} title={tr('ws.bar.redo') + ' (Ctrl+Y)'} onClick={() => runAct(app, { do: 'redo' })}><G n="redo" s={18} /><span>{tr('ws.bar.redo')}</span></button>;
    if (it.special === 'save') return <button key="save" type="button" className="cmd rb-cmd" data-testid="bar-tb-save" disabled={!ready || save.disabled} title={save.disabled ? save.reason : tr('ws.bar.save')} onClick={() => runAct(app, { do: 'save' })}><G n="save" s={18} /><span>{tr('ws.bar.save')}</span></button>;
    return (
      <React.Fragment key="dock">
        <button type="button" ref={el => { m.refs.current.dock = el; }} className={'cmd rb-cmd' + (m.open === 'bar:dock' ? ' on' : '')} data-testid="bar-tb-dock" disabled={!ready || dock.disabled} title={dock.disabled ? dock.reason : tr('ws.bar.dock')} aria-haspopup="menu" onClick={() => m.toggle('bar:dock')}><G n="panes" s={18} /><span>{tr('ws.bar.dock')} {'▾'}</span></button>
        {ready && m.open === 'bar:dock' ? <Pop anchor={{ current: m.refs.current.dock }} items={dockItems(ctx)} onPick={m.pick} onClose={m.close} testid="bar-menu-dock" width={170} /> : null}
      </React.Fragment>
    );
  };
  return (
    <>
    {pinMenu}
    <div className={'ribbon' + (slim ? ' slim' : '') + (rp.icons ? ' icons' : '')} data-testid="ribbon" data-mode={rp.icons ? 'icons' : 'ribbon'} data-group={gid} role="toolbar" aria-label={tr('ws.rb.aria', { group: tr('ws.hdr.g_' + gid) })} onContextMenu={pinCm} onClick={(e) => { if (rp.peek && e.target.closest && e.target.closest('.rb-items .cmd:not(.rb-sub)')) setTimeout(() => setPeek(false), 0); }}>
      {!slim && rp.icons ? <IconBars app={app} tabs={tabs} m={m} ctx={{ ...ctx, tab: app.state.tab, sub: app.state.sub }} rp={rp} special={special} gid={gid} /> : null}
      {!slim && !rp.icons && model.map(c => (
        <div className={'rb-cl rb-cl-' + c.id} key={c.id} data-testid={'rb-cl-' + c.id}>
          <div className="rb-items">{c.items.map(it => it.special ? special(it) : <Cmd key={it.key} it={it} app={app} tabs={m.tabs} m={m} />)}</div>
          <div className="cl">{c.label}</div>
        </div>
      ))}
      {extra && !slim ? <div className="rb-cl rb-ctx" data-testid="rb-cl-context"><div className="rb-items rb-wrap">{extra}</div>{rp.icons ? null : <div className="cl">{tr('ws.rb.c_context')}</div>}</div> : null}
      <div className="rb-sp" />
      {ready ? (rp.menusHidden
        ? <button type="button" className="rb-menus-show" data-testid="rb-menus-show" title={tr('ws.rb.menus_show')} aria-label={tr('ws.rb.menus_show')} onClick={() => setRibbon({ menusHidden: false })}>{'‹'} {tr('ws.rb.c_menus')}</button>
        : <div className="rb-cl rb-menus" data-testid="rb-cl-menus"><div className="rb-items rb-menus-one"><MenusButton m={m} featItem={model.featItem} /></div><div className="cl">{tr('ws.rb.c_menus')}<button type="button" className="rb-menus-hide" data-testid="rb-menus-hide" title={tr('ws.rb.menus_hide')} aria-label={tr('ws.rb.menus_hide')} onClick={() => setRibbon({ menusHidden: true })}>{'›'}</button></div></div>) : null}
    </div>
    {fuse ? <div className="fuse" data-testid="fuse-strip" role="navigation" aria-label={tr('ws.rb.flow_tip')} title={tr('ws.rb.flow_tip')}>
      <span className="cl">{tr('ws.rb.flow')}</span>
      {fuseStrip({ ...ctx, tab: app.state.tab, sub: app.state.sub }, tabs).map(it => (
        <button type="button" key={it.key} className={it.on ? 'on' : ''} aria-current={it.on ? 'page' : undefined} title={it.tip} data-testid={'fuse-' + it.key} onClick={() => runAct(app, it.act, { tabs: m.tabs })}>{it.label}</button>
      ))}
    </div> : null}
    </>
  );
}
