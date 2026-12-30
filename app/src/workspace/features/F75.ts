import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts';

const descriptor: FeatureDescriptorInput = {
  id: 'F75', name: 'Portfolio: Projects Gantt, hierarchy & dashboard', category: 'compare', hotkey: 'Alt+P',
  keywords: ['portfolio', 'programme', 'projects gantt', 'pbs', 'hierarchy', 'cross-project link', 'priority', 'shared levelling', 'dashboard', 'report', 'consolidate'],
  stories: ['SP-17-22', 'SP-16-05', 'SP-11-26', 'SP-16-06', 'SP-AB-17'], size: { w: 1020, h: 720 },
  load: () => import('../windows/F75Window.tsx'),
};

export default defineFeature(descriptor) as FeatureDescriptor;
