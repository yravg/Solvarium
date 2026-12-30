import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts';

const descriptor: FeatureDescriptorInput = {
  id: 'F16', name: 'SolvaImport · Import wizard', category: 'exchange',
  keywords: ['import', 'wizard', 'xer', 'p6', 'msp', 'xml', 'excel', 'column mapping', 'template', 'validator', 'dry run', 'undo import', 'date order', 'encoding', 'json', 'duplicate codes'],
  stories: ['SP-14-05', 'SP-17-23', 'SP-14-11', 'SP-14-02', 'SP-14-03', 'SP-14-04', 'SP-02-14', 'SP-20-32'], size: { w: 940, h: 700 },
  load: () => import('../windows/F16Window.tsx'),
};

export default defineFeature(descriptor) as FeatureDescriptor;
