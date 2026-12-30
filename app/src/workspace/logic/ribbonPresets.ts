// Named ribbon/header presets (owner request, 2026-10-05): one click sets navigation mode, density, the KPI strip,
// the Acumen Fuse strip and the ribbon's own collapsed state together, instead of four separate controls.
// Pure data + one apply function; UI is the Layout popover (shell/HeaderNav.jsx).
import { getPanels } from './panels.js';
import { setFuse } from './fusePref.ts';
import { setRibbon } from './ribbonPref.js';

export interface RibbonPresetHeader {
  nav: 'groups' | 'tabs' | string;
  density: 'comfortable' | 'compact' | string;
  kpi: 'open' | 'line' | string;
}

export interface RibbonPresetSpec {
  id: 'full' | 'compact' | 'classic';
  labelKey: string;
  tipKey: string;
  header: RibbonPresetHeader;
  fuse: boolean;
  ribbon: { collapsed: boolean; menusHidden: boolean };
}

export const RIBBON_PRESETS: readonly RibbonPresetSpec[] = [
  // Full ribbon: today's default — grouped nav, comfortable density, KPI tiles open, ribbon expanded, Fuse strip on.
  { id: 'full', labelKey: 'ws.hdr.preset_full', tipKey: 'ws.hdr.preset_full_tip', header: { nav: 'groups', density: 'comfortable', kpi: 'open' }, fuse: true, ribbon: { collapsed: false, menusHidden: false } },
  // Compact: grouped nav, tight density, KPI as one line, ribbon collapsed to its tab row (peek on hover/focus).
  { id: 'compact', labelKey: 'ws.hdr.preset_compact', tipKey: 'ws.hdr.preset_compact_tip', header: { nav: 'groups', density: 'compact', kpi: 'line' }, fuse: false, ribbon: { collapsed: true, menusHidden: false } },
  // Classic: flat tab row (pre-grouping layout) plus the Spider/Acumen Fuse tab strip under it, comfortable density.
  { id: 'classic', labelKey: 'ws.hdr.preset_classic', tipKey: 'ws.hdr.preset_classic_tip', header: { nav: 'tabs', density: 'comfortable', kpi: 'open' }, fuse: true, ribbon: { collapsed: false, menusHidden: false } },
];

export function activeRibbonPreset(h: Partial<RibbonPresetHeader> | null | undefined, fuse: unknown, rp?: { collapsed?: boolean } | null): RibbonPresetSpec['id'] | null {
  if (!h) return null;
  const p = RIBBON_PRESETS.find(x => (
    h.nav === x.header.nav &&
    h.density === x.header.density &&
    h.kpi === x.header.kpi &&
    !!fuse === x.fuse &&
    (x.header.nav === 'tabs' || !rp || !!rp.collapsed === !!x.ribbon.collapsed)
  ));
  return p ? p.id : null;
}

export function applyRibbonPreset(id: string): void {
  const p = RIBBON_PRESETS.find(x => x.id === id); if (!p) return;
  getPanels().patch('header', p.header);
  setFuse(p.fuse);
  setRibbon(p.ribbon);
}
