import { defineFeature } from '../registry.js';

// U06 Quick access: the floating mini toolbar over a selection, uniform context menus, Go to (Ctrl+G), Find (Ctrl+F), the breadcrumb with sibling menus,
// back and forward history and the status-bar toggles. The pieces live in workspace/kit; this window is where they are explained, switched and tried.
export default defineFeature({
  id: 'U06', name: 'Quick access: mini toolbar, context menus, go to and breadcrumbs', category: 'workspace',
  keywords: ['mini toolbar', 'context menu', 'right click', 'go to', 'find', 'breadcrumb', 'back', 'forward', 'history', 'status bar', 'snap', 'links', 'density', 'calendar days', 'selection sum', 'quick', 'ctrl+g', 'ctrl+f'],
  stories: ['SP-UX-06-01', 'SP-UX-06-02', 'SP-UX-06-03', 'SP-UX-06-04', 'SP-UX-06-05', 'SP-UX-06-06'],
  size: { w: 900, h: 700 },
  load: () => import('../windows/U06Window.jsx'),
});
