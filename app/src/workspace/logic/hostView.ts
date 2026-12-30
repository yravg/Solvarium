// XLG-231 the add-in host (F144) opens a window with props = { cmd, inHost }: cmd picks the view it opens on.
import React from 'react';

export interface HostViewProps {
  cmd?: string;
  inHost?: boolean;
  [key: string]: unknown;
}

/** the view a window opens on: props.cmd when it is one of `views`, else `dflt` (the saved or the window's own default) */
export const hostView = <T extends string>(props: HostViewProps | null | undefined, views: readonly T[], dflt: T): T => (props && props.cmd && views.includes(props.cmd as T) ? (props.cmd as T) : dflt);

/** [view, setView] for a window with tabs: starts on hostView(...) and follows a later props.cmd (the host may reuse the open window); dflt may be a function */
export function useHostView<T extends string>(props: HostViewProps | null | undefined, views: readonly T[], dflt: T | (() => T)): [T, (next: T | ((prev: T) => T)) => void] {
  const cmd = props && props.cmd;
  const [v, setV] = React.useState<T>(() => hostView(props, views, typeof dflt === 'function' ? dflt() : dflt));
  React.useEffect(() => { if (cmd && views.includes(cmd as T)) setV(cmd as T); }, [cmd]); // eslint-disable-line react-hooks/exhaustive-deps
  return [v, setV];
}

/** the value `map` holds for props.cmd ({ cmd: value }, own keys only), or null */
export const hostPick = <T>(props: HostViewProps | null | undefined, map: Record<string, T>): T | null => (props && props.cmd != null && Object.hasOwn(map, props.cmd) ? map[props.cmd] : null);

/** scroll the section props.cmd names (sections: { cmd: data-testid prefix }) into view once it is rendered (a ref on the window root scopes the lookup) */
export function useHostScroll(props: HostViewProps | null | undefined, sections: Record<string, string>): { current: HTMLDivElement | null } {
  const ref = React.useRef<HTMLDivElement | null>(null), done = React.useRef<string | null>(null), id = hostPick(props, sections);
  React.useEffect(() => {
    if (!id || done.current === id || !ref.current) return;
    const el = ref.current.querySelector('[data-testid^="' + id + '"]');
    if (el) { done.current = id; if (el.scrollIntoView) el.scrollIntoView({ block: 'start' }); }
  });
  return ref;
}
