import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts';

const descriptor: FeatureDescriptorInput = {
  id: 'F19', name: 'Scheduling options', category: 'plan',
  keywords: ['options', 'scheduling', 'cpm', 'scope', 'direction', 'profile', 'spider', 'p6', 'schedoptions', 'seed', 'rule', 'calculate'],
  hotkey: 'F9', stories: ['SP-17-20', 'SP-AA-10', 'SP-06-01', 'SP-06-04', 'SP-21-04', 'SP-01-01'], size: { w: 980, h: 700 },
  load: () => import('../windows/F19Window.tsx'),
};

export default defineFeature(descriptor) as FeatureDescriptor;
