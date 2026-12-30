import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts';

// U05 Bottom panel: calculation report, problems, undo and logbook, resources, EVA, console and notes in one dock under the main view.
// Docked in the main layout (shell/BottomPanel.jsx, Ctrl+J); this window is the same panel as a floating or docked window.
const descriptor: FeatureDescriptorInput = {
  id: 'U05', name: 'Bottom panel', category: 'workspace', hotkey: 'Ctrl+J',
  keywords: ['bottom panel', 'report', 'problems', 'log', 'logbook', 'console', 'resources', 'eva', 'earned value', 'notes', 'calculation report', 'warnings'],
  stories: ['SP-UX-05-01', 'SP-UX-05-02', 'SP-UX-05-03', 'SP-UX-05-04', 'SP-UX-05-05', 'SP-UX-05-06'],
  size: { w: 760, h: 380 }, icon: 'rows',
  load: () => import('../windows/U05Window.tsx'),
};

export default defineFeature(descriptor) as FeatureDescriptor;
