// P6 Mode Tools menu actions: P6 item id -> (app) => void (docs/roadmap/p6-mode.md, wave M5).
import { runAct } from '../shell/barActions.js';

const open = (app, id) => { if (app && app.wsOpen) app.wsOpen(id); else if (app) runAct(app, { do: 'open', id }); };

export default {
  mnuToolsScheduling: (app) => open(app, 'F19'),
  mnuToolsResourceLeveling: (app) => open(app, 'F18'),
  mnuToolsApplyActuals: (app) => open(app, 'F34'),
  mnuToolsUpdateProgress: (app) => open(app, 'F34'),
  mnuGlobalChange: (app) => open(app, 'F26'),
  mnuToolsMonitorThresholds: (app) => open(app, 'F23'),
  mnuToolsIssueNavigator: (app) => open(app, 'F76'),
  mnuReportsReports: (app) => open(app, 'F47'),
  mnuReportsReportGroups: (app) => open(app, 'F47'),
  mnuReportsBatchReports: (app) => open(app, 'F99'),
  ReportWizard1: (app) => open(app, 'F47'),
  mnuProjectChecker: (app) => open(app, 'F85'),
  mnuReportsPublishWebSite: (app) => open(app, 'F65'),
  PublishActivityGrid1: (app) => open(app, 'F65'),
  PublishTrackingLayouts1: (app) => open(app, 'F65'),
};
