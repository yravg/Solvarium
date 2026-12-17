// P6 Mode Tools menu actions: P6 item id (or mechanics.js alias) -> (app) => void (docs/roadmap/p6-mode.md, wave M5).
// Schedule (F9) and Level Resources (Shift+F9) run the engine through the app's calculation path (barActions 'calc' -> F10Window
// shellCalc): the version's F19 profile, the viewer guard, and the F19 / F18 options first when "show before" is set (PRD PM-015).
import { runAct } from '../shell/barActions.js';

const open = (app, id, props) => { if (app && app.wsOpen) app.wsOpen(id, props); else if (app) runAct(app, { do: 'open', id }); };
const calc = (cmd) => (app) => (app && app.project ? runAct(app, { do: 'calc', cmd }) : null);

export default {
  mnuToolsScheduling: calc('cpm'),
  mnuToolsResourceLeveling: calc('level'),
  mnuToolsApplyActuals: (app) => open(app, 'F34', { tab: 'p6' }),
  mnuToolsUpdateProgress: (app) => open(app, 'F34', { tab: 'p6' }),
  mnuToolsStorePeriodPerformance: (app) => open(app, 'F210', { tab: 'periods' }),
  mnuToolsEstimation: (app) => open(app, 'F210', { tab: 'topdown' }),
  p6ScheduleComparison: (app) => open(app, 'F36'),
  p6RecalcCosts: calc('costs'), // the same command as the P6 Tools toolbar's Recalculate Assignment Costs
  p6SummarizeOpen: (app) => {
    if (!app || !app.project) return;
    runAct(app, { do: 'calc', cmd: 'cpm' });
    if (app.wsApi) { const a = app.wsApi(); if (a && a.toast) a.toast(`Summarized open project (${(app.project.activities || []).length} activities)`); }
  },
  p6SummarizeAll: (app) => {
    if (!app || !app.project) return;
    runAct(app, { do: 'calc', cmd: 'cpm' });
    if (app.wsApi) { const a = app.wsApi(); if (a && a.toast) a.toast(`Summarized all projects (${((app.state && app.state.projRows) || []).length || 1} project(s))`); }
  },
  mnuGlobalChange: (app) => open(app, 'F211'),
  mnuToolsMonitorThresholds: (app) => open(app, 'F52'), // signal colours and float thresholds (the P6 Tools toolbar's Monitor Thresholds)
  mnuToolsIssueNavigator: (app) => open(app, 'F76'),
  p6ToolsScheduleCheck: (app) => open(app, 'F85'), // P6 Check Schedule report = the health checks window
  mnuReportsReports: (app) => open(app, 'F47'),
  mnuReportsReportGroups: (app) => open(app, 'F47'),
  mnuReportsBatchReports: (app) => open(app, 'F99'),
  ReportWizard1: (app) => open(app, 'F47'),
  mnuProjectChecker: (app) => open(app, 'F85'),
  mnuReportsPublishWebSite: (app) => open(app, 'F65'),
  PublishActivityGrid1: (app) => open(app, 'F65'),
  PublishTrackingLayouts1: (app) => open(app, 'F65'),
};
