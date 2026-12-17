import { defineFeature } from '../registry.js';

export default defineFeature({
  id: 'F212',
  name: 'Engine Benchmark',
  category: 'control',
  keywords: ['benchmark', 'performance', 'cpm', 'levelling', 'xer', 'throughput', 'baseline', 'harness', 'speed'],
  stories: ['ITEM-131'],
  size: { w: 1080, h: 700 },
  minRole: 'viewer',
  load: () => import('../windows/F212Window.jsx'),
});
