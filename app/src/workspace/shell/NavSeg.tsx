// E-07: the Navigation switch (Grouped ribbon | Spider tree) in the tab row.
import React from 'react';
import { tr } from '../../i18n/index.ts';
import * as NM from '../logic/navMode.js';
import { G as RawG } from './glyphs.jsx';

const G = RawG as unknown as (props: { n: string; s?: number; cls?: string; style?: any }) => React.ReactElement | null;

export default function NavSeg() {
  const mode = NM.useNavMode();
  return (
    <div className="rb-seg nav-seg" role="group" aria-label={tr('ws.tree.nav')} title={tr('ws.tree.nav_tip')} data-testid="nav-mode">
      {(NM.MODES as string[]).map((k) => (
        <button type="button" key={k} className={mode === k ? 'on' : ''} aria-pressed={mode === k ? 'true' : 'false'} data-testid={'nav-mode-' + k} title={tr('ws.tree.' + k + '_tip')} aria-label={tr('ws.tree.' + k)} onClick={() => NM.setNavMode(k)}>
          <G n={k === 'tree' ? 'tree' : 'panes'} s={13} />
        </button>
      ))}
    </div>
  );
}
