import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts';

const descriptor: FeatureDescriptorInput = {
  id: 'F36', name: 'Comparison', category: 'compare',
  keywords: ['compare', 'comparison', 'baseline', 'previous version', 'other project', 'differences', 'added', 'deleted', 'changed', 'variance', 'optimised', 'cpm'],
  stories: ['SP-10-11', 'SP-10-12', 'SP-AA-13', 'SP-18-24'], size: { w: 1000, h: 720 },
  load: () => import('../windows/F36Window.tsx'),
};

export default defineFeature(descriptor) as FeatureDescriptor;
