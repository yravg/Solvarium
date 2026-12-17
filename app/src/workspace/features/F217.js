import { defineFeature } from '../registry.js';

export default defineFeature({
  id: 'F217',
  name: 'Schedule Chat',
  category: 'automation',
  keywords: ['chat', 'skedy', 'agent', 'ai', 'playbooks', 'dry-run', 'diff', 'f8', 'assistant'],
  stories: ['AHR-11', 'AHR-12', 'AHR-13', 'AHR-14', 'AHR-15', 'AHR-16', 'AHR-17', 'AHR-18', 'AHR-19', 'AHR-20'],
  size: { w: 460, h: 680 },
  minRole: 'viewer',
  load: () => import('../windows/F217Window.jsx'),
});
