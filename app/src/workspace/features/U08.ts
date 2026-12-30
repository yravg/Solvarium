import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts';

// U08 Multi-project workspace: the document tabs above the workspace (workspace/quick/DocTabs.jsx) switch between open projects and versions;
// this window shows two of them read-only side by side with difference markers, a change count and linked scroll / selection. It opens in the
// centre dock (it replaces the main view, "Main view" brings it back), from the tab menu, by dropping a tab on the workspace, or from the palette.
const descriptor: FeatureDescriptorInput = {
  id: 'U08', name: 'Side-by-side versions', category: 'workspace', dock: 'center',
  keywords: ['multi project', 'tabs', 'split', 'side by side', 'compare', 'baseline', 'versions', 'documents'],
  stories: ['SP-UX-08-01', 'SP-UX-08-02', 'SP-UX-08-03', 'SP-UX-08-04', 'SP-UX-08-05'],
  size: { w: 1100, h: 640 }, icon: 'tabs',
  load: () => import('../windows/U08Window.tsx'),
};

export default defineFeature(descriptor) as FeatureDescriptor;
