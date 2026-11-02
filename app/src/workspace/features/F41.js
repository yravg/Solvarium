import { defineFeature } from '../registry.js';

export default defineFeature({
  id: 'F41', name: 'Levelling benchmark vs Spider', category: 'help',
  keywords: ['benchmark', 'spider', 'house a', 'levelling', 'tolerance', 'psplib', 'j30', 'j120', 'goal', 'compare'],
  stories: ['SP-01-02', 'SP-06-45', 'SP-18-23', 'SP-20-13', 'SP-20-14'], size: { w: 1080, h: 720 },
  minW: 770, // home-hub Q6: measured by scripts/audit-pane-width.mjs
  load: () => import('../windows/F41Window.jsx'),
});
