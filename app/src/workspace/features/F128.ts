// F128 DPR to schedule and downtime (Solvarium Field XLG-120..127): DPR time log as proposed Logbook rows (only a confirmed DPR is posted) and downtime by cause across vessels.
import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts';

const descriptor: FeatureDescriptorInput = {
  id: 'F128', name: 'DPR to schedule and downtime', category: 'control',
  keywords: ['dpr', 'time log', 'logbook', 'actuals', 'downtime', 'weather', 'standby', 'claim', 'waktu henti'],
  stories: ['XLG-120', 'XLG-121', 'XLG-122', 'XLG-123', 'XLG-124', 'XLG-125', 'XLG-126', 'XLG-127'], size: { w: 1000, h: 680 },
  load: () => import('../windows/F128Window.tsx'),
};

export default defineFeature(descriptor) as FeatureDescriptor;
