import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DEFAULTS, sanitize } from '../src/workspace/logic/panels.js';
import { isP6ChromeClassic, p6ThemeContext } from '../src/workspace/logic/ganttPanes.js';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');
let fail = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fail++; };

console.log('P6 Classic Chrome (P6R-01..P6R-24)');

ok(DEFAULTS.header.p6Chrome === 'classic', 'DEFAULTS.header.p6Chrome defaults to classic');
ok(DEFAULTS.nav.open === false && DEFAULTS.nav.pinned === false, 'Item 117: Left Navigator defaults closed & unpinned');
ok(DEFAULTS.insp.open === false && DEFAULTS.insp.pinned === false, 'Item 117: Right Inspector defaults closed & unpinned');

const s0 = sanitize({});
ok(s0.header.p6Chrome === 'classic', 'sanitize({}) defaults p6Chrome to classic');
const s1 = sanitize({ header: { p6Skin: 'classic', p6Chrome: 'modern' } });
ok(s1.header.p6Skin === 'classic' && s1.header.p6Chrome === 'modern', 'sanitize preserves independent p6Skin=classic + p6Chrome=modern');
const s2 = sanitize({ header: { p6Skin: 'modern' } });
ok(s2.header.p6Chrome === 'modern', 'sanitize inherits p6Skin=modern when legacy blob lacks p6Chrome');
const s3 = sanitize({ header: { p6Chrome: 'invalid-xyz' } });
ok(s3.header.p6Chrome === 'classic', 'sanitize clamps invalid p6Chrome safely to default');

ok(isP6ChromeClassic('p6', 'classic', 'classic', false) === true, 'isP6ChromeClassic active in P6 mode with classic chrome');
ok(isP6ChromeClassic('p6', 'modern', 'classic', false) === false, 'isP6ChromeClassic respects independent modern chrome override');
ok(isP6ChromeClassic('p6', 'classic', 'classic', true) === false, 'isP6ChromeClassic disabled when Simple mode is active');
ok(isP6ChromeClassic('solvarium', 'classic', 'classic', false) === false, 'isP6ChromeClassic isolated from Standard Solvarium mode');
ok(isP6ChromeClassic('spider', 'classic', 'classic', false) === false, 'isP6ChromeClassic isolated from Spider mode');

const ctx1 = p6ThemeContext({ mode: 'p6', p6Skin: 'classic', p6Chrome: 'classic', ganttTheme: 'p6-default' }, {}, {}, {});
ok(ctx1.p6Chrome === 'classic' && ctx1.p6ChromeClassic === true, 'p6ThemeContext exposes p6Chrome=classic & p6ChromeClassic=true');
const ctx2 = p6ThemeContext({ mode: 'p6', p6Skin: 'classic', p6Chrome: 'modern', ganttTheme: 'dark-slate' }, {}, {}, {});
ok(ctx2.p6Classic === true && ctx2.p6Chrome === 'modern' && ctx2.p6ChromeClassic === false, 'p6ThemeContext supports mixed Classic table + Modern chrome');

const styles = readFileSync(join(root, 'src/styles.css'), 'utf8');
const requiredTokens = [
  '--p6c-chrome-bg', '--p6c-chrome-bar', '--p6c-chrome-surface',
  '--p6c-chrome-hi', '--p6c-chrome-lo', '--p6c-chrome-border',
  '--p6c-chrome-ink', '--p6c-chrome-muted', '--p6c-chrome-hover-bg',
  '--p6c-chrome-hover-ink', '--p6c-chrome-title-bg', '--p6c-chrome-title-ink',
  '--p6c-chrome-input-bg', '--p6c-chrome-gutter', '--p6c-chrome-tab-active',
];
ok(requiredTokens.every(t => styles.includes(t)), 'styles.css defines all 15 --p6c-chrome-* semantic tokens');
const darkBlock = styles.slice(styles.indexOf('[data-gantt-theme="dark-slate"]'));
ok(darkBlock.includes('--p6c-chrome-bg:') && darkBlock.includes('--p6c-chrome-ink:'), 'styles.css dark-slate harmonizes --p6c-chrome-* tokens');

const b1s = readFileSync(join(root, 'src/design/b1-screens.css'), 'utf8');
const chromeRules = b1s.slice(b1s.indexOf('html[data-ws-mode="p6"][data-p6-chrome="classic"]'));
ok(!/#[0-9a-fA-F]{3,8}\b/.test(chromeRules), 'b1-screens.css Classic Chrome block has 0 raw hex colors');
ok(chromeRules.includes('.ribbon:not(.icons)') && chromeRules.includes('.p6bar') && chromeRules.includes('.wq-cm'), 'b1-screens.css styles Wave 1 Ribbon, Menu Bar & Dropdowns');
ok(chromeRules.includes('.ws-bottom[data-screen="P6BP"]') && chromeRules.includes('.ws-status'), 'b1-screens.css styles Wave 2 Bottom Details & Etched Status Bar');
ok(chromeRules.includes('.ws-nav') && chromeRules.includes('.ws-insp') && chromeRules.includes('.ws-win .ws-title'), 'b1-screens.css styles Wave 3 Left Nav, Right Property Grid & P6 Dialogs');

if (fail) { console.error(`\n${fail} check(s) FAILED`); process.exit(1); }
console.log('\nall passed');
