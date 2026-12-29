// F11 Assignments grid and productivity / workload calculator (cluster c05). Window: windows/F11Window.tsx; logic: logic/resModel.js, assignCalc.js, resize.js.
import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts';

const descriptor: FeatureDescriptorInput = {
  id: 'F11', name: 'Assignments grid', category: 'resources',
  keywords: ['assignment', 'assignments', 'number', 'load', 'prod', 'productivity', 'workload', 'calculator', 'norm', 'type key', 'variable', 'team', 'resource-hours', 'penugasan'],
  stories: ['SP-05-05', 'SP-07-09', 'SP-07-10', 'SP-07-12', 'SP-06-21', 'SP-06-23', 'SP-18-17', 'SP-20-17', 'SP-AA-18'],
  size: { w: 1220, h: 700 }, minRole: 'planner',
  load: () => import('../windows/F11Window.tsx'),
};

export default defineFeature(descriptor) as FeatureDescriptor;
