// A-01 colour themes: the IDE list (IDE Dark / Light / Night, Abyss, Kimbie Dark, Monokai, Monokai Dimmed, Quiet Light, Red, Solarized Dark / Light, Tomorrow Night Blue,
// Dark Modern, Light Modern, High Contrast Dark / Light) as page-token sets next to the Solvarium light / dark / system of a11y.js. Pure: no React, no DOM.
//
// Each theme is a few seeds (bg, fg, accent, chrome ink); every other token is DERIVED and then moved until it meets WCAG AA (4.5:1 text, 3:1 graphics; the two
// high-contrast themes 7:1 and a visible border), so a theme cannot ship a failing pair. `shown` = the colours the user sees. A dark theme is applied the way the
// existing dark theme is (a root invert + hue-rotate filter keeps the many inline colours readable), so its :root variables hold the filter's PREIMAGE
// (darkFilter is its own inverse); `applied(id)` re-runs the filter on them and the test scores THAT, not the seeds. The dark chrome (header, menus) is
// counter-filtered twice, so inside it the variables hold the shown colours again. Display only: the engine never reads a theme.
import { ratio, lum, rgb, toHex, darkFilter, CHROME, NESTED, FILTER, LIFT, PLATE, KEEP_RULE } from './a11y.js';

export type ThemeKind = 'dark' | 'light' | 'hc-dark' | 'hc-light';

export interface ThemeSeed {
  id: string;
  name?: string;
  kind: ThemeKind;
  bg: string;
  fg: string;
  accent: string;
  ink: string;
  onInk: string;
}

export interface NamedTheme {
  id: string;
  name: string;
  kind: ThemeKind;
  dark: boolean;
  hc: boolean;
  shown: Readonly<Record<string, string>>;
}

export interface ThemeAuditRow {
  id: string;
  kind: 'text' | 'graphic';
  need: number;
  ratio: number;
  pass: boolean;
}

const mix = (a: string, b: string, t: number): string => { const x = rgb(a), y = rgb(b); return toHex(x.map((v: number, i: number) => v + (y[i] - v) * t)); };
/** fg moved towards black (light backgrounds) or white (dark ones) in 1 % steps until it reaches `need` on EVERY background. */
export function fixOn(fg: string, bgs: string[], need: number): string {
  const ok = (h: string): boolean => bgs.every(b => ratio(h, b) >= need);
  if (ok(fg)) return fg.toUpperCase();
  const to = bgs.reduce((n, b) => n + lum(b), 0) / bgs.length > 0.18 ? '#000000' : '#FFFFFF';
  for (let s = 1; s <= 100; s++) { const h = mix(fg, to, s / 100); if (ok(h)) return h; }
  return to;
}

// seeds: id, name, kind (dark | light | hc-dark | hc-light), bg, fg, accent, ink (chrome fill), onInk (chrome text). Colours follow the IDE theme of the same name.
export const SEEDS: Array<ThemeSeed & { name: string }> = [
  { id: 'ide-dark', name: 'IDE Dark', kind: 'dark', bg: '#1E1E1E', fg: '#D4D4D4', accent: '#3794FF', ink: '#181818', onInk: '#CCCCCC' },
  { id: 'ide-light', name: 'IDE Light', kind: 'light', bg: '#FFFFFF', fg: '#1F1F1F', accent: '#005FB8', ink: '#2C2C32', onInk: '#F3F3F3' },
  { id: 'ide-night', name: 'IDE Night', kind: 'dark', bg: '#11131C', fg: '#C9D1E8', accent: '#7AA2F7', ink: '#0B0D14', onInk: '#C9D1E8' },
  { id: 'abyss', name: 'Abyss', kind: 'dark', bg: '#000C18', fg: '#6688CC', accent: '#4A73D9', ink: '#060621', onInk: '#6688CC' },
  { id: 'kimbie-dark', name: 'Kimbie Dark', kind: 'dark', bg: '#221A0F', fg: '#D3AF86', accent: '#F79A32', ink: '#362712', onInk: '#D3AF86' },
  { id: 'monokai', name: 'Monokai', kind: 'dark', bg: '#272822', fg: '#F8F8F2', accent: '#A6E22E', ink: '#1E1F1C', onInk: '#F8F8F2' },
  { id: 'monokai-dimmed', name: 'Monokai Dimmed', kind: 'dark', bg: '#1E1E1E', fg: '#C5C8C6', accent: '#9872A2', ink: '#272727', onInk: '#C5C8C6' },
  { id: 'quiet-light', name: 'Quiet Light', kind: 'light', bg: '#F5F5F5', fg: '#333333', accent: '#7A3E9D', ink: '#4B4B4B', onInk: '#F5F5F5' },
  { id: 'red', name: 'Red', kind: 'dark', bg: '#390000', fg: '#F8F8F8', accent: '#FF6666', ink: '#330000', onInk: '#F8F8F8' },
  { id: 'solarized-dark', name: 'Solarized Dark', kind: 'dark', bg: '#002B36', fg: '#93A1A1', accent: '#268BD2', ink: '#00212B', onInk: '#93A1A1' },
  { id: 'solarized-light', name: 'Solarized Light', kind: 'light', bg: '#FDF6E3', fg: '#586E75', accent: '#268BD2', ink: '#073642', onInk: '#EEE8D5' },
  { id: 'tomorrow-night-blue', name: 'Tomorrow Night Blue', kind: 'dark', bg: '#002451', fg: '#FFFFFF', accent: '#BBDAFF', ink: '#001733', onInk: '#FFFFFF' },
  { id: 'dark-modern', name: 'Dark Modern', kind: 'dark', bg: '#1F1F1F', fg: '#CCCCCC', accent: '#0078D4', ink: '#181818', onInk: '#CCCCCC' },
  { id: 'light-modern', name: 'Light Modern', kind: 'light', bg: '#FFFFFF', fg: '#3B3B3B', accent: '#005FB8', ink: '#F3F3F3', onInk: '#3B3B3B' },
  { id: 'hc-dark', name: 'High Contrast Dark', kind: 'hc-dark', bg: '#000000', fg: '#FFFFFF', accent: '#6FC3DF', ink: '#000000', onInk: '#FFFFFF' },
  { id: 'hc-light', name: 'High Contrast Light', kind: 'hc-light', bg: '#FFFFFF', fg: '#000000', accent: '#0F4A85', ink: '#FFFFFF', onInk: '#000000' },
];
export const isDarkKind = (k: string): boolean => k === 'dark' || k === 'hc-dark';

