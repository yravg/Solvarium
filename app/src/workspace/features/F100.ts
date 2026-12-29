// F100 Execute script: the two small dialogs of Action > Script (Execute script from file, Execute script from project). Opened from the Action menu with props { dlg }.
// Board S-05 of the scripts console mock. A run opens F71 and runs there.
import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts';

const descriptor: FeatureDescriptorInput = {
  id: 'F100', name: 'Execute script', category: 'automation',
  keywords: ['execute script', 'run script', 'script from file', 'script from project', 'run favourite', 'spd'],
  size: { w: 600, h: 520 },
  load: () => import('../windows/F100Window.tsx'),
};

export default defineFeature(descriptor) as FeatureDescriptor;
