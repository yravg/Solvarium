import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts';

const descriptor: FeatureDescriptorInput = {
  id: 'F80', name: 'SolvaScenario · Scenarios, derived schedules and bookmarks', category: 'risk',
  keywords: ['scenario', 'scenarios', 'fork', 'merge', 'review edits', 'compare', 'derived', 'outdated', 'bookmark', 'link', 'finish shift'],
  stories: ['SCN-001', 'SCN-003', 'SCN-004', 'SCN-005', 'WS-008', 'WS-009', 'GNT-022', 'UI-002'], size: { w: 900, h: 640 },
  load: () => import('../windows/F80Window.tsx'),
};

export default defineFeature(descriptor) as FeatureDescriptor;
