import { defineFeature } from '../registry.js';

export default defineFeature({
  id: 'F218',
  name: 'Simple Workflows & Progress Update',
  category: 'control',
  keywords: ['progress', 'weekly', 'update', 'data date', 'lookahead', 'look-ahead', '2w', '3w', '6w', 'out-of-sequence', 'simple'],
  stories: ['SMW-44', 'SMW-45', 'SMW-46', 'SMW-47', 'SMW-48', 'SMW-49', 'SMW-50'],
  size: { w: 1040, h: 680 },
  minRole: 'viewer',
  load: () => import('../windows/F218Window.jsx'),
});
