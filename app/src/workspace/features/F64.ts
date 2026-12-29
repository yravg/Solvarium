import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts';

const descriptor: FeatureDescriptorInput = {
  id: 'F64', name: 'Funding, financing, cost of money and currencies', category: 'cost',
  keywords: ['funding', 'financing', 'cash flow', 'cost of money', 'interest', 'currency', 'exchange rate', 'NET', 'tranche', 'cost-constrained', 'expense', 'multiplier'],
  stories: ['SP-08-08', 'SP-08-09', 'SP-08-12', 'SP-08-13', 'SP-18-19', 'SP-18-21', 'SP-20-20', 'SP-20-21', 'SP-20-44', 'SP-20-45'],
  size: { w: 1180, h: 760 },
  load: () => import('../windows/F64Window.tsx'),
};

export default defineFeature(descriptor) as FeatureDescriptor;
