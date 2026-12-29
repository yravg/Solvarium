// DFS fonts: a style's web font loads only when a page is drawn in a look that needs it (styles.js fontsOf), through the FontFace API from the
// self-hosted file in public/fonts (no third-party request, QA-15). Classic and the Solvarium skin never fetch one. Offline, in the single-file
// edition (no public/ folder) or on a refused load the family stays unregistered and the token stacks draw the system font; nothing else changes.
import { WEB_FONTS, fontsOf } from './styles.ts';

// the Latin subset the file holds (public/fonts/fonts.css): other scripts keep their own faces (i18n/fonts.js)
const LATIN = 'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD';
const asked = new Map<string, Promise<string | null>>();
const base = (): string => { try { return ((import.meta as unknown as { env?: { BASE_URL?: string } }).env?.BASE_URL) || '/'; } catch { return '/'; } };

export function loadStyleFonts(look: unknown): Promise<string[]> {
  let fonts: FontFaceSet | undefined; try { fonts = document.fonts; if (!fonts || typeof FontFace === 'undefined') return Promise.resolve([]); } catch { return Promise.resolve([]); }
  const fontSet = fonts;
  return Promise.all(fontsOf(look as never).map((fam: string) => {
    if (!asked.has(fam)) {
      const f = (WEB_FONTS as Record<string, { file: string; weight: string }>)[fam];
      const face = new FontFace(fam, 'url(' + base() + 'fonts/' + f.file + ") format('woff2')", { weight: f.weight, display: 'swap', unicodeRange: LATIN });
      asked.set(fam, face.load().then(() => { (fontSet as any).add(face); return fam; }, () => { asked.delete(fam); return null; }));
    }
    return asked.get(fam) ?? Promise.resolve(null);
  })).then(xs => xs.filter((x): x is string => Boolean(x)));
}
