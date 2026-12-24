// DFS-020..024: the dashboard style table. One look = { name, skin, mode }: a style (Classic or the 12 uiux styles A1-A6 / B1-B6),
// a skin (sol = Solvarium today, buds, tide, neutral, blu) and light / dark. tokensOf(look) gives every CSS custom property the board
// reads (board.css, Chart.jsx classes), fully resolved on the element it is set on, so a tile override (options.style) can set its own set.
// Names follow uiux (--font, --mono, --line, --line-strong, --accent, --ink, --ink-dim ...). Values: E:/dev/yravgUIUX assets/brand.css (skins)
// and src/own/components/kpi-chart.tsx / .t1-.t11.tsx, as distilled in docs/design/dfs-canvas/styles.css (4 Nov 2026). Pure, no DOM.
// Floors (DFS-023): every text size of the 12 uiux styles is at least 11 px (the canvas drew 10 px ticks in A1, A2, A4: raised to 11).
// Contrast floor 4.5:1 for text in every look: the neutral / blu light ink-dim is #666666 (uiux #737373 is 4.24:1 on their track wells).
import { chartTokens } from '@yravg/extensions/charts';

export const STYLES = [
  { id: 'classic', name: 'Classic', file: 'today' },
  { id: 'A1', name: 'Own', file: 'kpi-chart.tsx' }, { id: 'A2', name: 'Ledger', file: '.t2.tsx' }, { id: 'A3', name: 'Editorial', file: '.t3.tsx' },
  { id: 'A4', name: 'Console', file: '.t4.tsx' }, { id: 'A5', name: 'Tactile', file: '.t5.tsx' }, { id: 'A6', name: 'Poster', file: '.t10.tsx' },
  { id: 'B1', name: 'affectUI', file: '.t1.tsx' }, { id: 'B2', name: 'Ledger', file: '.t6.tsx' }, { id: 'B3', name: 'Editorial', file: '.t7.tsx' },
  { id: 'B4', name: 'Console', file: '.t8.tsx' }, { id: 'B5', name: 'Tactile', file: '.t9.tsx' }, { id: 'B6', name: 'Poster', file: '.t11.tsx' },
];
export const STYLE_IDS = STYLES.map(s => s.id);
export const SKINS = [['sol', 'Solvarium'], ['buds', 'buds'], ['tide', 'tide'], ['neutral', 'neutral'], ['blu', 'blu']];
const SKIN_IDS = SKINS.map(s => s[0]), MODES = ['light', 'dark'];
export const DEFAULT_STYLE = Object.freeze({ name: 'classic', skin: 'sol', mode: 'light' });

/** untrusted -> { name, skin, mode }; an unknown name, skin or mode falls back to the default (Classic, Solvarium, light) */
export function normalizeStyle(x) {
  const o = x && typeof x === 'object' && !Array.isArray(x) ? x : {};
  return { name: STYLE_IDS.includes(o.name) ? o.name : DEFAULT_STYLE.name, skin: SKIN_IDS.includes(o.skin) ? o.skin : DEFAULT_STYLE.skin, mode: MODES.includes(o.mode) ? o.mode : DEFAULT_STYLE.mode };
}
export const styleLabel = (id) => { const s = STYLES.find(x => x.id === id) || STYLES[0]; return s.id === 'classic' ? s.name : s.id + ' ' + s.name; };
/** untrusted -> the style name it asks for when that name is unknown (so the board can say it fell back to Classic), else null */
export function unknownStyle(x) {
  const n = x && typeof x === 'object' && !Array.isArray(x) ? x.name : undefined;
  return n == null || STYLE_IDS.includes(n) ? null : String(n).replace(/[^\w .-]/g, '').slice(0, 24) || '?';
}
// the uiux direction of a style (template-groups.md): each carries one page detail on the board (PageDetails.jsx); group B draws the y axis as an HTML column
const DIRECTION = { A2: 'ledger', B2: 'ledger', A3: 'editorial', B3: 'editorial', A4: 'console', B4: 'console', A5: 'tactile', B5: 'tactile', A6: 'poster', B6: 'poster' };
export const directionOf = (name) => DIRECTION[name] || null;
export const groupB = (name) => /^B[1-6]$/.test(name || '');

