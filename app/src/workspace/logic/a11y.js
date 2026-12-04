// F56 Themes, accessibility and contrast: the pure rules behind the window. No React, no DOM, no state.
//
//   ratio(a, b) / lum(hex) / darkFilter(hex)        WCAG 2.x contrast ratio, relative luminance, the colour the dark theme shows for a light colour
//   THEMES / normTheme(v) / themeCss(theme)          light | dark | system and the CSS of the dark theme (a root filter; the dark chrome is counter-filtered)
//   TOKENS / tokenColors(theme) / schedColors(...)   the page tokens and the effective schedule colours, as shown in one theme
//   contrastRows(o) / suggestFix(fg, bg, need)       the audit table: text 4.5:1, graphics 3:1, per theme, with the nearest passing colour
//   aaOverrides(tokens)                              the token values that make every text token pass 4.5:1 (the opt-in "raise to AA" switch)
//   CRIT_STYLES / normCrit(v)                        critical-bar style: colour only | hatched | outline (the Gantt reads it from util/userPrefs.js critCss)
//   MOTION / motionCss(mode)                         the animations the reduced-motion switch stops (MOT-001..MOT-004) and the page CSS for it
//   accessibleName(a, o)                             'A4 Bulk excavation, 15 Jul to 24 Jul, float 0, critical'
//   KEYMAP                                           the keyboard map; every row with an `ev` is checked against the real matcher in the test
//   MIN_WIDTH / SCALES / scalePx(n, scale)           the minimum page width and the scale preview
// Display and CSS only: the engine's dates, floats and exports never read any of this.

const HEX = /^#[0-9a-fA-F]{6}$/;
export const rgb = (h) => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
export const toHex = (c) => '#' + c.map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('').toUpperCase();
const lin = (v) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4); };
/** WCAG relative luminance of #rrggbb. */
export const lum = (h) => { const [r, g, b] = rgb(h); return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b); };
/** WCAG contrast ratio (1 to 21), two decimals. */
export const ratio = (a, b) => { const x = lum(a), y = lum(b), hi = Math.max(x, y), lo = Math.min(x, y); return Math.round(((hi + 0.05) / (lo + 0.05)) * 100) / 100; };

/**
 * What the dark theme shows for a colour: the CSS filter `invert(1) hue-rotate(180deg)` applied to #rrggbb, clamped. Invert is 1 - c; the 180 degree
 * hue rotation is the fixed matrix [-.574 1.43 .144; .426 .43 .144; .426 1.43 -.856] (W3C filter effects, cos = -1, sin = 0).
 */
export function darkFilter(hex) {
  const [r, g, b] = rgb(hex).map(v => 1 - v / 255);
  return toHex([-0.574 * r + 1.43 * g + 0.144 * b, 0.426 * r + 0.43 * g + 0.144 * b, 0.426 * r + 1.43 * g - 0.856 * b].map(v => v * 255));
}

// ---------------------------------------------------------------- theme
export const THEMES = ['light', 'dark', 'system'];
export const normTheme = (v) => (THEMES.includes(v) ? v : 'light');
// the elements that are dark in every theme: filtered twice, so they keep the dark chrome (header row, status bar, menus, toast)
export const CHROME = '.btn.ink:not(:disabled)'; // B1: the chrome is light, so the page filter darkens it with the rest; only an ink button is counter-filtered (a disabled one is a neutral chip and darkens with the page: T-UI-AUDIT F13)
export const NESTED = '.gtop .gt-row .pop, .gtop .gt-row .export-menu, .gtop .gt-row .import-panel, .gtop .gt-row .btn.ink, .gtop .gt-row .pill.on';
export const FILTER = 'invert(1) hue-rotate(180deg)';
export const KEEP_COLOURS = 'solv-keep-colours'; // one more pass of the root filter (it is its own inverse): paper, 3D and a dashboard that authors its own dark colours keep the pixels they drew
export const KEEP_RULE = '.' + KEEP_COLOURS + ', [data-dmode="dark"], .dshb-present, .dshb-print { filter: ' + FILTER + '; }';
// a vendor mark sits on a white plate in every theme (settings D12): the plate is counter-filtered and its image left as drawn (T-UI-AUDIT F07)
export const PLATE = '.s-tile.v { filter: ' + FILTER + '; }\n.s-tile.v img { filter: none; }';
// the filter makes the header row a stacking context: lifted over the menu backdrop and the ribbon so its popovers stay readable and clickable
export const LIFT = '.gtop .gt-row { position: relative; z-index: 50; }';
const DARK = 'html { filter: ' + FILTER + '; background: #fff; }\n' + CHROME + ' { filter: ' + FILTER + '; }\n' + LIFT + '\n' + NESTED + ' { filter: none; }\nimg, video, svg.p6i { filter: ' + FILTER + '; }\n.ribbon .cmd:disabled svg.p6i { filter: ' + FILTER + ' grayscale(1); }\n' + PLATE + '\n' + KEEP_RULE;
/** The CSS of a theme: '' for light; the filter for dark; the same inside prefers-color-scheme for system. */
export function themeCss(theme) {
  const t = normTheme(theme);
  return t === 'dark' ? DARK : t === 'system' ? '@media (prefers-color-scheme: dark) {\n' + DARK + '\n}' : '';
}

