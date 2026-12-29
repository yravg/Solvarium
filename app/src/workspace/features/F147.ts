// F147 Link a workbook (Excel Gantt Studio XLG-233, design board 6): pick a vessel Gantt workbook, the sheet and the layout detected on it,
// the names, milestone formulas and VBA found, then link (import) or re-link.
import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts';

const descriptor: FeatureDescriptorInput = {
  id: 'F147', name: 'Link a workbook: pick the vessel Gantt, check the layout, link', category: 'compare',
  keywords: ['excel', 'xlsm', 'link', 'import', 'workbook', 'layout', 'tautkan'],
  stories: ['XLG-233'], size: { w: 620, h: 640 },
  load: () => import('../windows/F147Window.tsx'),
};

export default defineFeature(descriptor) as FeatureDescriptor;
