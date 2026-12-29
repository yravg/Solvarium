import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts';

// U09 Workspace presets by role and focus mode: one-click arrangements (rail items, docked windows, default view) for Planner, Scheduler,
// Cost controller, Risk analyst, Manager and Viewer; your own presets; the layout lock; focus mode (Ctrl+Alt+F, F11, Esc to leave).
const descriptor: FeatureDescriptorInput = {
  id: 'U09', name: 'Workspace presets and focus mode', category: 'workspace',
  keywords: ['preset', 'role', 'planner', 'scheduler', 'cost controller', 'risk analyst', 'manager', 'viewer', 'focus', 'layout', 'lock', 'workspace'],
  stories: ['SP-UX-09-01', 'SP-UX-09-02', 'SP-UX-09-03', 'SP-UX-09-04', 'SP-UX-09-05'],
  size: { w: 960, h: 680 }, icon: 'dock',
  load: () => import('../windows/U09Window.tsx'),
};

export default defineFeature(descriptor) as FeatureDescriptor;
