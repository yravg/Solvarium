// F174 Community: the channel page (PRD docs/plans/extensions-community.prd.md 7.2, board Community). Channels, status tabs, search, Follow, New post. Data: community/client.js.
import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts';

const descriptor: FeatureDescriptorInput = {
  id: 'F174', name: 'Community', category: 'help',
  keywords: ['community', 'forum', 'ask', 'question', 'channel', 'feature request', 'bug report', 'repro pack', 'showcase', 'release notes', 'discussion'],
  stories: ['COM-002'], size: { w: 1080, h: 700 }, minRole: 'viewer',
  load: () => import('../windows/F174Window.tsx'),
};

export default defineFeature(descriptor) as FeatureDescriptor;
