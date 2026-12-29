// F192 Optimize (ALICE parity G32, docs/design/optimize-canvas O-01..O-09, D-10): one screen to find, read and compare solutions for any open project.
import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts';

const descriptor: FeatureDescriptorInput = {
  id: 'F192', name: 'Optimize', category: 'plan',
  keywords: ['optimize', 'optimise', 'solutions', 'scenarios', 'scatter', 'favourite', 'compare solutions', 'cluster', 'targeted optimization', 'optimasi', 'solusi', 'skenario'],
  stories: ['ALICE-G32'], size: { w: 1100, h: 720 },
  load: () => import('../windows/F192Window.tsx'),
};

export default defineFeature(descriptor) as FeatureDescriptor;
