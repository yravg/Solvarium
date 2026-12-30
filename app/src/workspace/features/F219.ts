import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts';

const descriptor: FeatureDescriptorInput = {
  id: 'F219',
  name: 'What-If Recovery & Delay Impact',
  category: 'risk',
  keywords: ['what-if', 'recovery', 'crash', 'fast-track', 'calendar', 'tia', 'delay', 'change order', 'fragnet', 'impact', 'simple'],
  stories: ['SMW-51', 'SMW-52', 'SMW-53', 'SMW-54', 'SMW-55', 'SMW-56', 'SMW-57'],
  size: { w: 1040, h: 680 },
  minRole: 'viewer',
  load: () => import('../windows/F219Window.tsx'),
};

export default defineFeature(descriptor) as FeatureDescriptor;
