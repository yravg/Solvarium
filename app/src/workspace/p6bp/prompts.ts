// P6 Remove / Delete prompts (P6BP-200) and the two Assign by Role questions (P6BP-202).
import pack from '../../i18n/ws/p6bp13a.json' with { type: 'json' };
import p230 from '../../i18n/ws/p6bp230.json' with { type: 'json' };
import p6m from '../../i18n/ws/p6mode.json' with { type: 'json' };
import { bestEffort } from '../../util/safe.ts';

export interface PromptDef {
  key: string;
  def: 'yes' | 'no';
  text: string;
  info: boolean;
  again: boolean;
  skip?: string;
}

export interface PromptPrefs {
  get: (k: string, d?: any) => any;
  set: (k: string, v: any) => void;
}

const packEn = pack.en as Record<string, string>;
const p230En = p230.en as Record<string, string>;
const p6mEn = p6m.en as Record<string, string>;

const row = (key: string, def: 'yes' | 'no', extra?: Partial<PromptDef>): PromptDef => ({ key, def, text: packEn[key], info: false, again: false, ...extra });

export const PROMPTS: Record<string, PromptDef> = {
  'resources.remove': row('ws.p6bp13a.p_res', 'no'),
  'byrole.price': row('ws.p6bp13a.p_price', 'yes', { again: true, skip: 'p6bp13a.skipPrice' }),
  'byrole.units': row('ws.p6bp13a.p_units', 'yes', { again: true, skip: 'p6bp13a.skipUnits' }),
  'expenses.delete': row('ws.p6bp13a.p_exp', 'no'),
  'codes.remove': row('ws.p6bp13a.p_code', 'yes'),
  'notebook.delete': row('ws.p6bp13a.p_note', 'yes', { info: true }),
  'wpdocs.remove': row('ws.p6bp13a.p_doc', 'yes', { info: true }),
  'links.remove': row('ws.p6bp13a.p_link', 'yes', { info: true }),
  'layout.delete': row('ws.p6bp230.p_del', 'no', { text: p230En['ws.p6bp230.p_del'] }),
  'p6.closeAll': row('ws.p6mode.p_close_all', 'no', { text: p6mEn['ws.p6mode.p_close_all'] }),
  'p6.resetToolbars': row('ws.p6mode.p_reset_tb', 'no', { text: p6mEn['ws.p6mode.p_reset_tb'] }),
};

export const PROMPT_FREE: string[] = ['steps.delete', 'steps.add', 'expenses.add', 'roles.add', 'codes.assign', 'discussion.post', 'feedback.add'];

export function promptOf(action: string): PromptDef | null {
  return PROMPTS[action] || null;
}

export function answer(action: string, key: string): boolean | null {
  const p = PROMPTS[action];
  if (!p) return null;
  if (key === 'Escape' || key === 'no') return false;
  if (key === 'yes') return true;
  if (key === 'Enter') return p.def === 'yes';
  return null;
}

export function memPrefs(seed?: Record<string, any>): PromptPrefs {
  const m: Record<string, any> = { ...(seed || {}) };
  return { get: (k, d) => (k in m ? m[k] : d), set: (k, v) => { m[k] = v; } };
}

export function prefsOf(api?: Record<string, any> | null): PromptPrefs {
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

export function shouldAsk(prefs: PromptPrefs | null | undefined, action: string): boolean {
  const p = PROMPTS[action];
  if (!p) return false;
  if (!p.again) return true;
  try { return !(prefs && p.skip && prefs.get(p.skip, false)); } catch { return true; }
}

export function suppress(prefs: PromptPrefs | null | undefined, action: string): void {
  const p = PROMPTS[action];
  if (!p || !p.again || !p.skip || !prefs) return;
  try { prefs.set(p.skip, true); } catch (e) { bestEffort('storage blocked')(e); }
}
