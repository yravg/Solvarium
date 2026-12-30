// F150 Trace (Excel Gantt Studio XLG-233, design board 10): the precedents of a milestone cell in Excel's Evaluate order past INDIRECT and the
// merged bar, and the cells that depend on it.
import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts';

const descriptor: FeatureDescriptorInput = {
  id: 'F150', name: 'Trace: precedents and dependents of a milestone formula', category: 'compare',
  keywords: ['excel', 'trace', 'precedents', 'dependents', 'evaluate', 'formula', 'lacak'],
  stories: ['XLG-233'], size: { w: 640, h: 640 },
  load: () => import('../windows/F150Window.tsx'),
};

export default defineFeature(descriptor) as FeatureDescriptor;
