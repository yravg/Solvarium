// F140 Vessel profiles (Solvarium Field XLG-207..214): versioned vessel library with curves traced to their DPR rows, close-out import, one report per day, checks, taxonomy, remarks and synthetic export.
import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts';

const descriptor: FeatureDescriptorInput = {
  id: 'F140', name: 'Vessel profiles', category: 'exchange',
  keywords: ['vessel profile', 'production rate', 'library', 'close-out', 'curve', 'dpr', 'taxonomy', 'profil kapal'],
  stories: ['XLG-207', 'XLG-208', 'XLG-209', 'XLG-210', 'XLG-211', 'XLG-212', 'XLG-213', 'XLG-214'], size: { w: 1000, h: 700 },
  load: () => import('../windows/F140Window.tsx'),
};

export default defineFeature(descriptor) as FeatureDescriptor;
