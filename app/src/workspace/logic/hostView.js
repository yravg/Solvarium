// XLG-231 the add-in host (F144) opens a window with props = { cmd, inHost }: cmd picks the view it opens on.
import React from 'react';

/** the view a window opens on: props.cmd when it is one of `views`, else `dflt` (the saved or the window's own default) */
export const hostView = (props, views, dflt) => (props && views.includes(props.cmd) ? props.cmd : dflt);

/** [view, setView] for a window with tabs: starts on hostView(...) and follows a later props.cmd (the host may reuse the open window); dflt may be a function */
export function useHostView(props, views, dflt) {
  const cmd = props && props.cmd;
  const [v, setV] = React.useState(() => hostView(props, views, typeof dflt === 'function' ? dflt() : dflt));
  React.useEffect(() => { if (views.includes(cmd)) setV(cmd); }, [cmd]); // eslint-disable-line react-hooks/exhaustive-deps
  return [v, setV];
}

/** the value `map` holds for props.cmd ({ cmd: value }, own keys only), or null */
export const hostPick = (props, map) => (props && Object.hasOwn(map, props.cmd) ? map[props.cmd] : null);

/** scroll the section props.cmd names (sections: { cmd: data-testid prefix }) into view once it is rendered (a ref on the window root scopes the lookup) */
export function useHostScroll(props, sections) {
  const ref = React.useRef(null), done = React.useRef(null), id = hostPick(props, sections);
  React.useEffect(() => {
    if (!id || done.current === id || !ref.current) return;
    const el = ref.current.querySelector('[data-testid^="' + id + '"]');
    if (el) { done.current = id; if (el.scrollIntoView) el.scrollIntoView({ block: 'start' }); }
  });
  return ref;
}
