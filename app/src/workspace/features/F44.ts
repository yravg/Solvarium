import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts';

const descriptor: FeatureDescriptorInput = {
  id: 'F44', name: 'Levelling results', category: 'resources',
  keywords: ['levelling', 'leveling', 'resource links', 'resource dependencies', 'rc float', 'resource critical path', 'rcp', 'delay reason', 'assignment float', 'seed'],
  stories: ['SP-06-37', 'SP-06-39', 'SP-06-41', 'SP-06-35'], size: { w: 1000, h: 720 },
  load: () => import('../windows/F44Window.tsx'),
};

export default defineFeature(descriptor) as FeatureDescriptor;