// the page tokens of src/styles.css :root (the test compares them with the stylesheet, so they cannot drift)
// A-01: the shipped default meets AA 4.5:1 on every text pair (muted, dim, accent text and the button fill were darkened); ORIGINAL_TOKENS is the earlier palette, one click away (aa = false)
export const TOKENS = Object.freeze({ panel: '#F8F8F8', card: '#F5F5F5', text: '#171717', muted: '#636363', dim: '#6B6B6B', accent: '#0A7473', onAccent: '#FFFFFF', accentInk: '#0A7473', ink: '#171717', onInk: '#FFFFFF', card2: '#EDEDED', line: '#EBEBEB' });
export const ORIGINAL_TOKENS = Object.freeze({ ...TOKENS, muted: '#8A8264', dim: '#B3A88C', accent: '#0EA5A4', accentInk: '#0B7F7E' });
/** the token overrides that give back the original palette (what the contrast table shows for it) */
export const ORIGINAL_OVER = Object.freeze(Object.fromEntries(Object.keys(TOKENS).filter(k => TOKENS[k] !== ORIGINAL_TOKENS[k]).map(k => [k, ORIGINAL_TOKENS[k]])));
/** The :root rule of the original palette (the page tokens, plus the hover and soft accent that follow --accent). */
export const originalCss = () => ':root { --muted: ' + ORIGINAL_TOKENS.muted + ' !important; --dim: ' + ORIGINAL_TOKENS.dim + ' !important; --accent: ' + ORIGINAL_TOKENS.accent + ' !important; --accent-ink: ' + ORIGINAL_TOKENS.accentInk + ' !important; --accent-2: #0b8a89 !important; --accent-soft: rgba(14,165,164,.14) !important; }';
/** token colours as one theme shows them (dark = the filter result; the chrome tokens ink / onInk are counter-filtered, so they stay). */
export function tokenColors(theme, over) {
  const t = { ...TOKENS, ...(over || {}) };
  return theme === 'dark' ? Object.fromEntries(Object.entries(t).map(([k, v]) => [k, k === 'ink' || k === 'onInk' ? v : darkFilter(v)])) : t;
}
export const SCHED_KEYS = ['normal', 'critical', 'group', 'root', 'hammock', 'baseline', 'actual', 'resource', 'dataDate'];
/** The schedule colours of a theme from the effective palette (colorLayers().value). */
export function schedColors(theme, palette) {
  return Object.fromEntries(SCHED_KEYS.filter(k => HEX.test(palette && palette[k])).map(k => [k, theme === 'dark' ? darkFilter(palette[k]) : palette[k].toUpperCase()]));
}

// ---------------------------------------------------------------- contrast
/** The nearest passing colour: fg moved towards black (light background) or white (dark one) in 1 % steps until the ratio reaches `need`; fg when it already passes. */
export function suggestFix(fg, bg, need) {
  if (ratio(fg, bg) >= need) return fg.toUpperCase();
  const to = lum(bg) > 0.18 ? 0 : 255, c = rgb(fg);
  for (let s = 1; s <= 100; s++) { const h = toHex(c.map(v => v + (to - v) * s / 100)); if (ratio(h, bg) >= need) return h; }
  return toHex([to, to, to]);
}
// the original palette with the old switch on: muted and dim darkened, nothing else (what the board's "AA switch today" column shows)
const SWITCH_TOKENS = Object.freeze({ ...ORIGINAL_TOKENS, ...aaOverrides(ORIGINAL_TOKENS) });
export const TEXT_ROWS = [
  ['body', 'text', 'panel'], ['muted', 'muted', 'card'], ['mutedPanel', 'muted', 'panel'], ['dim', 'dim', 'panel'], ['critical', 'accent', 'panel'],
  ['accentInk', 'accentInk', 'panel'], ['onAccent', 'onAccent', 'accent'], ['chrome', 'onInk', 'ink'],
];
/**
 * The audit table: [{ id, kind: 'text' | 'graphic', need, light, dark, pass: { light, dark }, fix }]  (fix = the light-theme colour that passes, '' when none is needed)
 * o = { over (token overrides, the AA switch), palette (effective schedule colours) }
 */
