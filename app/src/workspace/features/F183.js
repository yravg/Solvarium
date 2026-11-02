// F183 Agent team (canvas S24): Skedy leads, the specialists of agent/roster.js work. Reached from the Assist ribbon on the Agent page.
import { defineFeature } from '../registry.js';

export default defineFeature({
  id: 'F183', name: 'Agent team', category: 'automation',
  keywords: ['skedy', 'agent', 'agents', 'team', 'specialist', 'roster', 'tim', 'agen', 'spesialis'],
  stories: ['S24'], size: { w: 980, h: 640 },
  load: () => import('../windows/F183Window.jsx'),
});
