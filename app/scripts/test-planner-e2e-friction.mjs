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

// Owner feedback 31 Dec 2026: floating windows and right-click menus stay above the toolbar and menu bar. The band is no longer a
// stacking context, so PEF-02's intent is kept by its dropdowns: every top-band popover stacks above the floating window layer.
test('PEF-02: the top band sits under .ws-layer (80) and its dropdowns stay clickable over floating windows', () => {
  const styles = read('src/styles.css');
  const ws = read('src/workspace/ws.css');
  const ribbon = read('src/workspace/shell/Ribbon.jsx');
  const layerZ = Number((ws.match(/\.ws-layer\s*\{[^}]*z-index:\s*(\d+)/) || [])[1]);
  const gtopRule = styles.split('\n').find(l => l.startsWith('.gtop {')) || '';
  const gtopZ = ((gtopRule.match(/z-index:\s*([^;]+);/) || [])[1] || '').trim();
  assert.equal(gtopZ, 'auto', `expected .gtop z-index auto so floats pass over the band, got ${gtopZ}`);
  const zOf = (css, sel) => Number(((css.split('\n').find(l => l.startsWith(sel + ' {')) || '').match(/z-index:\s*(\d+)/) || [])[1]);
  for (const sel of ['.export-menu', '.pop', '.toast', '.menu-backdrop']) {
    assert.ok(zOf(styles, sel) > layerZ, `expected ${sel} z-index (${zOf(styles, sel)}) > .ws-layer (${layerZ})`);
  }
  const rbZ = [...ribbon.matchAll(/zIndex: (\d+)/g)].map(m => Number(m[1]));
  assert.ok(rbZ.length >= 3 && rbZ.every(z => z > layerZ), `expected ribbon popovers above .ws-layer (${layerZ}), got ${rbZ.join(',')}`);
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
  const f209 = read('src/workspace/windows/F209Window.tsx');
  assert.match(f209, /setConfirmAct\(\{ kind: 'delete', id: activeSel \}\)/);
  assert.match(f209, /setConfirmAct\(\{ kind: 'restore', id: activeSel \}\)/);
  assert.match(f209, /data-testid="f209-confirm"/);
  assert.match(f209, /data-testid="f209-confirm-yes"/);
  assert.match(f209, /data-testid="f209-confirm-cancel"/);
  assert.match(f209, /if \(!blState\.slots\.project\)/);
  assert.match(f209, /assignBaselineSlot\(nextProj, 'project', r\.baseline\.id\)/);
});

test('PEF-05: SimpleSwitch pill buttons expose descriptive tooltips', () => {
  const sw = read('src/workspace/shell/SimpleSwitch.tsx');
  const ph = JSON.parse(read('src/i18n/ws/plannerHelp.json'));
  assert.match(sw, /data-testid="simple-switch-simple"[^>]*title=\{tr\('ws\.ph\.fric_simple_tip'\)\}/);
  assert.match(sw, /data-testid="simple-switch-full"[^>]*title=\{tr\('ws\.ph\.fric_full_tip'\)\}/);
  assert.match(ph.en['ws.ph.fric_simple_tip'], /Ctrl\+Shift\+M/);
  assert.match(ph.en['ws.ph.fric_full_tip'], /Ctrl\+Shift\+M/);
});

test('PEF-06: Onboarding role selection syncs Primavera P6 / Spider / New workspace mode', () => {
  const host = read('src/onboarding/PlannerOnboardingHost.tsx');
  assert.match(host, /const pickRole = \(roleId(?::\s*string)?\) =>/);
  assert.match(host, /if \(roleId === 'p6'\)[\s\S]*?setMode\('p6'\)/);
  assert.match(host, /else if \(roleId === 'new'\)[\s\S]*?app\.simpleSet\(true\)/);
  assert.match(host, /onClick=\{\(\) => pickRole\(r\.id\)\}/);
});

test('PEF-07: Start Here Open demo loads demo-meupredio to match MeuPredio copy', () => {
  const host = read('src/onboarding/PlannerOnboardingHost.tsx');
  assert.match(host, /openDemoProject\(app(?:\s+as\s+\w+)?,\s*\{\s*key:\s*'demo-meupredio'\s*\}/);
});

test('PEF-08: DataTab provides P6 Progress column preset (Orig Dur, Rem Dur, % Comp, Actual Start/Finish, Total Float)', () => {
  const dt = read('src/views/DataTab.tsx');
  const ph = JSON.parse(read('src/i18n/ws/plannerHelp.json'));
  assert.match(dt, /data-testid="data-col-preset"/);
  assert.match(dt, /data-testid="data-preset-p6"/);
  assert.match(dt, /data-testid="data-preset-pert"/);
  assert.match(dt, /currentMode\(\) === 'p6' \? 'p6' : 'pert'/);
  for (const key of ['ws.ph.data_col_orig_dur', 'ws.ph.data_col_rem_dur', 'ws.ph.data_col_pct_comp', 'ws.ph.data_col_act_start', 'ws.ph.data_col_act_finish', 'ws.ph.data_col_total_float']) {
    assert.ok(dt.includes(key), `DataTab missing P6 column i18n key: ${key}`);
    assert.ok(ph.en[key], `plannerHelp.json missing English label for ${key}`);
  }
});

test('PEF-09: viewState decodeView handles ?r=209 query deep-links as well as #r=F209 hash', () => {
  const vs = read('src/workspace/logic/viewState.ts');
  assert.match(vs, /export function decodeView\(hash(?::[^,)]+)?,\s*search\s*=\s*''\)/);
  assert.match(vs, /normRight/);
});

test('PEF-10: F34 and F218 link directly to each other and P6 menus show keyboard shortcut hints', () => {
  const f34p6 = read('src/workspace/windows/F34P6Progress.tsx');
  const f34w = read('src/workspace/windows/F34Window.tsx');
  const f218 = read('src/views/simple/SimpleProgressTab.tsx');
  const mi = read('src/workspace/p6mode/menuItems.ts');
  assert.match(f34p6, /data-testid="f34-open-f218"/);
  assert.match(f34p6, /api\.open\('F218'\)/);
  assert.match(f34w, /data-testid="f34-btn-f218"/);
  assert.match(f218, /data-testid="f218-open-f34"/);
  assert.match(f218, /app\.wsOpen\('F34',\s*\{\s*tab:\s*'p6'\s*\}\)/);
  assert.match(mi, /MENU_HINTS/);
  assert.match(mi, /dxBarButtonCut:\s*'Ctrl\+X'/);
  assert.match(mi, /mnuLinkActivities:\s*'Ctrl\+L'/);
  assert.match(mi, /hint:\s*n\.sc \|\| .*MENU_HINTS\[key\].* \|\| ''/);
});

console.log(`\n${pass}/${pass} planner-e2e-friction unit checks passed.`);
