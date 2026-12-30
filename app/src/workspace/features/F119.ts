// F119 DSV logbook and charter (XLG-32..39): start-only Logbook, 24 h day check, breakdowns, Grey-area hours, charter hours and cost per category. Logic: analysis/xlg/dsvLog.js, workspace/logic/dsvStore.js.
import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts';

const descriptor: FeatureDescriptorInput = {
  id: 'F119', name: 'DSV logbook and charter', category: 'control',
  keywords: ['dsv', 'logbook', 'charter', 'standby', 'breakdown', 'day rate', 'claim', 'grey area', '24 h', 'offshore', 'log harian'],
  stories: ['XLG-32', 'XLG-33', 'XLG-34', 'XLG-35', 'XLG-36', 'XLG-37', 'XLG-38', 'XLG-39'], size: { w: 1200, h: 760 },
  load: () => import('../windows/F119Window.tsx'),
};

export default defineFeature(descriptor) as FeatureDescriptor;
