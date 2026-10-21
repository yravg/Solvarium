// F133 Exhibit C (XLG-183..186, board 65): automatic and manual compliance checks with evidence, the submission calendar, the 60-day look-ahead with
// its A4 Excel export. Logic: analysis/xlg/excChecks.js (Rust contract.rs).
import { defineFeature } from '../registry.js';

export default defineFeature({
  id: 'F133', name: 'Exhibit C', category: 'control',
  keywords: ['exhibit c', 'compliance', 'check', 'exc4', 'evidence', 'submission calendar', 'look-ahead', 'dwts', 'manual check', 'kepatuhan'],
  stories: ['XLG-183', 'XLG-184', 'XLG-185', 'XLG-186'], size: { w: 1180, h: 760 },
  load: () => import('../windows/F133Window.jsx'),
});
