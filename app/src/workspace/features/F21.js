// F21 WBS / phases & additional structures (OBS, RBS, MBS). Logic: workspace/logic/structures.js; window: windows/F21Window.jsx.
import { defineFeature } from '../registry.js';

export default defineFeature({
  id: 'F21', name: 'Structures', category: 'plan',
  keywords: ['wbs', 'phase', 'phases', 'obs', 'rbs', 'mbs', 'structure', 'breakdown', 'roll-up', 'enclose', 'expand to level', 'responsible', 'struktur'],
  stories: ['SP-05-55', 'SP-05-56', 'SP-05-57', 'SP-05-58', 'SP-05-59', 'SP-05-25', 'SP-04-14', 'SP-AA-26', 'SP-11-24', 'SP-18-06'],
  size: { w: 1260, h: 820 },
  minW: 870, // home-hub Q6: measured by scripts/audit-pane-width.mjs
  load: () => import('../windows/F21Window.jsx'),
});
