import { STORAGE_KEY, setLocale, localeFromNavigator } from '../i18n/index.js';
import { setUiMode, UI_MODE_KEY } from '../workspace/logic/uiMode.ts';
import { bestEffort } from '../util/safe.ts';

const ownerKey = 'solv.preferenceOwner.v1';
const theme = 'airl.ws.F56.theme';
const fields = [STORAGE_KEY, UI_MODE_KEY, theme];

export async function selectAccountPreferences(id: string | number | undefined) {
  if (id == null) return;
  try {
    const next = String(id);
    const previous = localStorage.getItem(ownerKey);
    if (previous && previous !== next) {
      const key = (user: string, field: string) => ownerKey + '.' + encodeURIComponent(user) + '.' + field;
      for (const field of fields) {
        const current = localStorage.getItem(field);
        if (current == null) localStorage.removeItem(key(previous, field));
        else localStorage.setItem(key(previous, field), current);
      }
      for (const field of fields) {
        const saved = localStorage.getItem(key(next, field));
        if (saved == null) localStorage.removeItem(field);
        else localStorage.setItem(field, saved);
      }
      setLocale(localStorage.getItem(STORAGE_KEY) || localeFromNavigator(navigator.languages));
      setUiMode(localStorage.getItem(UI_MODE_KEY) || 'old');
      const { applyAppearance } = await import('../workspace/logic/appearance.js');
      applyAppearance();
    }
    localStorage.setItem(ownerKey, next);
  } catch (error) {
    bestEffort('account preferences unavailable')(error);
  }
}
