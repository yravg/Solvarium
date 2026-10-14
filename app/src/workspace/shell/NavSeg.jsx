// E-07: the Navigation switch (Grouped ribbon | Spider tree) in the tab row. The tree itself (SpiderTree.jsx) is a lazy chunk.
import React from 'react';
import { tr } from '../../i18n/index.js';
import * as NM from '../logic/navMode.js';
import { G } from './glyphs.jsx';

/** Grouped ribbon | Spider tree: the persisted choice, in the tab row */
export default function NavSeg() {
  const mode = NM.useNavMode();
  return (
    <div className="rb-seg nav-seg" role="group" aria-label={tr('ws.tree.nav')} title={tr('ws.tree.nav_tip')} data-testid="nav-mode">
      <span className="nav-seg-l" aria-hidden="true">{tr('ws.tree.nav')}</span>
      {NM.MODES.map(k => <button type="button" key={k} className={mode === k ? 'on' : ''} aria-pressed={mode === k ? 'true' : 'false'} data-testid={'nav-mode-' + k} title={tr('ws.tree.' + k + '_tip')} aria-label={tr('ws.tree.' + k)} onClick={() => NM.setNavMode(k)}><G n={k === 'tree' ? 'tree' : 'panes'} s={13} /><span className="nav-seg-t">{tr('ws.tree.' + k)}</span></button>)}
      <span className="nav-new" data-testid="nav-mode-new" title={tr('ws.tree.new_tip2')}>{tr('ws.tree.nav_new')}</span>
    </div>
  );
}
