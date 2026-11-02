import { defineFeature } from '../registry.js';

export default defineFeature({
  id: 'F10', name: 'Calculation report', category: 'plan',
  keywords: ['calculation', 'report', 'abort', 'warning', 'loop', 'cycle', 'overload', 'delta', 'stamp', 'F9'],
  hotkey: 'F8', stories: ['SP-06-02', 'SP-17-09', 'SP-17-38'], size: { w: 980, h: 680 }, dock: 'bottom',
  minW: 710, // home-hub Q6: measured by scripts/audit-pane-width.mjs
  load: () => import('../windows/F10Window.jsx'),
});
