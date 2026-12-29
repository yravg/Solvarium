// Mode switch (NAV-003, ADR 0009): the app type you work in is chrome, not a place. One top-bar button in every mode (Solvarium, P6, Spider,
// PlanLab) and both header layouts; its popover is the old Mode tab body with the same test ids. Drawn only from modeOptions(), so a fifth mode
// needs no change here. Open while app.state.menu is MODE_MENU (the P6 / Spider "Solvarium > Mode..." routes open it the same way).
import React from 'react';
import { useModeVisibility } from './useModeVisibility.ts';
import { tr } from '../../i18n/index.js';
import { G } from './glyphs.jsx';
import { getPanels } from '../logic/panels.js';
import { DEFAULT_MODE, MODE_MENU, setMode, modeOptions } from '../logic/modes.js';
import { runAct } from './barActions.ts';

function ModeBar({ app, tabs }) {
  const opts = modeOptions(), cur = opts.find(o => o.on) || opts[0];
  const pick = (id, close) => {
    const prev = cur ? cur.id : DEFAULT_MODE;
    if (close && app && app.setState) app.setState({ menu: null });
    if (id === prev) return;
    setMode(id);
    if (app && app.viewUrlWrite) app.viewUrlWrite();
    const next = opts.find(o => o.id === id);
    if (app && app.toastAction && next) app.toastAction(tr('ws.mode.switched', { name: tr(next.label) }), () => { setMode(prev); if (app.viewUrlWrite) app.viewUrlWrite(); }, 6000);
  };
  const key = (e, i) => {
    const step = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const list = [...e.currentTarget.parentNode.querySelectorAll('[role="radio"]')], next = list[(i + step + list.length) % list.length];
    pick(next.dataset.mode); next.focus();
  };
  return (
    <div className="mode-bar" data-testid="mode-bar">
      <div className="mode-opts" role="radiogroup" aria-label={tr('ws.mode.aria')}>
        {opts.map((o, i) => (
          <button type="button" key={o.id} role="radio" autoFocus={!!o.on} data-mode={o.id} data-testid={'mode-' + o.id} aria-checked={o.on ? 'true' : 'false'} className={'mode-opt' + (o.on ? ' on' : '')} onClick={() => pick(o.id, true)} onKeyDown={e => key(e, i)}>
            <G n={o.icon} s={26} />
            <b>{tr(o.label)}</b>
            <small>{tr(o.desc)}</small>
            {o.on ? <i className="mode-ck"><G n="p6:checker" s={12} /></i> : null}
          </button>
        ))}
      </div>
      {cur && cur.note ? <div className="mode-note" data-testid="mode-note">{tr(cur.note)}</div> : null}
      {cur && cur.actions.length ? (
        <div className="mode-acts">
          {cur.actions.map(a => <button type="button" key={a.key} className="mode-act" data-testid={'mode-act-' + a.key} onClick={() => runAct(app, a.act, { tabs })}><G n={a.icon} s={16} />{tr(a.label)}</button>)}
        </div>
      ) : null}
    </div>
  );
}

export default function ModeSwitch({ app, tabs }) {
  const P = getPanels();
  React.useSyncExternalStore(P.subscribe, P.version, P.version);
  const btn = React.useRef(null);
  const open = useModeVisibility(app);
  const opts = modeOptions(), cur = opts.find(o => o.on) || opts[0];
  if (!app || !app.setState || !cur) return null;
  const toggle = () => {
    if (!btn.current?.getClientRects().length || (!open && btn.current.ownerDocument.querySelector('[aria-modal="true"]'))) return;
    app.setState(s => ({ menu: s.menu === MODE_MENU ? null : MODE_MENU, exportOpen: false, twOpen: false }));
  };
  const esc = (e) => { if (e.key === 'Escape') { e.stopPropagation(); app.setState({ menu: null }); if (btn.current) btn.current.focus(); } };
  const other = cur.id !== DEFAULT_MODE; // the old Mode chip: a mode other than the default is marked in the button itself
  return (
    <div className="hdr-mode-box" style={{ position: 'relative' }}>
      <button type="button" ref={btn} className={'btn hdr-mode' + (open ? ' on' : '')} data-testid="hdr-mode" aria-haspopup="dialog" aria-expanded={open ? 'true' : 'false'}
        title={tr('ws.hdr.h_mode')} aria-label={tr('ws.hdr.g_mode') + ': ' + tr(cur.label)} onClick={toggle}>
        <G n={cur.icon} s={14} />
        <span className={'hdr-lbl' + (other ? ' mode-chip' : '')} data-testid={other ? 'hdr-mode-chip' : undefined} title={other ? tr('ws.mode.chip_tip') : undefined}>{tr('ws.hdr.g_mode') + ': ' + tr(cur.label)}</span>
        <G n="chevd" s={12} />
      </button>
      {open ? <div className="export-menu left mode-pop" role="dialog" aria-modal="true" aria-label={tr('ws.mode.aria')} data-testid="mode-pop" onKeyDown={esc}><ModeBar app={app} tabs={tabs} /></div> : null}
    </div>
  );
}