const SANS = "Inter, ui-sans-serif, system-ui, sans-serif", JAKARTA = '"Plus Jakarta Sans", ui-sans-serif, system-ui, sans-serif';
// derived tokens: written once, resolved on the element against the colours below
const DERIVED = {
  '--accent-2': 'color-mix(in srgb, var(--accent) 82%, black)', '--accent-soft': 'color-mix(in srgb, var(--accent) 10%, transparent)', '--sel': 'color-mix(in srgb, var(--accent) 9%, var(--surface))',
  '--ok-ink': 'var(--ok)', '--warn-ink': 'var(--warn)', '--danger-ink': 'var(--danger)',
  '--ok-soft': 'color-mix(in srgb, var(--ok) 13%, var(--surface))', '--warn-soft': 'color-mix(in srgb, var(--warn) 14%, var(--surface))', '--danger-soft': 'color-mix(in srgb, var(--danger) 12%, var(--surface))',
  '--danger-line': 'color-mix(in srgb, var(--danger) 35%, var(--surface))', '--ink-2': 'color-mix(in srgb, var(--ink) 78%, var(--surface))', '--well': 'var(--track)',
  '--text': 'var(--ink)', '--muted': 'var(--ink-dim)', '--card': 'var(--track)', '--card-2': 'color-mix(in srgb, var(--ink) 8%, var(--surface))',
  '--band': 'var(--c2)', '--tick-c': 'var(--ink-dim)', '--ch-ink': 'var(--ink)', '--sd': 'var(--danger)', '--pie-gap': 'var(--surface)',
};
const BASE = {
  '--font': SANS, '--mono': '"JetBrains Mono", ui-monospace, Consolas, monospace', '--serif': 'ui-serif, Georgia, "Times New Roman", serif',
  '--accent': '#0A7473', '--on-accent': '#fff', '--ok': '#15803D', '--warn': '#B45309', '--danger': '#B91C1C',
  '--canvas': '#F7F8F8', '--surface': '#fff', '--line': '#E5E5E5', '--line-strong': '#D4D4D4', '--track': '#F2F2F2', '--ink': '#171717', '--ink-dim': '#5C5C5C', '--ink-faint': 'rgba(0, 0, 0, .45)',
  '--c1': 'var(--accent)', '--c2': 'color-mix(in srgb, var(--accent) 45%, var(--surface))', '--c3': '#1E3A8A', '--c4': '#D97706', '--c5': 'var(--ink-dim)', '--c6': '#7C3AED', '--c7': 'var(--ok)', '--c8': 'var(--danger)',
  // density and type (canvas .sty base)
  '--fs': '12.5px', '--lh': '1.4', '--row': '52px', '--gap': '8px', '--r': '6px', '--bd': '1px solid var(--line-strong)', '--sh': 'none', '--pad': '8px 10px',
  '--hd-h': '30px', '--hd-fs': '12.5px', '--hd-w': '600', '--hd-tt': 'none', '--hd-ls': '0', '--hd-bd': '1px solid var(--line)',
  '--num': '17px', '--num-lh': '1.15', '--num-w': '600', '--num-f': 'var(--font)', '--num-ls': '0', '--lab': '11px', '--lab-tt': 'none', '--lab-ls': '0', '--lab-w': '400',
  '--kbd': '1px solid var(--line)', '--kr': '6px', '--kbg': 'var(--surface)', '--kl': '4px', '--kpad': '4px 8px', '--dr': '5px', '--ms-r': '50%',
  '--tbl-fs': '12px', '--tr-h': '26px', '--xs': '11px', '--xxs': '11px', '--plot-bg': 'transparent', '--plot-r': '0', '--plot-sh': 'none', '--btn-r': '4px',
  // chart marks
  '--tick': '11px', '--tick-x': '11px', '--lg': '11px', '--bar-fs': '11px', '--bar-vfs': '11px', '--gauge-fs': '18px', '--tick-f': 'var(--font)', '--tick-w': '400',
  '--lw': '2px', '--cap': 'butt', '--join': 'miter', '--g-c': 'var(--line)', '--g-w': '1px', '--g-dash': 'none', '--band-o': '.22', '--bar-r': '2px', '--ring': '10px',
  '--mo-d': '160ms', '--mo-e': 'ease-out',
};
const SKIN = {
  sol: {},
  buds: { '--font': JAKARTA, '--accent': '#0E7A47', '--ok': '#0E7A47', '--canvas': '#F3FBF6', '--line': '#DCE8E1', '--line-strong': '#BFD3C7', '--track': '#E9F7EE', '--ink': '#0A0F0C', '--ink-dim': 'rgba(10, 15, 12, .66)', '--ink-faint': 'rgba(10, 15, 12, .48)' },
  tide: { '--font': JAKARTA, '--accent': '#0A3B22', '--ok': '#0E7A47', '--canvas': '#EEF7F2', '--line': '#BFE0CB', '--line-strong': '#A7D3B9', '--track': '#E9F7EE', '--ink': '#0A0F0C', '--ink-dim': 'rgba(10, 15, 12, .66)' },
  neutral: { '--accent': '#0A0A0A', '--canvas': '#FCFCFC', '--ink': '#0A0A0A', '--ink-dim': '#666666', '--c3': '#525252' },
  blu: { '--accent': '#0B75B0', '--canvas': '#FCFCFC', '--ink': '#0A0A0A', '--ink-dim': '#666666' },
};
const DARK = { '--accent': '#3FB8B4', '--on-accent': '#0A0F0C', '--ok': '#4ADE80', '--warn': '#F59E0B', '--danger': '#F87171', '--canvas': '#0E1414', '--surface': '#151C1C', '--line': '#263030',
  '--line-strong': '#344040', '--track': '#1C2626', '--ink': '#E6EEEE', '--ink-dim': '#9AA8A8', '--ink-faint': 'rgba(230, 238, 238, .5)', '--c3': '#93C5FD', '--c4': '#FBBF24', '--c6': '#C4B5FD',
  '--accent-2': 'color-mix(in srgb, var(--accent) 82%, white)', '--card-2': 'color-mix(in srgb, var(--ink) 12%, var(--surface))' };
