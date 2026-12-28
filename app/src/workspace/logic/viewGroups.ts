// The View menu's twelve groups of screens (F02 SP-04-12): every table and diagram of the project, grouped as Spider's View menu groups them.
// A leaf opens a main view, a Gantt mode or a feature window; a leaf with no screen behind it stays in the menu greyed with "not available",
// so the menu never lies about what exists. Registered as ordinary View-menu sections (order 50..), one per group. Pure data + registration.
import { registerViewSection, unregisterViewSection } from './viewMenu.js';
import { CATALOG } from '../catalog.js';
import { canOpen } from '../registry.js';

export interface ViewGroupLeaf {
  tab?: string;
  gv?: 'act' | 'res' | 'tl';
  feature?: string;
  label?: string;
  na?: string;
}

export interface ViewGroupDef {
  id: string;
  items: ViewGroupLeaf[];
}

export interface ViewMenuItem {
  key: string;
  label: string;
  hint?: string;
  on?: boolean;
  disabled?: boolean;
  reason?: string;
  onClick?: () => void;
}

export interface ViewGroupContext {
  app: any;
  t: (key: string) => string;
}

// leaf = { tab } | { gv: 'act' | 'res' | 'tl' } | { feature, label? } | { na }   (label / na = a ws.vg.<slug> string)
export const VIEW_GROUPS: ViewGroupDef[] = [
  { id: 'diagrams', items: [{ tab: 'gantt', label: 'activity_gantt' }, { gv: 'res', label: 'resource_gantt' }, { feature: 'F68', label: 'material_gantt' }, { feature: 'F55', label: 'wbs_chart' }, { feature: 'F55', label: 'obs_chart' }, { feature: 'F55', label: 'activity_network' }, { feature: 'F72' }, { na: 'modelling_2d' }, { tab: 'dash', label: 'dashboard' }] },
  { id: 'activities', items: [{ tab: 'data', label: 'activities' }, { feature: 'F04' }, { feature: 'F15' }, { feature: 'F69' }, { feature: 'F01' }, { feature: 'F09' }] },
  { id: 'resources', items: [{ feature: 'F17' }, { feature: 'F14' }, { feature: 'F11' }, { feature: 'F51' }, { feature: 'F57' }, { feature: 'F57', label: 'overtime' }, { feature: 'F51', label: 'skills' }] },
  { id: 'cost', items: [{ feature: 'F32' }, { feature: 'F58' }, { na: 'cost_periods' }, { feature: 'F73' }, { feature: 'F64' }] },
  { id: 'materials', items: [{ feature: 'F59' }, { feature: 'F68' }] },
  { id: 'assignments', items: [{ feature: 'F11' }, { feature: 'F11', label: 'workload' }, { feature: 'F57', label: 'productivity' }] },
  { id: 'calendars', items: [{ feature: 'F03' }, { feature: 'F03', label: 'weeks' }, { feature: 'F03', label: 'exceptions' }] },
  { id: 'performance', items: [{ feature: 'F34' }, { feature: 'F46' }, { feature: 'F62' }, { feature: 'F34', label: 'archive' }, { feature: 'F62', label: 'trend' }] },
  { id: 'group', items: [{ feature: 'F26' }, { feature: 'F24' }, { feature: 'F20' }, { feature: 'F67' }] },
  { id: 'risk', items: [{ feature: 'F43' }, { feature: 'F66' }, { feature: 'F60' }, { feature: 'F63' }, { feature: 'F61' }] },
  { id: 'other', items: [{ feature: 'F23' }, { feature: 'F05' }, { feature: 'F36' }, { feature: 'F54' }, { feature: 'F31' }, { feature: 'F10' }, { feature: 'F19' }] },
  { id: 'structures', items: [{ feature: 'F21' }, { feature: 'F21', label: 'obs' }, { feature: 'F21', label: 'rbs' }, { feature: 'F21', label: 'mbs' }, { feature: 'F49' }] },
];
export const LEAF_COUNT: number = VIEW_GROUPS.reduce((n, g) => n + g.items.length, 0);

/** The menu items of one group: { key, label, disabled?, reason?, onClick } (the ViewMenu item shape). */
export function groupItems(group: ViewGroupDef, { app, t }: ViewGroupContext): ViewMenuItem[] {
  const feats = new Map<string, any>((app.wsFeatures ? app.wsFeatures() : []).map((f: any) => [f.id, f]));
  const short = new Map<string, string>(CATALOG.map((c: any) => [c.id, c.short || c.name]));
  const role = app.wsRole ? app.wsRole() : 'planner';
  return group.items.map((leaf, i): ViewMenuItem => {
    const key = 'vg:' + group.id + ':' + i;
    const text = leaf.label || leaf.na ? t('ws.vg.' + (leaf.label || leaf.na)) : leaf.feature ? (feats.has(leaf.feature) ? feats.get(leaf.feature).name : short.get(leaf.feature) || leaf.feature) : (leaf.tab || '');
    if (leaf.na) return { key, label: text, disabled: true, reason: t('ws.shell.not_available') };
    if (leaf.tab) return { key, label: text, on: app.state.tab === leaf.tab, onClick: () => app.setState({ tab: leaf.tab, menu: null }) };
    if (leaf.gv) return { key, label: text, onClick: () => app.setState((s: any) => ({ tab: 'gantt', menu: null, gantt: { ...(s.gantt || {}), view: leaf.gv } })) };
    const f = leaf.feature ? feats.get(leaf.feature) : null;
    if (!f) return { key, label: text, hint: leaf.feature, disabled: true, reason: t('ws.shell.not_available') };
    const g = canOpen(f, role);
    return { key, label: text, hint: leaf.feature, ...(g.ok ? {} : { disabled: true, reason: g.reason }), onClick: () => app.wsOpen(leaf.feature) };
  });
}

VIEW_GROUPS.forEach((g, i) => registerViewSection({ id: 'vg-' + g.id, order: 50 + i, title: ({ t }: { t: (k: string) => string }) => t('ws.vg.g_' + g.id), items: (ctx: ViewGroupContext) => groupItems(g, ctx) }));
export const unregisterViewGroups = (): void => { VIEW_GROUPS.forEach((g) => unregisterViewSection('vg-' + g.id)); };
