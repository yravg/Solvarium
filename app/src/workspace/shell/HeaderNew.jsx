import React from 'react'; // Header "+ New": project, chat and import, and only when that action already exists on the app.
import { tr, addStrings } from '../../i18n/index.js';
import hx from '../../i18n/ws/headerx.json' with { type: 'json' };
import { G, hueOf } from './glyphs.jsx';
import { headerActions } from '../logic/headerChip.js';
import { runAct } from './barActions.js';

addStrings(hx);

export default function HeaderNew({ app, v }) {
  const items = headerActions(app, v);
  if (!items.length || !app || !app.setState) return null;
  const open = !!(app.state && app.state.menu === 'hdr-new');
  const toggle = () => app.setState(s => ({ menu: s.menu === 'hdr-new' ? null : 'hdr-new', exportOpen: false, twOpen: false }));
  const run = (id) => {
    app.setState({ menu: null, exportOpen: false, twOpen: false });
    if (id === 'project') runAct(app, { do: 'new-project' });
    else if (id === 'chat') {
      if (v && typeof v.onAgSessionNew === 'function') v.onAgSessionNew();
      else if (typeof app.agentSessionNew === 'function') app.agentSessionNew();
    } else if (id === 'file') {
      if (v && typeof v.onImportClick === 'function') v.onImportClick();
      else if (app.smFileRef && app.smFileRef.current) app.smFileRef.current.click();
    }
  };
  return (
    <div style={{ position: 'relative' }}>
      <button type="button" className={'ws-hbtn' + (open ? ' open' : '')} data-testid="hdr-new" aria-haspopup="menu" aria-expanded={open ? 'true' : 'false'} title={tr('ws.hdrx.new_title')} aria-label={tr('ws.hdrx.new_title')} onClick={toggle}>
        <G n="plus" s={14} style={{ color: hueOf('new'), marginRight: 4 }} />{tr('ws.hdrx.new')}
      </button>
      {open ? (
        <div className="export-menu" role="menu" aria-label={tr('ws.hdrx.new_title')} data-testid="hdr-new-menu" style={{ minWidth: 180 }}>
          {items.map(it => (
            <button type="button" role="menuitem" key={it.id} className="export-item" data-testid={'hdr-new-' + it.id} onClick={() => run(it.id)}>{tr(it.labelKey)}</button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
