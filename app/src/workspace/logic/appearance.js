// Applies the user's appearance settings to the page: one <style id="airl-ws-appearance"> holding the F40 font / tabular digits and the F56 theme,
// the raised-contrast tokens and reduced motion (the critical-bar style is read by the Gantt itself, util/userPrefs.js). Lazy: loaded by the
// F40 / F56 windows and by main.jsx only when one of those prefs exists. Never touches the engine.
import { readOptions, workplaceCss } from './wsSettings.js';
import { themeCss, motionCss, originalCss } from './a11y.js';
import { isNamed, themeCssNamed } from './themes.js';
import { themeDataAttr } from './headerChip.js';

const ID = 'airl-ws-appearance';
const get = (fid) => (k, d) => { try { const r = localStorage.getItem('airl.ws.' + fid + '.' + k); return r == null ? d : JSON.parse(r); } catch { return d; } };

/** The CSS of the contrast choice: AA is the stylesheet itself, so only the original palette (always, or while the system does not ask for more contrast) adds a rule. */
export function contrastCss(contrast, aa) {
  const mode = contrast === 'aa' || contrast === 'original' || contrast === 'system' ? contrast : (aa === false ? 'original' : 'aa');
  return mode === 'original' ? originalCss() : mode === 'system' ? '@media not (prefers-contrast: more) {\n' + originalCss() + '\n}' : '';
}

/** The whole appearance CSS from the stored prefs (a pure function of the getters, so it can be tested). */
export function appearanceCss(g40 = get('F40'), g56 = get('F56'), g39 = get('F39')) {
  const m = g39('motion', null), theme = g56('theme', 'light'), named = isNamed(theme);   // a named theme carries its own AA tokens
  return [workplaceCss(readOptions(g40)), named ? themeCssNamed(theme) : themeCss(theme), named ? '' : contrastCss(g56('contrast', null), g56('aa', true)), m ? motionCss(m) : ''].filter(Boolean).join('\n');
}

function sysDarkOf(doc) {
  try {
    const w = doc && doc.defaultView;
    return !!(w && w.matchMedia && w.matchMedia('(prefers-color-scheme: dark)').matches);
  } catch { return false; }
}

/** Write (or remove) the style element; returns the CSS applied. data-theme is light or dark. color-scheme is left unset so native controls are not inverted twice. */
export function applyAppearance(doc = typeof document !== 'undefined' ? document : null) {
  const css = appearanceCss();
  if (doc && doc.documentElement && typeof doc.documentElement.setAttribute === 'function') {
    doc.documentElement.setAttribute('data-theme', themeDataAttr(get('F56')('theme', 'light'), sysDarkOf(doc)));
  }
  if (!doc) return css;
  let el = doc.getElementById(ID);
  if (!css) { if (el) el.remove(); return css; }
  if (!el) { el = doc.createElement('style'); el.id = ID; doc.head.appendChild(el); }
  el.textContent = css;
  return css;
}
