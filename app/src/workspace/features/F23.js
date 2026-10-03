import { defineFeature } from '../registry.js';

export default defineFeature({
  id: 'F23', name: 'Project properties', category: 'plan',
  keywords: ['project', 'properties', 'header', 'data date', 'target finish', 'deadline', 'critical threshold', 'calendar', 'new project', 'risk classes'],
  stories: ['SP-05-33', 'SP-17-21', 'SP-18-03', 'SP-05-34'], size: { w: 860, h: 640 },
  load: () => import('../windows/F23Window.jsx'),
});
