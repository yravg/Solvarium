// The title bar shows two look-alike pickers: the ribbon skin segment ("Classic / Modern") and the
// interface-version switch ("Old UI / New UI"). This gate locks the pairing: the skin segment carries a visible
// caption, the interface-version toggle is mounted right beside it, and both show in BOTH interface versions.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');

let passed = 0;
function test(name, fn) {
  fn();
  passed++;
  console.log(`  ok  ${name}`);
}

const headerNav = read('src/workspace/shell/HeaderNav.jsx');

test('skin segment renders a visible caption from i18n', () => {
  assert.match(headerNav, /className="p6c-seg-cap"/, 'caption span missing');
  assert.match(headerNav, /tr\('ws\.p6c\.seg_cap'\)/, 'caption must come from i18n, not a hard-coded word');
});

test('skin segment mounts the interface-version toggle beside it', () => {
  assert.match(headerNav, /import UiModeToggle from '\.\/UiModeToggle\.(?:jsx|tsx)'/);
  const pairBlock = headerNav.slice(headerNav.indexOf('p6c-style-pair'));
  assert.ok(pairBlock.includes('<UiModeToggle app={app} />'), 'UiModeToggle must render inside the style pair');
  assert.ok(pairBlock.indexOf('rb-p6-chrome-modern') < pairBlock.indexOf('<UiModeToggle'), 'toggle must sit after the skin buttons');
});

test('every locale table that defines ws.p6c.* also defines ws.p6c.seg_cap', () => {
  const dirs = [path.join(ROOT, 'src/i18n'), path.join(ROOT, 'src/i18n/ws')];
  let checked = 0;
  for (const dir of dirs) {
    for (const name of fs.readdirSync(dir).filter((n) => n.endsWith('.json'))) {
      const raw = fs.readFileSync(path.join(dir, name), 'utf8');
      if (!/"ws\.p6c\./.test(raw)) continue;
      checked++;
      const table = JSON.parse(raw);
      for (const loc of Object.keys(table)) {
        const keys = Object.keys(table[loc] || {});
        if (keys.some((k) => k.startsWith('ws.p6c.'))) {
          assert.ok(keys.includes('ws.p6c.seg_cap'), `${name}:${loc} lacks ws.p6c.seg_cap`);
        }
      }
    }
  }
  assert.ok(checked >= 2, 'expected the ws.p6c namespace files to be present');
});

test('ui-mode.css styles the caption and the paired layout', () => {
  const css = read('src/workspace/shell/ui-mode.css');
  assert.match(css, /\.p6c-style-pair\s*\{[^}]*display:\s*inline-flex/);
  assert.match(css, /\.p6c-seg-cap/);
});

test('the pairing renders the same way in both interface versions', () => {
  // feedback 22-Dec-2026: "why do the old and new UI toggles appear inconsistently? now in old UI nothing shows"
  assert.doesNotMatch(headerNav, /if \(!newUi\) return/, 'the Old UI branch must not drop the interface-version toggle');
  assert.equal((headerNav.match(/useUiMode/g) || []).length, 0, 'the header must not read the interface version to decide what it shows');
  assert.equal((headerNav.match(/<UiModeToggle/g) || []).length, 1, 'one toggle mount, shown in both interface versions');
});

console.log(`test-skin-ui-caption: ${passed}/5 passed`);