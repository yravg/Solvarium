// F98 Risk results: the four dialogs of the Risk menu (set project values from Monte Carlo, import three scenarios, export three scenarios, delete risk results).
// Opened from the Risk menu with props { dlg }. Board S-04 of the scripts console mock.
import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts';

const descriptor: FeatureDescriptorInput = {
  id: 'F98', name: 'Risk results', category: 'risk',
  keywords: ['risk results', 'set project values', 'monte carlo percentile', 'import three scenarios', 'export three scenarios', 'delete risk results', 'PROJDELRISK', 'PROJSETOPTPROJ', 'PROJSETPESSPROJ'],
  size: { w: 640, h: 560 },
  load: () => import('../windows/F98Window.tsx'),
};

export default defineFeature(descriptor) as FeatureDescriptor;
