import { defineFeature } from '../registry.js';

// F33 Spider discrepancy and gap register: G-01..G-20 with our status, the book / Spider / asserted table, evidence runs, engine parity notes, release-review log.
export default defineFeature({
  id: 'F33', name: 'Spider discrepancy & gap register', category: 'help',
  keywords: ['discrepancy', 'gap', 'register', 'book', 'spider', 'asserted', 'informational', 'evidence', 'parity', 'release review', 'g-18', 'test comment'],
  stories: ['SP-21-01', 'SP-21-02', 'SP-20-39', 'SP-20-40', 'SP-20-41', 'SP-20-42', 'SP-20-43', 'SP-20-46'],
  size: { w: 1100, h: 720 }, minRole: 'viewer',
  minW: 880, // home-hub Q6: measured by scripts/audit-pane-width.mjs
  load: () => import('../windows/F33Window.jsx'),
});
