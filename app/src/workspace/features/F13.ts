import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts';

const descriptor: FeatureDescriptorInput = {
  id: 'F13', name: 'Spider tables (TSV)', category: 'exchange',
  keywords: ['spider', 'tsv', 'tab text', 'tables', 'relational', 'import', 'export', 'lossless', 'schema', 'appendix c', 'date order', 'encoding', 'createprojfile', 'migration'],
  stories: ['SP-14-01', 'SP-02-10', 'SP-05-65', 'SP-05-66', 'SP-05-67', 'SP-05-68', 'SP-14-06', 'SP-AB-03', 'SP-05-69', 'SP-20-28', 'SP-20-29', 'SP-18-34'], size: { w: 960, h: 680 },
  load: () => import('../windows/F13Window.tsx'),
};

export default defineFeature(descriptor) as FeatureDescriptor;
