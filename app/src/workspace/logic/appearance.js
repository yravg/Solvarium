// Applies the user's appearance settings to the page: one <style id="airl-ws-appearance"> holding the F40 font / tabular digits (and, with F56, the theme
// and the critical-bar style). Lazy: loaded by the F40 / F56 windows and by main.jsx only when one of those prefs exists. Never touches the engine.
import { readOptions, workplaceCss } from './wsSettings.js';

const ID = 'airl-ws-appearance';
const get = (fid) => (k, d) => { try { const r = localStorage.getItem('airl.ws.' + fid + '.' + k); return r == null ? d : JSON.parse(r); } catch { return d; } };

/** The whole appearance CSS from the stored prefs (a pure function of the getters, so it can be tested). */
export function appearanceCss(g40 = get('F40')) {
  return workplaceCss(readOptions(g40));
}

/** Write (or remove) the style element; returns the CSS applied. */
export function applyAppearance(doc = typeof document !== 'undefined' ? document : null) {
  const css = appearanceCss();
  if (!doc) return css;
  let el = doc.getElementById(ID);
  if (!css) { if (el) el.remove(); return css; }
  if (!el) { el = doc.createElement('style'); el.id = ID; doc.head.appendChild(el); }
  el.textContent = css;
  return css;
}
