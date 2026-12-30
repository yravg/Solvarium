// F160 Activity log (XLG-235, design board 25): who changed what, exports and scenario saves of this schedule, from the undo timeline and the audit log.
import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts';

const descriptor: FeatureDescriptorInput = {
  id: 'F160', name: 'Activity log: every edit, push, export and scenario of this schedule, filter, Undo to here, CSV', category: 'control',
  keywords: ['activity log', 'log', 'audit', 'history', 'who', 'changes', 'undo', 'riwayat', 'jejak'],
  stories: ['XLG-235'], size: { w: 980, h: 640 },
  load: () => import('../windows/F160Window.tsx'),
};

export default defineFeature(descriptor) as FeatureDescriptor;
