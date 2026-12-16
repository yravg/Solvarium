import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { sanitize, createPanels, P6_SKINS, GANTT_THEMES } from '../src/workspace/logic/panels.js';
import { normalizeSettings, DEFAULT_SETTINGS } from '../src/analysis/gantt/settings.js';
import { P6_CLASSIC_BANDS, classicWbsBand, bandColor } from '../src/analysis/gantt/groupSort.js';
import { PALETTE_P6_CLASSIC, LINE_P6_CLASSIC, GANTT_THEME_PRESETS, ganttThemeOf, SCHEDULING_LAYOUT_PRESETS, schedulingLayoutOf, isP6ClassicActive, paperContrast } from '../src/workspace/logic/ganttPanes.js';
import { ratio as ratioOf } from '../src/workspace/logic/a11y.js';

let passed = 0;
const test = (name, fn) => { fn(); passed++; console.log('  ok ', name); };

test('P6_SKINS exports classic and modern', () => {
  assert.deepEqual(P6_SKINS, ['classic', 'modern']);
});

test('panels sanitize defaults header.p6Skin to classic and preserves modern', () => {
  assert.equal(sanitize(null).header.p6Skin, 'classic');
  assert.equal(sanitize({ header: { p6Skin: 'modern' } }).header.p6Skin, 'modern');
  assert.equal(sanitize({ header: { p6Skin: 'invalid' } }).header.p6Skin, 'classic');
});

test('createPanels persists header.p6Skin across reload via storage', () => {
  const mem = new Map();
  const storage = { getItem: k => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v) };
  const p1 = createPanels(storage, 'u1');
  assert.equal(p1.get('header').p6Skin, 'classic');
  p1.patch('header', { mode: 'p6', p6Skin: 'modern' });
  const p2 = createPanels(storage, 'u1');
  assert.equal(p2.get('header').mode, 'p6');
  assert.equal(p2.get('header').p6Skin, 'modern');
});

test('normalizeSettings preserves p6Skin and classic bandPalette', () => {
  assert.equal(DEFAULT_SETTINGS.p6Skin, 'classic');
  assert.equal(normalizeSettings({}).p6Skin, 'classic');
  assert.equal(normalizeSettings({ p6Skin: 'modern' }).p6Skin, 'modern');
  assert.equal(normalizeSettings({ p6Skin: 'bogus' }).p6Skin, 'classic');
  assert.equal(normalizeSettings({ bandPalette: 'classic' }).bandPalette, 'classic');
});

test('P6_CLASSIC_BANDS and classicWbsBand cover L0..L4 and clamp deeper levels', () => {
  assert.equal(P6_CLASSIC_BANDS.length, 5);
  assert.deepEqual(classicWbsBand(0), { bg: '#1B3B6F', ink: '#FFFFFF', level: 0 });
  assert.deepEqual(classicWbsBand(1), { bg: '#2E5B88', ink: '#FFFFFF', level: 1 });
  assert.deepEqual(classicWbsBand(2), { bg: '#D6EEF8', ink: '#0F2942', level: 2 });
  assert.deepEqual(classicWbsBand(3), { bg: '#D9F2E1', ink: '#10331D', level: 3 });
  assert.deepEqual(classicWbsBand(4), { bg: '#FCF3C6', ink: '#3B2E00', level: 4 });
  assert.deepEqual(classicWbsBand(9), { bg: '#FCF3C6', ink: '#3B2E00', level: 4 });
  assert.equal(bandColor(2, { bandColors: true, bandPalette: 'classic' }).bg, '#D6EEF8');
});

test('PALETTE_P6_CLASSIC and LINE_P6_CLASSIC meet >= 4.5:1 paper contrast on bars and DD line', () => {
  assert.equal(PALETTE_P6_CLASSIC.normal, '#167A35');
  assert.equal(PALETTE_P6_CLASSIC.critical, '#C81E1E');
  assert.equal(PALETTE_P6_CLASSIC.actual, '#1D4E89');
  assert.equal(PALETTE_P6_CLASSIC.baseline, '#EAB308');
  assert.equal(LINE_P6_CLASSIC.dataDate, '#1D5BB8');
  assert.ok(paperContrast(PALETTE_P6_CLASSIC.normal) >= 4.5);
  assert.ok(paperContrast(PALETTE_P6_CLASSIC.critical) >= 4.5);
  assert.ok(paperContrast(PALETTE_P6_CLASSIC.actual) >= 4.5);
  assert.ok(paperContrast(LINE_P6_CLASSIC.dataDate) >= 4.5);
});

test('isP6ClassicActive isolates Standard, Spider, PlanLab, and Simple modes', () => {
  assert.equal(isP6ClassicActive('p6', 'classic', 'classic', false), true);
  assert.equal(isP6ClassicActive('p6', undefined, undefined, false), true);
  assert.equal(isP6ClassicActive('p6', 'modern', undefined, false), false);
  assert.equal(isP6ClassicActive('p6', 'classic', 'modern', false), false);
  assert.equal(isP6ClassicActive('p6', 'classic', 'classic', true), false);
  assert.equal(isP6ClassicActive('solvarium', 'classic', 'classic', false), false);
  assert.equal(isP6ClassicActive('spider', 'classic', 'classic', false), false);
  assert.equal(isP6ClassicActive('planlab', 'classic', 'classic', false), false);
});

