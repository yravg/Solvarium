// F39 Motion and feedback: phase keys with a 120 ms slide, the post-calculation change highlight, Ctrl+wheel zoom, playback with scrub, the calculation toast.
// The behaviours live in the Gantt; this window holds the reduced-motion switch and tries each of them.
import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts';

const descriptor: FeatureDescriptorInput = {
  id: 'F39', name: 'Motion & feedback', category: 'compare',
  keywords: ['motion', 'animation', 'reduced motion', 'toast', 'progress', 'zoom', 'playback', 'scrub', 'collapse', 'expand', 'highlight', 'flash', 'ghost'],
  stories: ['SP-17-33', 'SP-17-45', 'SP-17-46', 'SP-17-47', 'SP-17-48'],
  size: { w: 960, h: 620 },
  load: () => import('../windows/F39Window.tsx'),
};

export default defineFeature(descriptor) as FeatureDescriptor;
