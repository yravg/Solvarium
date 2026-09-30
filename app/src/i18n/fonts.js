// T-17-09: offline glyphs for Devanagari, Bengali, Arabic/Urdu, Chinese and Japanese. fonts.gen.js holds Noto
// subsets cut to the characters the UI strings use (scripts/build-font-subsets.mjs). Each face is registered
// under the families the stylesheets already name, limited by unicode-range, so Latin text keeps its own font
// and no stylesheet changes. One decoded buffer per face, shared by every family name.
import faces from './fonts.gen.js';
import { getLocale, onLocale } from './index.js';

export const FAMILIES = ['Space Grotesk', 'IBM Plex Mono', 'IBM Plex Sans', 'Plus Jakarta Sans', 'JetBrains Mono', 'SchedMate Scripts'];
const sets = {}; // script id → FontFace[]

function build() {
  for (const f of faces) {
    const bin = atob(f.b64), buf = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) buf[i] = bin.charCodeAt(i);
    for (const fam of FAMILIES) (sets[f.script] = sets[f.script] || []).push(new FontFace(fam, buf, { unicodeRange: f.range, display: 'swap' }));
  }
}

// Han code points sit in both CJK sets; the set added last wins, so Japanese gets Japanese Kanji shapes.
let lastSet = null;
function order(fonts) {
  const last = getLocale() === 'ja' ? 'jp' : 'sc';
  if (last === lastSet) return;
  lastSet = last;
  for (const id of ['jp', 'sc'].filter(x => x !== last).concat(last)) for (const ff of sets[id] || []) { fonts.delete(ff); fonts.add(ff); }
}

export function registerFonts() {
  let fonts;
  try { fonts = document.fonts; if (!fonts || typeof FontFace === 'undefined') return false; } catch (e) { return false; }
  build();
  for (const id of Object.keys(sets)) if (id !== 'jp' && id !== 'sc') for (const ff of sets[id]) fonts.add(ff);
  order(fonts);
  onLocale(() => order(fonts));
  return true;
}
