// Header pieces of U10: the layout options popover
// (navigation, density, KPI strip, the "where did every tab go" table) and the search button. The grouped ribbon (Ribbon.jsx) is the default navigation (owner choice, Option A);
// the flat tab row stays available; Header.jsx chooses between them from the header option 'nav'.
import React from 'react';
import { tr } from '../../i18n/index.js';
import { G } from './glyphs.jsx';
import { usePanels } from './adapter.js';
import * as HN from '../logic/headerNav.js';
import { getQuick } from '../logic/quick.js';
import { useFuse, setFuse } from '../logic/fusePref.js';
import { RIBBON_PRESETS, applyRibbonPreset } from '../logic/ribbonPresets.js';
import { tabLabelKey } from '../../ids.js';

export const tabName = (k) => tr(tabLabelKey(k));

const Seg = ({ value, options, onPick, testid }) => (
  <div className="seg" role="radiogroup">{options.map(([k, l]) => <button type="button" key={k} role="radio" aria-checked={value === k ? 'true' : 'false'} className={'pill' + (value === k ? ' on' : '')} data-testid={testid + '-' + k} onClick={() => onPick(k)}>{l}</button>)}</div>
);

// The layout popover: navigation style, density, KPI strip, and the table of where every tab went.
export function LayoutMenu({ app, iconOnly }) {
  const P = usePanels(), h = P.get('header'), open = app.state.menu === 'layout', fuse = useFuse();
  const set = (p) => P.patch('header', p);
  const rows = HN.mappingTable().rows;
  return (
    <div style={{ position: 'relative' }}>
      <button type="button" className={'ws-hbtn hdr-layout' + (open ? ' open' : '')} data-testid="hdr-layout" aria-haspopup="dialog" aria-expanded={open ? 'true' : 'false'} title={tr('ws.hdr.layout')}
        onClick={() => app.setState(s => ({ menu: s.menu === 'layout' ? null : 'layout', exportOpen: false, twOpen: false }))}><G n="dens" s={14} />{iconOnly ? null : tr('ws.hdr.layout')}</button>
      {open ? (
        <div className="export-menu hdr-layout-pop" role="dialog" aria-label={tr('ws.hdr.layout')} data-testid="hdr-layout-pop">
          <div className="menu-hd">{tr('ws.hdr.presets')}</div>
          <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>{RIBBON_PRESETS.map(pr => <button type="button" key={pr.id} className="pill" data-testid={'hdr-preset-' + pr.id} title={tr('ws.hdr.presets_tip')} onClick={() => applyRibbonPreset(pr.id)}>{tr(pr.labelKey)}</button>)}</div>
          <div className="menu-hd">{tr('ws.hdr.nav')}</div>
          <div className="row"><Seg testid="hdr-nav" value={h.nav} options={[['tabs', tr('ws.hdr.nav_tabs')], ['groups', tr('ws.hdr.nav_groups')]]} onPick={(k) => set({ nav: k })} /></div>
          <div className="menu-hd">{tr('ws.hdr.density')}</div>
          <div className="row"><Seg testid="hdr-density" value={h.density} options={[['comfortable', tr('ws.hdr.comfortable')], ['compact', tr('ws.hdr.compact_short')]]} onPick={(k) => set({ density: k })} /></div>
          <div className="menu-hd">{tr('ws.hdr.kpi_strip')}</div>
          <div className="row"><Seg testid="hdr-kpi" value={h.kpi} options={[['open', tr('ws.hdr.kpi_open')], ['line', tr('ws.hdr.kpi_line')]]} onPick={(k) => set({ kpi: k })} /></div>
          <label className="row" style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}><input type="checkbox" data-testid="hdr-fuse" checked={fuse} onChange={e => setFuse(e.target.checked)} />{tr('ws.rvux.fuse_strip')}</label>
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
