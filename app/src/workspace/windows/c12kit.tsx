// Shared bits of the c12 windows (F40 F48 F50 F56): the c09 / c04 kit, a tooltip + context-menu attribute helper and a per-user stored value.
import React, { useMemo, useState, useCallback } from 'react';
import { tr } from '../../i18n/index.js';
export * from './c09kit.jsx';

export interface C12PrefStore {
  get: <T>(key: string, def: T) => T;
  set: <T>(key: string, val: T) => void;
}

export interface C12Api {
  t: (key: string, params?: Record<string, unknown>) => string;
  prefs: (fid: string) => C12PrefStore;
}

export interface C12TipAttrs {
  title: string;
  'data-tip': string;
  'data-ctx': string;
}

export interface C12TabItem<T extends string = string> {
  v: T;
  label: React.ReactNode;
  tip?: Partial<C12TipAttrs>;
}

export interface C12TabsProps<T extends string = string> {
  tabs: C12TabItem<T>[];
  value: T;
  onChange: (value: T) => void;
}

/**
 * Hover tip and right-click menu hooks for one control: `title` (what it is + its shortcut, text from ws.c12.tip_<id with . as _>), `data-tip` (the id the shared Tip kit
 * reads) and `data-ctx` (the context-menu group). Spread it on the element: <button {...tp(api, 'frag.make')} />.
 */
export const tp = (api: Pick<C12Api, 't'>, id: string, hot?: string): C12TipAttrs => {
  const s = api.t('ws.c12.tip_' + id.replace(/\./g, '_'));
  return { title: hot ? s + ' (' + hot + ')' : s, 'data-tip': id, 'data-ctx': 'c12.' + id.split('.')[0] };
};

/** The c04 tab row with a hover tip and a context-menu group on each tab: tabs [{ v, label, tip (the attributes tp() returns) }]. */
export function Tabs<T extends string = string>({ tabs, value, onChange }: C12TabsProps<T>) {
  return (
    <div className="c4-tabs" role="tablist" aria-label={tr('ws.a11y.sections')}>
      {tabs.map((x) => (
        <button
          key={x.v}
          type="button"
          role="tab"
          className="c4-tab"
          aria-selected={x.v === value}
          onClick={() => onChange(x.v)}
          data-testid={'tab-' + x.v}
          {...(x.tip || {})}
        >
          {x.label}
        </button>
      ))}
    </div>
  );
}

/** A stored value in api.prefs(fid): [value, set]; the setter takes a value or a function of the current one (functional form). */
export function usePref<T>(api: Pick<C12Api, 'prefs'>, fid: string, key: string, def: T): [T, (next: T | ((cur: T) => T)) => void] {
  const P = useMemo(() => api.prefs(fid), [api, fid]);
  const [v, setV] = useState<T>(() => P.get(key, def));
  const set = useCallback(
    (x: T | ((cur: T) => T)) =>
      setV((cur: T) => {
        const n = typeof x === 'function' ? (x as (c: T) => T)(cur) : x;
        P.set(key, n);
        return n;
      }),
    [P, key],
  );
  return [v, set];
}
