// F57 Resource periods: availability, productivity, overtime and production (cluster c05). Window: windows/F57Window.jsx; logic: logic/periods.js, logic/overtime.js.
import { defineFeature } from '../registry.js';

export default defineFeature({
  id: 'F57', name: 'Resource periods', category: 'resources',
  keywords: ['periods', 'availability', 'productivity', 'seasonal', 'overtime', 'pay tiers', 'production', 'events', 'consumption', 'leave', 'recurrence', 'periode', 'lembur'],
  stories: ['SP-07-05', 'SP-05-08', 'SP-07-06', 'SP-07-07', 'SP-20-15', 'SP-20-16'],
  size: { w: 1240, h: 740 }, minRole: 'planner',
  minW: 920, // home-hub Q6: measured by scripts/audit-pane-width.mjs
  load: () => import('../windows/F57Window.jsx'),
});
