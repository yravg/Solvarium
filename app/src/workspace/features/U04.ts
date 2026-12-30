import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts';

// U04 Context inspector: follows the selection; properties with quick edits, Why? trace, notes, agent and resource loading.
// Docked on the right of the main layout (shell/InspectorPanel.jsx, Alt+I); this window is the same inspector torn off.
const descriptor: FeatureDescriptorInput = {
  id: 'U04', name: 'Context inspector', category: 'workspace', hotkey: 'Alt+I',
  keywords: ['inspector', 'properties', 'selection', 'quick edit', 'why', 'notes', 'loading', 'right panel', 'context'],
  stories: ['SP-UX-04-01', 'SP-UX-04-02', 'SP-UX-04-03', 'SP-UX-04-04', 'SP-UX-04-05', 'SP-UX-04-06'],
  size: { w: 380, h: 560 }, icon: 'rows',
  load: () => import('../windows/U04Window.tsx'),
};

export default defineFeature(descriptor) as FeatureDescriptor;
