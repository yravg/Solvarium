// F143 Rate forecast and benchmark (Solvarium Field XLG-224..230): earned vs planned, rate alarm, finish by method, weekly report, actuals draft, month benchmark, vessel pairs, tender estimate, lessons and questions.
import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts';

const descriptor: FeatureDescriptorInput = {
  id: 'F143', name: 'Rate forecast and benchmark', category: 'control',
  keywords: ['forecast', 'earned', 'alarm', 'finish', 'benchmark', 'tender', 'lessons', 'prakiraan'],
  stories: ['XLG-224', 'XLG-225', 'XLG-226', 'XLG-227', 'XLG-228', 'XLG-229', 'XLG-230'], size: { w: 1000, h: 720 },
  load: () => import('../windows/F143Window.tsx'),
};

export default defineFeature(descriptor) as FeatureDescriptor;
