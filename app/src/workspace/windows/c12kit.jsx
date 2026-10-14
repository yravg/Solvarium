// Shared bits of the c12 windows (F40 F48 F50 F56): the c09 / c04 kit, a tooltip + context-menu attribute helper and a per-user stored value.
import React from 'react';
import { tr } from '../../i18n/index.js';
export * from './c09kit.jsx';

/**
 * Hover tip and right-click menu hooks for one control: `title` (what it is + its shortcut, text from ws.c12.tip_<id with . as _>), `data-tip` (the id the shared Tip kit
 * reads) and `data-ctx` (the context-menu group). Spread it on the element: <button {...tp(api, 'frag.make')} />.
 */
export const tp = (api, id, hot) => {
  const s = api.t('ws.c12.tip_' + id.replace(/\./g, '_'));
  return { title: hot ? s + ' (' + hot + ')' : s, 'data-tip': id, 'data-ctx': 'c12.' + id.split('.')[0] };
};

/** The c04 tab row with a hover tip and a context-menu group on each tab: tabs [{ v, label, tip (the attributes tp() returns) }]. */
export function Tabs({ tabs, value, onChange }) {
  return (
    <div className="c4-tabs" role="tablist" aria-label={tr('ws.a11y.sections')}>
      {tabs.map(x => <button key={x.v} type="button" role="tab" className="c4-tab" aria-selected={x.v === value} onClick={() => onChange(x.v)} data-testid={'tab-' + x.v} {...(x.tip || {})}>{x.label}</button>)}
    </div>
  );
}

/** A stored value in api.prefs(fid): [value, set]; the setter takes a value or a function of the current one (functional form). */
export function usePref(api, fid, key, def) {
  const P = React.useMemo(() => api.prefs(fid), [api, fid]);
  const [v, setV] = React.useState(() => P.get(key, def));
  const set = React.useCallback((x) => setV(cur => { const n = typeof x === 'function' ? x(cur) : x; P.set(key, n); return n; }), [P, key]);
  return [v, set];
}
