// F123 HLV registers (XLG-65..75, 166): lift register with DAF and sign-off, pile log, hook-up tracker, SIMOPS matrix, barges, vessel pool and fuel; edits on the F122 book.
import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts';

const descriptor: FeatureDescriptorInput = {
  id: 'F123', name: 'HLV registers', category: 'resources',
  keywords: ['hlv', 'lift', 'daf', 'pile', 'hook-up', 'simops', 'barge', 'seafastening', 'fuel', 'bunker', 'vessel pool', 'angkat'],
  stories: ['XLG-65', 'XLG-66', 'XLG-67', 'XLG-68', 'XLG-69', 'XLG-70', 'XLG-71', 'XLG-72', 'XLG-73', 'XLG-74', 'XLG-75', 'XLG-166'], size: { w: 1200, h: 760 },
  load: () => import('../windows/F123Window.tsx'),
};

export default defineFeature(descriptor) as FeatureDescriptor;
