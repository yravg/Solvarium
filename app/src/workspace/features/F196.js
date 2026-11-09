// F196 Period map (Intelligent Scheduling S6, docs/roadmap/intelligent-scheduling.md; board IS18): zone items x periods coloured by the status of their
// work (a 4D stand-in), play, baseline compare, and the task report per period for the selection.
import { defineFeature } from '../registry.js';

export default defineFeature({
  id: 'F196', name: 'Period map', category: 'plan',
  keywords: ['period map', '4d', 'zone', 'month', 'week', 'status', 'task report', 'generator', 'intelligent scheduling', 'peta periode', 'zona'],
  stories: ['SOLIS-064', 'SOLIS-065'], size: { w: 980, h: 680 },
  load: () => import('../windows/F196Window.jsx'),
});
