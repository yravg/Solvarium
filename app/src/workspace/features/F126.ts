// F126 Field reports: inbox and review (Solvarium Field XLG-100..104, XLG-118..119): Inbox: every file of the field-report folder classified by name and folder, personal-data files excluded. Review: extracted values in 7 queues, decision with a reason and audit trail.
import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts';

const descriptor: FeatureDescriptorInput = {
  id: 'F126', name: 'Field reports: inbox and review', category: 'exchange',
  keywords: ['field', 'dpr', 'mom', 'inbox', 'review', 'twin', 'signed', 'laporan lapangan'],
  stories: ['XLG-100', 'XLG-101', 'XLG-102', 'XLG-103', 'XLG-104', 'XLG-118', 'XLG-119'], size: { w: 1000, h: 680 },
  load: () => import('../windows/F126Window.tsx'),
};

export default defineFeature(descriptor) as FeatureDescriptor;
