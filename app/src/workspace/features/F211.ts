import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts';

const descriptor: FeatureDescriptorInput = {
  id: 'F211',
  name: 'Global Change',
  category: 'automation',
  keywords: ['global', 'change', 'if', 'then', 'else', 'bulk', 'dry-run', 'diff', 'p6'],
  stories: ['PXO-56'],
  size: { w: 1040, h: 680 },
  minRole: 'viewer',
  load: () => import('../windows/F211Window.tsx'),
};

export default defineFeature(descriptor) as FeatureDescriptor;
