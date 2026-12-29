// F114 Excel sync (Excel Gantt Studio XLG-1 / XLG-2, design board 1): push a bar of the imported vessel workbook by n days, see the ripple and the
// standard-sequence notes, write the workbook back with its names and milestone sheet in step.
import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts';

const descriptor: FeatureDescriptorInput = {
  id: 'F114', name: 'Excel sync: push bars, keep the workbook in step', category: 'compare',
  keywords: ['excel', 'xlsm', 'workbook', 'vessel', 'gantt', 'push', 'sequence', 'ntp', 'name manager', 'sinkron'],
  stories: ['XLG-1', 'XLG-2', 'XLG-3', 'XLG-4', 'XLG-232'], size: { w: 1080, h: 700 },
  load: () => import('../windows/F114Window.tsx'),
};

export default defineFeature(descriptor) as FeatureDescriptor;
