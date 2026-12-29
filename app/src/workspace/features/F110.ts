// F110 Calculation options (AUD2-D1): progress logic, critical by total float or longest path, data date, and what the engine on screen honours.
import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts';

const descriptor: FeatureDescriptorInput = {
  id: 'F110', name: 'Calculation options', category: 'plan',
  keywords: ['calculation options', 'retained logic', 'progress override', 'actual dates', 'longest path', 'total float', 'critical path', 'data date', 'schedoptions', 'p6 options', 'opsi perhitungan'],
  stories: ['AUD2-D1'], size: { w: 820, h: 520 },
  load: () => import('../windows/F110Window.tsx'),
};

export default defineFeature(descriptor) as FeatureDescriptor;
