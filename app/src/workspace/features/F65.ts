import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts';

const descriptor: FeatureDescriptorInput = {
  id: 'F65', name: 'Publish', category: 'exchange',
  keywords: ['publish', 'web', 'viewer', 'html', 'offline', 'zip', 'notes', 'progress', 'upload', 'read only', 'a3', 'a1'],
  stories: ['SP-16-09', 'SP-AA-04', 'SP-16-08'], size: { w: 940, h: 700 },
  load: () => import('../windows/F65Window.tsx'),
};

export default defineFeature(descriptor) as FeatureDescriptor;
