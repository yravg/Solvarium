import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts';

const descriptor: FeatureDescriptorInput = {
  id: 'F85', name: 'SolvaHealth · Health checks (DCMA 14)', category: 'control',
  keywords: ['findings', 'open ends', 'loops', 'assurance'],
  stories: ['HCK-002', 'HCK-003', 'HCK-004', 'HCK-005', 'HCK-006', 'HCK-007', 'HCK-008'], size: { w: 980, h: 660 },
  load: () => import('../windows/F85Window.tsx'),
};

export default defineFeature(descriptor) as FeatureDescriptor;
