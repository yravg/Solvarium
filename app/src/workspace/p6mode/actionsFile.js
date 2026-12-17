// P6 Mode File menu actions: P6 item id -> (app) => void (docs/roadmap/p6-mode.md, wave M2).
import { runAct } from '../shell/barActions.js';
import { ask } from './ask.js';
import { undoLastImport } from '../../io/slvUndoImport.js';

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
  mnuRefresh: (app) => {
    if (app && app.projLoad) app.projLoad();
    if (app && app.setState) app.setState((s) => ({ rev: (s.rev || 0) + 1 }));
    if (app && app.wsApi) { const a = app.wsApi(); if (a && a.toast) a.toast('Data refreshed'); }
  },
  slvUndoLastImport: (app) => {
    const r = undoLastImport(app);
    if (app && app.wsApi) { const a = app.wsApi(); if (a && a.toast) a.toast(r.ok ? 'Last import undone' : (r.error || 'No import to undo')); }
  },
  dxBarSubItemRecentProjects: (app) => runAct(app, { do: 'home' }),
};
