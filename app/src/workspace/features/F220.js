import { defineFeature } from '../registry.js';

export default defineFeature({
  id: 'F220',
  name: 'How-to Center',
  category: 'help',
  keywords: ['how-to', 'guide', 'user guide', 'planner', 'help', 'glossary', 'p6', 'ms project', 'spider', 'tutorial', 'docs'],
  stories: ['PUG-01', 'PUG-02', 'PUG-03'],
  size: { w: 1040, h: 680 },
  minRole: 'viewer',
  load: () => import('../windows/F220Window.jsx'),
});
