import { defineFeature } from '../registry.js';

// F49 User fields and formulas (safe expression language, no eval): definitions, formula editor, batch fill, change values, renames, roll-ups.
export default defineFeature({
  id: 'F49', name: 'User fields and formulas', category: 'plan',
  keywords: ['user field', 'formula', 'expression', 'enum', 'signal', 'roll-up', 'sum to phase', 'batch fill', 'change values', 'rename field', 'alternative name', 'activity codes', 'discipline', 'switch', 'cost component'],
  hotkey: 'Alt+R',
  stories: ['SP-12-02', 'SP-12-03', 'SP-12-04', 'SP-12-08', 'SP-05-26', 'SP-18-04', 'SP-AA-22'],
  size: { w: 1120, h: 660 }, minRole: 'viewer',
  load: () => import('../windows/F49Window.jsx'),
});
