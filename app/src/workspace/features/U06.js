import { defineFeature } from '../registry.js';

// U06 Quick access: the mini toolbar over a selection, uniform context menus, Go to / Find, the breadcrumb, back / forward and the quick
// toggles are always on (workspace/quick/QuickAccess.jsx); this window holds their switches, the history and their shortcuts.
export default defineFeature({
  id: 'U06', name: 'Quick access', category: 'workspace',
  keywords: ['mini toolbar', 'context menu', 'right click', 'go to', 'find', 'breadcrumb', 'history', 'back', 'forward', 'selection'],
  stories: ['SP-UX-06-01', 'SP-UX-06-02', 'SP-UX-06-03', 'SP-UX-06-04', 'SP-UX-06-05', 'SP-UX-06-06'],
  size: { w: 820, h: 560 }, icon: 'check',
  load: () => import('../windows/U06Window.jsx'),
});
