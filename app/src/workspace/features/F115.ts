// F115 Workbook viewer (Excel Gantt Studio XLG-5, design board 2): the imported vessel workbook as Solvarium writes it now, read-only, with the
// cells changed since the import and the milestone cells Solvarium computed shaded.
import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts';

const descriptor: FeatureDescriptorInput = {
  id: 'F115', name: 'Workbook viewer: the vessel workbook as Solvarium writes it', category: 'compare',
  keywords: ['excel', 'xlsm', 'workbook', 'viewer', 'sheet', 'formula', 'ntp', 'gridcraft', 'penampil'],
  stories: ['XLG-5'], size: { w: 1100, h: 720 },
  load: () => import('../windows/F115Window.tsx'),
};

export default defineFeature(descriptor) as FeatureDescriptor;
