// F113 TIA wizard (AUD2-D4): updates + delay events with fragnets -> completion delta (wd, cd), became critical, AACE 29R-03 MIP 3.6 / 3.7.
import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts';

const descriptor: FeatureDescriptorInput = {
  id: 'F113', name: 'TIA wizard', category: 'compare',
  keywords: ['tia', 'time impact analysis', 'window analysis', 'windows', 'fragnet', 'eot', 'extension of time', 'delay', 'claim', 'mip 3.6', 'mip 3.7', '29r-03', 'aace'],
  stories: ['AUD2-D4'], size: { w: 1040, h: 700 },
  load: () => import('../windows/F113Window.tsx'),
};

export default defineFeature(descriptor) as FeatureDescriptor;
