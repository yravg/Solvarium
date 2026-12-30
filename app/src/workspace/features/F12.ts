import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts';

const descriptor: FeatureDescriptorInput = {
  id: 'F12', name: 'Export', category: 'exchange',
  keywords: ['export', 'msp', 'ms project', 'xer', 'p6', 'primavera', 'excel', 'xlsx', 'csv', 'json', 'html', 'svg', 'png', 'jpeg', 'jpg', 'pdf', 'picture', 'bitmap', 'ics', 'calendar', 'fidelity', 'round trip', 'minutes per day'],
  stories: ['SP-14-07', 'SP-14-08', 'SP-14-09', 'SP-14-10', 'SP-11-19', 'SP-AA-05', 'SP-AA-01', 'SP-05-64', 'SP-02-12', 'SP-20-30', 'SP-20-31'], size: { w: 980, h: 700 },
  load: () => import('../windows/F12Window.tsx'),
};

export default defineFeature(descriptor) as FeatureDescriptor;
