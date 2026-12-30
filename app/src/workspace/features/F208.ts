import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts'; // F208 Now <-> Levelled (Simple mode, owner 2026-12-12): Skedy's levelling proposal beside the schedule in force, Apply or Reject

const descriptor: FeatureDescriptorInput = {
  id: 'F208', name: 'Now vs Levelled', category: 'compare',
  keywords: ['level', 'levelled', 'leveled', 'levelling', 'proposal', 'compare', 'simple', 'apply', 'reject', 'diratakan', 'usulan'],
  stories: ['SIMPLE-03'], size: { w: 980, h: 640 }, minRole: 'viewer',
  load: () => import('../windows/F208Window.tsx'),
};

export default defineFeature(descriptor) as FeatureDescriptor;
