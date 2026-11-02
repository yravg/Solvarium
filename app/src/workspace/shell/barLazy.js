// Loader of barExtras.js (bundle plan step 3): the menu bar starts it after the first paint and every menu waits for it before it opens,
// so a menu never shows the defaults. barExtras() is null until the chunk is in.
let mod = null, p = null;
export const barExtras = () => mod;
export const loadBarExtras = () => (p = p || import('./barExtras.js').then(m => (mod = m)));
