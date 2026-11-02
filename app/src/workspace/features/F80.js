import { defineFeature } from '../registry.js';

export default defineFeature({
  id: 'F80', name: 'SolvaScenario · Scenarios, derived schedules and bookmarks', category: 'risk',
  keywords: ['scenario', 'scenarios', 'fork', 'merge', 'review edits', 'compare', 'derived', 'outdated', 'bookmark', 'link', 'finish shift'],
  stories: ['SCN-001', 'SCN-003', 'SCN-004', 'SCN-005', 'WS-008', 'WS-009', 'GNT-022', 'UI-002'], size: { w: 900, h: 640 },
  minW: 630, // home-hub Q6: measured by scripts/audit-pane-width.mjs
  load: () => import('../windows/F80Window.jsx'),
});
