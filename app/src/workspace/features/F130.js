// F130 Contract dates (XLG-167..173, boards 61-62): CD register, NTP register and key dates, CD history, scope tree with struck items, one CD as
// terms beside the four bases. Logic: analysis/xlg/cdRegister.js (Rust solvarium-xlg contract.rs), workspace/logic/xlgContract.js.
import { defineFeature } from '../registry.js';

export default defineFeature({
  id: 'F130', name: 'Contract dates', category: 'control',
  keywords: ['contract', 'completion date', 'cd', 'cd register', 'ntp', 'notice to proceed', 'key date', 'scope tree', 'edate', 'instruction', 'change order', 'cd history', 'tanggal kontrak'],
  stories: ['XLG-167', 'XLG-168', 'XLG-169', 'XLG-170', 'XLG-171', 'XLG-172', 'XLG-173'], size: { w: 1180, h: 760 },
  minW: 700, // home-hub Q6: measured by scripts/audit-pane-width.mjs
  load: () => import('../windows/F130Window.jsx'),
});
