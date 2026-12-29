// Open Settings on a page from anywhere; resolves legacy page aliases cleanly.
import { PAGE_KEY, SETTINGS_OPEN, resolvePage, settingsDetail } from './model.ts';
import { bestEffort } from '../../util/safe.js';

let pending = null;
export const takePending = () => pending;
export const consumePending = (detail) => { if (pending === detail) pending = null; };
const remember = (p) => { try { sessionStorage.setItem(PAGE_KEY, p); } catch (e) { bestEffort('blocked storage: Settings opens on General')(e); } };

export function openSettings(app, page = 'general', detail = {}) {
  const p = resolvePage(page) || 'general';
  remember(p);
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(SETTINGS_OPEN, { detail: { ...settingsDetail(page, detail), page: p } }));
  app.setState({ tab: 'settings', menu: null });
}

export function bridgeSettingsOpen(app) {
  if (typeof window === 'undefined') return undefined;
  const on = (e) => {
    const d = (e && e.detail) || {};
    const p = resolvePage(d.page);
    if (!p || app.state.tab === 'settings' || app.state.tab === 'models') return;
    pending = { ...settingsDetail(d.page, d), page: p }; remember(p);
    app.setState({ tab: 'settings', menu: null });
  };
  window.addEventListener(SETTINGS_OPEN, on);
  return () => window.removeEventListener(SETTINGS_OPEN, on);
}
