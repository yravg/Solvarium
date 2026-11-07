// P6 Mode Edit menu actions: P6 item id -> (app) => void (docs/roadmap/p6-mode.md, wave M2).
import { runAct } from '../shell/barActions.js';

const open = (id) => (app) => runAct(app, { do: 'open', id });
const cmd = (id) => (app) => runAct(app, { do: 'cmd', id });

export default {
  dxBarButtonUndo: (app) => runAct(app, { do: 'undo' }),
  dxBarButtonCut: cmd('cut'),
  dxBarButtonCopy: cmd('copy'),
  dxBarButtonPaste: cmd('paste'),
  dxBarButtonAdd: cmd('insert-row'),
  dxBarButtonDelete: cmd('delete-rows'),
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
