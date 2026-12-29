import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts';

const descriptor: FeatureDescriptorInput = {
  id: 'F66', name: 'SolvaRisk · Risk analysis (Monte Carlo)', category: 'risk',
  keywords: ['monte carlo', 'risk', 'simulation', 'tornado', 'risk gantt', 'trigger chart', 'common risks', 'p80', 'criticality', 'seed', 'set project values', 'sdpm'],
  hotkeys: ['F8'], // Spider's Setup key: matched by the window while it is open (the global F8 is F10's Costs)
  stories: ['SP-09-10', 'SP-09-12', 'SP-09-13', 'SP-11-25', 'SP-AA-12', 'SP-AA-24'], size: { w: 1060, h: 740 },
  load: () => import('../windows/F66Window.tsx'),
};

export default defineFeature(descriptor) as FeatureDescriptor;
