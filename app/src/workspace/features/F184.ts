// F184 Mods (home-hub PRD MOD-005, canvas board HM18): installed SolvaMods, on / off, tier, contribution points, permissions, errors and Safe mode.
// A window feature, so on Home it opens in the work pane (workspace/logic/homePane.js).
import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts';

const descriptor: FeatureDescriptorInput = {
  id: 'F184', name: 'Mods', category: 'automation',
  keywords: ['mods', 'mod', 'solvamods', 'solvamod', 'safe mode', 'band', 'slash', 'extension', 'mode aman'],
  stories: ['MOD-005', 'MOD-006', 'MOD-008'], size: { w: 560, h: 620 },
  load: () => import('../windows/F184Window.tsx'),
};

export default defineFeature(descriptor) as FeatureDescriptor;
