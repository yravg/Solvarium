import { defineFeature } from '../registry.js';

// F37 Plans, limits and editions: plan catalogue, cap statement and unit, projects on the plan, downgrade preview, refusal codes with an import dry run,
// activity-cap what-if, viewer mode and the Spider edition reference. Read-only. No hotkey: the stories name none.
export default defineFeature({
  id: 'F37', name: 'Plans, limits & editions', category: 'workspace',
  keywords: ['plan', 'free', 'pro', 'team', 'academic', 'limit', 'cap', 'edition', 'downgrade', 'read-only', 'entitlement', 'refusal', 'viewer', 'upgrade', 'price', 'archive'],
  stories: ['SP-02-01', 'SP-02-04', 'SP-02-05', 'SP-02-06', 'SP-02-07', 'SP-02-08', 'SP-19-14', 'SP-20-33', 'SP-21-05'],
  size: { w: 1040, h: 720 }, minRole: 'viewer',
  minW: 610, // home-hub Q6: measured by scripts/audit-pane-width.mjs
  load: () => import('../windows/F37Window.jsx'),
});
