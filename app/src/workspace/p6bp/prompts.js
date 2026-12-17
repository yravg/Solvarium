// P6 Remove / Delete prompts (P6BP-200) and the two Assign by Role questions (P6BP-202).
// Esc is always No. A prompt-free action has no row here.
import pack from '../../i18n/ws/p6bp13a.json' with { type: 'json' };
import p230 from '../../i18n/ws/p6bp230.json' with { type: 'json' };
import p6m from '../../i18n/ws/p6mode.json' with { type: 'json' };
import { bestEffort } from '../../util/safe.js';

const row = (key, def, extra) => ({ key, def, text: pack.en[key], info: false, again: false, ...extra });

export const PROMPTS = {
  'resources.remove': row('ws.p6bp13a.p_res', 'no'),
  'byrole.price': row('ws.p6bp13a.p_price', 'yes', { again: true, skip: 'p6bp13a.skipPrice' }),
  'byrole.units': row('ws.p6bp13a.p_units', 'yes', { again: true, skip: 'p6bp13a.skipUnits' }),
  'expenses.delete': row('ws.p6bp13a.p_exp', 'no'),
  'codes.remove': row('ws.p6bp13a.p_code', 'yes'),
  'notebook.delete': row('ws.p6bp13a.p_note', 'yes', { info: true }),
  'wpdocs.remove': row('ws.p6bp13a.p_doc', 'yes', { info: true }),
  'links.remove': row('ws.p6bp13a.p_link', 'yes', { info: true }),
  'layout.delete': row('ws.p6bp230.p_del', 'no', { text: p230.en['ws.p6bp230.p_del'] }),
  // P6 Mode (PM-022, M7): the P6 menu prompts, P6's text and default button
  'p6.closeAll': row('ws.p6mode.p_close_all', 'no', { text: p6m.en['ws.p6mode.p_close_all'] }),
  'p6.resetToolbars': row('ws.p6mode.p_reset_tb', 'no', { text: p6m.en['ws.p6mode.p_reset_tb'] }),
};

export const PROMPT_FREE = ['steps.delete', 'steps.add', 'expenses.add', 'roles.add', 'codes.assign', 'discussion.post', 'feedback.add'];

export function promptOf(action) {
  return PROMPTS[action] || null;
}

/** Yes, No, Enter (the default button) or Escape (always No). Null when the action asks nothing. */
export function answer(action, key) {
  const p = PROMPTS[action];
  if (!p) return null;
  if (key === 'Escape' || key === 'no') return false;
  if (key === 'yes') return true;
  if (key === 'Enter') return p.def === 'yes';
  return null;
}

export function memPrefs(seed) {
  const m = { ...(seed || {}) };
  return { get: (k, d) => (k in m ? m[k] : d), set: (k, v) => { m[k] = v; } };
}

export function prefsOf(api) {
  if (api && typeof api.prefs === 'function') {
    try {
      const p = api.prefs('P6BP');
      if (p && typeof p.get === 'function' && typeof p.set === 'function') return p;
    } catch (e) { bestEffort('prefs not ready: local storage below')(e); }
  }
  return {
    get(k, d) {
      try {
        const raw = globalThis.localStorage && localStorage.getItem(k);
        if (raw == null) return d;
        return JSON.parse(raw);
      } catch { return d; }
    },
    set(k, v) {
      try { if (globalThis.localStorage) localStorage.setItem(k, JSON.stringify(v)); } catch (e) { bestEffort('private mode')(e); }
    },
  };
}

export function shouldAsk(prefs, action) {
  const p = PROMPTS[action];
  if (!p) return false;
  if (!p.again) return true;
  try { return !(prefs && prefs.get(p.skip, false)); } catch { return true; }
}

export function suppress(prefs, action) {
  const p = PROMPTS[action];
  if (!p || !p.again || !prefs) return;
  try { prefs.set(p.skip, true); } catch (e) { bestEffort('storage blocked')(e); }
}
