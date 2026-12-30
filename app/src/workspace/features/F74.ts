import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts';

const descriptor: FeatureDescriptorInput = {
  id: 'F74', name: 'Users, access rights, notifications & chat', category: 'automation', hotkey: 'Alt+U',
  keywords: ['users', 'access rights', 'matrix', 'viewer', 'invite', 'e-mail', 'notification', 'chat', 'thread', 'audit', 'security', 'organisation', 'group work', 'roles'],
  stories: ['SP-05-31', 'SP-16-01', 'SP-AA-21', 'SP-01-10', 'SP-19-10', 'SP-04-15', 'SP-AB-18', 'SP-16-03', 'SP-16-04', 'SP-04-16'], size: { w: 1020, h: 720 },
  load: () => import('../windows/F74Window.tsx'),
};

export default defineFeature(descriptor) as FeatureDescriptor;
