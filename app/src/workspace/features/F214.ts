import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts';

const descriptor: FeatureDescriptorInput = {
  id: 'F214',
  name: 'EPS & Multi-Project',
  category: 'workspace',
  keywords: ['eps', 'enterprise', 'project', 'structure', 'multi-project', 'portfolio', 'rollup', 'external', 'links', 'cross-project'],
  stories: ['SLV-22', 'SLV-23', 'SLV-24', 'SLV-25', 'SLV-29'],
  size: { w: 1140, h: 720 },
  minRole: 'viewer',
  load: () => import('../windows/F214Window.tsx'),
};

export default defineFeature(descriptor) as FeatureDescriptor;
