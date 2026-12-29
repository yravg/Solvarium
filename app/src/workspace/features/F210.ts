import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts';

const descriptor: FeatureDescriptorInput = {
  id: 'F210',
  name: 'Curves & Periods',
  category: 'resources',
  keywords: ['curve', 'rsrccurvdata', 'financial', 'period', 'taskfin', 'trsrcfin', 'top-down', 'p6'],
  stories: ['PXO-30', 'PXO-31', 'PXO-32', 'PXO-33', 'PXO-34', 'PXO-40'],
  size: { w: 1040, h: 680 },
  minRole: 'viewer',
  load: () => import('../windows/F210Window.tsx'),
};

export default defineFeature(descriptor) as FeatureDescriptor;
