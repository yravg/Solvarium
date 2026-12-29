// T-17-09: offline glyphs for Devanagari, Bengali, Arabic/Urdu, Chinese and Japanese. fonts.gen.js holds Noto
// subsets cut to the characters the UI strings use (scripts/build-font-subsets.mjs). Each face is registered
// under the families the stylesheets already name, limited by unicode-range, so Latin text keeps its own font
// and no stylesheet changes. One decoded buffer per face, shared by every family name.
import { loadFaces } from './fontFaces.lazy.ts';
import { getLocale, onLocale } from './index.ts';

export const FAMILIES = ['Inter', 'Space Grotesk', 'IBM Plex Mono', 'IBM Plex Sans', 'Plus Jakarta Sans', 'JetBrains Mono', 'Solvarium Scripts'];
const sets: Record<string, FontFace[]> = {}; // script id → FontFace[]

interface FontFaceSpec { b64: string; script: string; range: string }

function build(faces: FontFaceSpec[]) {
  for (const f of faces) {
    const bin = atob(f.b64), buf = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) buf[i] = bin.charCodeAt(i);
    for (const fam of FAMILIES) (sets[f.script] = sets[f.script] || []).push(new FontFace(fam, buf, { unicodeRange: f.range, display: 'swap' }));
  }
}

// Han code points sit in both CJK sets; the set added last wins, so Japanese gets Japanese Kanji shapes.
let lastSet: string | null = null;
interface FontSet { add(font: FontFace): void; delete(font: FontFace): boolean }
function order(fonts: FontSet) {
  const last = getLocale() === 'ja' ? 'jp' : 'sc';
  if (last === lastSet) return;
  lastSet = last;
  for (const id of ['jp', 'sc'].filter(x => x !== last).concat(last)) for (const ff of sets[id] || []) { fonts.delete(ff); fonts.add(ff); }
}

// T-08-11: the faces are their own chunk (fontFaces.lazy.js), fetched and decoded only when the locale is written in one of these
// scripts (at start, or when the user switches to it). Decoding them on every start cost ~2 s of main thread at 4x CPU; the language
// menu's native names fall back to the system fonts until then.
const NEEDS = ['zh-CN', 'ja', 'hi', 'ar', 'bn', 'ur'];
let loading: Promise<void> | null = null;
export function registerFonts() {
  let fonts;
  try { fonts = document.fonts as unknown as FontSet; if (!fonts || typeof FontFace === 'undefined') return false; } catch { return false; }
  const go = () => loading || (loading = loadFaces().then((faces) => {
    build(faces);
    for (const id of Object.keys(sets)) if (id !== 'jp' && id !== 'sc') for (const ff of sets[id]) fonts.add(ff);
    order(fonts);
  }).catch(() => { loading = null; /* offline without the chunk: the system fonts draw these scripts */ }));
  const need = () => { if (NEEDS.includes(getLocale())) go().then(() => order(fonts)); };
  need();
  onLocale(need);
  return true;
}
