// F189 Contract: the Agreement, milestones with liquidated damages, Exhibit A scope, Exhibit C schedule requirements, LD exposure and notices,
// linked to the schedule (docs/requirements/contract-tab.prd.md). Logic: analysis/contract/. Also the body of the Contract header tab (App.jsx).
import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts';

const descriptor: FeatureDescriptorInput = {
  id: 'F189', name: 'Contract', category: 'control',
  keywords: ['contract', 'agreement', 'liquidated damages', 'ld', 'delay damages', 'exhibit a', 'exhibit c', 'scope of work', 'work time schedule', 'notice', 'eot', 'extension of time', 'fidic', 'nec4', 'kontrak', 'denda'],
  stories: ['CT-S1', 'CT-S2', 'CT-S3', 'CT-S4', 'CT-S5', 'CT-S6', 'CT-S7', 'CT-S8'], size: { w: 1080, h: 720 },
  load: () => import('../windows/F189Window.tsx'),
};

export default defineFeature(descriptor) as FeatureDescriptor;
