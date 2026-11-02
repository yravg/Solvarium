import { defineFeature } from '../registry.js';

// F27 Glossary: Spider / P6 / MSP / SchedMate terms, constraint and data-date rules, import-warning terms, one name per concept.
export default defineFeature({
  id: 'F27', name: 'Glossary & Spider / P6 / MSP term mapping', category: 'help',
  keywords: ['glossary', 'term', 'dictionary', 'spider', 'p6', 'primavera', 'msp', 'reserve', 'hammock', 'phase', 'constraint', 'snet', 'fnlt', 'data date', 'target finish', 'identity', 'indonesian'],
  stories: ['SP-00-04', 'SP-AD-01', 'SP-AD-02', 'SP-AD-04', 'SP-00-05'],
  size: { w: 1100, h: 720 }, minRole: 'viewer',
  minW: 730, // home-hub Q6: measured by scripts/audit-pane-width.mjs
  load: () => import('../windows/F27Window.jsx'),
});
