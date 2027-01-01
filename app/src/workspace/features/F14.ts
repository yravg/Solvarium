// F14 Resource loading: peaks, overload window and report, histograms, resource Gantt (cluster c05). Window: windows/F14Window.tsx; logic: logic/loading.js.
import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts';

const descriptor: FeatureDescriptorInput = {
  id: 'F14', name: 'Resource loading', category: 'resources', hotkey: 'Ctrl+F8',
  keywords: ['resource loading', 'peak', 'peaks', 'overload', 'overloads', 'histogram', 'deficit', 'availability', 'resource gantt', 'centre', 'package', 'overloaded', 'beban sumber daya'],
  stories: ['SP-07-08', 'SP-06-40', 'SP-07-18', 'SP-07-19', 'SP-11-13', 'SP-20-04'],
  size: { w: 1280, h: 740 },
  load: async () => {
    const [window, { preloadAnalysisWasm }] = await Promise.all([
      import('../windows/F14Window.tsx'),
      import('../../engine/analysisWasmBridge.ts'),
    ]);
    await preloadAnalysisWasm();
    return window;
  },
};

export default defineFeature(descriptor) as FeatureDescriptor;
