// F06 Float, drag and criticality columns: the review window (threshold, basis, units, DRAG calendar, worked examples, consistency of the two CPMs).
// The columns themselves live in the Gantt table (analysis/gantt/spiderCols.js); this window is where their semantics are chosen and checked.
import { defineFeature } from '../registry.js';

export default defineFeature({
  id: 'F06', name: 'Float, drag & criticality', category: 'compare',
  keywords: ['float', 'reserve', 'drag', 'critical', 'threshold', 'flex', 'super', 'free float', 'total float', 'negative float', 'NET', 'NLT'],
  stories: ['SP-06-05', 'SP-06-06', 'SP-06-07', 'SP-06-08', 'SP-18-12', 'SP-20-05', 'SP-05-21'],
  size: { w: 1040, h: 640 },
  minW: 920, // home-hub Q6: measured by scripts/audit-pane-width.mjs
  load: () => import('../windows/F06Window.jsx'),
});
