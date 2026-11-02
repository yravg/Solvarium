// F69 Interruptible activities & work interruption stages. Logic: workspace/logic/interruptions.js; engine: timeCpm.js fitContinuous,
// spiderRsc.js placeSplit (both gated by the activity flags and the project's interruption option).
import { defineFeature } from '../registry.js';

export default defineFeature({
  id: 'F69', name: 'Interruptions', category: 'plan',
  keywords: ['interruption', 'interruptible', 'split', 'continuous work', 'stages', 'pause', 'restrict interruptions', 'split bar', 'interupsi'],
  stories: ['SP-05-15', 'SP-05-24', 'SP-06-24', 'SP-06-25', 'SP-06-26', 'SP-18-11', 'SP-20-12'],
  size: { w: 1220, h: 780 },
  minW: 600, // home-hub Q6: measured by scripts/audit-pane-width.mjs
  load: () => import('../windows/F69Window.jsx'),
});
