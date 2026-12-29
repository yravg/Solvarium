// F118 DSV schedule (XLG-20..31): the 4 h Gantt sheet with status codes, formula links, cut-offs from a folder of books and the revision diff by stable ID. Logic: analysis/xlg/dsv*.js, workspace/logic/dsvStore.js.
import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts';

const descriptor: FeatureDescriptorInput = {
  id: 'F118', name: 'DSV schedule', category: 'control',
  keywords: ['dsv', 'diving', 'tie-in', 'gantt', '4 h', 'cut-off', 'revision', 'diff', 'baseline', 'links', 'offshore', 'kapal selam'],
  stories: ['XLG-20', 'XLG-21', 'XLG-22', 'XLG-23', 'XLG-24', 'XLG-25', 'XLG-26', 'XLG-27', 'XLG-28', 'XLG-29', 'XLG-30', 'XLG-31'], size: { w: 1200, h: 760 },
  load: () => import('../windows/F118Window.tsx'),
};

export default defineFeature(descriptor) as FeatureDescriptor;
