// Feature-window strings are a lazy chunk: loaded (once) before the first window renders, so the main bundle stays small.
let p = null;
export const loadWsStrings = () => (p = p || import('../i18n/ws/register.js'));