export function contrastRows(o = {}) {
  const T = { light: tokenColors('light', o.over), dark: tokenColors('dark', o.over) };
  const S = { light: schedColors('light', o.palette || {}), dark: schedColors('dark', o.palette || {}) };
  const rows = [];
  for (const [id, f, b] of TEXT_ROWS) {
    const light = ratio(T.light[f], T.light[b]), dark = ratio(T.dark[f], T.dark[b]);
    const orig = ratio(ORIGINAL_TOKENS[f], ORIGINAL_TOKENS[b]);   // the earlier palette, light theme (A-01 audit column)
    const sw = ratio(SWITCH_TOKENS[f], SWITCH_TOKENS[b]);   // the old opt-in AA switch on the original palette (A-01 audit column)
    rows.push({ id, kind: 'text', need: 4.5, light, dark, orig, origPass: orig >= 4.5, sw, swPass: sw >= 4.5, pass: { light: light >= 4.5, dark: dark >= 4.5 }, fix: light >= 4.5 ? '' : suggestFix(T.light[f], T.light[b], 4.5) });
  }
  for (const k of SCHED_KEYS) {
    if (!S.light[k]) continue;
    const light = ratio(S.light[k], T.light.panel), dark = ratio(S.dark[k], T.dark.panel);
    rows.push({ id: 'g_' + k, kind: 'graphic', need: 3, light, dark, pass: { light: light >= 3, dark: dark >= 3 }, fix: light >= 3 ? '' : suggestFix(S.light[k], T.light.panel, 3) });
  }
  return rows;
}
/** Text pairs passing in the light / dark theme: the original palette (now) and the shipped one (proposed): { m, nowLight, nowDark, proposed } */
export function textSummary() {
  const text = (o) => contrastRows(o).filter(r => r.kind === 'text'), now = text({ over: ORIGINAL_OVER }), cur = text({});
  return { m: cur.length, nowLight: now.filter(r => r.pass.light).length, nowDark: now.filter(r => r.pass.dark).length, proposed: cur.filter(r => r.pass.light && r.pass.dark).length };
}
/**
 * The custom schedule colours (set by the user or the project, not the defaults) that fail 3:1 on the panel: [{ key, hex, ratio, need, fix, fixRatio, source }].
 * table = contrastRows(...), palette = the effective colours, source = { key: 'default' | 'user' | 'project' }.
 */
export const colourChecks = (table, palette, source) => table.filter(r => r.kind === 'graphic' && !r.pass.light && source && source[r.id.slice(2)] && source[r.id.slice(2)] !== 'default')
  .map(r => ({ key: r.id.slice(2), hex: palette[r.id.slice(2)].toUpperCase(), ratio: r.light, need: r.need, fix: r.fix, fixRatio: ratio(r.fix, TOKENS.panel), source: source[r.id.slice(2)] }));
/** The token overrides of the "raise to AA" switch: muted and dim text darkened until they pass 4.5:1 on both the panel and the card. */
export function aaOverrides(tokens = TOKENS) {
  const worst = (fg) => suggestFix(suggestFix(fg, tokens.card, 4.5), tokens.panel, 4.5);
  const o = {};
  for (const k of ['muted', 'dim']) { const f = worst(tokens[k]); if (f !== tokens[k].toUpperCase()) o[k] = f; }
  return o;
}
/** The :root rule of the overrides (--muted, --dim), '' when none. */
export const aaCss = (over) => { const e = Object.entries(over || {}); return e.length ? ':root { ' + e.map(([k, v]) => '--' + k + ': ' + v + ' !important;').join(' ') + ' }' : ''; };

// ---------------------------------------------------------------- previews
export const PREVIEW_IDS = ['A4', 'A5', 'A7', 'A9'];
/** The Riverside rows of the previews on the engine's CPM: [{ id, name, crit, x0, x1 }] with x0 / x1 in 0..1 of the shown span (the first four activities when A4 .. A9 do not exist). */
export function previewRows(project, cpm, ids = PREVIEW_IDS) {
  const acts = ids.map(i => project.activities.find(a => a.id === i)).filter(Boolean), list = acts.length ? acts : project.activities.slice(0, 4);
  const s0 = Math.min(...list.map(a => cpm.S[a.id])), span = Math.max(1, Math.max(...list.map(a => cpm.F[a.id])) - s0);
  return list.map(a => ({ id: a.id, name: a.name, crit: cpm.critical.has(a.id), x0: (cpm.S[a.id] - s0) / span, x1: (cpm.F[a.id] - s0) / span }));
}

// ---------------------------------------------------------------- critical-bar style
export const CRIT_STYLES = ['colour', 'hatched', 'outline'];
export const normCrit = (v) => (CRIT_STYLES.includes(v) ? v : 'colour');

