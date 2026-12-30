// F120 DSV dashboard and S-curve (XLG-40..49): live Dashboard blocks and DPR text, stale typed values, spool counts, S-curve with forecast. Logic: analysis/xlg/dsvDash.js, workspace/logic/dsvStore.js.
import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts';

const descriptor: FeatureDescriptorInput = {
  id: 'F120', name: 'DSV dashboard and S-curve', category: 'control',
  keywords: ['dsv', 'dashboard', 's-curve', 'dpr', 'progress', 'forecast', 'spools', 'stale', 'kurva s', 'offshore'],
  stories: ['XLG-40', 'XLG-41', 'XLG-42', 'XLG-43', 'XLG-44', 'XLG-45', 'XLG-46', 'XLG-47', 'XLG-48', 'XLG-49'], size: { w: 1200, h: 760 },
  load: () => import('../windows/F120Window.tsx'),
};

export default defineFeature(descriptor) as FeatureDescriptor;
