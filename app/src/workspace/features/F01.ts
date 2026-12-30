import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts';

// F01 Activity properties: 14-page dialog (PropertyDialog shell), pinned to the selection. Open with props { id, page }.
const descriptor: FeatureDescriptorInput = {
  id: 'F01', name: 'Activity properties', category: 'plan',
  keywords: ['activity', 'properties', 'code', 'short name', 'NET', 'NLT', 'StartDir', 'FinDir', 'FactStart', 'FactFin', 'actual', 'state', 'volume', 'priority', 'duration', 'calendar', 'ALAP', 'notes', 'pin'],
  hotkey: 'Alt+Enter',
  stories: ['SP-17-16', 'SP-05-54', 'SP-17-05', 'SP-05-49', 'SP-05-14', 'SP-05-50', 'SP-05-51', 'SP-05-53', 'SP-05-01', 'SP-05-48', 'SP-05-19', 'SP-05-20', 'SP-21-03'],
  size: { w: 980, h: 640 }, minRole: 'viewer',
  load: () => import('../windows/F01Window.tsx'),
};

export default defineFeature(descriptor) as FeatureDescriptor;
