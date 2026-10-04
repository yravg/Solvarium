import { defineFeature } from '../registry.js';

export default defineFeature({
  id: 'F84', name: 'Schedule changes, critical path comparison and search', category: 'compare',
  keywords: ['change column', 'delta', 'ghost bar', 'fragnet', 'tie-in', 'finish shift', 'critical path comparison', 'search', 'codes', 'roles', 'effort', 'cost'],
  stories: ['GNT-004', 'GNT-005', 'GNT-012', 'GNT-014', 'GNT-015', 'GNT-016', 'GNT-017', 'GNT-019', 'GNT-020', 'GNT-021', 'GNT-022'], size: { w: 980, h: 660 },
  load: () => import('../windows/F84Window.jsx'),
});
