import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts';

// U03 Left rail and navigator: icon rail (Alt+1..9, drag to reorder, badges, flyouts) and the WBS / OBS / Views / Recent navigator.
// The docked panel lives in the main layout (shell/LeftRail.jsx); this window is the same navigator as a floating or docked window.
const descriptor: FeatureDescriptorInput = {
  id: 'U03', name: 'Left rail and navigator', category: 'workspace', hotkey: 'Alt+1',
  keywords: ['navigator', 'rail', 'wbs', 'obs', 'tree', 'shortcuts', 'recent', 'views', 'pin', 'flyout'],
  stories: ['SP-UX-03-01', 'SP-UX-03-02', 'SP-UX-03-03', 'SP-UX-03-04', 'SP-UX-03-05', 'SP-UX-03-06'],
  size: { w: 340, h: 560 }, icon: 'nav',
  load: () => import('../windows/U03Window.tsx'),
};

export default defineFeature(descriptor) as FeatureDescriptor;
