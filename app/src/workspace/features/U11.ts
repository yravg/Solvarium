import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts';

// U11 Activity centre: running jobs with progress and Cancel, finished jobs with Undo, notifications with deep links, the save state,
// Do not disturb and Clear all. It opens from the bell in the status bar; opening this entry does the same.
const descriptor: FeatureDescriptorInput = {
  id: 'U11', name: 'Activity centre', category: 'workspace',
  keywords: ['activity', 'jobs', 'background', 'progress', 'cancel', 'notifications', 'bell', 'toast', 'save state', 'do not disturb', 'monte carlo'],
  stories: ['SP-UX-11-01', 'SP-UX-11-02', 'SP-UX-11-03', 'SP-UX-11-04', 'SP-UX-11-05'],
  icon: 'bell',
  open: (api) => (api as { app: { setState: (s: Record<string, unknown>) => void } }).app.setState({ menu: 'activity', exportOpen: false, twOpen: false }),
};

export default defineFeature(descriptor) as FeatureDescriptor;
