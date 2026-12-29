import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts';

// F37 Plans, limits and editions: plan catalogue, cap statement and unit, projects on the plan, downgrade preview, refusal codes with an import dry run,
// activity-cap what-if, viewer mode and the Spider edition reference. Read-only. No hotkey: the stories name none.
const descriptor: FeatureDescriptorInput = {
  id: 'F37', name: 'Plans, limits & editions', category: 'workspace',
  keywords: ['plan', 'free', 'pro', 'team', 'academic', 'limit', 'cap', 'edition', 'downgrade', 'read-only', 'entitlement', 'refusal', 'viewer', 'upgrade', 'price', 'archive'],
  stories: ['SP-02-01', 'SP-02-04', 'SP-02-05', 'SP-02-06', 'SP-02-07', 'SP-02-08', 'SP-19-14', 'SP-20-33', 'SP-21-05'],
  size: { w: 1040, h: 720 }, minRole: 'viewer',
  load: () => import('../windows/F37Window.tsx'),
};

export default defineFeature(descriptor) as FeatureDescriptor;
