// F90 PlanLab parity: every PlanLab feature we know of, marked Existing / Partial / Missing / Added now, with an Open button to the screen that holds it,
// a status filter, the backlog of what is missing, and a small runner under each feature added with this tab. Data: workspace/logic/planlabFeatures.js.
// Also the body of the "PlanLab parity" header tab (App.jsx), so the tab and the window are the same component.
import { defineFeature } from '../registry.js';

export default defineFeature({
  id: 'F90', name: 'PlanLab parity', category: 'workspace',
  keywords: ['planlab', 'parity', 'features', 'matrix', 'missing', 'existing', 'partial', 'backlog', 'compare', 'gap', 'decision delay', 'shift', 'mobilisation', 'reporting age', 'scenario rank'],
  stories: ['PL-PARITY'], size: { w: 980, h: 680 },
  minW: 660, // home-hub Q6: measured by scripts/audit-pane-width.mjs
  load: () => import('../windows/F90Window.jsx'),
});
