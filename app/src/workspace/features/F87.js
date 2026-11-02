import { defineFeature } from '../registry.js';

export default defineFeature({
  id: 'F87', name: 'Knowledge base: wiki pages, cited facts, conflicts, errata and specification links', category: 'automation',
  keywords: ['knowledge', 'wiki', 'page', 'source', 'citation', 'conflict', 'errata', 'specification', 'minutes', 'document'],
  stories: ['KB-001', 'KB-002', 'KB-003', 'KB-004', 'KB-005', 'KB-006'], size: { w: 900, h: 640 },
  minW: 630, // home-hub Q6: measured by scripts/audit-pane-width.mjs
  load: () => import('../windows/F87Window.jsx'),
});
