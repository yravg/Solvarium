import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts';

const descriptor: FeatureDescriptorInput = {
  id: 'F63', name: 'Targets, buffers and trends', category: 'risk',
  keywords: ['critical schedule', 'target finish', 'buffer', 'consumption', 'trend', 're-create trends', 'copy as new project', 'sdpm'],
  stories: ['SP-09-07', 'SP-09-04', 'SP-09-05', 'SP-18-31', 'SP-20-27'], size: { w: 1000, h: 700 },
  load: () => import('../windows/F63Window.tsx'),
};

export default defineFeature(descriptor) as FeatureDescriptor;
