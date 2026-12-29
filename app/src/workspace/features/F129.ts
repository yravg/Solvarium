// F129 POB, actions and gates (Solvarium Field XLG-128..139): POB against beds without identity data, the action register from MOMs, the MWS chain of certificates before installs.
import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts';

const descriptor: FeatureDescriptorInput = {
  id: 'F129', name: 'POB, actions and gates', category: 'control',
  keywords: ['pob', 'beds', 'certificate', 'action', 'mom', 'mws', 'coa', 'gate', 'handover', 'gerbang'],
  stories: ['XLG-128', 'XLG-129', 'XLG-130', 'XLG-131', 'XLG-132', 'XLG-133', 'XLG-134', 'XLG-135', 'XLG-136', 'XLG-137', 'XLG-138', 'XLG-139'], size: { w: 1000, h: 680 },
  load: () => import('../windows/F129Window.tsx'),
};

export default defineFeature(descriptor) as FeatureDescriptor;
