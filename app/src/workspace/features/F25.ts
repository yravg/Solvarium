import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts';

const descriptor: FeatureDescriptorInput = {
  id: 'F25', name: 'Performance, capacity and determinism', category: 'help',
  keywords: ['performance', 'benchmark', 'timing', 'budget', 'capacity', 'limits', 'determinism', 'workers', 'storage', 'precision', '10000'],
  stories: ['SP-19-01', 'SP-19-02', 'SP-19-03', 'SP-19-07', 'SP-19-19', 'SP-06-09', 'SP-20-37', 'SP-01-06', 'SP-19-04', 'SP-19-20'], size: { w: 1040, h: 740 },
  load: () => import('../windows/F25Window.tsx'),
};

export default defineFeature(descriptor) as FeatureDescriptor;
