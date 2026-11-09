// F198 Drafts (WF-T06 hand-in drafts): weekly status email, monthly update narrative, basis of schedule, EoT notice letter, milestone forecast table,
// three-week look-ahead, weekly one-pager, MPR schedule section and meeting slides, written from the open schedule with every number cited.
import { defineFeature } from '../registry.js';

export default defineFeature({
  id: 'F198', name: 'Drafts: email, narrative, letter, slides', category: 'compare',
  keywords: ['draft', 'email', 'status email', 'narrative', 'basis of schedule', 'basis of update', 'eot', 'notice', 'letter', 'claim', 'milestone table', 'look-ahead', 'one-pager', 'mpr', 'monthly report', 'slides', 'meeting', 'surat', 'draf', 'laporan'],
  stories: ['WORK-07', 'UPDATE-04', 'PLAN-16', 'CLAIMS-05', 'UPDATE-08', 'UPDATE-03', 'UPDATE-20', 'CONTROL-02', 'WORK-08'], size: { w: 980, h: 700 },
  load: () => import('../windows/F198Window.jsx'),
});
