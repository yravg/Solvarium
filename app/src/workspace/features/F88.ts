// F88 Workspace panes (UI-003): the split view's right-pane chooser (time-location chart, evaluation, summary, progress; the views with no window are listed as such)
// and the switches that close and reopen the left pane (grid + Gantt), and the right pane.
import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts';

const descriptor: FeatureDescriptorInput = {
  id: 'F88', name: 'Workspace panes', category: 'workspace',
  keywords: ['panes', 'split view', 'right pane', 'view chooser', 'close pane', 'time-location', 'evaluation', 'summary', 'progress', 'poap', 'map', 'combined'],
  stories: ['UI-003'], size: { w: 420, h: 460 },
  load: () => import('../windows/F88Window.tsx'),
};

export default defineFeature(descriptor) as FeatureDescriptor;
