import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts';

const descriptor: FeatureDescriptorInput = {
  id: 'F73', name: 'Investment analysis and payment schedule generator', category: 'cost',
  keywords: ['investment', 'npv', 'irr', 'mirr', 'payback', 'discount', 'payment', 'milestone', 'advance', 'contract value', 'PROJCALCIRR', 'PROJSETCOST'],
  stories: ['SP-08-10', 'SP-08-11', 'SP-AB-06'],
  size: { w: 1260, h: 780 },
  load: () => import('../windows/F73Window.tsx'),
};

export default defineFeature(descriptor) as FeatureDescriptor;
