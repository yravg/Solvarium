// Open a workspace feature from anywhere (Projects home, a rail, a view) without a reference to the App instance:
// WindowHost listens for this event and calls app.wsOpen(id, props). Inside a window, use api.open(id, props) instead.
export const OPEN_EVENT = 'airl-ws-open';
export function openFeature(id, props) {
  try { window.dispatchEvent(new CustomEvent(OPEN_EVENT, { detail: { id, props: props || null } })); } catch { /* no DOM (node) */ }
}
