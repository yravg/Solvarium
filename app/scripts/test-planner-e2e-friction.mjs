import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

let pass = 0;
const test = (name, fn) => { fn(); pass++; console.log(`PASS  ${name}`); };

test('PEF-01: ModeSwitch closes popover menu on click', () => {
  const src = read('src/workspace/shell/ModeSwitch.jsx');
  assert.match(src, /const pick = \(id, close\) =>/);
  assert.match(src, /if \(close && app && app\.setState\) app\.setState\(\{ menu: null \}\)/);
  assert.match(src, /onClick=\{\(\) => pick\(o\.id, true\)\}/);
});

test('PEF-02: .gtop z-index sits above .ws-layer (80) so P6/header dropdowns are clickable over floating windows', () => {
  const styles = read('src/styles.css');
  const ws = read('src/workspace/ws.css');
  const gtopZ = Number((styles.match(/\.gtop\s*\{[^}]*z-index:\s*(\d+)/) || [])[1]);
  const layerZ = Number((ws.match(/\.ws-layer\s*\{[^}]*z-index:\s*(\d+)/) || [])[1]);
  assert.ok(gtopZ > layerZ, `expected .gtop z-index (${gtopZ}) > .ws-layer z-index (${layerZ})`);
});

test('PEF-03: Data Date status-bar control is visible on laptops and opens F218 on click', () => {
  const b1 = read('src/design/b1.css');
  const b1s = read('src/design/b1-screens.css');
  const sc = read('src/workspace/ShellChrome.jsx');
  assert.ok(!/@media\s*\(max-width:\s*1499px\)[^}]*ws-sb-date/.test(b1), 'b1.css must not hide ws-sb-date at <=1499px');
  assert.ok(!/@media\s*\(max-width:\s*1299px\)[^}]*ws-sb-date/.test(b1s), 'b1-screens.css must not hide ws-sb-date at <=1299px');
  assert.match(sc, /<button[^>]*data-testid="ws-sb-date"[^>]*onClick=\{\(\) => app\.wsOpen && app\.wsOpen\('F218'\)\}/);
});

test('PEF-04: F209 Baselines Manager confirms destructive Delete/Restore and auto-assigns first Project Baseline', () => {
  const f209 = read('src/workspace/windows/F209Window.jsx');
  assert.match(f209, /setConfirmAct\(\{ kind: 'delete', id: activeSel \}\)/);
  assert.match(f209, /setConfirmAct\(\{ kind: 'restore', id: activeSel \}\)/);
  assert.match(f209, /data-testid="f209-confirm"/);
  assert.match(f209, /data-testid="f209-confirm-yes"/);
  assert.match(f209, /data-testid="f209-confirm-cancel"/);
  assert.match(f209, /if \(!blState\.slots\.project\)/);
  assert.match(f209, /assignBaselineSlot\(nextProj, 'project', r\.baseline\.id\)/);
});

test('PEF-05: SimpleSwitch pill buttons expose descriptive tooltips', () => {
  const sw = read('src/workspace/shell/SimpleSwitch.jsx');
  assert.match(sw, /data-testid="simple-switch-simple"[^>]*title="[^"]+Ctrl\+Shift\+M/);
  assert.match(sw, /data-testid="simple-switch-full"[^>]*title="[^"]+Ctrl\+Shift\+M/);
});

console.log(`\n${pass}/${pass} planner-e2e-friction unit checks passed.`);
