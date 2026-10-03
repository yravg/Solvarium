// Hover flyout of a rail category (U03): the screens of the category with their descriptions. Lazy chunk: it carries the screen catalog,
// which only the flyout and the Project Window need.
import React, { useMemo } from 'react';
import { tr } from '../../i18n/index.js';
import { CATEGORIES } from '../registry.js';
import { CATALOG } from '../catalog.js';
import { buildEntries } from '../logic/projectWindow.js';
import * as R from '../logic/rail.js';
import * as D from '../logic/dock.js';

export default function Flyout({ app, id, anchor, hotkey, onClose, onEnter }) {
  const role = app.wsRole(), entries = useMemo(() => R.flyoutEntries(buildEntries(CATALOG, app.wsFeatures(), role), id), [id, role, app.wsFeatures().length]);
  const cat = CATEGORIES.find(c => c.id === id);
  const open = (e, en) => {
    if (!en.openable) return;
    onClose();
    const r = app.wsOpen(en.id);
    if (r && r.key && (e.ctrlKey || e.metaKey)) app.wsSet(ws => { const g = D.groupOf(ws, r.key); return g ? D.dockGroup(ws, g.gid, 'right') : ws; });
  };
  return (
    <div className="ws-fly" role="menu" data-testid={'ws-fly-' + id} style={{ top: anchor.top, left: anchor.left }} onMouseEnter={onEnter} onMouseLeave={onClose}>
      <div className="hd"><b>{cat ? cat.name : id}</b>{hotkey ? <span className="kb">{hotkey}</span> : null}<span className="sub">{cat ? cat.hint : ''}</span></div>
      <div className="list">
        {entries.map(en => (
          <button type="button" role="menuitem" key={en.id} className={'it' + (en.openable ? '' : ' off')} disabled={!en.openable} data-testid={'ws-fly-entry-' + en.id}
            title={en.openable ? '' : en.reason === 'planned' ? tr('ws.rail.planned') : en.reason} onClick={(e) => open(e, en)}>
            <span className="nm">{en.name}</span><span className="ds">{en.long !== en.name ? en.long : ''}</span>
            {en.hotkey ? <span className="kb">{en.hotkey}</span> : <span className="kb dim">{en.id}</span>}
          </button>
        ))}
      </div>
      <div className="ft">{tr('ws.rail.fly_hint')}</div>
    </div>
  );
}
