import { defineFeature } from '../registry.js';

// U07 Drag and drop everywhere: a file on the window, a resource chip onto a bar, rows re-ordered and re-parented, the bar edge and link handle (F22), an activity
// into Notes or the Agent, windows between docks (U02). Every drop is one undo step, Esc cancels, each drag has a keyboard alternative.
export default defineFeature({
  id: 'U07', name: 'Drag and drop everywhere', category: 'workspace',
  keywords: ['drag', 'drop', 'drag and drop', 'import file', 'resource chip', 'assign', 're-order', 're-parent', 'wbs', 'mention', 'notes', 'undo', 'keyboard alternative', 'seret', 'lepas'],
  stories: ['SP-UX-07-01', 'SP-UX-07-02', 'SP-UX-07-03', 'SP-UX-07-04', 'SP-UX-07-05', 'SP-UX-07-06'],
  size: { w: 940, h: 700 },
  load: () => import('../windows/U07Window.jsx'),
});
