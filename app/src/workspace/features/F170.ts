// F170 Dev Tools (PLG-023 / PLG-050, PRD 6.11): build an extension in the app on a sandbox clone of the open version. Logic: plugins/devtools.js,
// plugins/devEditor.js, plugins/testKit.js, plugins/buildAI.js. Hidden by the F172 policy (Dev Tools off) and for a viewer.
import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts';

const descriptor: FeatureDescriptorInput = {
  id: 'F170', name: 'Dev Tools', category: 'automation',
  keywords: ['dev tools', 'developer', 'extension', 'build', 'sdk', 'sandbox', 'test kit', 'build with ai', 'pengembang', 'ekstensi'],
  stories: ['PLG-023', 'PLG-050'], size: { w: 1180, h: 720 },
  load: () => import('../windows/F170Window.tsx'),
};

export default defineFeature(descriptor) as FeatureDescriptor;
