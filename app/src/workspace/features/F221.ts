import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts';

const descriptor: FeatureDescriptorInput = {
  id: 'F221',
  name: 'Practice Lessons',
  category: 'help',
  keywords: ['learn', 'practice', 'lessons', 'sandbox', 'hands-on', 'tutorial', 'training', 'p6', 'beginner'],
  stories: ['LRN-01', 'LRN-02', 'LRN-03'],
  size: { w: 980, h: 660 },
  minRole: 'viewer',
  load: () => import('../windows/F221Window.tsx'),
};

export default defineFeature(descriptor) as FeatureDescriptor;