const SKIN_DARK = {
  sol: {},
  buds: { '--accent': '#4ADE80', '--canvas': '#0B1310', '--surface': '#111C18', '--line': '#24372F', '--line-strong': '#33493F', '--track': '#12241B', '--ink': '#E8F2EC', '--ink-dim': 'rgba(232, 242, 236, .68)' },
  tide: { '--accent': '#9BE8BC', '--canvas': '#050706', '--surface': '#0A1A12', '--line': '#123D2A', '--line-strong': '#1C5239', '--track': '#0A2A1B', '--ink': '#E9F7EE', '--ink-dim': 'rgba(233, 247, 238, .7)' },
  neutral: { '--accent': '#EDEDED', '--on-accent': '#0A0A0A', '--canvas': '#121213', '--surface': '#19191B', '--line': '#262628', '--line-strong': '#343437', '--track': '#1F1F21', '--ink': '#EDEDED', '--ink-dim': '#8F8F8F', '--c3': '#A3A3A3' },
  blu: { '--accent': '#1D93D2', '--canvas': '#121213', '--surface': '#19191B', '--line': '#262628', '--line-strong': '#343437', '--track': '#1F1F21', '--ink': '#EDEDED', '--ink-dim': '#8F8F8F' },
};
// Classic: today's density, type and chart sizes (board.css, Chart.jsx before DFS) in every skin and mode
const CLASSIC = {
  '--font': "'Inter', 'Segoe UI', -apple-system, BlinkMacSystemFont, system-ui, sans-serif", '--mono': 'ui-monospace, Consolas, monospace',
  '--fs': '12px', '--lh': '16px', '--r': '6px', '--pad': '8px 10px', '--hd-h': '30px', '--hd-fs': '12.5px', '--num': '17px', '--num-lh': '22px', '--kpad': '6px 10px', '--kr': '6px', '--kl': '4px',
  '--tr-h': '24px', '--dr': '4px',
  '--xs': '11px', '--xxs': '11px', '--gauge-fs': '19px', '--band-o': '.14',
};

