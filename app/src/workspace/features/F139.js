// F139 Apply a standard (XLG-197, XLG-200..203): preview of options, CDs and checks, Apply in one step with the state saved before, Unapply, risk and LD under the standard, one standard run over many sources.
import { defineFeature } from '../registry.js';

export default defineFeature({
  id: 'F139', name: 'Apply a standard', category: 'control',
  keywords: ['apply', 'standard', 'unapply', 'preview', 'cd', 'risk', 'ld', 'run many', 'terapkan standar'],
  stories: ['XLG-197', 'XLG-200', 'XLG-201', 'XLG-202', 'XLG-203'], size: { w: 1050, h: 760 },
  load: () => import('../windows/F139Window.jsx'),
});
