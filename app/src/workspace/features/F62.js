import { defineFeature } from '../registry.js';

export default defineFeature({
  id: 'F62', name: 'Trend and variance tables', category: 'control',
  keywords: ['trend', 'variance', 'trenddif', 'versions', 'milestone', 'finish trend', 'spi', 'cpi', 'bei', 'cpli', 'recreate', 'probability', 'report template'],
  stories: ['SP-05-28', 'SP-10-13', 'SP-10-10'], size: { w: 1020, h: 700 },
  minW: 650, // home-hub Q6: measured by scripts/audit-pane-width.mjs
  load: () => import('../windows/F62Window.jsx'),
});
