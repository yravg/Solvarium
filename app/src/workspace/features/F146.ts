// F146 Write back (Excel Gantt Studio XLG-233, design board 5): every cell the save writes into the linked workbook (merged bars, names,
// milestone cells) with before, after and why, and Save and download (the same save as F114).
import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts';

const descriptor: FeatureDescriptorInput = {
  id: 'F146', name: 'Write back: preview the cells Solvarium writes, save the workbook', category: 'compare',
  keywords: ['excel', 'xlsm', 'write back', 'save', 'diff', 'names', 'ntp', 'tulis'],
  stories: ['XLG-233'], size: { w: 760, h: 680 },
  load: () => import('../windows/F146Window.tsx'),
};

export default defineFeature(descriptor) as FeatureDescriptor;
