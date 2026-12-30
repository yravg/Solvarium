import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts';

const descriptor: FeatureDescriptorInput = {
  id: 'F209',
  name: 'Baselines Manager',
  category: 'compare',
  keywords: ['baseline', 'maintain', 'assign', 'update', 'primary', 'secondary', 'tertiary', 'evm', 'p6'],
  stories: ['PXO-41', 'PXO-42', 'PXO-43', 'PXO-44', 'PXO-45'],
  size: { w: 1020, h: 680 },
  minRole: 'viewer',
  load: () => import('../windows/F209Window.tsx'),
};

export default defineFeature(descriptor) as FeatureDescriptor;
