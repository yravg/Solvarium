// Project shell chrome (F02): the header's Project Window button and View menu, the status bar, and a left rail stub that shows the
// rail pins (logic/pins.js) and their drop slot. W2 owns the real left rail; until it lands this stub keeps the pin contract visible.
import React, { useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { tr } from '../i18n/index.js';
import { APP_VERSION, APP_COMMIT } from '../version.js';
import { buildViewMenu } from './logic/viewMenu.js';
import './logic/viewGroups.js'; // registers the twelve screen groups in the View menu
import { getPins } from './logic/pins.js';
import { ROLE_PRESETS, presetForRole } from './logic/layouts.js';
import { Icon } from './icons.jsx';
import { ActivityBell } from './shell/ActivityCentre.jsx';
import CalcIndicator from './shell/CalcIndicator.jsx';
import StatusQuick from './kit/StatusQuick.jsx';
import { useBus } from './components/useBus.js';
import { runAct } from './shell/barActions.js';

const usePins = () => { const p = getPins(); useSyncExternalStore(p.subscribe, p.version, p.version); return p; };

function ViewMenu({ app, v, anchor }) {
  const [pos, setPos] = useState(null);
  useLayoutEffect(() => { const r = anchor.current && anchor.current.getBoundingClientRect(); if (r) setPos({ left: r.left, top: r.bottom + 6 }); }, []);
  const views = [...(v.mainTabs || []), ...(v.labTabs || [])].map(t => ({ key: t.key, label: t.label }));
  const menu = buildViewMenu({ app, t: tr, views });
  const close = () => app.setState({ menu: null });
  if (!pos) return null;
  return createPortal(
    <div className="export-menu ws-viewmenu" role="menu" data-testid="ws-view-menu" style={{ position: 'fixed', left: pos.left, top: pos.top, right: 'auto', zIndex: 95 }}>
      {menu.map(sec => (
        <React.Fragment key={sec.id}>
          <div className="menu-hd">{sec.title}</div>
          {sec.items.map(it => (
            <React.Fragment key={it.key}>
              {it.sep ? <div className="msep" /> : null}
              <button type="button" role="menuitem" className="export-item" disabled={it.disabled} title={it.disabled ? it.reason : undefined} data-testid={'ws-view-' + it.key}
                onClick={() => { close(); if (it.onClick) it.onClick(); }}>
                <span className="ck">{it.on ? <Icon n="check" s={12} /> : null}</span>
                <span className="lb">{it.label}</span>
                {it.hint ? <span className="ht">{it.hint}</span> : null}
              </button>
            </React.Fragment>
          ))}
        </React.Fragment>
      ))}
    </div>,
    document.body,
  );
}

// Header Layout menu (U02): "Layout: <name>" chip -> saved layouts, role presets, Save current (Ctrl+Alt+S), Save as new, Reset, Restore the last auto-save.
function LayoutMenu({ app, anchor }) {
  const [pos, setPos] = useState(null), [name, setName] = useState('');
  useLayoutEffect(() => { const r = anchor.current && anchor.current.getBoundingClientRect(); if (r) setPos({ left: Math.min(r.left, window.innerWidth - 330), top: r.bottom + 6 }); }, []);
  if (!pos) return null;
  const close = () => app.setState({ menu: null });
  const layouts = app.wsLayouts(), cur = app.wsLayoutName(), auto = app.wsAutoInfo(), prev = app.wsLastAuto(), role = app.wsRole(), mine = presetForRole(role);
  const when = (at) => (at ? new Date(at).toLocaleString([], { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : '');
  const act = (fn) => () => { close(); fn(); };
  const saveNew = () => { const n = name.trim(); if (!n) return; if (app.wsSaveLayout(n)) { app.wsToast(tr('ws.lay.saved', { name: n })); setName(''); close(); } };
  return createPortal(
    <div className="export-menu ws-layoutmenu" role="menu" data-testid="ws-layout-menu" style={{ position: 'fixed', left: pos.left, top: pos.top, right: 'auto', zIndex: 95, width: 320 }}>
      <div className="menu-hd">{tr('ws.lay.hd_saved', { role: tr('ws.lay.p_' + mine) })}</div>
      <div className="export-item cur" aria-disabled="true"><span className="lb">{cur || tr('ws.lay.auto')}</span><span className="ht">{auto ? tr('ws.lay.auto').toLowerCase() + ' ' + when(auto.at) : ''}</span></div>
      {layouts.map(l => (
        <button type="button" role="menuitem" key={l.name} className="export-item" data-testid={'ws-layout-' + l.name} onClick={act(() => app.wsRestoreLayout(l.name))}>
          <span className="ck">{l.name === cur ? <Icon n="check" s={12} /> : null}</span><span className="lb">{l.name}</span><span className="ht">{when(Date.parse(l.at))}</span>
        </button>
      ))}
      {!layouts.length ? <div className="note">{tr('ws.lay.none_saved')}</div> : null}
      <div className="msep" />
      <button type="button" role="menuitem" className="export-item" data-testid="ws-layout-save" onClick={act(() => { if (cur) app.wsSaveCurrentLayout(); else app.wsSaveLayoutPrompt(); })}><span className="lb">{tr('ws.lay.save_current')}</span><span className="ht">Ctrl+Alt+S</span></button>
      <div className="row" style={{ display: 'flex', gap: 6, padding: '2px 10px 6px' }}>
        <input type="text" value={name} placeholder={tr('ws.lay.name_ph')} data-testid="ws-layout-name" onChange={e => setName(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') saveNew(); e.stopPropagation(); }} style={{ flex: 1, minWidth: 0 }} />
        <button type="button" className="btn sm" disabled={!name.trim()} data-testid="ws-layout-savenew" onClick={saveNew}>{tr('ws.lay.save_new')}</button>
      </div>
      <button type="button" role="menuitem" className="export-item" data-testid="ws-layout-reset" onClick={act(() => app.wsResetLayout())}><span className="lb">{tr('ws.lay.reset')}</span></button>
      <div className="msep" />
      <div className="export-item cur" aria-disabled="true" data-testid="ws-layout-last"><span className="lb">{tr('ws.lay.last')}</span><span className="ht">{prev ? when(prev.at) + ' · ' + tr('ws.lay.panels', { n: prev.count }) : ''}</span></div>
      {prev ? <button type="button" role="menuitem" className="export-item" data-testid="ws-layout-restore" onClick={act(() => app.wsRestorePrevious())}><span className="lb">{tr('ws.lay.restore')}</span></button> : <div className="note">{tr('ws.lay.none_prev')}</div>}
      <div className="menu-hd">{tr('ws.lay.hd_presets')}</div>
      {ROLE_PRESETS.map(p => (
        <button type="button" role="menuitem" key={p.id} className="export-item" data-testid={'ws-preset-' + p.id} onClick={act(() => app.wsApplyPreset(p.id))}>
          <span className="lb">{tr('ws.lay.p_' + p.id)}</span><span className="ht">{p.id === mine ? tr('ws.lay.current') : p.readOnly ? tr('ws.lay.readonly') : ''}</span>
        </button>
      ))}
      <div className="note">{tr('ws.lay.note')}</div>
    </div>,
    document.body,
  );
}

// The "Layout: <name>" chip (U02), shown in the menu bar row.
export function LayoutChip({ app }) {
  const lanchor = useRef(null), lopen = app.state.menu === 'ws-layout';
  return (
    <>
      <button type="button" ref={lanchor} className={'ws-hbtn' + (lopen ? ' open' : '')} data-testid="ws-layout-chip" title={tr('ws.lay.chip_title')} aria-haspopup="menu" aria-expanded={lopen ? 'true' : 'false'}
        onClick={() => app.setState(s => ({ menu: s.menu === 'ws-layout' ? null : 'ws-layout', exportOpen: false, twOpen: false }))}>
        {tr('ws.lay.chip', { name: app.wsLayoutName() || tr('ws.lay.auto') })}<Icon n="down" s={10} />
      </button>
      {lopen ? <LayoutMenu app={app} anchor={lanchor} /> : null}
    </>
  );
}

// Next to the Projects tab: Project Window (F2) and View.
export function HeaderButtons({ app, v }) {
  const anchor = useRef(null);
  if (!app || !app.wsOpen) return null;
  const open = app.state.menu === 'ws-view';
  const pwOpen = app.wsIsOpen('U01');
  return (
    <>
      <span className="ws-hsep" />
      <button type="button" className={'ws-hbtn' + (pwOpen ? ' open' : '')} data-testid="ws-pw-open" title={tr('ws.view.pw_title')} onClick={() => app.wsOpen('U01')}>
        <Icon n="grid" s={13} />{tr('ws.view.project_window')}
      </button>
      <button type="button" ref={anchor} className={'ws-hbtn' + (open ? ' open' : '')} data-testid="ws-view-toggle" aria-haspopup="menu" aria-expanded={open ? 'true' : 'false'}
        onClick={() => app.setState(s => ({ menu: s.menu === 'ws-view' ? null : 'ws-view', exportOpen: false, twOpen: false }))}>
        {tr('ws.view.menu')}<Icon n="down" s={10} />
      </button>
      {open ? <ViewMenu app={app} v={v} anchor={anchor} /> : null}
      <span className="ws-hsep" />
    </>
  );
}

// The status bar (SP-17-08): project [version] name, data date, selection, unsaved flag, engine state, calculation stamp, app version.
export function StatusBar({ app, v }) {
  const [filter] = useBus('filter', null), dirtyAt = useRef(0); // hooks first: the early return below must not change their number
  const ver = tr('app.version', { version: APP_VERSION, commit: APP_COMMIT });
  const ws = app.state.ws;
  if ((ws && ws.panels && ws.panels.status === false) || !app.state.ready) {
    return <div data-testid="app-version" style={{ flex: 'none', padding: '2px 12px', fontFamily: "'IBM Plex Mono',monospace", fontSize: 9.5, color: '#8A8264', textAlign: 'right', borderTop: '1px solid #EAE0CC' }}>{ver}</div>;
  }
  const i = app.wsShellInfo(), stamp = v.calcStamp || i.stamp, nWin = ws ? Object.keys(ws.wins).length : 0;
  if (!i.dirty) dirtyAt.current = 0; else if (!dirtyAt.current) dirtyAt.current = Date.now();
  const hms = (ms) => new Date(ms).toLocaleTimeString([], { hour12: false });
  const filterText = filter ? (filter.label || (filter.chips && filter.chips[0] && filter.chips[0].label) || tr('ws.sb.filter')) : '';
  return (
    <div className="ws-status" data-testid="ws-status" aria-label={tr('ws.sb.aria')}>
      <span className="it" data-testid="ws-sb-project" title={i.name}><b>{i.code ? i.code + (i.version ? ' [' + i.version + ']' : '') : i.name}</b>{i.code ? <span>{i.name}</span> : null}</span>
      <span className="it" data-testid="ws-sb-date">{i.dataDate ? tr('ws.sb.data_date', { d: i.dataDate }) : tr('ws.sb.start', { d: i.start })}</span>
      <span className="it" data-testid="ws-sb-sel">{tr('ws.sb.selected', { n: i.selected })}</span>
      {filter ? <span className="it" data-testid="ws-sb-filter" title={filterText}>{filterText}</span> : null}
      {filter && filter.links ? <span className="it" data-testid="ws-sb-linkfilter">{tr('ws.sb.link_filter', { n: filter.links.length })}</span> : null}
      <button type="button" className="it lnk" data-testid="ws-sb-dirty" data-dirty={i.dirty ? '1' : '0'} title={tr('ws.sb.rerun')} style={{ border: 0, background: 'none', font: 'inherit', color: 'inherit', cursor: 'pointer' }} onClick={() => runAct(app, { do: 'calc', cmd: 'cpm' })}><i className={'dot' + (i.dirty ? ' dirty' : '')} />{i.dirty ? tr('ws.sb.dirty') + (dirtyAt.current ? ' ' + hms(dirtyAt.current) : '') : tr('ws.sb.clean')}</button>
      <span className="it" data-testid="ws-sb-engine">{v.statusText}</span>
      <CalcIndicator app={app} />
      {nWin ? <button type="button" className="it lnk" data-testid="ws-sb-windows" style={{ border: 0, background: 'none', font: 'inherit', color: 'inherit', cursor: 'pointer' }} onClick={() => app.wsOpen('U02')}>{tr('ws.sb.windows', { n: nWin })}</button> : null}
      <button type="button" className="it lnk" data-testid="ws-sb-stamp" title={stamp + ' \u00b7 ' + tr('ws.sb.rerun')} style={{ borderRight: 0, minWidth: 0, flex: '0 1 auto', border: 0, background: 'none', font: 'inherit', color: 'inherit', cursor: 'pointer' }} onClick={() => runAct(app, { do: 'calc', cmd: 'cpm' })}><span className="stamp">{stamp}</span></button>
      <StatusQuick app={app} />
      <span className="sp" />
      <ActivityBell app={app} v={v} />
      <span className="ver" data-testid="app-version">{ver}</span>
    </div>
  );
}

// Left rail stub: pinned screens (click opens, x unpins) and, while an entry is dragged, the drop slot. Hidden when nothing is pinned.
export function LeftRailHost({ app }) {
  const pins = usePins();
  const [over, setOver] = useState(false);
  const list = pins.list(), dragging = pins.dragging();
  if (!list.length && !dragging) return null;
  const accept = (e) => { if (pins.dragging() || [...(e.dataTransfer.types || [])].includes('application/x-ws-feature')) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; setOver(true); } };
  const drop = (e) => {
    e.preventDefault(); setOver(false);
    const id = e.dataTransfer.getData('application/x-ws-feature') || pins.dragging();
    pins.setDragging(null);
    if (id) pins.pin(id);
  };
  return (
    <nav className="ws-rail" data-testid="ws-rail" aria-label={tr('ws.rail.aria')} onDragOver={accept} onDragLeave={() => setOver(false)} onDrop={drop}>
      <button type="button" className="pin pwbtn" title={tr('ws.view.project_window') + ' (F2)'} aria-label={tr('ws.view.project_window')} onClick={() => app.wsOpen('U01')}><Icon n="grid" s={14} /></button>
      <span className="sep" />
      {list.map(id => (
        <button type="button" key={id} className="pin" data-testid={'ws-rail-pin-' + id} title={app.wsFeatureName(id)} onClick={() => app.wsOpen(id)}>
          {id}
          <span className="unpin" role="button" aria-label={tr('ws.rail.unpin', { name: app.wsFeatureName(id) })} onClick={e => { e.stopPropagation(); pins.unpin(id); }}>×</span>
        </button>
      ))}
      {dragging || over ? <div className={'slot' + (over ? ' over' : '')} data-testid="ws-rail-slot" title={tr('ws.rail.drop')}>+</div> : null}
    </nav>
  );
}
