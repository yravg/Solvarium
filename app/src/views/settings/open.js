// Open Settings on a page from anywhere (avatar menu, update pop-up, Home's "All skills…" through openSkillLab, the Quality pages' links).
// One window event, SETTINGS_OPEN ('solv:settings-open', detail { page, ...detail }): an open Settings page follows it itself; when
// Settings is closed, bridgeSettingsOpen (mounted with the always-present update pop-up) switches the tab and hands the detail over.
import { PAGE_KEY, PAGES, SETTINGS_OPEN } from './model.js';
import { bestEffort } from '../../util/safe.js';

let pending = null;
/** The page and detail of the event that opened Settings (once), or null. */
export const takePending = () => { const p = pending; pending = null; return p; };
const remember = (p) => { try { sessionStorage.setItem(PAGE_KEY, p); } catch (e) { bestEffort('blocked storage: Settings opens on General')(e); } };

export function openSettings(app, page = 'general', detail = {}) {
  const p = PAGES.includes(page) ? page : 'general';
  remember(p);
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(SETTINGS_OPEN, { detail: { ...detail, page: p } }));
  app.setState({ tab: 'settings', menu: null });
}

/** Listen app-wide; returns the cleanup. An open Settings page (tab settings or models) handles the event itself. */
export function bridgeSettingsOpen(app) {
  if (typeof window === 'undefined') return undefined;
  const on = (e) => {
    const d = (e && e.detail) || {};
    if (!PAGES.includes(d.page) || app.state.tab === 'settings' || app.state.tab === 'models') return;
    pending = d; remember(d.page);
    app.setState({ tab: 'settings', menu: null });
  };
  window.addEventListener(SETTINGS_OPEN, on);
  return () => window.removeEventListener(SETTINGS_OPEN, on);
}
