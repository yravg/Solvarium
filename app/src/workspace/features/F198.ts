// F198 Drafts (WF-T06 hand-in drafts): weekly status email, monthly update narrative, basis of schedule, EoT notice letter, milestone forecast table,
// three-week look-ahead, weekly one-pager, MPR schedule section and meeting slides, written from the open schedule with every number cited;
// WF-T12: the monthly progress report, the review comments register, the response to review comments, the baseline package and the month-end close.
import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts';

const descriptor: FeatureDescriptorInput = {
  id: 'F198', name: 'Drafts: email, narrative, letter, slides', category: 'compare',
  keywords: ['draft', 'email', 'status email', 'narrative', 'basis of schedule', 'basis of update', 'eot', 'notice', 'letter', 'claim', 'milestone table', 'look-ahead', 'one-pager', 'mpr', 'monthly report', 'slides', 'meeting', 'surat', 'draf', 'laporan', 'review comments', 'comment register', 'response sheet', 'baseline package', 'month-end close'],
  stories: ['WORK-07', 'UPDATE-04', 'PLAN-16', 'CLAIMS-05', 'UPDATE-08', 'UPDATE-03', 'UPDATE-20', 'CONTROL-02', 'WORK-08', 'CONTROL-19', 'UPDATE-10', 'UPDATE-15', 'PLAN-19', 'PLAN-15', 'CONTROL-20'], size: { w: 980, h: 700 },
  load: () => import('../windows/F198Window.tsx'),
};

export default defineFeature(descriptor) as FeatureDescriptor;
