// The Toolbars checklist (which toolbars of the ribbon show, Style Ribbon | Icons, reset). One component for the Layout popover and for the
// right-click menu of the ribbon (as Primavera P6); the ribbon row itself carries no Toolbars button. `bars` = ribbon.js toolbarBars.
import React from 'react';
import { tr } from '../../i18n/index.js';
import { setRibbon } from '../logic/ribbonPref.js';

const flip = (list, k) => (list.includes(k) ? list.filter(x => x !== k) : [...list, k]);

export default function ToolbarList({ bars, rp, withStyle, onDone }) {
  const slug = (id) => id.replace(/[^a-z0-9]+/gi, '-');
  return (
    <div className="rb-tb-pop" data-testid="rb-toolbars">
      {withStyle ? (
        <>
          <div className="menu-hd">{tr('ws.rb.style')}</div>
          {[['ribbon', false], ['icons', true]].map(([k, ic]) => (
            <button type="button" role="menuitemradio" aria-checked={rp.icons === ic ? 'true' : 'false'} key={k} className="export-item rb-tb-row" data-testid={'rb-tbstyle-' + k} title={tr('ws.rb.mode_' + k + '_tip')} onClick={() => { setRibbon(ic ? { icons: true, collapsed: false } : { icons: false }); if (onDone) onDone(); }}>
              <span className="ck">{rp.icons === ic ? '✓' : ''}</span><span>{tr('ws.rb.style_' + k)}</span>
            </button>
          ))}
        </>
      ) : null}
      <div className="menu-hd">{tr('ws.rb.tb_list')}</div>
      {bars.map(b => (
        <button type="button" role="menuitemcheckbox" aria-checked={rp.hidden.includes(b.id) ? 'false' : 'true'} key={b.id} className="export-item rb-tb-row" data-testid={'rb-tb-item-' + slug(b.id)} onClick={() => setRibbon({ hidden: flip(rp.hidden, b.id) })}>
          <span className="ck">{rp.hidden.includes(b.id) ? '' : '✓'}</span><span>{b.c.label}</span><span className="rt">{tr('ws.hdr.g_' + b.gid)} · {b.c.items.length}</span>
        </button>
      ))}
      <div className="msep" />
      <button type="button" role="menuitem" className="export-item rb-tb-row" data-testid="rb-tb-reset-all" onClick={() => { setRibbon({ order: [], hidden: [], off: [], edges: {} }); if (onDone) onDone(); }}><span className="ck" /><span>{tr('ws.rb.tb_reset_all')}</span></button>
    </div>
  );
}
