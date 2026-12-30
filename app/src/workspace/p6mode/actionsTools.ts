// P6 Mode Tools menu actions: P6 item id (or mechanics.ts alias) -> (app) => void (docs/roadmap/p6-mode.md, wave M5).
import { runAct } from '../shell/barActions.ts';

export interface P6ToolsApp {
  project?: { activities?: unknown[] } | null;
  state?: { projRows?: unknown[] };
  wsOpen?: (id: string, props?: Record<string, unknown>) => void;
  wsApi?: () => { toast?: (msg: string) => void } | null;
}

const open = (app: P6ToolsApp | null | undefined, id: string, props?: Record<string, unknown>): void => {
  if (app && app.wsOpen) app.wsOpen(id, props);
  else if (app) runAct(app, { do: 'open', id });
};
const calc = (cmd: string) => (app: P6ToolsApp | null | undefined): unknown =>
  (app && app.project ? runAct(app, { do: 'calc', cmd }) : null);

const actionsTools: Record<string, (app: P6ToolsApp | null | undefined) => unknown> = {
  mnuToolsScheduling: calc('cpm'),
  mnuToolsResourceLeveling: calc('level'),
  mnuToolsApplyActuals: (app) => open(app, 'F34', { tab: 'p6' }),
  mnuToolsUpdateProgress: (app) => open(app, 'F34', { tab: 'p6' }),
  mnuToolsStorePeriodPerformance: (app) => open(app, 'F210', { tab: 'periods' }),
  mnuToolsEstimation: (app) => open(app, 'F210', { tab: 'topdown' }),
  p6ScheduleComparison: (app) => open(app, 'F36'),
  p6RecalcCosts: calc('costs'),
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
  mnuToolsMonitorThresholds: (app) => open(app, 'F52'),
  mnuToolsIssueNavigator: (app) => open(app, 'F76'),
  p6ToolsScheduleCheck: (app) => open(app, 'F85'),
  mnuReportsReports: (app) => open(app, 'F47'),
  mnuReportsReportGroups: (app) => open(app, 'F47'),
  mnuReportsBatchReports: (app) => open(app, 'F99'),
  ReportWizard1: (app) => open(app, 'F47'),
  mnuProjectChecker: (app) => open(app, 'F85'),
  mnuReportsPublishWebSite: (app) => open(app, 'F65'),
  PublishActivityGrid1: (app) => open(app, 'F65'),
  PublishTrackingLayouts1: (app) => open(app, 'F65'),
};

export default actionsTools;
