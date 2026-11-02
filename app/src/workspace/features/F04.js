// F04 Activity types: Duration, Productivity, Hammock, Milestone & quantity-driven scheduling. Logic: workspace/logic/activityTypes.js.
import { defineFeature } from '../registry.js';

export default defineFeature({
  id: 'F04', name: 'Activity types', category: 'plan',
  keywords: ['type', 'dph', 'duration', 'productivity', 'hammock', 'milestone', 'volume', 'unit', 'quantity', 'workload', 'scalable', 'key volume', 'level of effort', 'jenis aktivitas'],
  stories: ['SP-05-42', 'SP-05-43', 'SP-05-44', 'SP-05-45', 'SP-06-17', 'SP-06-18', 'SP-06-19', 'SP-06-20', 'SP-05-17', 'SP-05-16', 'SP-01-07', 'SP-05-52'],
  size: { w: 1240, h: 780 },
  minW: 750, // home-hub Q6: measured by scripts/audit-pane-width.mjs
  load: () => import('../windows/F04Window.jsx'),
});
