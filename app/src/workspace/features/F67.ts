import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts';

const descriptor: FeatureDescriptorInput = {
  id: 'F67', name: 'Measurement round', category: 'control',
  keywords: ['measurement round', 'progress round', 'distribute', 'consolidate', 'managers', 'form', 'return', 'sub-file', 'merge', 'conflict', 'web entry', 'notice', 'mobile'],
  stories: ['SP-10-05', 'SP-16-02', 'SP-18-26', 'SP-10-06'], size: { w: 1060, h: 700 },
  load: () => import('../windows/F67Window.tsx'),
};

export default defineFeature(descriptor) as FeatureDescriptor;
