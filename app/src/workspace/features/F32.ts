import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts';

const descriptor: FeatureDescriptorInput = {
  id: 'F32', name: 'Cost components, entries and calculation', category: 'cost',
  keywords: ['cost', 'component', 'entry', 'formula', 'discount', 'capitalisation', 'income', 'time-phased', 'profile', 'planned', 'actual', 'F8', 'periods', 'reserve'],
  stories: ['SP-05-10', 'SP-08-01', 'SP-08-02', 'SP-08-03', 'SP-08-05', 'SP-08-06', 'SP-AA-16', 'SP-18-20', 'SP-08-15'],
  size: { w: 1140, h: 740 },
  load: () => import('../windows/F32Window.tsx'),
};

export default defineFeature(descriptor) as FeatureDescriptor;
