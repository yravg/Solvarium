// F104 Properties (wave B, Spider help parity): the generic properties window for resources, assignments, teams, materials, sets, centres, cost periods, links and departments. Schema: logic/propsKit.js.
import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts';

const descriptor: FeatureDescriptorInput = {
  id: 'F104', name: 'Properties', category: 'resources',
  keywords: ['properties', 'resource properties', 'assignment properties', 'material properties', 'department', 'team assignment', 'link properties', 'group properties', 'cost period', 'sifat', 'properti'],
  stories: ['HELP-WAVE-B'], size: { w: 640, h: 560 }, minRole: 'planner',
  load: () => import('../windows/F104Window.tsx'),
};

export default defineFeature(descriptor) as FeatureDescriptor;
