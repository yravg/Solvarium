import { defineFeature } from '../registry.js';

// F02 Project shell: window title, status bar, View menu sections and window navigation keys in one place.
export default defineFeature({
  id: 'F02', name: 'Project shell', category: 'workspace',
  keywords: ['view menu', 'status bar', 'window title', 'shell', 'chrome', 'f6', 'navigation'],
  stories: ['SP-04-01', 'SP-04-02', 'SP-04-04', 'SP-04-06', 'SP-04-12', 'SP-17-08'],
  size: { w: 620, h: 600 }, icon: 'shell',
  minW: 640, // home-hub Q6: measured by scripts/audit-pane-width.mjs
  load: () => import('../windows/F02Window.jsx'),
});
