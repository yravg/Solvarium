// F159 Export center (XLG-235, design board 24): every file the add-in writes in one list, when each last ran, and the recent files of this schedule.
import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts';

const descriptor: FeatureDescriptorInput = {
  id: 'F159', name: 'Export center: every writer of the add-in, its last run and the recent files', category: 'exchange',
  keywords: ['export', 'download', 'files', 'xer', 'xlsx', 'xlsm', 'docx', 'pdf', 'pptx', 'csv', 'ekspor', 'unduh'],
  stories: ['XLG-235'], size: { w: 760, h: 640 },
  load: () => import('../windows/F159Window.tsx'),
};

export default defineFeature(descriptor) as FeatureDescriptor;
