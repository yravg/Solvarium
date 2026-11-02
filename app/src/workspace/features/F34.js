import { defineFeature } from '../registry.js';

export default defineFeature({
  id: 'F34', name: 'Performance Input', category: 'control',
  keywords: ['performance', 'progress', 'input', 'percent complete', 'actuals', 'archive', 'apply', 'data date', 'material cost', 'volume', 'remaining'],
  stories: ['SP-10-01', 'SP-17-18', 'SP-10-02', 'SP-10-03', 'SP-10-07', 'SP-20-23', 'SP-05-13', 'SP-10-04', 'SP-AA-20'], size: { w: 1180, h: 700 },
  minW: 1940, // home-hub Q6: measured by scripts/audit-pane-width.mjs
  load: () => import('../windows/F34Window.jsx'),
});
