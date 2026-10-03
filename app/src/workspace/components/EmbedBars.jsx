// The c01 bars mounted on the real screens (lazy chunk behind WsEmbed): the selector bar (F20) and the Filters / Sort menus (F24).
import React from 'react';
import SelectorBar from './SelectorBar.jsx';
import FilterSortMenu from './FilterSortMenu.jsx';
import { useC01Css } from './c01css.js';

export default function EmbedBars({ app, kind, mode, tableView }) {
  useC01Css();
  const api = app.wsApi();
  if (kind === 'filters') return <FilterSortMenu api={api} mode={mode} />;
  return <div className="c01" style={{ height: 'auto', background: 'transparent', flex: 'none' }}><SelectorBar api={api} compact tableView={tableView} /></div>;
}
