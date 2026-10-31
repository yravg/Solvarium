// Flyout of a rail category (U03), opened by a click: the screens of the category, one 28 px line each (shortcut on the right, the description
// in the tooltip), then the Project Window. Lazy chunk: it carries the screen catalog, which only the flyout and the Project Window need.
import React, { useMemo } from 'react';
import { tr } from '../../i18n/index.js';
import { CATEGORIES } from '../registry.js';
import { CATALOG } from '../catalog.js';
import { buildEntries } from '../logic/projectWindow.js';
import * as R from '../logic/rail.js';
import * as D from '../logic/dock.js';
import { FavStar } from './Favs.jsx';

export default function Flyout({ app, id, anchor, onClose }) {
  const role = app.wsRole(), entries = useMemo(() => R.flyoutEntries(buildEntries(CATALOG, app.wsFeatures(), role), id), [id, role, app.wsFeatures().length]);
  const cat = CATEGORIES.find(c => c.id === id);
  const open = (e, en) => {
    if (!en.openable) return;
    onClose();
    const r = app.wsOpen(en.id);
    if (r && r.key && (e.ctrlKey || e.metaKey)) app.wsSet(ws => { const g = D.groupOf(ws, r.key); return g ? D.dockGroup(ws, g.gid, 'right') : ws; });
  };
  return (
    <div className="ws-fly" role="menu" data-testid={'ws-fly-' + id} style={{ top: anchor.top, left: anchor.left }}>
      <div className="hd" title={tr('ws.rail.fly_hint')}>{cat ? cat.name : id}</div>
      {entries.map(en => (
        <div className="favw" key={en.id}><button type="button" role="menuitem" className={'it' + (en.openable ? '' : ' off')} disabled={!en.openable} data-testid={'ws-fly-entry-' + en.id}
          title={en.openable ? (en.long !== en.name ? en.long : '') : en.reason === 'planned' ? tr('ws.rail.planned') : en.reason} onClick={(e) => open(e, en)}>
          <span className="ck" />{en.id + ' ' + en.name}{en.hotkey ? <span className="kb">{en.hotkey}</span> : null}
        </button>{en.openable ? <FavStar app={app} item={en.id} name={en.name} testid={'ws-fav-star-' + en.id} /> : null}</div>
      ))}
      <hr />
      <button type="button" role="menuitem" className="it" data-testid="ws-fly-pw" onClick={() => { onClose(); app.wsOpen('U01'); }}><span className="ck" />{tr('ws.v3nav.open_pw_here')}</button>
    </div>
  );
}
