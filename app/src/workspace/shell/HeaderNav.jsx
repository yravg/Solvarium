// Header pieces of U10: grouped navigation with the breadcrumb and the narrow-window More menu, the layout options popover
// (navigation, density, KPI strip, the "where did every tab go" table) and the search button. The flat tab row stays the default;
// Header.jsx chooses between them from the header option 'nav'.
import React, { useEffect, useState } from 'react';
import { tr } from '../../i18n/index.js';
import { G } from './glyphs.jsx';
import { usePanels } from './adapter.js';
import * as HN from '../logic/headerNav.js';
import { getQuick } from '../logic/quick.js';

const TAB_NAME = { projects: 'Projects', dash: 'Dashboard', gantt: 'Gantt', data: 'Data', agent: 'Agent', models: 'Models', assurance: 'Assurance', forensics: 'Forensics', risk: 'Risk', timecost: 'Time–Cost', reports: 'Reports', sim: 'Simulate', how: 'How it works', drag: 'Drag Lab', valid: 'Validation' };
export const tabName = (k) => TAB_NAME[k] || k;

function useWidth() {
  const [w, setW] = useState(() => (typeof window !== 'undefined' ? window.innerWidth : 1500));
  useEffect(() => { const f = () => setW(window.innerWidth); window.addEventListener('resize', f); return () => window.removeEventListener('resize', f); }, []);
  return w;
}

function GroupMenu({ app, ids, tabs, testid }) {
  return (
    <div className="export-menu left hdr-menu" role="menu" data-testid={testid} onKeyDown={e => {
      const items = [...e.currentTarget.querySelectorAll('button.grp-item')], i = items.indexOf(document.activeElement);
      if (e.key === 'ArrowDown') { e.preventDefault(); (items[i + 1] || items[0]).focus(); } else if (e.key === 'ArrowUp') { e.preventDefault(); (items[i - 1] || items[items.length - 1]).focus(); }
    }}>
      {ids.map(gid => {
        const g = HN.GROUPS.find(x => x.id === gid);
        return (
          <React.Fragment key={gid}>
            {ids.length > 1 ? <div className="menu-hd">{tr('ws.hdr.g_' + gid)}</div> : <div className="menu-hd">{tr('ws.hdr.g_' + gid)} <span className="muted">{tr('ws.hdr.n_screens', { n: g.tabs.length })} · {tr('ws.hdr.last_hint', { n: HN.GROUPS.findIndex(x => x.id === gid) + 1 })}</span></div>}
            {g.tabs.map(k => tabs[k] ? (
              <button type="button" role="menuitem" key={k} className={'export-item grp-item' + (tabs[k].on ? ' on' : '')} data-testid={'hdr-item-' + k} onClick={tabs[k].onClick}>
                <b>{tabs[k].label}</b><small>{tr('ws.hdr.h_' + k)}</small>{HN.GO_KEYS[k] ? <kbd className="go" data-testid={'hdr-key-' + k}>{'G ' + HN.GO_KEYS[k]}</kbd> : null}
              </button>
            ) : null)}
            {gid === 'plan' && app.wsOpen ? <button type="button" role="menuitem" className="export-item grp-item all" data-testid="hdr-all-features" onClick={() => { app.setState({ menu: null }); app.wsOpen('U01'); }}><b>{tr('ws.hdr.all_features')}</b><small>{tr('ws.view.project_window')}</small><kbd className="go">Ctrl+Shift+W</kbd></button> : null}
          </React.Fragment>
        );
      })}
    </div>
  );
}

// Home button, breadcrumb and the group triggers. `tabs` = { key: { label, on, onClick } } from the header's main + Lab tabs.
export function GroupNav({ app, v, tabs }) {
  const width = useWidth(), { shown, more } = HN.visibleGroups(width), cur = app.state.tab, active = HN.groupOf(cur), open = app.state.menu;
  const toggle = (k) => app.setState(s => ({ menu: s.menu === k ? null : k, exportOpen: false, twOpen: false }));
  const keyNav = (e, k) => {
    const row = [...e.currentTarget.closest('.hdr-groups').querySelectorAll('button.grp')], i = row.indexOf(e.currentTarget);
    if (e.key === 'ArrowRight') { e.preventDefault(); row[(i + 1) % row.length].focus(); } else if (e.key === 'ArrowLeft') { e.preventDefault(); row[(i - 1 + row.length) % row.length].focus(); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); if (open !== k) toggle(k); let n = 0; const go = () => { const f = document.querySelector('[data-testid="hdr-menu-' + k + '"] button.grp-item'); if (f) f.focus(); else if (++n < 20) requestAnimationFrame(go); }; setTimeout(go, 0); } // the menu may render a frame later
  };
  const crumb = HN.breadcrumb(cur);
  return (
    <>
      <div className="hdr-crumb" data-testid="hdr-crumb" aria-label={tr('ws.hdr.crumb')}>
        {crumb.map((c, i) => (
          <React.Fragment key={i}>
            {i ? <span className="sep" aria-hidden="true">{'›'}</span> : null}
            {c.kind === 'home' ? <button type="button" className="lnk" data-testid="hdr-home" onClick={tabs[HN.HOME].onClick} aria-current={cur === HN.HOME ? 'page' : undefined}>{cur === HN.HOME ? tabName(HN.HOME) : '‹ ' + tabName(HN.HOME)}</button>
              : c.kind === 'group' ? <span className="grp-name">{tr('ws.hdr.g_' + c.id)}</span> : <b aria-current="page" data-testid="hdr-crumb-tab">{tabName(c.key)}</b>}
          </React.Fragment>
        ))}
      </div>
      <div className="hdr-groups" role="menubar" aria-label={tr('ws.hdr.groups')}>
        {shown.map(gid => (
          <div className="hdr-grp" key={gid}>
            <button type="button" className={'tab grp'} role="menuitem" aria-haspopup="menu" aria-expanded={open === 'grp-' + gid ? 'true' : 'false'} aria-selected={active === gid ? 'true' : 'false'} data-testid={'hdr-group-' + gid}
              onClick={() => toggle('grp-' + gid)} onKeyDown={e => keyNav(e, 'grp-' + gid)}>{tr('ws.hdr.g_' + gid)}<G n="down" s={10} /></button>
            {open === 'grp-' + gid ? <GroupMenu app={app} ids={[gid]} tabs={tabs} testid={'hdr-menu-' + 'grp-' + gid} /> : null}
          </div>
        ))}
        {more.length ? (
          <div className="hdr-grp">
            <button type="button" className="tab grp" role="menuitem" aria-haspopup="menu" aria-expanded={open === 'grp-more' ? 'true' : 'false'} aria-selected={more.includes(active) ? 'true' : 'false'} data-testid="hdr-more" onClick={() => toggle('grp-more')} onKeyDown={e => keyNav(e, 'grp-more')}>{tr('ws.hdr.more')}<G n="down" s={10} /></button>
            {open === 'grp-more' ? <GroupMenu app={app} ids={more} tabs={tabs} testid="hdr-menu-grp-more" /> : null}
          </div>
        ) : null}
      </div>
    </>
  );
}

