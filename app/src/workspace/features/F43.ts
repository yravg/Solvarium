import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts';

const descriptor: FeatureDescriptorInput = {
  id: 'F43', name: 'SolvaRisk · Analyze risks', category: 'risk',
  keywords: ['required probability', 'target', 'finish target', 'total cost target', 'value to percent', 'curve model', 'sdpm', 'triangle', 'buffer'],
  stories: ['SP-09-02', 'SP-09-03', 'SP-09-08', 'SP-09-09', 'SP-09-14'], size: { w: 980, h: 700 },
  load: () => import('../windows/F43Window.tsx'),
};

export default defineFeature(descriptor) as FeatureDescriptor;
