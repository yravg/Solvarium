import { defineFeature } from '../registry.js';

export default defineFeature({
  id: 'F211',
  name: 'Global Change',
  category: 'automation',
  keywords: ['global', 'change', 'if', 'then', 'else', 'bulk', 'dry-run', 'diff', 'p6'],
  stories: ['PXO-56'],
  size: { w: 1040, h: 680 },
  minRole: 'viewer',
  load: () => import('../windows/F211Window.jsx'),
});
