// F122 HLV book (XLG-60..64, 76..79, 165): hourly Gantt in three layers, legacy midnight files, period close, print plan, reissue control, dashboard tiles. Logic: analysis/xlg/hlv*.js, workspace/logic/fieldBooks.js.
import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts';

const descriptor: FeatureDescriptorInput = {
  id: 'F122', name: 'HLV book', category: 'control',
  keywords: ['hlv', 'heavy lift', 'vessel', 'gantt', 'hourly', 'dpr', 'period', 'cut-off', 'reissue', 'print', 'offshore', 'kapal'],
  stories: ['XLG-60', 'XLG-61', 'XLG-62', 'XLG-63', 'XLG-64', 'XLG-76', 'XLG-77', 'XLG-78', 'XLG-79', 'XLG-165'], size: { w: 1200, h: 760 },
  load: () => import('../windows/F122Window.tsx'),
};

export default defineFeature(descriptor) as FeatureDescriptor;
