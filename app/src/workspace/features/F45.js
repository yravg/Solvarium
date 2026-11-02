import { defineFeature } from '../registry.js';

export default defineFeature({
  id: 'F45', name: 'Interchange fidelity', category: 'exchange',
  keywords: ['fidelity', 'interchange', 'round trip', 'carried', 'lost', 'sprj', 'sdoc', 'ifc', '4d', 'matrix', 'spider only attributes', 'native format'],
  stories: ['SP-01-03', 'SP-02-13', 'SP-AD-03', 'SP-19-11', 'SP-02-11', 'SP-21-07'], size: { w: 980, h: 720 },
  minW: 710, // home-hub Q6: measured by scripts/audit-pane-width.mjs
  load: () => import('../windows/F45Window.jsx'),
});
