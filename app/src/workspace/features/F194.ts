// F194 Schedule generator (Intelligent Scheduling S3, docs/roadmap/intelligent-scheduling.md; boards IS03-IS08 in docs/design/is-canvas): methodology,
// zone sets, scope sets and generator options as tables, and the Generate from template wizard (input, levels, options, preview) that writes the
// schedule through api.commit; Regenerate (S4, board IS09) applies a scope change keeping ids, progress and hand edits. Logic: analysis/gen/ (generate, methodology, scopeSets, template).
import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts';

const descriptor: FeatureDescriptorInput = {
  id: 'F194', name: 'Schedule generator', category: 'plan',
  keywords: ['generate', 'generator', 'template', 'methodology', 'zone', 'zones', 'scope set', 'intelligent scheduling', 'wizard', 'metodologi', 'zona', 'templat'],
  stories: ['SOLIS-004', 'SOLIS-005', 'SOLIS-020', 'SOLIS-021', 'SOLIS-022', 'SOLIS-023', 'SOLIS-040', 'SOLIS-041', 'SOLIS-042', 'SOLIS-044', 'SOLIS-050', 'SOLIS-073'], size: { w: 1100, h: 760 },
  load: () => import('../windows/F194Window.tsx'),
};

export default defineFeature(descriptor) as FeatureDescriptor;
