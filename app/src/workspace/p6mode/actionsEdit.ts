// P6 Mode Edit menu actions: P6 item id -> (app) => void (docs/roadmap/p6-mode.md, wave M2).
import { runAct } from '../shell/barActions.ts';
import { bus } from '../logic/viewBus.js';

type P6ActionFn = (app: any) => unknown;

const open = (id: string): P6ActionFn => (app) => runAct(app, { do: 'open', id });
const cmd = (id: string): P6ActionFn => (app) => runAct(app, { do: 'cmd', id });
const editDlg = (kind: string): P6ActionFn => () => bus.set('p6.editDialog', { kind, nonce: Date.now() });

const actionsEdit: Record<string, P6ActionFn> = {
  dxBarButtonUndo: (app) => runAct(app, { do: 'undo' }),
  dxBarButtonCut: cmd('cut'),
  dxBarButtonCopy: cmd('copy'),
  dxBarButtonPaste: cmd('paste'),
  dxBarButtonAdd: cmd('insert-row'),
  dxBarButtonDelete: cmd('delete-rows'),
  mnuEditDissolve: editDlg('dissolve'),
  mnuActivityRenumbering: editDlg('renumber'),
  p6NewActivityWizard: editDlg('newActivity'),
  p6NewResourceWizard: editDlg('newResource'),
  mnuAssignResources: open('F11'),
  mnuAssignResourcesbyRole: open('F51'),
  mnuAssignRoles: open('F51'),
  mnuAssignActivityCodes: open('F49'),
  mnuAssignPredecessors: open('F15'),
  mnuAssignSuccessors: open('F15'),
  mnuLinkActivities: cmd('link-selected'),
  mnuUnlinkActivities: cmd('unlink-selected'),
  dxBarButton3: (app) => runAct(app, { do: 'fill-down' }),
  dxBarButtonSelectAll: cmd('select-all'),
  dxBarButtonFind: cmd('find'),
  dxBarButtonFindNext: cmd('find-next'),
  dxBarButtonFindReplace: open('F26'),
  mnuConfigureUserPrefs: open('F40'),
};

export default actionsEdit;
