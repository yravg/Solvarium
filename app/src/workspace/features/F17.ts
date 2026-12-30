// F17 Resource master table and resource properties (flags, centres, sub-views) (cluster c05). Window: windows/F17Window.tsx; logic: logic/resMaster.js.
import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts';

const descriptor: FeatureDescriptorInput = {
  id: 'F17', name: 'Resource master table', category: 'resources',
  keywords: ['resource', 'resources', 'master', 'properties', 'quantity', 'calendar', 'cost per hour', 'flags', 'peak', 'aggregate', 'use in scheduling', 'centre', 'centres', 'pool', 'notify', 'sumber daya'],
  stories: ['SP-07-01', 'SP-05-04', 'SP-AA-15', 'SP-07-04', 'SP-05-09', 'SP-18-13'],
  size: { w: 1340, h: 740 }, minRole: 'viewer',
  load: () => import('../windows/F17Window.tsx'),
};

export default defineFeature(descriptor) as FeatureDescriptor;
