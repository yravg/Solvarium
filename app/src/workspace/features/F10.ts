import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts';

const descriptor: FeatureDescriptorInput = {
  id: 'F10', name: 'Calculation report', category: 'plan',
  keywords: ['calculation', 'report', 'abort', 'warning', 'loop', 'cycle', 'overload', 'delta', 'stamp', 'F9'],
  hotkey: 'F8', stories: ['SP-06-02', 'SP-17-09', 'SP-17-38'], size: { w: 980, h: 680 }, dock: 'bottom',
  load: () => import('../windows/F10Window.tsx'),
};

export default defineFeature(descriptor) as FeatureDescriptor;
