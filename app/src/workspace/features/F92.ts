import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts';

// F92 Help pages (A-05): the four pages behind the Help menu entries Hotkeys, API description, What's new and Support, as tabs of one window.
// The pages link to the screens that hold the content (F28, F30, F70, F38) rather than copying it. Open to every role.
const descriptor: FeatureDescriptorInput = {
  id: 'F92', name: 'Help pages: hotkeys, API description, what\'s new, support', category: 'help',
  keywords: ['help', 'hotkeys', 'api description', 'whats new', 'release highlights', 'support', 'diagnostics', 'version', 'copy diagnostics', 'contact'],
  stories: ['UI-A-05'], size: { w: 760, h: 560 }, minRole: 'viewer',
  load: () => import('../windows/F92Window.tsx'),
};

export default defineFeature(descriptor) as FeatureDescriptor;
