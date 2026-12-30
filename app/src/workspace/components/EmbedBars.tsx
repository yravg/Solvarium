// The c01 bars mounted on the real screens (lazy chunk behind WsEmbed): the selector bar (F20) and the Filters / Sort menus (F24).
import React, { useEffect } from 'react';
import { bus } from '../logic/viewBus.js';
import SelectorBar from './SelectorBar.tsx';
import FilterSortMenu from './FilterSortMenu.tsx';
import { useC01Css } from './c01css.ts';

export interface EmbedBarsProps {
  app: Record<string, any>;
  kind?: 'filters' | 'selector' | string;
  mode?: string;
  tableView?: string;
  inline?: boolean;
}

export default function EmbedBars({ app, kind, mode, tableView, inline }: EmbedBarsProps) {
  useC01Css();
  const api = app.wsApi();
  useEffect(() => { if (app.forceUpdate) app.forceUpdate(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (kind !== 'selector' || !tableView) return undefined;
    const h = (e: KeyboardEvent) => {
      if (!e.altKey || e.ctrlKey || e.metaKey || !/^[1-9]$/.test(e.key)) return;
      e.preventDefault(); const n = +e.key;
      if (app.gtSet) app.gtSet('expandLevel', n);
      const key = 'table.' + tableView, t = bus.get(key) || {}; bus.set(key, { ...t, level: n, collapsed: {} });
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [app, kind, tableView]);
  if (kind === 'filters') return <FilterSortMenu api={api} mode={mode} />;
  return <div className="c01" style={{ height: 'auto', background: 'transparent', flex: 'none', ...(inline ? { display: 'inline-flex' } : undefined) }}><SelectorBar api={api} compact inline={inline} tableView={tableView} /></div>;
}
