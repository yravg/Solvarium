// P6 Mode Help menu actions: P6 item id -> (app) => void (docs/roadmap/p6-mode.md, wave M2).
import { openHelp } from '../../help/open.js';
import { runAct } from '../shell/barActions.ts';

const actionsHelp: Record<string, (app: any) => unknown> = {
  mnuHelpContents: () => openHelp('help'),
  mnuHelpContentsOnLine: () => openHelp('help'),
  mnuHelpWhatsNew: () => openHelp('notes'),
  mnuHelpAbout: (app) => runAct(app, { do: 'open', id: 'F29' }),
};

export default actionsHelp;
