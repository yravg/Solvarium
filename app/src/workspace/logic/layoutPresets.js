// The four working layouts from the mock's control bar (Today, Planner, Reviewer, Presenting).
// A preset only patches the shell panels and the ribbon. It does not touch the schedule.
export const LAYOUTS = [
  { id: 'today', collapsed: false, nav: true, bottom: true, panes: ['props', 'agent'], tab: 'gantt' },
  { id: 'planner', collapsed: true, nav: true, bottom: true, panes: ['props', 'agent'], tab: 'gantt' },
  { id: 'reviewer', collapsed: true, nav: false, bottom: false, panes: ['props', 'why', 'notes'], tab: 'gantt' },
  { id: 'presenting', collapsed: true, nav: false, bottom: false, panes: [], tab: 'gantt' },
];

export function layoutPatch(id) {
  const p = LAYOUTS.find(x => x.id === id);
  if (!p) return null;
  return {
    id: p.id,
    tab: p.tab,
    ribbon: { collapsed: p.collapsed, icons: true },
    nav: { open: p.nav, folded: false },
    bottom: { open: p.bottom, ...(p.bottom ? { tab: 'pred' } : {}) },
    insp: p.panes.length ? { open: true, folded: false, fold: [], panes: p.panes } : { open: false },
    parts: { nav: p.nav, bottom: p.bottom, ribbon: !p.collapsed, panes: p.panes },
  };
}