test('CSS tokens live in styles.css and b1-screens.css scopes Classic P6 under data-mode=p6', () => {
  const styles = readFileSync(new URL('../src/styles.css', import.meta.url), 'utf8');
  const screens = readFileSync(new URL('../src/design/b1-screens.css', import.meta.url), 'utf8');
  for (const tok of ['--p6c-grid-line', '--p6c-hdr-bg', '--p6c-wbs-l0-bg', '--p6c-wbs-l4-bg', '--p6c-bar-rem', '--p6c-bar-crit', '--p6c-bar-act', '--p6c-dd-line', '--gt-chart-bg', '--gt-dd-line']) {
    assert.ok(styles.includes(tok), `missing token ${tok} in styles.css`);
  }
  for (const th of ['print-hc', 'ocean', 'sand', 'dark-slate']) {
    assert.ok(styles.includes(`[data-gantt-theme="${th}"]`), `missing theme ${th} in styles.css`);
  }
  assert.ok(screens.includes('.ws-host[data-mode="p6"][data-p6-skin="classic"]'));
  assert.ok(screens.includes('.gt-ctx-menu'));
  assert.ok(!/#[0-9a-fA-F]{3,6}\b/.test(screens), 'b1-screens.css must contain zero raw hex colors');
});

test('ganttTheme persists independently from p6Skin in panels sanitize and normalizeSettings', () => {
  assert.deepEqual(GANTT_THEMES, ['p6-default', 'print-hc', 'ocean', 'sand', 'dark-slate']);
  assert.equal(sanitize(null).header.ganttTheme, 'p6-default');
  assert.equal(sanitize({ header: { p6Skin: 'modern', ganttTheme: 'dark-slate' } }).header.ganttTheme, 'dark-slate');
  assert.equal(sanitize({ header: { p6Skin: 'modern', ganttTheme: 'dark-slate' } }).header.p6Skin, 'modern');
  assert.equal(sanitize({ header: { ganttTheme: 'unknown' } }).header.ganttTheme, 'p6-default');
  assert.equal(normalizeSettings({ p6Skin: 'classic', ganttTheme: 'ocean' }).ganttTheme, 'ocean');
  assert.equal(normalizeSettings({ p6Skin: 'classic', ganttTheme: 'ocean' }).p6Skin, 'classic');
  const mem = new Map();
  const storage = { getItem: k => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v) };
  const p1 = createPanels(storage, 'u2');
  p1.patch('header', { mode: 'p6', p6Skin: 'classic', ganttTheme: 'dark-slate' });
  p1.patch('header', { p6Skin: 'modern' });
  const p2 = createPanels(storage, 'u2');
  assert.equal(p2.get('header').p6Skin, 'modern');
  assert.equal(p2.get('header').ganttTheme, 'dark-slate');
});

test('all 5 GANTT_THEME_PRESETS pass WCAG AA contrast against their own chart paper', () => {
  assert.equal(GANTT_THEME_PRESETS.length, 5);
  for (const t of GANTT_THEME_PRESETS) {
    assert.equal(ganttThemeOf(t.id).id, t.id);
    assert.ok(ratioOf(t.ink, t.paper) >= 7.0, `${t.id} ink/paper AAA`);
    assert.ok(ratioOf(t.palette.normal, t.paper) >= 4.5, `${t.id} normal bar AA`);
    assert.ok(ratioOf(t.palette.critical, t.paper) >= 4.5, `${t.id} critical bar AA`);
    assert.ok(ratioOf(t.palette.actual, t.paper) >= 4.5, `${t.id} actual bar AA`);
    assert.ok(ratioOf(t.line.dataDate, t.paper) >= 4.5, `${t.id} dataDate AA`);
  }
});

test('SCHEDULING_LAYOUT_PRESETS exposes all 5 one-click layouts with valid skin/theme targets', () => {
  assert.equal(SCHEDULING_LAYOUT_PRESETS.length, 5);
  assert.deepEqual(SCHEDULING_LAYOUT_PRESETS.map(l => l.id), ['classic-p6-std', 'modern-default', 'baseline-progress', 'exec-print-hc', 'dark-control']);
  for (const l of SCHEDULING_LAYOUT_PRESETS) {
    assert.equal(schedulingLayoutOf(l.id).id, l.id);
    if (l.p6Skin) assert.ok(P6_SKINS.includes(l.p6Skin));
    if (l.ganttTheme) assert.ok(GANTT_THEMES.includes(l.ganttTheme));
  }
});

console.log(`p6-classic-gantt: ${passed}/${passed} passed`);