const CLASSIC_TODAY = {
  '--accent': '#0A7473', '--accent-2': '#085F5E', '--accent-soft': 'rgba(10, 116, 115, .10)', '--sel': '#EEF7F6',
  '--ok': '#16A34A', '--warn': '#D97706', '--danger': '#DC2626', '--ok-ink': '#166534', '--warn-ink': '#92400E', '--danger-ink': '#B91C1C',
  '--ok-soft': '#ECF8F0', '--warn-soft': '#FEF3C7', '--danger-soft': '#FDECEC', '--danger-line': '#F5C2C2',
  '--canvas': '#fff', '--surface': '#fff', '--line': '#EBEBEB', '--line-strong': '#D4D4D4', '--track': '#F2F2F2', '--well': '#F6F7F8',
  '--ink': '#171717', '--ink-2': '#404040', '--ink-dim': '#636363', '--ink-faint': '#A3A3A3', '--text': '#171717', '--muted': '#636363', '--card': '#F5F5F5', '--card-2': '#EDEDED',
};
// Ledger rows 34 px (canvas F10 drew 36): 60 / 38 px pitch = 1.58x rows, so DFS-023 holds with whole tiles on a real 1528 px screen
const DENSE = { '--fs': '13px', '--lh': '1.3', '--num-lh': '1.1', '--row': '34px', '--gap': '4px', '--r': '6px', '--bd': '1px solid var(--line)', '--pad': '4px 6px', '--hd-h': '24px', '--hd-fs': '12px', '--num': '20px', '--num-ls': '-.01em',
  '--lab': '11px', '--lab-w': '600', '--tick-f': 'var(--mono)', '--lw': '1.5px', '--dr': '4px', '--kr': '4px', '--kl': '1px', '--kpad': '3px 8px', '--tr-h': '22px', '--btn-r': '4px', '--mo-d': '150ms' };
const EDITORIAL = { '--fs': '14px', '--r': '0', '--bd': '0', '--pad': '14px 4px 10px', '--gap': '18px', '--hd-h': '28px', '--hd-fs': '11px', '--hd-tt': 'uppercase', '--hd-ls': '.08em', '--hd-bd': '0',
  '--num': '46px', '--num-w': '400', '--num-f': 'var(--serif)', '--num-ls': '-.02em', '--lab-tt': 'uppercase', '--lab-ls': '.08em', '--lab-w': '600', '--lw': '1.4px', '--cap': 'round', '--join': 'round',
  '--dr': '0', '--kbd': '0', '--kr': '0', '--kl': '0', '--kbg': 'transparent', '--btn-r': '0', '--mo-d': '320ms', '--mo-e': 'cubic-bezier(.22, 1, .36, 1)' };
const CONSOLE = { '--font': 'var(--mono)', '--fs': '12px', '--r': '3px', '--bd': '1px solid var(--line-strong)', '--canvas': 'color-mix(in srgb, var(--ink) 4%, var(--surface))', '--gap': '6px', '--hd-h': '28px',
  '--hd-fs': '11px', '--hd-w': '500', '--hd-tt': 'uppercase', '--hd-ls': '.04em', '--hd-bd': '1px solid var(--line-strong)', '--num': '24px', '--num-f': 'var(--mono)', '--num-ls': '-.02em',
  '--lab-tt': 'uppercase', '--lab-ls': '.06em', '--tick-f': 'var(--mono)', '--lw': '1.5px', '--g-dash': '1 3', '--dr': '2px', '--kr': '2px', '--kl': '2px', '--btn-r': '2px', '--ms-r': '0', '--bar-r': '0',
  '--mo-d': '100ms', '--mo-e': 'steps(2, end)' };
