// F200 Reviews: the review and sign-off workflow (REV-01, docs/handoff/review-workflow.md). A document, a baseline or a proposed schedule
// change moves through named steps signed by people, in revision cycles, with a revision history, an audit trail and the version history.
import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts';

const descriptor: FeatureDescriptorInput = {
  id: 'F200', name: 'Reviews and sign-off', category: 'control',
  keywords: ['review', 'approval', 'approve', 'sign', 'sign-off', 'signoff', 'signature', 'workflow', 'transmittal', 'revision', 'baseline approval', 'change approval', 'version history', 'tinjauan', 'persetujuan', 'tanda tangan'],
  stories: ['REV-01'], size: { w: 1180, h: 780 },
  load: () => import('../windows/F200Window.tsx'),
};

export default defineFeature(descriptor) as FeatureDescriptor;