// ---------------------------------------------------------------- reduced motion
/** The four animations the switch stops, with the time each one takes (ms; 0 = not a fixed time) and where it is built. */
export const MOTION = [
  { id: 'MOT-001', key: 'rows', ms: 120, where: 'gt-rowin, FLIP row slide' },
  { id: 'MOT-002', key: 'flash', ms: 800, where: 'gt-flash, gt-ghostbar (600 ms)' },
  { id: 'MOT-003', key: 'zoom', ms: 300, where: 'bar left / width transition' },
  { id: 'MOT-004', key: 'play', ms: 0, where: 'GanttPlay auto-play' },
];
export const MOTION_MODES = ['auto', 'reduce', 'full'];
export const normMotion = (v) => (MOTION_MODES.includes(v) ? v : 'auto');
const STOP = '*, *::before, *::after { animation-duration: .001ms !important; animation-iteration-count: 1 !important; transition-duration: .001ms !important; scroll-behavior: auto !important; }';
/** The page CSS of the switch: 'reduce' stops every CSS animation and transition; 'auto' does the same only while the system asks for reduced motion; 'full' leaves the page alone. */
export const motionCss = (mode) => { const m = normMotion(mode); return m === 'reduce' ? STOP : m === 'auto' ? '@media (prefers-reduced-motion: reduce) {\n' + STOP + '\n}' : ''; };

// ---------------------------------------------------------------- accessible name
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const dayMonth = (ms) => { const d = new Date(ms); return d.getUTCDate() + ' ' + MON[d.getUTCMonth()]; };
/**
 * The name a screen reader reads for a bar: 'A4 Bulk excavation, 15 Jul to 24 Jul, float 0' (+ ', critical' when it is: status never rests on colour).
 * a = activity, o = { startMs, finishMs (the last working day), float (days), critical }
 */
export function accessibleName(a, o) {
  return a.id + ' ' + a.name + ', ' + dayMonth(o.startMs) + ' to ' + dayMonth(o.finishMs) + ', float ' + o.float + (o.critical ? ', critical' : '');
}

// ---------------------------------------------------------------- keyboard
/** One row per key: keys, what it does (strings ws.c12.f56_key_<id>), and a sample event the real matcher must map to `action` (via: shell | phase). */
export const KEYMAP = [
  { id: 'tab', keys: 'Tab / Shift+Tab' },
  { id: 'enter', keys: 'Enter / Space' },
  { id: 'esc', keys: 'Esc', via: 'shell', ev: { key: 'Escape' }, action: 'esc' },
  { id: 'f2', keys: 'F2', via: 'shell', ev: { key: 'F2' }, action: 'project-window' },
  { id: 'f6', keys: 'F6 / Shift+F6', via: 'shell', ev: { key: 'F6' }, action: 'next-view' },
  { id: 'snap', keys: 'Alt+Arrows', via: 'shell', ev: { key: 'ArrowLeft', altKey: true }, action: 'snap-left' },
  { id: 'focus', keys: 'Ctrl+Alt+1..9', via: 'shell', ev: { key: '2', ctrlKey: true, altKey: true }, action: 'focus-2' },
  { id: 'max', keys: 'Alt+Shift+Enter', via: 'shell', ev: { key: 'Enter', altKey: true, shiftKey: true }, action: 'max' },
  { id: 'phase', keys: 'Ctrl+= / Ctrl+- / Alt+1..9', via: 'phase', ev: { key: '=', code: 'Equal', ctrlKey: true }, action: 'expand' },
  { id: 'lang', keys: 'Alt+Shift+E / I / P / R', via: 'lang' },
];

// ---------------------------------------------------------------- scale and width
export const SCALES = [100, 150, 200, 300];
/** A length in CSS px at a preview scale, snapped to the device pixel of that scale (so an edge never lands between two device pixels). */
export const scalePx = (n, scale) => Math.round(n * scale / 100) / (scale / 100);
/** The page's minimum width (App root minWidth); under it the page scrolls sideways. */
export const MIN_WIDTH = 1340;

/** A-01: the hard-coded text colours of the Gantt table (data inks that read 2.1 to 4.0 on the cream fill) as the theme token that is AA on every surface; any other colour is kept. */
const AA_INK = Object.freeze({ '#8A8264': 'var(--muted)', '#9A9A92': 'var(--muted)', '#B3A88C': 'var(--muted)', '#D9482B': 'var(--bad-ink)', '#B4451F': 'var(--bad-ink)' });
export const aaInk = (c) => (typeof c === 'string' && AA_INK[c.toUpperCase()]) || c;

/** the defaults of the F56 window (Reset to defaults) and which of a set of values differ from them */
export const DEFAULTS = Object.freeze({ theme: 'light', critStyle: 'colour', aa: true, motion: 'auto', scale: 100 });
export const changedFrom = (v) => Object.keys(DEFAULTS).filter(k => k in (v || {}) && v[k] !== DEFAULTS[k]);
