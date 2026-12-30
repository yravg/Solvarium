// Flyout of a rail category (U03), opened by a click.
import React, { useMemo } from 'react';
import { tr } from '../../i18n/index.ts';
import { CATEGORIES } from '../registry.js';
import { CATALOG } from '../catalog.ts';
import { buildEntries } from '../logic/projectWindow.ts';
import * as R from '../logic/rail.ts';
import * as D from '../logic/dock.js';
import { FavStar } from './Favs.jsx';

export interface FlyoutEntry {
  id: string;
  name: string;
  long: string;
  openable: boolean;
  reason?: string;
  hotkey?: string;
}

export interface FlyoutProps {
  app: any;
  id: string;
  anchor: { top: number; left: number };
  onClose: () => void;
}

export default function Flyout({ app, id, anchor, onClose }: FlyoutProps) {
  const role = app.wsRole();
  const entries = useMemo(() => R.flyoutEntries(buildEntries(CATALOG, app.wsFeatures(), role), id) as FlyoutEntry[], [id, role, app.wsFeatures().length]);
  const cat = (CATEGORIES as Array<{ id: string; name: string }>).find((c) => c.id === id);
  const open = (e: any, en: FlyoutEntry): void => {
    if (!en.openable) return;
    onClose();
    const r = app.wsOpen(en.id);
    if (r && r.key && (e.ctrlKey || e.metaKey)) app.wsSet((ws: unknown) => { const g = D.groupOf(ws, r.key); return g ? D.dockGroup(ws, g.gid, 'right') : ws; });
  };
  return (
    <div className="ws-fly" role="menu" data-testid={'ws-fly-' + id} style={{ top: anchor.top, left: anchor.left }}>
      <div className="hd" title={tr('ws.rail.fly_hint')}>{cat ? cat.name : id}</div>
      {entries.map((en) => (
        <div className="favw" key={en.id}>
          <button type="button" role="menuitem" className={'it' + (en.openable ? '' : ' off')} disabled={!en.openable} data-testid={'ws-fly-entry-' + en.id}
            title={en.openable ? (en.long !== en.name ? en.long : '') : en.reason === 'planned' ? tr('ws.rail.planned') : en.reason} onClick={(e) => open(e, en)}>
            <span className="ck" />{en.id + ' ' + en.name}{en.hotkey ? <span className="kb">{en.hotkey}</span> : null}
          </button>
          {en.openable ? <FavStar app={app} item={en.id} name={en.name} testid={'ws-fav-star-' + en.id} /> : null}
        </div>
      ))}
      <hr />
      <button type="button" role="menuitem" className="it" data-testid="ws-fly-pw" onClick={() => { onClose(); app.wsOpen('U01'); }}><span className="ck" />{tr('ws.v3nav.open_pw_here')}</button>
    </div>
  );
}
