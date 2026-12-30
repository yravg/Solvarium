import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts';

const descriptor: FeatureDescriptorInput = {
  id: 'F54', name: 'Control cycle and change control', category: 'control',
  keywords: ['monthly', 'control log', 'control', 'corrective action', 'change request', 'baseline', 'bl2', 'truncate', 'truncation', 'close project', 'checkpoint', 'rework', 'lessons'],
  stories: ['SP-10-16', 'SP-18-28', 'SP-18-29', 'SP-20-24', 'SP-10-15', 'SP-01-04', 'SP-05-41', 'SP-10-14'], size: { w: 1080, h: 720 },
  load: () => import('../windows/F54Window.tsx'),
};

export default defineFeature(descriptor) as FeatureDescriptor;