const TACTILE = { '--fs': '14px', '--r': '24px', '--bd': '1px solid color-mix(in srgb, var(--ink) 6%, transparent)', '--sh': '0 18px 40px -22px color-mix(in srgb, var(--ink) 45%, transparent)',
  '--pad': '12px 16px 16px', '--gap': '12px', '--hd-h': '40px', '--hd-fs': '13px', '--hd-w': '700', '--hd-bd': '0', '--num': '38px', '--num-w': '700', '--num-ls': '-.03em', '--lab': '13px', '--lab-w': '700',
  '--tick-w': '600', '--lw': '3px', '--cap': 'round', '--join': 'round', '--g-c': 'color-mix(in srgb, var(--ink) 9%, transparent)', '--dr': '999px', '--kr': '18px', '--kl': '0', '--kbd': '0',
  '--kbg': 'var(--track)', '--kpad': '6px 10px', '--plot-bg': 'var(--track)', '--plot-r': '18px', '--plot-sh': 'inset 0 1px 2px color-mix(in srgb, var(--ink) 12%, transparent)', '--btn-r': '999px', '--bar-r': '6px',
  '--mo-d': '300ms', '--mo-e': 'cubic-bezier(.34, 1.56, .64, 1)' };
const POSTER = { '--fs': '13px', '--r': '0', '--bd': '2px solid var(--ink)', '--sh': '4px 4px 0 var(--ink)', '--pad': '8px 12px 12px', '--gap': '14px', '--hd-fs': '12px', '--hd-w': '700', '--hd-tt': 'uppercase',
  '--hd-ls': '.06em', '--hd-bd': '2px solid var(--ink)', '--num': '40px', '--num-w': '800', '--num-ls': '-.02em', '--lab-tt': 'uppercase', '--lab-ls': '.06em', '--lab-w': '700', '--tick-w': '700', '--lw': '2.5px',
  '--g-c': 'var(--ink)', '--dr': '0', '--kr': '0', '--kl': '0', '--kbd': '2px solid var(--ink)', '--btn-r': '0', '--band-o': '.14', '--ms-r': '0', '--bar-r': '0', '--mo-d': '160ms', '--mo-e': 'cubic-bezier(.2, 0, 0, 1)' };
const STYLE = {
  classic: CLASSIC,
  A1: { '--r': '18px', '--bd': '1px solid var(--line)', '--pad': '12px 16px', '--hd-h': '34px', '--hd-fs': '13px', '--hd-w': '500', '--hd-bd': '0', '--num': '30px', '--num-w': '650', '--num-ls': '-.02em', '--lab': '13px',
    '--tick-f': 'var(--mono)', '--cap': 'round', '--join': 'round', '--g-dash': '2 4', '--dr': '99px', '--kr': '14px', '--kl': '1px', '--btn-r': '10px', '--bar-r': '4px', '--mo-d': '220ms', '--mo-e': 'cubic-bezier(.22, 1, .36, 1)' },
  A2: DENSE, B2: { ...DENSE, '--num': '24px', '--hd-fs': '13px' },
  A3: EDITORIAL, B3: { ...EDITORIAL, '--fs': '15px', '--num': '42px', '--num-w': '500', '--bd': '1px solid var(--line)' },
  A4: CONSOLE, B4: { ...CONSOLE, '--num': '22px', '--num-w': '500' },
  A5: TACTILE, B5: { ...TACTILE, '--sh': '0 12px 32px -16px color-mix(in srgb, var(--ink) 32%, transparent)', '--bd': '0', '--num': '32px', '--plot-r': '16px' },
  A6: POSTER, B6: { ...POSTER, '--g-w': '2px', '--num': '38px' },
  B1: { '--r': '10px', '--bd': '0', '--sh': '0 0 0 .5px rgba(0, 0, 0, .06), 0 1px 1px -1px rgba(0, 0, 0, .1), 0 1px 2px 0 rgba(0, 0, 0, .05)', '--fs': '13px', '--pad': '12px 16px', '--hd-h': '36px',
    '--hd-fs': '15px', '--hd-w': '500', '--hd-bd': '0', '--num': '24px', '--num-w': '500', '--lab': '12px', '--g-w': '.5px', '--g-c': 'rgba(0, 0, 0, .08)', '--lw': '1.75px', '--cap': 'round', '--join': 'round',
    '--kbd': '0', '--kr': '10px', '--kl': '0', '--kbg': 'color-mix(in srgb, var(--ink) 2.5%, var(--surface))', '--btn-r': '8px', '--mo-d': '200ms' },
};
const STYLE_DARK = { B1: { '--sh': '0 0 0 .5px rgba(255, 255, 255, .08)', '--g-c': 'rgba(255, 255, 255, .08)' } };

