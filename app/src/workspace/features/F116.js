// F116 Reports (Excel Gantt Studio XLG-10..12, design board 5): schedule health, DCMA 14 point, vessel campaign, scenario comparison as Word, PDF or PowerPoint.
import { defineFeature } from '../registry.js';

export default defineFeature({
  id: 'F116', name: 'Reports: Word, PDF and PowerPoint', category: 'compare',
  keywords: ['report', 'word', 'docx', 'pdf', 'powerpoint', 'pptx', 'dcma', 'health', 'vessel', 'campaign', 'scenario', 'laporan'],
  stories: ['XLG-10', 'XLG-11', 'XLG-12'], size: { w: 980, h: 680 },
  load: () => import('../windows/F116Window.jsx'),
});
