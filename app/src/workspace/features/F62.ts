import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts';

const descriptor: FeatureDescriptorInput = {
  id: 'F62', name: 'Trend and variance tables', category: 'control',
  keywords: ['trend', 'variance', 'trenddif', 'versions', 'milestone', 'finish trend', 'spi', 'cpi', 'bei', 'cpli', 'recreate', 'probability', 'report template'],
  stories: ['SP-05-28', 'SP-10-13', 'SP-10-10'], size: { w: 1020, h: 700 },
  load: () => import('../windows/F62Window.tsx'),
};

export default defineFeature(descriptor) as FeatureDescriptor;
