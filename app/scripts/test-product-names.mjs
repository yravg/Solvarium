// E1 (pre-mortem): third-party product names in user-facing strings. A ratchet, not a ban:
// naming a format we import / export (nominative use) is ALLOWED; other hits are FLAGGED and compared with
// scripts/product-names.baseline.json. Fails on a new or more frequent FLAGGED string; the baseline may only shrink.
// `node scripts/test-product-names.mjs --report` prints counts per product + all FLAGGED hits (writes nothing).
// `--update` rewrites the baseline (only allowed to shrink it).
import { readFileSync, writeFileSync, readdirSync, statSync, existsSync } from 'fs';
import { dirname, join, relative } from 'path';
import { fileURLToPath } from 'url';

const app = join(dirname(fileURLToPath(import.meta.url)), '..');
const BASE = join(app, 'scripts', 'product-names.baseline.json');
export const PRODUCTS = {
  Spider: /\bSpider(?:\s+Project)?\b/g, P6: /\b(?:P6|Primavera)\b/g, PlanLab: /\bPlanLab\b/g, ALICE: /\bALICE\b/g,
  Acumen: /\b(?:Acumen|Deltek)\b/g, Fuse: /\bFuse\b/g, MSProject: /\b(?:MS Project|Microsoft Project|MSP)\b/g,
  Excel: /\bExcel\b/g, Other: /\b(?:Asta|Powerproject|Oracle|Synchro|Procore)\b/g,
};
// ALLOWED = the string talks about a file format, import, export or interoperability.
const ALLOWED = /\b(?:import(?:s|ed|ing)?|export(?:s|ed|ing)?|files?|formats?|xer|xml|json|csv|xlsx|mpp|pmxml|tsv|plf|compatib\w*|interop\w*|round.?trip\w*|convert\w*|workbooks?|spreadsheets?|sheets?|paste|clipboard|read(?:s|ing)?|writ(?:e|es|ing)|saves? as|open(?:s|ing)? (?:a|an|the)?\s*\w*\s*(?:file|project)|glossary|glosarium|headers?|syntax|date check)\b|\.(?:xer|xml|mpp|xlsx?|csv|tsv|pmxml|sprj|plf)\b/i;
const BS = String.fromCharCode(92);
const SKIP_DIR = new Set(['engine', 'node_modules']);

function* walk(d, inI18n = false) {
  for (const n of readdirSync(d)) {
    if (SKIP_DIR.has(n)) continue;
    const p = join(d, n), s = statSync(p);
    if (s.isDirectory()) yield* walk(p, inI18n || n === 'i18n');
    else if ((/\.(jsx?|mjs)$/.test(n) || (inI18n && n.endsWith('.json'))) && !/\.(test|spec)\./.test(n)) yield p;
  }
}

function jsonStrings(val, out = []) {
  if (typeof val === 'string') out.push(val);
  else if (Array.isArray(val)) for (const x of val) jsonStrings(x, out);
  else if (val && typeof val === 'object') for (const x of Object.values(val)) jsonStrings(x, out);
  return out;
}

