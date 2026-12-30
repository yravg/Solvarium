// F145 Sequence (Excel Gantt Studio XLG-233, design boards 3-4): the standard installation sequence as rules with min gaps and per-platform
// exceptions, Check now, and one break at a time resolved by a link, a note or a pull, each previewed.
import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts';

const descriptor: FeatureDescriptorInput = {
  id: 'F145', name: 'Sequence: standard sequence rules and resolving a break', category: 'compare',
  keywords: ['excel', 'sequence', 'rules', 'break', 'jacket', 'topside', 'hook-up', 'urutan'],
  stories: ['XLG-233'], size: { w: 640, h: 720 },
  load: () => import('../windows/F145Window.tsx'),
};

export default defineFeature(descriptor) as FeatureDescriptor;
