// Mockup v3 stroke icons (24 viewBox, stroke 1.8). <G n="tree" s={20} />
import React from 'react';
import { P6_ICONS } from '../logic/p6Icons.js';

const PATHS = {
  sliders: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
  route: '<circle cx="6" cy="5" r="2"/><circle cx="6" cy="19" r="2"/><circle cx="18" cy="9" r="2"/><path d="M6 7v10M18 11c0 4-9 3-12 6"/>',
  note: '<path d="M5 4h14v11l-5 5H5z"/><path d="M14 20v-5h5M8 9h8M8 12.5h5"/>',
  spark: '<path d="M11 3l1.9 5.1L18 10l-5.1 1.9L11 17l-1.9-5.1L4 10l5.1-1.9z"/><path d="M18.5 15l.8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8z"/>',
  sparksync: '<path d="M12 8l1 2.6 2.6 1-2.6 1-1 2.6-1-2.6-2.6-1 2.6-1z"/><path d="M4 12a8 8 0 0 1 13.5-5.8L20 8.5M20 4v4.5h-4.5M20 12a8 8 0 0 1-13.5 5.8L4 15.5M4 20v-4.5h4.5"/>',
  bars: '<path d="M4 20h16M7 20v-7M12 20V5M17 20v-10"/>',
  filter: '<path d="M3 5h18l-7 8v6l-4-2v-5z"/>',
  clearf: '<path d="M3 4h18l-7 8.5V20l-4-2v-5.5z"/><path d="M15 15l6 6M21 15l-6 6"/>',
  display: '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/>',
  tag: '<path d="M3 12V4h8l10 10-8 8z"/><circle cx="7.5" cy="8.5" r="1.2"/>',
  check: '<circle cx="12" cy="12" r="9"/><path d="M8 12l3 3 5-6"/>',
  users: '<circle cx="9" cy="8" r="3"/><path d="M3 20c0-3.5 3-5.5 6-5.5s6 2 6 5.5"/><circle cx="17" cy="9" r="2.4"/><path d="M17 14.5c2.5 0 4.5 1.6 4.5 4.5"/>',
  alert: '<path d="M12 3l10 18H2z"/><path d="M12 10v5M12 18h.01"/>',
  history: '<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5M12 7v5l3 2"/>',
  doc: '<path d="M6 3h8l5 5v13H6z"/><path d="M14 3v5h5M9 13h6M9 17h6"/>',
  trend: '<path d="M3 17l5-6 4 3 6-8"/><path d="M14 6h4v4"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>',
  lock: '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
  key: '<circle cx="8" cy="15" r="4"/><path d="M11 12l9-9M16 7l3 3M14 9l2 2"/>',
  chevd: '<path d="M6 9l6 6 6-6"/>',
  chevr: '<path d="M9 6l6 6-6 6"/>',
  chevl: '<path d="M15 6l-6 6 6 6"/>',
  chevu: '<path d="M6 15l6-6 6 6"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>',
  max: '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>',
  pin: '<path d="M9 4h6l-1 6 4 4H6l4-4z"/><path d="M12 14v7"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  minus: '<path d="M5 12h14"/>',
  layers: '<path d="M12 3l9 5-9 5-9-5z"/><path d="M3 13l9 5 9-5"/>',
  shield: '<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/>',
  tree: '<path d="M4 5h4M4 12h4M4 19h4M11 5h9M11 12h9M11 19h9"/>',
  org: '<rect x="9" y="3" width="6" height="5" rx="1"/><rect x="3" y="16" width="6" height="5" rx="1"/><rect x="15" y="16" width="6" height="5" rx="1"/><path d="M12 8v4M6 16v-4h12v4"/>',
  views: '<rect x="3" y="4" width="8" height="7" rx="1.5"/><rect x="13" y="4" width="8" height="7" rx="1.5"/><rect x="3" y="14" width="18" height="6" rx="1.5"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  gantt: '<path d="M4 6h8M8 12h10M6 18h8"/>',
  cal: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
  panes: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M12 4v16"/>',
  panesH: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 14h18"/>',
  eye: '<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  sort: '<path d="M7 4v16M3 16l4 4 4-4M17 20V4M13 8l4-4 4 4"/>',
  flag: '<path d="M5 21V4M5 4h12l-2 4 2 4H5"/>',
  play: '<path d="M7 4l13 8-13 8z"/>',
  pause: '<path d="M7 5v14M17 5v14"/>',
  undo: '<path d="M9 14L4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/>',
  redo: '<path d="M15 14l5-5-5-5"/><path d="M20 9H10a6 6 0 0 0 0 12h3"/>',
  arrowl: '<path d="M20 12H5"/><path d="M11 6l-6 6 6 6"/>',
  arrowr: '<path d="M4 12h15"/><path d="M13 6l6 6-6 6"/>',
  save: '<path d="M5 3h12l3 3v15H5z"/><path d="M8 3v6h8V3M8 21v-7h8v7"/>',
  calc: '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M8 7h8M8 12h2M12 12h2M8 16h2M12 16h2"/>',
  level: '<path d="M4 20h4v-6H4zM10 20h4V8h-4zM16 20h4V4h-4z"/>',
  cpm: '<path d="M3 17c3 0 3-10 6-10s3 10 6 10 3-6 6-6"/>',
  peaks: '<path d="M3 19l5-10 4 6 3-5 6 9z"/>',
  dollar: '<path d="M12 3v18M16 7.5c-1-1.5-2.4-2-4-2-2.4 0-4 1.2-4 3s1.6 2.6 4 3 4 1.2 4 3-1.6 3-4 3c-1.8 0-3.2-.7-4.2-2"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.4-1 1-1 1.7M12 17h.01"/>',
  link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
  unlink: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1M4 4l16 16"/>',
  trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6"/>',
  dl: '<path d="M12 4v11M7 11l5 5 5-5M4 20h16"/>',
  print: '<path d="M7 9V3h10v6M7 17H4v-7h16v7h-3M7 14h10v7H7z"/>',
  share: '<circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="6" r="2.5"/><circle cx="18" cy="18" r="2.5"/><path d="M8.2 11l7.6-4M8.2 13l7.6 4"/>',
  folder: '<path d="M3 6h7l2 2h9v11H3z"/>',
  menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
  more: '<circle cx="5" cy="12" r="1.4"/><circle cx="12" cy="12" r="1.4"/><circle cx="19" cy="12" r="1.4"/>',
  clip: '<rect x="6" y="4" width="12" height="17" rx="2"/><path d="M9 4h6v3H9z"/>',
  attach: '<path d="M21 11.5l-8.6 8.6a5.5 5.5 0 0 1-7.8-7.8l9.2-9.2a3.7 3.7 0 0 1 5.2 5.2L9.8 17.4a1.8 1.8 0 0 1-2.6-2.6l8.5-8.5"/>', // a paperclip (Home composer Attach, board HM01)
  bell: '<path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z"/><path d="M10 20a2 2 0 0 0 4 0"/>',
  predin: '<path d="M3 12h12M10 7l5 5-5 5M21 4v16"/>',
  succout: '<path d="M3 4v16M9 12h12M16 7l5 5-5 5"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5h.01"/>',
  term: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M7 10l3 2-3 2M13 15h4"/>',
  restore: '<rect x="8" y="4" width="12" height="12" rx="1.5"/><path d="M8 8H4v12h12v-4"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"/>',
};

