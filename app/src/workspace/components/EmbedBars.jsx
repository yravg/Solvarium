// The c01 bars mounted on the real screens (lazy chunk behind WsEmbed): the selector bar (F20) and the Filters / Sort menus (F24).
import React, { useEffect } from 'react';
import { bus } from '../logic/viewBus.js';
import SelectorBar from './SelectorBar.jsx';
import FilterSortMenu from './FilterSortMenu.jsx';
import { useC01Css } from './c01css.js';

export default function EmbedBars({ app, kind, mode, tableView, inline }) {
  useC01Css();
  const api = app.wsApi();
  // the feature strings are in now: screens that were drawn before them (Gantt legend) redraw once with the real text
  useEffect(() => { if (app.forceUpdate) app.forceUpdate(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // Alt+1..9 expands to that level on the Data tab (the Gantt has its own shortcut, F39)
  useEffect(() => {
    if (kind !== 'selector' || !tableView) return undefined;
    const h = (e) => {
      if (!e.altKey || e.ctrlKey || e.metaKey || !/^[1-9]$/.test(e.key)) return;
      e.preventDefault(); const n = +e.key;
      if (app.gtSet) app.gtSet('expandLevel', n);
      const key = 'table.' + tableView, t = bus.get(key) || {}; bus.set(key, { ...t, level: n, collapsed: {} });
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [app, kind, tableView]);
  if (kind === 'filters') return <FilterSortMenu api={api} mode={mode} />;
  return <div className="c01" style={{ height: 'auto', background: 'transparent', flex: 'none', ...(inline ? { display: 'inline-flex' } : null) }}><SelectorBar api={api} compact inline={inline} tableView={tableView} /></div>;
}
