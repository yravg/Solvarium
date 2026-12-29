// F152 Scenarios from chat (XLG-234, Solvarium for Excel add-in): chat what-ifs as scenarios: the thread, the scenarios in this book, Compare selected and Write selected to the workbook. Logic: logic/chatWire.js chatWire.
import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts';

const descriptor: FeatureDescriptorInput = {
  id: 'F152', name: 'Scenarios from chat', category: 'compare',
  keywords: ['scenario', 'what if', 'what-if', 'chat', 'compare', 'skenario', 'obrolan'],
  stories: ['XLG-234'], size: { w: 560, h: 720 },
  load: () => import('../windows/F152Window.tsx'),
};

export default defineFeature(descriptor) as FeatureDescriptor;