const ALIAS = {
  settings: 'gear', cog: 'gear',
  nav: 'tree', plan: 'layers', resources: 'users', cost: 'dollar', risk: 'shield', control: 'flag', compare: 'sort',
  exchange: 'dl', automation: 'spark', workspace: 'sliders', rows: 'panesH', left: 'chevl', right: 'chevr', down: 'chevd',
  close: 'x', float: 'panes', dens: 'sliders', expand: 'plus', collapse: 'minus',
};

// P6-like coloured glyphs: each button keeps one hue (from its key), so the same button is the same colour everywhere
const HUES = ['#2f7fd1', '#2e9e5b', '#e08a1e', '#d4493f', '#7a5bc7', '#16a0a6', '#c9a227', '#c2559a'];
// the standard for every menu bar (owner 2026-11-03): pass hueOf(key) as the button's --ic
export const hueOf = (k) => HUES[[...String(k)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % HUES.length];

// owner 2026-11-04: one colour standard for every icon. A stroke glyph with a coloured twin draws the twin; window chrome (chevrons, close, panes, menu, more, max, plus/minus) stays a line.
const COLOUR = {
  search: 'find', gantt: 'gantt', cal: 'calendar', undo: 'undo', save: 'layout-save', calc: 'schedule', level: 'level', cpm: 'trace-logic', help: 'help',
  link: 'link', unlink: 'unlink', trash: 'delete', print: 'print', folder: 'project-open', filter: 'filter', clearf: 'clearf', users: 'users', doc: 'report-run', check: 'checker',
  tree: 'wbs', org: 'obs', views: 'layout-open', clip: 'attach', attach: 'attach', bars: 'res-profile',
  peaks: 'g-peaks', trend: 'g-trend', dollar: 'g-dollar', spark: 'g-spark', sparksync: 'g-spark', play: 'g-play', pause: 'g-pause', flag: 'g-flag', clock: 'g-clock',
  bell: 'g-bell', eye: 'g-eye', key: 'g-key', lock: 'g-lock', shield: 'g-shield', history: 'g-history', info: 'g-info', alert: 'g-alert', tag: 'g-tag', note: 'g-note',
  sliders: 'g-sliders', route: 'g-route', display: 'g-display', term: 'g-term', layers: 'g-layers', share: 'g-share', pin: 'g-pin', dl: 'g-dl', redo: 'g-redo',
  predin: 'g-predin', succout: 'g-succout', restore: 'g-restore', sort: 'g-sort',
};

export function G({ n, s = 16, style, cls }) {
  const twin = COLOUR[ALIAS[n] || n];
  if (twin && P6_ICONS[twin]) n = 'p6:' + twin;
  if (String(n).startsWith('p6:')) {
    const p6Html = P6_ICONS[n.slice(3)];
    if (p6Html) return <svg className={'ic p6i' + (cls ? ' ' + cls : '')} width={s} height={s} viewBox="0 0 24 24" aria-hidden="true" style={style} dangerouslySetInnerHTML={{ __html: p6Html }} />;
  }
  const html = PATHS[ALIAS[n] || n] || PATHS.menu;
  return (
    <svg className={cls ? 'ic ' + cls : 'ic'} width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={style} dangerouslySetInnerHTML={{ __html: html }} />
  );
}
