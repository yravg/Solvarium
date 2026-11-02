import { defineFeature } from '../registry.js';

export default defineFeature({
  id: 'F58', name: 'Cost centres and derived centres', category: 'cost',
  keywords: ['cost centre', 'cost center', 'centre', 'derived', 'roll-up', 'incspend', 'incprof', 'unit cost', 'cash flow', 'formula total'],
  stories: ['SP-05-11', 'SP-08-04', 'SP-18-16', 'SP-20-19'],
  size: { w: 1100, h: 700 },
  minW: 1010, // home-hub Q6: measured by scripts/audit-pane-width.mjs
  load: () => import('../windows/F58Window.jsx'),
});
