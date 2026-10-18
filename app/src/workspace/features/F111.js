// F111 Out-of-sequence progress (AUD2-D2): links whose successor progressed before the relationship allows, with click-to-Gantt.
import { defineFeature } from '../registry.js';

export default defineFeature({
  id: 'F111', name: 'Out-of-sequence progress', category: 'control',
  keywords: ['out-of-sequence', 'out of sequence', 'oos', 'progress', 'actual dates', 'logic violation', 'retained logic', 'di luar urutan'],
  stories: ['AUD2-D2'], size: { w: 820, h: 560 },
  load: () => import('../windows/F111Window.jsx'),
});
