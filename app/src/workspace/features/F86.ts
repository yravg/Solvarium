import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts';

const descriptor: FeatureDescriptorInput = {
  id: 'F86', name: 'Skills: wiki-page skills in a sandbox, routines and overnight research', category: 'automation',
  keywords: ['skill', 'skills', 'sandbox', 'routine', 'overnight', 'research', 'optimiser', 'annealer', 'airl', 'trigger', 'audit', 'approval'],
  stories: ['SKL-001', 'SKL-002', 'SKL-003', 'SKL-004', 'SKL-005', 'SKL-006', 'SKL-010', 'SKL-011', 'SKL-012', 'AST-008', 'AGT-005', 'AGT-020', 'AGT-021'], size: { w: 940, h: 660 },
  load: () => import('../windows/F86Window.tsx'),
};

export default defineFeature(descriptor) as FeatureDescriptor;
