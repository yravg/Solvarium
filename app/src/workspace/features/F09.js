import { defineFeature } from '../registry.js';

// F09 Table: activities / links / resources / calendars / assignments on one windowed table with a field chooser, modifiers and inline editing.
export default defineFeature({
  id: 'F09', name: 'Table', category: 'compare',
  keywords: ['table', 'columns', 'select fields', 'field chooser', 'modifier', 'remaining', 'actual', 'baseline', 'difference', 'autofit', 'inline edit', 'selection', 'sum', 'links', 'assignments', 'resources', 'calendars'],
  hotkey: 'Alt+T', // Ctrl+Shift+T is the browser's reopen-tab key (not catchable)
  stories: ['SP-11-08', 'SP-17-04', 'SP-17-19', 'SP-17-34', 'SP-11-09', 'SP-12-01', 'SP-17-26', 'SP-17-40', 'SP-05-02'],
  size: { w: 1180, h: 640 }, minRole: 'viewer',
  minW: 1000, // home-hub Q6: measured by scripts/audit-pane-width.mjs
  load: () => import('../windows/F09Window.jsx'),
});
