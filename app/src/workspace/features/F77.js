import { defineFeature } from '../registry.js';

export default defineFeature({
  id: 'F77', name: 'Cost and material periods', category: 'cost',
  keywords: ['periods', 'cost per period', 'material per period', 'month', 'week', 'quarter', 'year', 'actual', 'planned', 'data date', 'pivot', 'cost component periods', 'material periods'],
  stories: [], size: { w: 1000, h: 640 },
  minW: 700, // home-hub Q6: measured by scripts/audit-pane-width.mjs
  load: () => import('../windows/F77Window.jsx'),
});
