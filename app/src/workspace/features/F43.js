import { defineFeature } from '../registry.js';

export default defineFeature({
  id: 'F43', name: 'SolvaRisk · Analyze risks', category: 'risk',
  keywords: ['required probability', 'target', 'finish target', 'total cost target', 'value to percent', 'curve model', 'sdpm', 'triangle', 'buffer'],
  stories: ['SP-09-02', 'SP-09-03', 'SP-09-08', 'SP-09-09', 'SP-09-14'], size: { w: 980, h: 700 },
  minW: 620, // home-hub Q6: measured by scripts/audit-pane-width.mjs
  load: () => import('../windows/F43Window.jsx'),
});
