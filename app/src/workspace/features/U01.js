import { defineFeature } from '../registry.js';

// U01 Project Window: every feature of the catalog in 17 foldable groups, search, favourites, recent, health strip, role preview.
export default defineFeature({
  id: 'U01', name: 'Project Window', category: 'workspace', hotkey: 'F2',
  keywords: ['launcher', 'features', 'all screens', 'menu', 'categories', 'find', 'ctrl+alt+u'],
  stories: ['SP-UX-01-01', 'SP-UX-01-02', 'SP-UX-01-03', 'SP-UX-01-04', 'SP-UX-01-05', 'SP-UX-01-06', 'SP-UX-01-07'],
  size: { w: 1180, h: 720 }, icon: 'grid',
  load: () => import('../windows/U01Window.jsx'),
});
