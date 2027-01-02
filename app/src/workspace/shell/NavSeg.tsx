// E-07: the Navigation switch (Grouped ribbon | Spider tree) in the tab row.
import React from 'react';
import { tr } from '../../i18n/index.ts';
import * as NM from '../logic/navMode.ts';
import { G as RawG } from './glyphs.jsx';

const G = RawG as unknown as (props: { n: string; s?: number; cls?: string; style?: any }) => React.ReactElement | null;

export default function NavSeg() {
  const mode = NM.useNavMode();
  // UX-012: the quick-access strip landmark announces the bare "Navigation" word too (measured: dup group
  // [nav-mode, wq-strip] in en+id), so this switch carries the reviewed "(ribbon)" region qualifier in its
  // announced name while the visible labels and the partner landmark stay plain.
  const navName = tr('ws.tree.nav') + ' ' + tr('ws.gt.q_rib');
  return (
    <div className="rb-seg nav-seg" role="group" aria-label={navName} title={tr('ws.tree.nav_tip')} data-testid="nav-mode">
      {(NM.MODES as string[]).map((k) => (
        <button type="button" key={k} className={mode === k ? 'on' : ''} aria-pressed={mode === k ? 'true' : 'false'} data-testid={'nav-mode-' + k} title={tr('ws.tree.' + k + '_tip')} aria-label={tr('ws.tree.' + k)} onClick={() => NM.setNavMode(k)}>
          <G n={k === 'tree' ? 'tree' : 'panes'} s={13} />
        </button>
      ))}
    </div>
  );
}
