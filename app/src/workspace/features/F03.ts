// F03 Calendars table & calendar editor (weeks and exceptions). Logic: workspace/logic/calendarBook.js; window: windows/F03Window.tsx.
import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts';

const descriptor: FeatureDescriptorInput = {
  id: 'F03', name: 'Calendars', category: 'plan',
  keywords: ['calendar', 'calendars', 'week', 'weeks', 'holiday', 'exception', 'shift', 'working time', 'main calendar', 'resource calendar', 'overlap', '24 hour', 'minute', 'kalender', 'libur'],
  stories: ['SP-05-60', 'SP-05-61', 'SP-05-62', 'SP-05-63', 'SP-17-17', 'SP-AA-19', 'SP-18-09', 'SP-20-11', 'SP-06-03'],
  size: { w: 1140, h: 760 },
  load: () => import('../windows/F03Window.tsx'),
};

export default defineFeature(descriptor) as FeatureDescriptor;
