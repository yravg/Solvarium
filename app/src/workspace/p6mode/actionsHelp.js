// P6 Mode Help menu actions: P6 item id -> (app) => void (docs/roadmap/p6-mode.md, wave M2).
import { openHelp } from '../../help/open.js';

export default {
  mnuHelpContents: () => openHelp('help'),
  mnuHelpContentsOnLine: () => openHelp('help'),
  mnuHelpWhatsNew: () => openHelp('notes'),
};
