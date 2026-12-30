import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts';

const descriptor: FeatureDescriptorInput = {
  id: 'F220',
  name: 'How-to Center',
  category: 'help',
  keywords: ['how-to', 'guide', 'user guide', 'planner', 'help', 'glossary', 'p6', 'ms project', 'spider', 'tutorial', 'docs'],
  stories: ['PUG-01', 'PUG-02', 'PUG-03'],
  size: { w: 1040, h: 680 },
  minRole: 'viewer',
  load: () => import('../windows/F220Window.tsx'),
};

export default defineFeature(descriptor) as FeatureDescriptor;
