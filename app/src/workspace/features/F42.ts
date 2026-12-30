import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts';

// F42 Guided tutorials: the first-project tutorial with asserted values, workflow gallery, House A walk, FinMat import report and the six persona entry points.
// No hotkey of its own: the keys the walkthroughs name (F9, F8, Ctrl+F8) belong to other features.
const descriptor: FeatureDescriptorInput = {
  id: 'F42', name: 'Guided tutorials, workflow gallery & persona entry points', category: 'help',
  keywords: ['tutorial', 'guided', 'first project', 'walkthrough', 'workflow', 'gallery', 'persona', 'planner', 'viewer', 'house a', 'finmat', 'learn', 'onboarding', 'replay'],
  stories: ['SP-18-01', 'SP-18-22', 'SP-18-32', 'SP-01-11'],
  size: { w: 1100, h: 720 }, minRole: 'viewer',
  load: async () => {
    const [window, { preloadIoWasm }] = await Promise.all([
      import('../windows/F42Window.tsx'),
      import('../../engine/ioWasmBridge.ts'),
    ]);
    await preloadIoWasm();
    return window;
  },
};

export default defineFeature(descriptor) as FeatureDescriptor;
