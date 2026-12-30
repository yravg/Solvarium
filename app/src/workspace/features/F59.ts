import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts';

const descriptor: FeatureDescriptorInput = {
  id: 'F59', name: 'Materials, sets and consumption / supply entries', category: 'cost',
  keywords: ['material', 'materials', 'consumption', 'supply', 'kit', 'set', 'centre', 'price', 'delivery', 'deficit', 'hammock', 'concrete', 'Ctrl+M'],
  stories: ['SP-05-12', 'SP-07-13', 'SP-18-15', 'SP-18-18', 'SP-20-18', 'SP-07-17', 'SP-AA-17'],
  size: { w: 1140, h: 720 },
  load: () => import('../windows/F59Window.tsx'),
};

export default defineFeature(descriptor) as FeatureDescriptor;
