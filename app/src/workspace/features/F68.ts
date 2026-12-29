import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts';

const descriptor: FeatureDescriptorInput = {
  id: 'F68', name: 'Material balance, Material Gantt and constrained scheduling', category: 'cost',
  keywords: ['material', 'balance', 'gantt', 'histogram', 'flows', 'negative', 'constrained', 'stock', 'actual material cost', 'rcs', 'funding limit'],
  stories: ['SP-07-14', 'SP-11-23', 'SP-07-15', 'SP-07-16', 'SP-06-32'],
  size: { w: 1180, h: 760 },
  load: () => import('../windows/F68Window.tsx'),
};

export default defineFeature(descriptor) as FeatureDescriptor;
