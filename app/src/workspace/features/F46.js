import { defineFeature } from '../registry.js';

export default defineFeature({
  id: 'F46', name: 'Earned value', category: 'control',
  keywords: ['earned value', 'eva', 'spi', 'cpi', 'eac', 'acwp', 'bcwp', 'bcws', 'performance factor', 'earned schedule', 'control', 'indicators'],
  stories: ['SP-08-14', 'SP-10-08', 'SP-10-09', 'SP-18-27', 'SP-20-22'], size: { w: 1100, h: 700 },
  minW: 1740, // home-hub Q6: measured by scripts/audit-pane-width.mjs
  load: () => import('../windows/F46Window.jsx'),
});
