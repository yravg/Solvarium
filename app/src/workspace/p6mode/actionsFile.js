// P6 Mode File menu actions: P6 item id -> (app) => void (docs/roadmap/p6-mode.md, wave M2).
import { runAct } from '../shell/barActions.js';
import { ask } from './ask.js';

const open = (id, props) => (app) => runAct(app, props ? { do: 'open', id, props } : { do: 'open', id });
const print = (app) => runAct(app, { do: 'cmd', id: 'print-preview' });

export default {
  mnuFileNew: (app) => runAct(app, { do: 'new-project' }),
  mnuFileOpen: (app) => runAct(app, { do: 'cmd', id: 'open-storage' }),
  dxBarItemCloseAll: (app) => ask('p6.closeAll', () => runAct(app, { do: 'close-project' })), // PM-022: P6 asks first (default No), then closes the open project
  mnuFilePageSetup: print,
  mnuFilePrintSetup: print,
  mnuFilePrintPreview: print,
  mnuFilePrint: print,
  mnuFileImport: open('F16'),
  mnuFileExport: open('F12'),
  mnuFileSendProject: open('F12'),
  mnuSelectProjectPortfolio: open('F75'),
  mnuCommitChanges: (app) => runAct(app, { do: 'save' }),
  dxBarSubItemRecentProjects: (app) => runAct(app, { do: 'home' }),
};
