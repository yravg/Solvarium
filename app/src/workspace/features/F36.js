import { defineFeature } from '../registry.js';

export default defineFeature({
  id: 'F36', name: 'Comparison', category: 'compare',
  keywords: ['compare', 'comparison', 'baseline', 'previous version', 'other project', 'differences', 'added', 'deleted', 'changed', 'variance', 'optimised', 'cpm'],
  stories: ['SP-10-11', 'SP-10-12', 'SP-AA-13', 'SP-18-24'], size: { w: 1000, h: 720 },
  minW: 860, // home-hub Q6: measured by scripts/audit-pane-width.mjs
  load: () => import('../windows/F36Window.jsx'),
});
