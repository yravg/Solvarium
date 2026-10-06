// Named ribbon/header presets (owner request, 2026-10-05): one click sets navigation mode, density, the KPI strip,
// the Acumen Fuse strip and the ribbon's own collapsed state together, instead of four separate controls.
// Pure data + one apply function; UI is the Layout popover (shell/HeaderNav.jsx).
import { getPanels } from './panels.js';
import { setFuse } from './fusePref.js';
import { setRibbon } from './ribbonPref.js';

export const RIBBON_PRESETS = [
  // Full ribbon: today's default — grouped nav, comfortable density, KPI tiles open, ribbon expanded, Fuse strip off.
  { id: 'full', labelKey: 'ws.hdr.preset_full', header: { nav: 'groups', density: 'comfortable', kpi: 'open' }, fuse: false, ribbon: { collapsed: false, menusHidden: false } },
  // Compact: grouped nav, tight density, KPI as one line, ribbon collapsed to its tab row (peek on hover/focus).
  { id: 'compact', labelKey: 'ws.hdr.preset_compact', header: { nav: 'groups', density: 'compact', kpi: 'line' }, fuse: false, ribbon: { collapsed: true, menusHidden: false } },
  // Classic: flat tab row (pre-grouping layout) plus the Spider/Acumen Fuse tab strip under it, comfortable density.
  { id: 'classic', labelKey: 'ws.hdr.preset_classic', header: { nav: 'tabs', density: 'comfortable', kpi: 'open' }, fuse: true, ribbon: { collapsed: false, menusHidden: false } },
];

export function applyRibbonPreset(id) {
  const p = RIBBON_PRESETS.find(x => x.id === id); if (!p) return;
  getPanels().patch('header', p.header);
  setFuse(p.fuse);
  setRibbon(p.ribbon);
}
