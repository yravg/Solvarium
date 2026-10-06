// Option A top panel pieces: the KPI chips of the dark row, the group tabs, the right side of the tab row (start date, status, stages, calc stamp,
// layout) and the 76 px ribbon of the active group. Data from logic/ribbon.js; actions run through barActions.runAct, so nothing is re-implemented.
import React from 'react';
import { createPortal } from 'react-dom';
import { tr } from '../../i18n/index.js';
import * as HN from '../logic/headerNav.js';
import { ribbonModel, fuseStrip, ICONS } from '../logic/ribbon.js';
import { dockItems } from '../logic/menuBar.js';
import { runAct } from './barActions.js';
import { useBar, Pop } from './ShellBar.jsx';
import { LayoutChip } from '../ShellChrome.jsx';
import { LayoutMenu } from './HeaderNav.jsx';
import UndoMenu from '../../views/UndoMenu.jsx';
import { StartDate } from '../../views/KpiStrip.jsx';
import { useFuse } from '../logic/fusePref.js';
import { useRibbonPref, setRibbon, setPeek } from '../logic/ribbonPref.js';
import { menusDropdown } from '../logic/ribbonMenus.js';
import { reportsGroup } from '../logic/reportsMenu.js';
import ContextMenu from '../quick/ContextMenu.jsx';

// The group whose ribbon shows: the one picked on the tab row (valid while you stay on that screen), else the active screen's group.
export const ribbonGroup = (app) => {
  const r = app.state.ribbonGrp, cur = app.state.tab;
  return r && r.tab === cur ? r.g : HN.groupOf(cur) || 'plan';
};

const Svg = ({ d }) => <svg width="20" height="20" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>;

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
  const pick = (gid) => { if (rp.collapsed) setPeek(true); app.setState(s => ({ ribbonGrp: { g: gid, tab: s.tab }, menu: null, exportOpen: false, twOpen: false })); };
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
      <button type="button" className="gtab rb-collapse" data-testid="rb-collapse" aria-pressed={rp.collapsed ? 'true' : 'false'} title={rp.collapsed ? tr('ws.rb.expand') : tr('ws.rb.collapse')} aria-label={rp.collapsed ? tr('ws.rb.expand') : tr('ws.rb.collapse')} onClick={() => setRibbon({ collapsed: !rp.collapsed })}>{rp.collapsed ? '▾' : '▴'}</button>
    </div>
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
          <Svg d={ICONS[it.icon] || ICONS.fx} /><span>{it.label} {'▾'}</span>
        </button>
        {open ? <Pop anchor={{ current: m.refs.current[k] }} items={it.rows} onPick={m.pick} onClose={m.close} testid={'rb-menu-' + it.key} width={250} /> : null}
      </React.Fragment>
    );
  }
  const click = it.onClick || (() => (it.act.do === 'reset' ? (app.state.ready && app.reset()) : runAct(app, it.act, { tabs })));
  return (
    <button type="button" className={'cmd rb-cmd' + (it.on ? ' on' : '')} data-testid={it.testid} aria-selected={it.on ? 'true' : undefined} aria-current={it.on ? 'page' : undefined} disabled={it.disabled || dis} title={it.disabled ? it.reason : it.tip} onClick={click}>
      <Svg d={ICONS[it.icon] || ICONS.fx} /><span>{it.label}</span>{it.hint ? <kbd>{it.hint}</kbd> : null}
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
        <span aria-hidden="true">{'\u2630'}</span> {tr('ws.rb.c_menus')}
      </button>
      {menu ? createPortal(<ContextMenu menu={menu} onClose={m.close} />, document.body) : null}
    </>
  );
}

// `extra` = the conditional project chips (parity, profile, units, playback, version ...) that sit at the end of the ribbon.
export function Ribbon({ app, v, tabs, extra }) {
  const m = useBar(app, v), gid = ribbonGroup(app), ready = m.ready, fuse = useFuse(), rp = useRibbonPref();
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
    if (it.special === 'redo') return <button key="redo" type="button" className="cmd rb-cmd" data-testid="rb-redo" disabled={!rd} title={tr('ws.bar.redo') + ' (Ctrl+Y)'} onClick={() => runAct(app, { do: 'redo' })}><Svg d={ICONS.rdo} /><span>{tr('ws.bar.redo')}</span></button>;
    if (it.special === 'save') return <button key="save" type="button" className="cmd rb-cmd" data-testid="bar-tb-save" disabled={!ready || save.disabled} title={save.disabled ? save.reason : tr('ws.bar.save')} onClick={() => runAct(app, { do: 'save' })}><Svg d={ICONS.save} /><span>{tr('ws.bar.save')}</span></button>;
    return (
      <React.Fragment key="dock">
        <button type="button" ref={el => { m.refs.current.dock = el; }} className={'cmd rb-cmd' + (m.open === 'bar:dock' ? ' on' : '')} data-testid="bar-tb-dock" disabled={!ready || dock.disabled} title={dock.disabled ? dock.reason : tr('ws.bar.dock')} aria-haspopup="menu" onClick={() => m.toggle('bar:dock')}><Svg d={ICONS.dock} /><span>{tr('ws.bar.dock')} {'▾'}</span></button>
        {ready && m.open === 'bar:dock' ? <Pop anchor={{ current: m.refs.current.dock }} items={dockItems(ctx)} onPick={m.pick} onClose={m.close} testid="bar-menu-dock" width={170} /> : null}
      </React.Fragment>
    );
  };
  return (
    <>
    <div className={'ribbon' + (slim ? ' slim' : '')} data-testid="ribbon" data-group={gid} role="toolbar" aria-label={tr('ws.rb.aria', { group: tr('ws.hdr.g_' + gid) })} onClick={(e) => { if (rp.peek && e.target.closest && e.target.closest('.rb-items .cmd:not(.rb-sub)')) setTimeout(() => setPeek(false), 0); }}>
      {!slim && model.map(c => (
        <div className={'rb-cl rb-cl-' + c.id} key={c.id} data-testid={'rb-cl-' + c.id}>
          <div className="rb-items">{c.items.map(it => it.special ? special(it) : <Cmd key={it.key} it={it} app={app} tabs={m.tabs} m={m} />)}</div>
          <div className="cl">{c.label}</div>
        </div>
      ))}
      {extra && !slim ? <div className="rb-cl rb-ctx" data-testid="rb-cl-context"><div className="rb-items rb-wrap">{extra}</div><div className="cl">{tr('ws.rb.c_context')}</div></div> : null}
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
