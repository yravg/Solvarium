import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts';

// F29 About, platform, offline and privacy settings: stamp, release notes, single-file size meter, delivery forms, offline ZIP and naming rule,
// offline status, supported platforms, telemetry (off) and the crash-report opt-in. No hotkey: the stories name none.
const descriptor: FeatureDescriptorInput = {
  id: 'F29', name: 'About, platform, offline & privacy settings', category: 'workspace',
  keywords: ['about', 'version', 'commit', 'data format', 'release notes', 'changelog', 'single file', 'size', 'budget', 'offline', 'zip', 'platform', 'windows', 'macos', 'linux', 'privacy', 'telemetry', 'crash report', 'analytics'],
  stories: ['SP-01-09', 'SP-02-02', 'SP-19-08', 'SP-19-09', 'SP-19-15', 'SP-19-21', 'SP-00-03'],
  size: { w: 1000, h: 700 }, minRole: 'viewer',
  load: () => import('../windows/F29Window.tsx'),
};

export default defineFeature(descriptor) as FeatureDescriptor;
