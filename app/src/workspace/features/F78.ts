import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts';

const descriptor: FeatureDescriptorInput = {
  id: 'F78', name: 'Expenses by cost centre (programme)', category: 'cost',
  keywords: ['expenses', 'cost centre', 'cost center', 'programme', 'portfolio', 'members', 'cash flow', 'total cost', 'derived', 'share', 'by project', 'centre matrix', 'investment', 'operation'],
  stories: [], size: { w: 1040, h: 660 },
  load: () => import('../windows/F78Window.tsx'),
};

export default defineFeature(descriptor) as FeatureDescriptor;