/** look (untrusted) -> the CSS custom properties of that look (a React style object; every value resolves on the element it is set on) */
export function tokensOf(look) {
  const { name, skin, mode } = normalizeStyle(look), dark = mode === 'dark';
  const yc = chartTokens(mode), classic = name === 'classic';
  const t = { ...yc, ...DERIVED, ...BASE, ...SKIN[skin], ...(dark ? { ...DARK, ...SKIN_DARK[skin] } : {}), ...STYLE[name], ...(dark ? STYLE_DARK[name] || {} : {}),
    ...(classic && skin === 'sol' && !dark ? CLASSIC_TODAY : {}) };
  if (skin === 'sol') {
    for (let i = 1; i <= 8; i++) t['--c' + i] = yc['--yc-series-' + i];
    t['--ch-ink'] = yc['--yc-ink']; t['--tick-c'] = yc['--yc-muted']; t['--sd'] = yc['--yc-alert'];
  } else {
    t['--yc-ink'] = t['--ink']; t['--yc-muted'] = t['--ink-dim']; t['--yc-accent'] = t['--accent'];
    t['--yc-frame'] = t['--line']; t['--yc-grid'] = t['--line']; t['--yc-alert'] = t['--danger-ink'];
  }
  t['--yc-surface'] = t['--surface'];
  if (classic) Object.assign(t, {
    '--r': yc['--yc-radius'], '--bd': '1px solid var(--yc-frame)', '--sh': 'var(--yc-shadow)',
    '--hd-h': '32px', '--hd-bd': '0', '--hd-fs': '13px', '--hd-w': '650', '--hd-ls': '-.01em', '--pad': '6px 12px 10px',
    '--tick': yc['--yc-tick'], '--tick-x': yc['--yc-tick'], '--lg': yc['--yc-legend'], '--g-c': t['--yc-grid'],
    '--cap': 'round', '--join': 'round', '--lw': yc['--yc-stroke'], '--num': '20px', '--num-ls': '-.02em',
  });
  return t;
}
// the web fonts a look draws with that the app does not carry by default (perf.config.mjs uiFonts 'system'): self-hosted in public/fonts, loaded on
// demand (styleFonts.js). JetBrains Mono (--mono) and the Editorial serif are not shipped: uiux names them, the system stacks draw them (ui-monospace, Georgia)
export const WEB_FONTS = { 'Plus Jakarta Sans': { file: 'plus-jakarta-sans-latin.woff2', weight: '400 700' } };
/** look -> the family names of WEB_FONTS its tokens draw with ([] for Classic and the Solvarium skin: no font request) */
export function fontsOf(look) {
  const t = tokensOf(look), used = [t['--font'], t['--num-f'], t['--tick-f']].join(' ').replace(/var\(--font\)/g, t['--font']).replace(/var\(--mono\)/g, t['--mono']).replace(/var\(--serif\)/g, t['--serif']);
  return Object.keys(WEB_FONTS).filter(f => used.includes(f));
}
// ---------------------------------------------------------------- a small CSS colour resolver (hex, rgb[a], white / black / transparent, var(), color-mix in srgb)
/** CSS colour + tokens -> [r, g, b, a] (throws on a form it cannot read) */
export function colourOf(v, t, depth = 0) {
  v = String(v).trim(); if (depth > 12) throw new Error('var loop at ' + v);
  let m;
  if ((m = /^var\((--[\w-]+)\)$/.exec(v))) { if (!(m[1] in t)) throw new Error('unset ' + m[1]); return colourOf(t[m[1]], t, depth + 1); }
  if ((m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(v))) { const h = m[1].length === 3 ? [...m[1]].map(c => c + c).join('') : m[1]; return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16)).concat(1); }
  if ((m = /^rgba?\(([^)]+)\)$/.exec(v))) { const p = m[1].split(',').map(Number); return [p[0], p[1], p[2], p[3] ?? 1]; }
  if (v === 'white') return [255, 255, 255, 1]; if (v === 'black') return [0, 0, 0, 1]; if (v === 'transparent') return [0, 0, 0, 0];
  if ((m = /^color-mix\(in srgb,\s*(.+?)\s+([\d.]+)%,\s*(.+)\)$/.exec(v))) {
    const a = colourOf(m[1], t, depth + 1), b = colourOf(m[3], t, depth + 1), p = +m[2] / 100, al = a[3] * p + b[3] * (1 - p);
    return al ? [0, 1, 2].map(i => (a[i] * a[3] * p + b[i] * b[3] * (1 - p)) / al).concat(al) : [0, 0, 0, 0];
  }
  throw new Error('cannot read colour ' + v);
}
const over = (fg, bg) => [0, 1, 2].map(i => fg[i] * fg[3] + bg[i] * (1 - fg[3]));
const lum = (c) => { const [r, g, b] = c.map(x => { x /= 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
/** WCAG contrast of two CSS colours (or token names / var()) in token set t, both laid over the page canvas */
export function contrastOf(fgV, bgV, t) {
  const v = (x) => (/^--/.test(x) ? t[x] : x), page = over(colourOf(t['--canvas'], t), [255, 255, 255]), bg = over(colourOf(v(bgV), t), page), fg = over(colourOf(v(fgV), t), bg);
  const a = lum(fg), b = lum(bg); return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}
const readCache = new Map();
/** a fixed series colour (hex / rgb from a query, a template or a user pick) -> itself when it reads at 3 : 1 on the tile (bg: a Format tile
 *  background, else the look's surface), else the nearest palette token var(--c1..8) that does; a token or anything unreadable is kept.
 *  The stored value never changes: this is how it is drawn in this look and mode. */
export function readableColour(c, look, bg) {
  if (typeof c !== 'string' || !/^(#|rgb)/i.test(c.trim())) return c;
  const L = normalizeStyle(look), key = c + '|' + L.name + L.skin + L.mode + '|' + (bg || '');
  if (readCache.has(key)) return readCache.get(key);
  let out = c;
  try {
    const t = { ...tokensOf(L), ...(bg ? { '--surface': bg } : {}) };
    if (contrastOf(c, '--surface', t) < 3) {
      const rgb = colourOf(c, t), d = (k) => colourOf(t[k], t).slice(0, 3).reduce((s, x, i) => s + (x - rgb[i]) ** 2, 0);
      const ok = ['--c1', '--c2', '--c3', '--c4', '--c5', '--c6', '--c7', '--c8'].filter(k => contrastOf(t[k], '--surface', t) >= 3).sort((a, b) => d(a) - d(b));
      out = ok.length ? 'var(' + ok[0] + ')' : 'var(--ink)';
    }
  } catch { out = c; } // a colour form the resolver cannot read (a Format tile background like a CSS name) draws as stored
  readCache.set(key, out); return out;
}
/** the grid pitch of a style in px: { row, gap } (Board.jsx drag and the 375 px tile heights use row + gap) */
export function densityOf(look) { const t = tokensOf(look); return { row: parseFloat(t['--row']), gap: parseFloat(t['--gap']) }; }
