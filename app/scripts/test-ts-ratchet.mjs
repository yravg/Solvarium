// CI ratchet: counts plain .js / .jsx files under app/src/ so no new plain JS files
// can be added and the TypeScript migration only moves forward. Also enforces zero @ts-ignore
// directives across app/src/**/*.ts(x).
//   node scripts/test-ts-ratchet.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const BASELINE_JS_FILES = 2345;
export const MAX_JS_FILES = 1759;

const APP = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = path.join(APP, 'src');

const IGNORED_DIRS = new Set(['node_modules', 'vendor']);
const IGNORED_REL = new Set(['engine/wasm/pkg']);

function walk(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (IGNORED_DIRS.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    const rel = path.relative(SRC, full).split(path.sep).join('/');
    if (IGNORED_REL.has(rel)) continue;
    if (entry.isDirectory()) walk(full, out);
    else out.push(full);
  }
  return out;
}

const allFiles = walk(SRC);
const jsFiles = allFiles.filter((f) => /\.(js|jsx)$/.test(f));
const tsFiles = allFiles.filter((f) => /\.(ts|tsx)$/.test(f));
const tsIgnoreHits = [];

for (const f of tsFiles) {
  const src = fs.readFileSync(f, 'utf8');
  if (/@ts-ignore\b/.test(src)) {
    tsIgnoreHits.push(path.relative(APP, f).split(path.sep).join('/'));
  }
}

let fail = 0;
const ok = (cond, msg) => {
  console.log((cond ? 'PASS  ' : 'FAIL  ') + msg);
  if (!cond) fail++;
};

const jsCount = jsFiles.length;
const tsCount = tsFiles.length;
const delta = BASELINE_JS_FILES - jsCount;

ok(
  jsCount <= MAX_JS_FILES,
  `plain JS/JSX files under app/src/: ${jsCount} <= ceiling ${MAX_JS_FILES} (baseline ${BASELINE_JS_FILES}, migrated ${delta >= 0 ? '-' + delta : '+' + (-delta)}; TS/TSX files: ${tsCount})`,
);
ok(
  tsIgnoreHits.length === 0,
  tsIgnoreHits.length === 0
    ? `zero @ts-ignore directives across ${tsCount} TS/TSX files`
    : `@ts-ignore found in: ${tsIgnoreHits.join(', ')}`,
);

if (jsCount < MAX_JS_FILES) {
  console.log(`NOTE  js/jsx count (${jsCount}) is below MAX_JS_FILES (${MAX_JS_FILES}) — lower MAX_JS_FILES in scripts/test-ts-ratchet.mjs`);
}

console.log(fail ? `${fail} failed` : 'all passed');
process.exit(fail ? 1 : 0);