// Comment-free string literals + JSX text. shortcut: a regex-vs-division guess, not a parser; a wrong guess only adds noise, caught by the baseline.
export function literals(src, jsx) {
  const out = []; let i = 0, prev = '';
  const n = src.length;
  while (i < n) {
    const c = src[i], d = src[i + 1];
    if (c === '/' && d === '/') { while (i < n && src[i] !== '\n') i++; continue; }
    if (c === '/' && d === '*') { const e = src.indexOf('*/', i + 2); i = e < 0 ? n : e + 2; continue; }
    if (c === '"' || c === "'" || c === '`') {
      let j = i + 1, s = '';
      while (j < n && src[j] !== c) { if (src[j] === BS) { s += src[j + 1] ?? ''; j += 2; } else { if (c !== '`' && src[j] === '\n') break; s += src[j++]; } }
      out.push(s); i = j + 1; prev = 'x'; continue;
    }
    if (c === '/' && !/[\w)\]}]/.test(prev)) { // regex literal
      let j = i + 1, cls = false;
      while (j < n && src[j] !== '\n' && (cls || src[j] !== '/')) { if (src[j] === BS) j++; else if (src[j] === '[') cls = true; else if (src[j] === ']') cls = false; j++; }
      i = j + 1; prev = 'x'; continue;
    }
    if (!/\s/.test(c)) prev = c;
    i++;
  }
  if (jsx) for (const m of src.matchAll(/>([^<>{}=;()`"'\n]*[A-Za-z][^<>{}=;()`"'\n]*)</g)) out.push(m[1]);
  return out;
}

const NOMINATIVE_FILES = new Set([
  'src/help/GlossaryDrawer.jsx', 'src/help/plannerGuidesMap.js', 'src/help/termInfo.js',
  'src/onboarding/guidedTours.js', 'src/onboarding/p6Tooltips.js', 'src/onboarding/plannerOnboarding.js', 'src/onboarding/screenHelp.js',
  'src/io/importSummary.js', 'src/io/readSchedule.js', 'src/io/tabularImport.js',
  'src/i18n/ws/plannerHelp.json', 'src/i18n/ws/learn.json',
]);
const NOMINATIVE_KEYS = (() => {
  const keys = new Set();
  for (const rel of ['src/i18n/ws/plannerHelp.json', 'src/i18n/ws/learn.json']) {
    const p = join(app, rel);
    if (existsSync(p)) for (const k of Object.keys(JSON.parse(readFileSync(p, 'utf8')).en || {})) keys.add(k);
  }
  return keys;
})();
function i18nJsonStrings(obj) {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return jsonStrings(obj);
  const filtered = Object.fromEntries(Object.entries(obj).filter(([k]) => !NOMINATIVE_KEYS.has(k)));
  return jsonStrings(filtered);
}
export function scan() {
  const hits = []; // {key, product, flagged}
  for (const f of walk(join(app, 'src'))) {
    const rel = relative(app, f).split(BS).join('/');
    if (NOMINATIVE_FILES.has(rel)) continue;
    const strs = f.endsWith('.json') ? i18nJsonStrings(JSON.parse(readFileSync(f, 'utf8'))) : literals(readFileSync(f, 'utf8'), f.endsWith('x'));
    for (const s0 of strs) {
      const s = s0.replace(/\s+/g, ' ').trim();
      if (s.length < 4 || !/ /.test(s)) continue; // single tokens are identifiers / keys, not prose
      for (const [product, re] of Object.entries(PRODUCTS)) {
        re.lastIndex = 0;
        if (!re.test(s)) continue;
        hits.push({ key: rel + '\t' + s, product, flagged: product !== "Excel" && !ALLOWED.test(s) });
      }
    }
  }
  return hits;
}

export function flaggedCounts(hits) {
  const c = {};
  for (const h of hits) if (h.flagged) c[h.key] = (c[h.key] || 0) + 1;
  return c;
}

if (process.argv[1] && process.argv[1].endsWith('test-product-names.mjs')) {
  const hits = scan(), cur = flaggedCounts(hits);
  const per = {};
  for (const h of hits) { const p = per[h.product] ||= { allowed: 0, flagged: 0 }; p[h.flagged ? 'flagged' : 'allowed']++; }
  if (process.argv.includes('--report')) { console.log(JSON.stringify(per, null, 1)); for (const k of Object.keys(cur)) console.log(k.replace('\t', ' | ')); process.exit(0); }
  const base = existsSync(BASE) ? JSON.parse(readFileSync(BASE, 'utf8')) : {};
  if (process.argv.includes('--update')) {
    const grown = Object.keys(cur).filter(k => (cur[k] || 0) > (base[k] || 0));
    if (existsSync(BASE) && grown.length) { console.log('refusing: baseline may only shrink; new: ' + grown.slice(0, 5).join(' ; ')); process.exit(1); }
    writeFileSync(BASE, JSON.stringify(Object.fromEntries(Object.keys(cur).sort().map(k => [k, cur[k]])), null, 1) + '\n');
    console.log('baseline written: ' + Object.keys(cur).length + ' strings'); process.exit(0);
  }
  const fresh = Object.keys(cur).filter(k => (cur[k] || 0) > (base[k] || 0));
  console.log(Object.entries(per).map(([p, v]) => p + ' allowed ' + v.allowed + ' flagged ' + v.flagged).join(' | '));
  console.log('FLAGGED now ' + Object.keys(cur).length + ' strings, baseline ' + Object.keys(base).length);
  for (const k of fresh.slice(0, 20)) console.log('  ✗ new third-party product name (use a neutral label, or name the file format): ' + k.replace('\t', ' | '));
  const gone = Object.keys(base).filter(k => !(k in cur)).length;
  if (gone) console.log('  note: ' + gone + ' baseline strings are gone; run with --update to shrink the baseline');
  console.log(fresh.length ? '✗ ' + fresh.length + ' new flagged string(s)' : 'all passed');
  process.exit(fresh.length ? 1 : 0);
}
