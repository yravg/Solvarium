// F112 As-planned vs as-built (AUD2-D3): a baseline version against an update, per-activity planned vs actual dates and variances.
import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts';

const descriptor: FeatureDescriptorInput = {
  id: 'F112', name: 'As-planned vs as-built', category: 'compare',
  keywords: ['as-planned', 'as-built', 'as planned', 'as built', 'baseline', 'variance', 'slipped', 'mip 3.1', 'mip 3.2', 'rencana vs aktual'],
  stories: ['AUD2-D3'], size: { w: 1040, h: 640 },
  load: () => import('../windows/F112Window.tsx'),
};

export default defineFeature(descriptor) as FeatureDescriptor;
