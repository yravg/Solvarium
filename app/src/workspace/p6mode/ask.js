// P6 Mode prompts (PM-022, M7): an action asks through the shared Confirm (p6bp/Confirm.jsx, P6BP-200) that the P6 bar hosts.
// The bar binds the asker while it is mounted; with no bar there is nobody to ask, so the guarded action does not run.
let asker = null;

export const bindAsk = (fn) => { asker = typeof fn === 'function' ? fn : null; };

/** Ask `action` (a p6bp/prompts.js row); `then` runs only on Yes. Returns false when no bar can ask. */
export function ask(action, then) {
  if (!asker) return false;
  asker(action, then);
  return true;
}
