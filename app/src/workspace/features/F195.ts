// F195 Generated views (Intelligent Scheduling S5, docs/roadmap/intelligent-scheduling.md; boards IS11, IS12, IS14, IS19): line of balance by zone set,
// look-ahead grouped by fields, a user field set on the selected tasks with the generated fields, P6 activity codes and BI tables.
import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts';

const descriptor: FeatureDescriptorInput = {
  id: 'F195', name: 'Generated views', category: 'plan',
  keywords: ['line of balance', 'lob', 'look-ahead', 'lookahead', 'zone', 'subcontractor', 'activity code', 'bi', 'generator', 'intelligent scheduling', 'zona', 'kode aktivitas'],
  stories: ['SOLIS-054', 'SOLIS-062', 'SOLIS-071', 'SOLIS-075', 'SOLIS-076'], size: { w: 1000, h: 720 },
  load: () => import('../windows/F195Window.tsx'),
};

export default defineFeature(descriptor) as FeatureDescriptor;