const INKS = { dark: { ok: '#7CC6A0', warn: '#E0B050', bad: '#F08A6A' }, light: { ok: '#2F6B4F', warn: '#8A5A00', bad: '#B4451F' } };

/** The tokens one theme SHOWS (every colour the :root of src/styles.css names, plus accent-soft as rgba). */
export function derive(sd: ThemeSeed): Record<string, string> {
  const dark = isDarkKind(sd.kind), hc = sd.kind.startsWith('hc'), need = hc ? 7 : 4.5;
  const bg = sd.bg, panel = bg, card = mix(bg, sd.fg, 0.05), card2 = mix(bg, sd.fg, 0.09), track = mix(bg, sd.fg, 0.13);
  const surf = [panel, card, card2];
  const text = fixOn(sd.fg, [...surf, track], need);   // the progress track also carries text (.ws-act .bar), so text and muted are scored on it too
  const muted = fixOn(mix(text, bg, 0.4), [...surf, track], need), dim = fixOn(mix(text, bg, 0.52), surf, need);
  const accent = fixOn(sd.accent, surf, need);
  const onAccent = ratio('#FFFFFF', accent) >= ratio('#000000', accent) ? '#FFFFFF' : '#000000';
  const ink = sd.ink, ink2 = mix(ink, dark || sd.kind === 'light' ? '#000000' : '#FFFFFF', 0.25);
  const onInk = fixOn(sd.onInk, [ink, ink2], need), inkMuted = fixOn(mix(onInk, ink, 0.35), [ink, ink2], need);
  const line = hc ? text : mix(bg, text, 0.18), line2 = hc ? text : mix(bg, text, 0.26);
  const I = INKS[dark ? 'dark' : 'light'], ok = fixOn(I.ok, surf, need), warn = fixOn(I.warn, surf, need), bad = fixOn(I.bad, surf, need);
  const [ar, ag, ab] = rgb(accent);
  return {
    panel, card, 'card-2': card2, track, line, 'line-2': line2, text, muted, dim, accent, 'accent-2': mix(accent, dark ? '#FFFFFF' : '#000000', 0.2), 'accent-soft': 'rgba(' + ar + ',' + ag + ',' + ab + ',.16)',
    'on-accent': onAccent, 'accent-ink': accent, ink, 'ink-2': ink2, 'ink-line': mix(ink, onInk, 0.18), 'ink-line-2': mix(ink, onInk, 0.3), 'on-ink': onInk, 'on-ink-2': onInk, 'ink-muted': inkMuted, 'ink-ok': fixOn('#7BE0D6', [ink, ink2], need), 'ink-warn': fixOn('#F2B45B', [ink, ink2], need),
    'ok-ink': ok, 'warn-ink': warn, 'bad-ink': bad, ok, warn, bad,
    surface: bg, 'text-2': text, 'ok-soft': mix(bg, ok, 0.12), 'ok-line': mix(bg, ok, 0.3), 'warn-soft': mix(bg, warn, 0.12), 'warn-line': mix(bg, warn, 0.3), 'bad-soft': mix(bg, bad, 0.12), 'bad-line': mix(bg, bad, 0.3),
  };
}

