// Open Settings on a page from anywhere (avatar menu, update pop-up, Home): the page goes to sessionStorage for the next mount and,
// when Settings is already open, to the open page through an event.
import { PAGE_KEY, PAGES } from './model.js';

export const SETTINGS_PAGE_EVENT = 'schedmate:settings-page';
export function openSettings(app, page = 'general') {
  const p = PAGES.includes(page) ? page : 'general';
  try { sessionStorage.setItem(PAGE_KEY, p); } catch { /* blocked storage: Settings opens on General */ }
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(SETTINGS_PAGE_EVENT, { detail: p }));
  app.setState({ tab: 'settings', menu: null });
}
