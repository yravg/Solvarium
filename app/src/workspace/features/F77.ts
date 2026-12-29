import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts';

const descriptor: FeatureDescriptorInput = {
  id: 'F77', name: 'Cost and material periods', category: 'cost',
  keywords: ['periods', 'cost per period', 'material per period', 'month', 'week', 'quarter', 'year', 'actual', 'planned', 'data date', 'pivot', 'cost component periods', 'material periods'],
  stories: [], size: { w: 1000, h: 640 },
  load: () => import('../windows/F77Window.tsx'),
};

export default defineFeature(descriptor) as FeatureDescriptor;
