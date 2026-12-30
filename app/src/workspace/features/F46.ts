import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts';

const descriptor: FeatureDescriptorInput = {
  id: 'F46', name: 'Earned value', category: 'control',
  keywords: ['earned value', 'eva', 'spi', 'cpi', 'eac', 'acwp', 'bcwp', 'bcws', 'performance factor', 'earned schedule', 'control', 'indicators'],
  stories: ['SP-08-14', 'SP-10-08', 'SP-10-09', 'SP-18-27', 'SP-20-22'], size: { w: 1100, h: 700 },
  load: () => import('../windows/F46Window.tsx'),
};

export default defineFeature(descriptor) as FeatureDescriptor;