export const NAMED: readonly NamedTheme[] = Object.freeze(SEEDS.map(sd => Object.freeze({ id: sd.id, name: sd.name, kind: sd.kind, dark: isDarkKind(sd.kind), hc: sd.kind.startsWith('hc'), shown: Object.freeze(derive(sd)) })));
export const NAMED_IDS: string[] = NAMED.map(t => t.id);
export const isNamed = (id: string): boolean => NAMED_IDS.includes(id);
export const byId = (id: string): NamedTheme | null => NAMED.find(t => t.id === id) || null;
/** true when the theme id (named, or light / dark / system with `sys` = the OS prefers dark) paints the page dark */
export const isDarkTheme = (id: string, sys = false): boolean => { const t = byId(id); return t ? t.dark : id === 'dark' || (id === 'system' && sys); };

// the chrome family: inside the counter-filtered chrome (filtered twice) these hold the shown colours; everywhere else they are a preimage like every other variable
const CHROME_VARS = ['ink', 'ink-2', 'ink-line', 'ink-line-2', 'on-ink', 'on-ink-2', 'ink-muted', 'ink-ok', 'ink-warn'];
const isRgba = (v: string): boolean => v.startsWith('rgba');
const preimage = (v: string): string => (isRgba(v) ? v.replace(/rgba\((\d+),(\d+),(\d+)/, (_, r, g, b) => 'rgba(' + rgb(darkFilter(toHex([+r, +g, +b]))).join(',')) : darkFilter(v));
/** the :root values: for a dark theme the filter's preimage (the filter turns it into `shown`); the ink family too, so an ink fill outside the chrome (status bar, ribbon, selected chips) is dark with its own light text */
export function rootVars(id: string): Record<string, string> {
  const t = byId(id); if (!t) return {};
  return Object.fromEntries(Object.entries(t.shown).map(([k, v]) => [k, t.dark ? preimage(v) : v]));
}
/** what the page really shows for each variable once the theme's CSS is applied (the filter run on the :root value of a dark theme; the chrome family as the chrome shows it, exactly) */
export function applied(id: string): Record<string, string> {
  const t = byId(id); if (!t) return {};
  return Object.fromEntries(Object.entries(rootVars(id)).map(([k, v]) => [k, CHROME_VARS.includes(k) || isRgba(v) ? t.shown[k] : t.dark ? darkFilter(v) : v]));
}
const decl = (o: Record<string, string>): string => Object.entries(o).map(([k, v]) => '--' + k + ': ' + v + ';').join(' ');
// the filter turns a dark window shadow into a light glow over the status bar and the neighbouring labels: write the shadow as white, which the filter turns back into black
const WIN_SHADOW = '.ws-win, .ws-win.focused, .ws-win.dragging { box-shadow: 0 22px 60px -24px rgba(255, 255, 255, .55), 0 2px 8px rgba(255, 255, 255, .1); }';
// A popover nested in the counter-filtered header row is filtered twice, so it shows its variables as written and its hard-coded inline colours as authored (light-theme colours):
// it keeps a light panel in every dark theme, with the Solvarium light tokens derived to AA (a theme's own preimage is not AA-checked as a pair), the ink family dark as shown.
const NESTED_LIGHT = Object.freeze(derive({ id: 'nested', kind: 'light', bg: '#FBF7EE', fg: '#16261F', accent: '#0A7473', ink: '#14332C', onInk: '#F2EBDD' }));
/** The CSS of a named theme. Light: one :root rule. Dark: the root filter of the Solvarium dark theme, the preimage variables, and inside the counter-filtered chrome the shown colours. */
export function themeCssNamed(id: string): string {
  const t = byId(id); if (!t) return '';
  const root = ':root { ' + decl(rootVars(id)) + ' }';
  // the chrome (ink fill) keeps its own accent, moved until it reads on the ink, with the text colour that reads on that accent (the page accent was fixed against the light surfaces)
  const sh = t.shown, need = t.hc ? 7 : 4.5, ca = fixOn(sh.accent, [sh.ink, sh['ink-2']], need), [cr, cg, cb] = rgb(ca);
  const accent: Record<string, string> = { accent: ca, 'accent-2': t.dark ? fixOn(mix(ca, '#FFFFFF', 0.2), [mix(sh.ink, ca, 0.16), mix(sh['ink-2'], ca, 0.16)], need) : mix(ca, '#000000', 0.2), 'accent-soft': 'rgba(' + cr + ',' + cg + ',' + cb + ',.16)', 'accent-ink': ca, 'on-accent': ratio('#FFFFFF', ca) >= ratio('#000000', ca) ? '#FFFFFF' : '#000000' };
  if (!t.dark) return root + '\n.gtop, ' + CHROME + ' { ' + decl(accent) + ' }\n.export-menu, .import-panel { ' + decl({ accent: sh.accent, 'accent-2': sh['accent-2'], 'accent-soft': sh['accent-soft'], 'accent-ink': sh['accent-ink'], 'on-accent': sh['on-accent'] }) + ' }';   // the menus on a panel fill keep the page accent
  // the ribbon below the header row (not counter-filtered) reads .gtop's own accent, which styles.css sets to the bright brand teal: give it the same accent as a preimage
  const pre: Record<string, string> = { accent: darkFilter(accent.accent), 'accent-2': darkFilter(accent['accent-2']), 'accent-soft': 'rgba(' + rgb(darkFilter(ca)).join(',') + ',.16)', 'accent-ink': darkFilter(accent['accent-ink']), 'on-accent': darkFilter(accent['on-accent']) };
  const own = t.shown, inkShown = Object.fromEntries(CHROME_VARS.map(k => [k, t.shown[k]]));
  return [root, 'html .gtop { ' + decl(pre) + ' }', 'html { filter: ' + FILTER + '; background: ' + darkFilter(t.shown.panel) + '; }', CHROME + ' { filter: ' + FILTER + '; ' + decl({ ...own, ...accent }) + ' }', LIFT, WIN_SHADOW, NESTED + ' { filter: none; ' + decl({ ...NESTED_LIGHT, ...inkShown, ...accent }) + ' }', '.gtop .gt-row .export-menu, .gtop .gt-row .import-panel { ' + decl(Object.fromEntries(['accent', 'accent-2', 'accent-soft', 'accent-ink', 'on-accent'].map(k => [k, NESTED_LIGHT[k]]))) + ' }', 'img, video { filter: ' + FILTER + '; }', PLATE, KEEP_RULE].join('\n');
}

// ---------------------------------------------------------------- audit
// [id, foreground token, background token]
const PAIRS: Array<[string, string, string]> = [
  ['body', 'text', 'panel'], ['body_card', 'text', 'card'], ['body_card2', 'text', 'card-2'],
  ['muted', 'muted', 'card'], ['muted_panel', 'muted', 'panel'], ['muted_card2', 'muted', 'card-2'], ['text_track', 'text', 'track'], ['muted_track', 'muted', 'track'],
  ['dim', 'dim', 'panel'], ['dim_card', 'dim', 'card'], ['critical', 'accent', 'panel'], ['accent_ink', 'accent-ink', 'card'],
  ['button', 'on-accent', 'accent'], ['chrome', 'on-ink', 'ink'], ['chrome_muted', 'ink-muted', 'ink'],
  ['ok', 'ok-ink', 'panel'], ['warn', 'warn-ink', 'panel'], ['bad', 'bad-ink', 'panel'], ['ok_card', 'ok-ink', 'card'], ['warn_card', 'warn-ink', 'card'], ['bad_card', 'bad-ink', 'card'],
];
/** The audit of one theme on what it APPLIES: text pairs 4.5:1 (7:1 in a high-contrast theme); the accent as a graphic 3:1; in high contrast the border too. */
export function auditTheme(id: string): ThemeAuditRow[] {
  const t = byId(id); if (!t) return [];
  const a = applied(id), need = t.hc ? 7 : 4.5, rows: ThemeAuditRow[] = [];
  for (const [rid, f, b] of PAIRS) { const r = ratio(a[f], a[b]); rows.push({ id: rid, kind: 'text', need, ratio: r, pass: r >= need }); }
  const g = ratio(a.accent, a.panel); rows.push({ id: 'accent_graphic', kind: 'graphic', need: 3, ratio: g, pass: g >= 3 });
  if (t.hc) { const l = ratio(a.line, a.panel); rows.push({ id: 'border', kind: 'graphic', need: 3, ratio: l, pass: l >= 3 }); }
  return rows;
}
export const themePasses = (id: string): boolean => auditTheme(id).every(r => r.pass);

/** The a11y.js TOKENS shape (panel, card, text, muted, dim, accent, onAccent, accentInk, ink, onInk, card2, line) as one named theme SHOWS it, for the previews. */
export function tokenColorsOf(id: string): Record<string, string> | null {
  const t = byId(id); if (!t) return null;
  const s = t.shown;
  return { panel: s.panel, card: s.card, text: s.text, muted: s.muted, dim: s.dim, accent: s.accent, onAccent: s['on-accent'], accentInk: s['accent-ink'], ink: s.ink, onInk: s['on-ink-2'], card2: s['card-2'], line: s.line };
}
