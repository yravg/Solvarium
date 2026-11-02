import { defineFeature } from '../registry.js';

export default defineFeature({
  id: 'F71', name: 'Script editor, library & recorder', category: 'automation', hotkey: 'Alt+E',
  keywords: ['script', 'editor', 'macro', 'recorder', 'record', 'library', 'proposal', 'step', 'favourite', 'monthly control', 'nightly', 'batch', 'completion'],
  stories: ['SP-15-01', 'SP-15-02', 'SP-15-10', 'SP-15-11', 'SP-15-08', 'SP-15-09', 'SP-AA-08', 'SP-15-12', 'SP-18-33'], size: { w: 1020, h: 720 },
  minW: 670, // home-hub Q6: measured by scripts/audit-pane-width.mjs
  load: () => import('../windows/F71Window.jsx'),
});
