// P6 Mode Project menu actions: P6 item id -> (app) => void (docs/roadmap/p6-mode.md, wave M4).
import { runAct } from '../shell/barActions.js';

export default {
  mnuProjectActivities: (app) => { if (app && app.wsOpen) app.wsOpen('F07'); },
  mnuProjectResourceAssignments: (app) => { if (app && app.wsOpen) app.wsOpen('F11'); },
  mnuProjectWBS: (app) => { if (app && app.wsOpen) app.wsOpen('F21'); },
  mnuProjectBaselinesAssign: (app) => { if (app && app.wsOpen) app.wsOpen('F209', { tab: 'maintain' }); },
  mnuProjectBaselineMaintain: (app) => { if (app && app.wsOpen) app.wsOpen('F209', { tab: 'maintain' }); },
  mnuProjectExpenses: (app) => { if (app && app.wsOpen) app.wsOpen('F78'); },
  mnuProjectThresholds: (app) => { if (app && app.wsOpen) app.wsOpen('F52'); }, // thresholds = Signals & indicators, as the P6 Project toolbar (was F23 Project properties)
  mnuProjectIssues: (app) => { if (app && app.wsOpen) app.wsOpen('F76'); },
  mnuProjectRisks: (app) => { if (app && app.setState) runAct(app, { do: 'tab', tab: 'risk' }); },
};
