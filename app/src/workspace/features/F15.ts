// F15 Links table & link properties (lags, volume lags, double links). Logic: workspace/logic/links.js; window: windows/F15Window.tsx.
import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts';

const descriptor: FeatureDescriptorInput = {
  id: 'F15', name: 'Links', category: 'plan',
  keywords: ['link', 'links', 'relationship', 'predecessor', 'successor', 'lag', 'volume lag', 'double link', 'lag calendar', 'driving', 'cycle', 'broken', 'tautan'],
  stories: ['SP-05-22', 'SP-06-14', 'SP-AA-14', 'SP-06-11', 'SP-06-12', 'SP-06-13', 'SP-05-23', 'SP-18-08', 'SP-20-08', 'SP-20-09', 'SP-06-15'],
  size: { w: 1260, h: 800 },
  load: () => import('../windows/F15Window.tsx'),
};

export default defineFeature(descriptor) as FeatureDescriptor;
