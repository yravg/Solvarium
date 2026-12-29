// F22 Gantt interactions: drag bars (NET), Alt-drag duration, draw links, styled tooltip, double-click and context menus on the Gantt.
// The gestures are in views/GanttInteract.jsx; this window switches them on and off, documents them and shows what the role may do.
import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts';

const descriptor: FeatureDescriptorInput = {
  id: 'F22', name: 'Gantt interactions', category: 'compare',
  keywords: ['drag', 'bar', 'link', 'draw link', 'tooltip', 'context menu', 'right click', 'double click', 'NET', 'duration', 'Alt-drag', 'undo'],
  stories: ['SP-17-27', 'SP-17-28', 'SP-17-29', 'SP-06-16', 'SP-17-31', 'SP-11-22', 'SP-17-32', 'SP-20-35', 'SP-17-44', 'SP-11-21'],
  size: { w: 980, h: 640 },
  load: () => import('../windows/F22Window.tsx'),
};

export default defineFeature(descriptor) as FeatureDescriptor;
