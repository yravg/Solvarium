// F149 NTP milestones (Excel Gantt Studio XLG-233, design board 9): every milestone formula computed for the schedule on screen against the
// cached value, moved cells, and a step by step explanation of a picked cell.
import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts';

const descriptor: FeatureDescriptorInput = {
  id: 'F149', name: 'NTP milestones: the milestone sheet computed, cell by cell', category: 'compare',
  keywords: ['excel', 'ntp', 'milestone', 'formula', 'indirect', 'merge', 'tonggak'],
  stories: ['XLG-233'], size: { w: 720, h: 700 },
  load: () => import('../windows/F149Window.tsx'),
};

export default defineFeature(descriptor) as FeatureDescriptor;
