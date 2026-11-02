import { defineFeature } from '../registry.js';

export default defineFeature({
  id: 'F70', name: 'Command reference', category: 'automation',
  keywords: ['command', 'script', 'reference', 'phase', 'comparison', 'export commands', 'document', 'formula', 'reference book', 'fragnet', 'PROJMSPXMLEXPORT', 'PROJCOPYPHASEASPROJ'],
  stories: ['SP-AB-09', 'SP-AB-10', 'SP-AB-11', 'SP-AB-12', 'SP-AB-14', 'SP-AB-15', 'SP-AB-16'], size: { w: 1020, h: 720 },
  minW: 1080, // home-hub Q6: measured by scripts/audit-pane-width.mjs
  load: () => import('../windows/F70Window.jsx'),
});
