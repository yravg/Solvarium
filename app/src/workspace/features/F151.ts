// F151 Revisions (Excel Gantt Studio XLG-233, design board 11): a base revision of the vessel workbook against the copy Solvarium writes now:
// bars moved, durations changed, bars added and removed, milestone deltas, and the cells that differ per sheet.
import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts';

const descriptor: FeatureDescriptorInput = {
  id: 'F151', name: 'Revisions: compare two workbook revisions', category: 'compare',
  keywords: ['excel', 'revision', 'compare', 'diff', 'workbook', 'rev', 'revisi'],
  stories: ['XLG-233'], size: { w: 760, h: 700 },
  load: () => import('../windows/F151Window.tsx'),
};

export default defineFeature(descriptor) as FeatureDescriptor;
