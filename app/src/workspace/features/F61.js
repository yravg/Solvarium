// F61 Switch & trigger activities (decision branches, risk events). Logic: workspace/logic/switches.js + analysis/parity/branches.js.
import { defineFeature } from '../registry.js';

export default defineFeature({
  id: 'F61', name: 'Switch & Trigger', category: 'plan',
  keywords: ['switch', 'trigger', 'decision', 'branch', 'cancelled', 'risk event', 'probability', 'most likely schedule', 'formula', 'alternative'],
  stories: ['SP-05-46', 'SP-05-47', 'SP-06-27', 'SP-06-28', 'SP-09-11', 'SP-18-07', 'SP-20-07', 'SP-03-05'],
  size: { w: 1260, h: 820 },
  minW: 790, // home-hub Q6: measured by scripts/audit-pane-width.mjs
  load: () => import('../windows/F61Window.jsx'),
});
