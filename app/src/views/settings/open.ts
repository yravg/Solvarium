// Open Settings on a page from anywhere; resolves legacy page aliases cleanly.
import { PAGE_KEY, SETTINGS_OPEN, resolvePage, settingsDetail } from './model.ts';
import { bestEffort } from '../../util/safe.ts';

export type SettingsApp = any;

export type SettingsPending = Record<string, unknown> & { page?: string };

let pending: SettingsPending | null = null;
export const takePending = (): SettingsPending | null => pending;
export const consumePending = (detail: SettingsPending | null): void => { if (pending === detail) pending = null; };
const remember = (p: string): void => { try { sessionStorage.setItem(PAGE_KEY, p); } catch (e) { bestEffort('blocked storage: Settings opens on General')(e); } };

export function openSettings(app: SettingsApp, page = 'general', detail: Record<string, unknown> = {}): void {
  const p = resolvePage(page) || 'general';
  remember(p);
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(SETTINGS_OPEN, { detail: { ...settingsDetail(page, detail), page: p } }));
  app.setState({ tab: 'settings', menu: null });
}

export function bridgeSettingsOpen(app: SettingsApp): (() => void) | undefined {
  if (typeof window === 'undefined') return undefined;
  const on = (e: Event): void => {
    const d = ((e as CustomEvent).detail) || {};
    const p = resolvePage(d.page);
    if (!p || app.state?.tab === 'settings' || app.state?.tab === 'models') return;
    pending = { ...settingsDetail(d.page, d), page: p }; remember(p);
    app.setState({ tab: 'settings', menu: null });
  };
  window.addEventListener(SETTINGS_OPEN, on);
  return () => window.removeEventListener(SETTINGS_OPEN, on);
}
