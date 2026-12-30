// F124 PLV book (XLG-80..88, 96..99): KP Gantt, lay log close-out, day rate, zero-joint shifts, S-curve, vessel time, sign-off. Logic: analysis/xlg/plv*.js, workspace/logic/fieldBooks.js.
import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts';

const descriptor: FeatureDescriptorInput = {
  id: 'F124', name: 'PLV book', category: 'control',
  keywords: ['plv', 'pipelay', 'pipeline', 'kp', 'lay log', 'joints', 'day rate', 'standby', 's-curve', 'vessel time', 'offshore', 'pipa'],
  stories: ['XLG-80', 'XLG-81', 'XLG-82', 'XLG-83', 'XLG-84', 'XLG-85', 'XLG-86', 'XLG-87', 'XLG-88', 'XLG-96', 'XLG-97', 'XLG-98', 'XLG-99'], size: { w: 1200, h: 760 },
  load: () => import('../windows/F124Window.tsx'),
};

export default defineFeature(descriptor) as FeatureDescriptor;
