// F142 Rates to the schedule (Solvarium Field XLG-220..223): rate to duration with every basis step, line templates, P6 draft copy, Spider, AIRL and risk feeds.
import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts';

const descriptor: FeatureDescriptorInput = {
  id: 'F142', name: 'Rates to the schedule', category: 'plan',
  keywords: ['rate', 'duration', 'template', 'p6 draft', 'spider', 'airl', 'risk', 'laju ke durasi'],
  stories: ['XLG-220', 'XLG-221', 'XLG-222', 'XLG-223'], size: { w: 1000, h: 700 },
  load: () => import('../windows/F142Window.tsx'),
};

export default defineFeature(descriptor) as FeatureDescriptor;
