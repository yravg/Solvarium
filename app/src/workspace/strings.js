// Feature-window strings are a lazy chunk: loaded (once) before the first window renders, so the main bundle stays small.
// The late shell strings (i18n/ws/late.js: menus, Gantt panes, dialogs) are another one, loaded right after start (main.jsx) and redrawn on arrival.
import React from 'react';
let p = null, q = null;
export const loadShellStrings = () => (q = q || import('../i18n/ws/registerLate.js'));
export const loadWsStrings = () => (p = p || import('../i18n/ws/register.js')); // the late shell strings come with it
/** Main-bundle screens that show feature-window strings (the Gantt menus, panes and column chooser) call this once: the lazy strings load, the screen redraws. */
export function useWsStrings() {
  const [, bump] = React.useState(0);
  React.useEffect(() => { let on = true; loadWsStrings().then(() => { if (on) bump(n => n + 1); }); return () => { on = false; }; }, []);
}
