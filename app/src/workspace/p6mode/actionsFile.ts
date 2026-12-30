// P6 Mode File menu actions: P6 item id -> (app) => void (docs/roadmap/p6-mode.md, wave M2).
import { runAct } from '../shell/barActions.ts';
import { ask } from './ask.ts';
import { undoLastImport } from '../../io/slvUndoImport.ts';

export interface P6FileApp {
  projLoad?: () => void;
  setState?: (updater: (s: { rev?: number }) => { rev: number }) => void;
  wsApi?: () => { toast?: (msg: string) => void } | null;
}

const open = (id: string, props?: Record<string, unknown>) => (app: any) =>
  runAct(app, props ? { do: 'open', id, props } : { do: 'open', id });
const print = (app: any) => runAct(app, { do: 'cmd', id: 'print-preview' });

const actionsFile: Record<string, (app: any) => unknown> = {
  mnuFileNew: (app) => runAct(app, { do: 'new-project' }),
  mnuFileOpen: (app) => runAct(app, { do: 'cmd', id: 'open-storage' }),
  dxBarItemCloseAll: (app) => ask('p6.closeAll', () => runAct(app, { do: 'close-project' })),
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
    if (app && app.setState) app.setState((s: any) => ({ rev: (s.rev || 0) + 1 }));
    if (app && app.wsApi) { const a = app.wsApi(); if (a && a.toast) a.toast('Data refreshed'); }
  },
  slvUndoLastImport: (app) => {
    const r = undoLastImport(app);
    if (app && app.wsApi) { const a = app.wsApi(); if (a && a.toast) a.toast(r.ok ? 'Last import undone' : (r.error || 'No import to undo')); }
  },
  dxBarSubItemRecentProjects: (app) => runAct(app, { do: 'home' }),
};

export default actionsFile;
