// F125 PLV registers (XLG-89..95): pipe tally with heat search, cargo and shipments, crossings, A&R log, heads, deliverables, punch and handover; edits on the F124 book.
import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts';

const descriptor: FeatureDescriptorInput = {
  id: 'F125', name: 'PLV registers', category: 'resources',
  keywords: ['plv', 'pipe tally', 'heat', 'cargo', 'shipment', 'crossing', 'a&r', 'abandon', 'pipeline head', 'handover', 'punch', 'pipa'],
  stories: ['XLG-89', 'XLG-90', 'XLG-91', 'XLG-92', 'XLG-93', 'XLG-94', 'XLG-95'], size: { w: 1200, h: 760 },
  load: () => import('../windows/F125Window.tsx'),
};

export default defineFeature(descriptor) as FeatureDescriptor;
