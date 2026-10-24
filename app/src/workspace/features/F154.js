// F154 Scenario book (XLG-234, Solvarium for Excel add-in): the workbook with one sheet per scenario (Gantt copy and milestone sheet with a linked book), sheet structure, download. Logic: logic/chatWire.js chatBook.
import { defineFeature } from '../registry.js';

export default defineFeature({
  id: 'F154', name: 'Scenario book', category: 'compare',
  keywords: ['scenario', 'book', 'workbook', 'excel', 'export', 'download', 'buku', 'skenario'],
  stories: ['XLG-234'], size: { w: 720, h: 640 },
  load: () => import('../windows/F154Window.jsx'),
});
