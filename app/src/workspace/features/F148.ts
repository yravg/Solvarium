// F148 Names (Excel Gantt Studio XLG-233, design board 7): the Name Manager entries of the linked workbook against the copy Solvarium writes:
// follows its bar, kept, orphan, outside the Gantt, with the milestone cells that read each name.
import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts';

const descriptor: FeatureDescriptorInput = {
  id: 'F148', name: 'Names: which bar each Name Manager entry follows', category: 'compare',
  keywords: ['excel', 'name manager', 'names', 'defined name', 'bar', 'nama'],
  stories: ['XLG-233'], size: { w: 680, h: 680 },
  load: () => import('../windows/F148Window.tsx'),
};

export default defineFeature(descriptor) as FeatureDescriptor;
