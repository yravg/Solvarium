import { defineFeature } from '../registry.js';

export default defineFeature({
  id: 'F85', name: 'Health checks: findings by severity, additional checks, review, own checks, all versions', category: 'control',
  keywords: ['health', 'checks', 'findings', 'severity', 'open ends', 'dangling', 'leads', 'loops', 'out of sequence', 'baseline', 'review', 'tenant', 'assurance report'],
  stories: ['HCK-002', 'HCK-003', 'HCK-004', 'HCK-005', 'HCK-006', 'HCK-007', 'HCK-008'], size: { w: 980, h: 660 },
  load: () => import('../windows/F85Window.jsx'),
});
