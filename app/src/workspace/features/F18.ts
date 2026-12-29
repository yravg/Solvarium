import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts';

const descriptor: FeatureDescriptorInput = {
  id: 'F18', name: 'Resource-constrained scheduling options', category: 'resources',
  keywords: ['level', 'levelling', 'leveling', 'rcs', 'rsc', 'priority', 'optimization', 'budget', 'resources to level', 'Ctrl+F9'],
  hotkey: 'Ctrl+F9', stories: ['SP-06-29', 'SP-06-36', 'SP-06-30', 'SP-06-33', 'SP-06-34', 'SP-06-42', 'SP-06-43', 'SP-06-44', 'SP-06-31', 'SP-05-18'], size: { w: 900, h: 680 },
  load: () => import('../windows/F18Window.tsx'),
};

export default defineFeature(descriptor) as FeatureDescriptor;
