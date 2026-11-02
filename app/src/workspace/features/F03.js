// F03 Calendars table & calendar editor (weeks and exceptions). Logic: workspace/logic/calendarBook.js; window: windows/F03Window.jsx.
import { defineFeature } from '../registry.js';

export default defineFeature({
  id: 'F03', name: 'Calendars', category: 'plan',
  keywords: ['calendar', 'calendars', 'week', 'weeks', 'holiday', 'exception', 'shift', 'working time', 'main calendar', 'resource calendar', 'overlap', '24 hour', 'minute', 'kalender', 'libur'],
  stories: ['SP-05-60', 'SP-05-61', 'SP-05-62', 'SP-05-63', 'SP-17-17', 'SP-AA-19', 'SP-18-09', 'SP-20-11', 'SP-06-03'],
  size: { w: 1140, h: 760 },
  minW: 900, // home-hub Q6: the interval fields clip at 560 and 760 px (HM16 captures), so a narrower work pane opens it as a window
  load: () => import('../windows/F03Window.jsx'),
});
