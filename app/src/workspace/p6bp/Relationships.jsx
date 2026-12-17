// Relationships tab: predecessors and successors side by side, each with its own column menu (P6BP-071, P6BP-072).
import React from 'react';
import { addStrings } from '../../i18n/index.js';
import pack from '../../i18n/ws/p6bp3.json' with { type: 'json' };
import Links from './Links.jsx';
import PaneSplit from './PaneSplit.jsx';

addStrings(pack);

export default function Relationships({ api }) {
  return (
    <PaneSplit id="relationships" testId="p6bp-rel-split" rootTestId="p6bp-rel" minHeight={180} left={
      <Links api={api} side="pred" gridId="relationships" prefKey="rel-pred" testId="p6bp-rel-pred" />
    } right={
      <Links api={api} side="succ" gridId="relationships" prefKey="rel-succ" testId="p6bp-rel-succ" />
    } />
  );
}
