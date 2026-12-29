import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts';

// F20 Selector bar (object view, structure, layout, time scale, phase, level) and the layout manager; also embedded (compact) on the F09 table.
const descriptor: FeatureDescriptorInput = {
  id: 'F20', name: 'Selector bar and layouts', category: 'compare',
  keywords: ['selector', 'object view', 'structure', 'WBS', 'OBS', 'code', 'layout', 'save layout', 'load layout', 'publish', 'time scale', 'level', 'phase', 'configuration'],
  hotkey: 'Ctrl+Shift+L',
  stories: ['SP-11-04', 'SP-17-24', 'SP-12-07', 'SP-05-30', 'SP-18-05'],
  size: { w: 1100, h: 600 }, minRole: 'viewer',
  load: () => import('../windows/F20Window.tsx'),
};

export default defineFeature(descriptor) as FeatureDescriptor;
