// F88 Workspace panes (UI-003): the split view's right-pane chooser (time-location chart, evaluation, summary, progress; the views with no window are listed as such)
// and the switches that close and reopen the left pane (grid + Gantt), the right pane and the agent pane.
import { defineFeature } from '../registry.js';

export default defineFeature({
  id: 'F88', name: 'Workspace panes', category: 'workspace',
  keywords: ['panes', 'split view', 'right pane', 'view chooser', 'close pane', 'agent panel', 'time-location', 'evaluation', 'summary', 'progress', 'poap', 'map', 'combined'],
  stories: ['UI-003'], size: { w: 420, h: 460 },
  load: () => import('../windows/F88Window.jsx'),
});
