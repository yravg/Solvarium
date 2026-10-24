// F178 Solver challenge (COM-010, PRD docs/plans/extensions-community.prd.md 7.3): priority rules on PSPLIB j30 / j120 and the construction demo, a board every reader replays to the same ranking.
import { defineFeature } from '../registry.js';

export default defineFeature({
  id: 'F178', name: 'Solver challenge', category: 'help',
  keywords: ['solver challenge', 'leaderboard', 'priority rule', 'psplib', 'j30', 'j120', 'benchmark', 'tantangan', 'papan peringkat'],
  stories: ['COM-010'], size: { w: 860, h: 620 }, minRole: 'viewer',
  load: () => import('../windows/F178Window.jsx'),
});
