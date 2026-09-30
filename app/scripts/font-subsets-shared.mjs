// T-17-09: which glyphs each bundled font subset must carry. Used by build-font-subsets.mjs (to cut them)
// and test-fonts.mjs (to check the committed subsets still cover every UI string).
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const HAN = [[0x2e80, 0x2fdf], [0x3000, 0x303f], [0x3400, 0x9fff], [0xf900, 0xfaff], [0xff00, 0xffef]];
const JOINERS = [0x200c, 0x200d];
// skip: a file whose text belongs to the other CJK font (Japanese Kanji and Simplified Chinese shapes differ).
export const SCRIPTS = [
  { id: 'deva', pkg: '@fontsource/noto-sans-devanagari', ranges: [[0x0900, 0x097f], [0xa8e0, 0xa8ff], [0x1cd0, 0x1cff], JOINERS] },
  { id: 'beng', pkg: '@fontsource/noto-sans-bengali', ranges: [[0x0980, 0x09ff], JOINERS] },
  { id: 'arab', pkg: '@fontsource/noto-sans-arabic', ranges: [[0x0600, 0x06ff], [0x0750, 0x077f], [0x08a0, 0x08ff], [0xfb50, 0xfdff], [0xfe70, 0xfefe], JOINERS] },
  { id: 'sc', pkg: '@fontsource/noto-sans-sc', ranges: HAN, skip: 'ja.js' },
  { id: 'jp', pkg: '@fontsource/noto-sans-jp', ranges: [...HAN, [0x3040, 0x30ff], [0x31f0, 0x31ff]], skip: 'zh-CN.js' },
];

function walk(dir, out = []) {
  for (const n of readdirSync(dir)) {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.(js|jsx)$/.test(n) && n !== 'fonts.gen.js') out.push(p);
  }
  return out;
}

// Set of code points of this script that appear anywhere in app/src (the UI strings live there).
export function neededChars(app, s) {
  const want = new Set();
  for (const f of walk(join(app, 'src'))) {
    if (s.skip && f.endsWith(s.skip)) continue;
    for (const ch of readFileSync(f, 'utf8')) {
      const cp = ch.codePointAt(0);
      if (cp > 0x2ff && s.ranges.some(([a, b]) => cp >= a && cp <= b)) want.add(cp);
    }
  }
  return want;
}