const Seg = ({ value, options, onPick, testid }) => (
  <div className="seg" role="radiogroup">{options.map(([k, l]) => <button type="button" key={k} role="radio" aria-checked={value === k ? 'true' : 'false'} className={'pill' + (value === k ? ' on' : '')} data-testid={testid + '-' + k} onClick={() => onPick(k)}>{l}</button>)}</div>
);

// The layout popover: navigation style, density, KPI strip, and the table of where every tab went.
export function LayoutMenu({ app }) {
  const P = usePanels(), h = P.get('header'), open = app.state.menu === 'layout';
  const set = (p) => P.patch('header', p);
  const rows = HN.mappingTable().rows;
  return (
    <div style={{ position: 'relative' }}>
      <button type="button" className={'ws-hbtn hdr-layout' + (open ? ' open' : '')} data-testid="hdr-layout" aria-haspopup="dialog" aria-expanded={open ? 'true' : 'false'} title={tr('ws.hdr.layout')}
        onClick={() => app.setState(s => ({ menu: s.menu === 'layout' ? null : 'layout', exportOpen: false, twOpen: false }))}><G n="dens" s={14} />{tr('ws.hdr.layout')}</button>
      {open ? (
        <div className="export-menu hdr-layout-pop" role="dialog" aria-label={tr('ws.hdr.layout')} data-testid="hdr-layout-pop">
          <div className="menu-hd">{tr('ws.hdr.nav')}</div>
          <div className="row"><Seg testid="hdr-nav" value={h.nav} options={[['tabs', tr('ws.hdr.nav_tabs')], ['groups', tr('ws.hdr.nav_groups')]]} onPick={(k) => set({ nav: k })} /></div>
          <div className="menu-hd">{tr('ws.hdr.density')}</div>
          <div className="row"><Seg testid="hdr-density" value={h.density} options={[['comfortable', tr('ws.hdr.comfortable')], ['compact', tr('ws.hdr.compact_short')]]} onPick={(k) => set({ density: k })} /></div>
          <div className="menu-hd">{tr('ws.hdr.kpi_strip')}</div>
          <div className="row"><Seg testid="hdr-kpi" value={h.kpi} options={[['open', tr('ws.hdr.kpi_open')], ['line', tr('ws.hdr.kpi_line')]]} onPick={(k) => set({ kpi: k })} /></div>
          <details className="map" data-testid="hdr-mapping-d">
            <summary>{tr('ws.hdr.mapping')}</summary>
            <table data-testid="hdr-mapping"><thead><tr><th>{tr('ws.hdr.today')}</th><th>{tr('ws.hdr.new_place')}</th></tr></thead>
              <tbody>{rows.map(r => <tr key={r.tab} data-testid={'hdr-map-' + r.tab}><td>{tabName(r.tab)}</td><td>{r.group === 'home' ? tr('ws.hdr.home') : tr('ws.hdr.g_' + r.group) + ' › ' + tabName(r.tab)}</td></tr>)}</tbody></table>
          </details>
          <div className="note">{tr('ws.hdr.layout_note')}</div>
        </div>
      ) : null}
    </div>
  );
}

// Search and commands: the Ctrl+K palette (F28) when that screen is registered, otherwise the Project Window, which lists and searches every screen.
export function SearchButton({ app }) {
  const pal = app.wsFeature ? app.wsFeature('F28') : null, hint = pal && pal.hotkey ? pal.hotkey : 'F2';
  return (
    <button type="button" className="hdr-search" data-testid="hdr-search" title={tr('ws.hdr.search_title')} aria-label={tr('ws.hdr.search')} onClick={() => (pal ? getQuick().open('palette') : app.wsOpen('U01'))}>
      <G n="search" s={14} /><span className="t">{tr('ws.hdr.search')}</span><kbd>{hint}</kbd>
    </button>
  );
}
