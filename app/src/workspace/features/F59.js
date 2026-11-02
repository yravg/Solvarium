import { defineFeature } from '../registry.js';

export default defineFeature({
  id: 'F59', name: 'Materials, sets and consumption / supply entries', category: 'cost',
  keywords: ['material', 'materials', 'consumption', 'supply', 'kit', 'set', 'centre', 'price', 'delivery', 'deficit', 'hammock', 'concrete', 'Ctrl+M'],
  stories: ['SP-05-12', 'SP-07-13', 'SP-18-15', 'SP-18-18', 'SP-20-18', 'SP-07-17', 'SP-AA-17'],
  size: { w: 1140, h: 720 },
  minW: 1090, // home-hub Q6: measured by scripts/audit-pane-width.mjs
  load: () => import('../windows/F59Window.jsx'),
});
