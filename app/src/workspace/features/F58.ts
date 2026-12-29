import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts';

const descriptor: FeatureDescriptorInput = {
  id: 'F58', name: 'Cost centres and derived centres', category: 'cost',
  keywords: ['cost centre', 'cost center', 'centre', 'derived', 'roll-up', 'incspend', 'incprof', 'unit cost', 'cash flow', 'formula total'],
  stories: ['SP-05-11', 'SP-08-04', 'SP-18-16', 'SP-20-19'],
  size: { w: 1100, h: 700 },
  load: () => import('../windows/F58Window.tsx'),
};

export default defineFeature(descriptor) as FeatureDescriptor;
