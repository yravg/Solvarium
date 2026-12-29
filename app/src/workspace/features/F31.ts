import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts';

const descriptor: FeatureDescriptorInput = {
  id: 'F31', name: 'Undo list and logbook', category: 'control',
  keywords: ['undo', 'redo', 'history', 'logbook', 'audit', 'steps', 'revert', 'journal'],
  stories: ['SP-17-39', 'SP-AA-06', 'SP-05-38'], size: { w: 880, h: 620 },
  load: () => import('../windows/F31Window.tsx'),
};

export default defineFeature(descriptor) as FeatureDescriptor;
