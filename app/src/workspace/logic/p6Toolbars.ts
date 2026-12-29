// The P6-style toolbars of the All toolbars mode: the same 20 bars, captions, buttons and order as the catalogue, each button on the Solvarium action that does the job.
// Pure data; styleBars.js turns it into ribbon items. test:p6-toolbars holds it to the catalogue (scripts/fixtures/p6-toolbars.json).
//   bar:    [id, home group, caption, rows]
//   row:    [label, on by default (1 / 0), spec, icon id (logic/p6Icons.js), keeps this old test id?, shortcut?]
//   spec:   the styleBars.js grammar; null = no Solvarium function yet, the button shows disabled and says so; 'na:key' = disabled with its own reason (styleBars.js)
//   shortcut: only where Solvarium binds the same key to the same command (test:p6-toolbars); P6 keys Solvarium uses differently are left out, see docs/handoff/p6-toolbars.md
const CHECK = 'f:F85'; // the health checks window lists every one of these checks; shortcut: it opens on the list, not on the one check, until F85 can open on a check

export type P6BarRow = [string, 0 | 1, string | null, string, (string | null)?, (string | null)?];
export type P6BarDef = [string, string, string, P6BarRow[]];

export const P6_BARS: any[] = [
  ['project', 'plan', 'Project', [
    ['Activities', 1, 'gv:act', 'activities'], ['Second Activities', 1, 'cmd:split-compare', 'activities2'], ['WBS', 1, 'f:F21', 'wbs', 'project-structure'],
    ['Resource Assignments', 1, 'f:F11', 'assignments'], ['Work Products and Documents', 1, null, 'refdocs'], ['Expenses', 1, 'f:F78', 'expenses'],
    ['Thresholds', 0, 'f:F52', 'thresholds', 'action-thresholds'], ['Issues', 0, 'f:F76', 'issues'], ['Risks', 1, 'sub:risk:register', 'risks'],
    ['Assign Baselines...', 0, 'f:F209', 'baseline-assign'], ['Maintain Baselines...', 0, 'f:F209', 'baselines'], ['Set Default Project...', 0, null, 'default-project'],
  ]],
  ['assign', 'resources', 'Assign', [
    ['Resources...', 1, 'f:F11', 'assign-resource', 'assign-resources'], ['Resources by Role...', 1, 'f:F51', 'assign-by-role', 'assign-by-role'], ['Roles...', 1, 'f:F51', 'assign-role', 'assign-roles'],
    ['Activity Codes...', 1, 'f:F49', 'assign-code', 'assign-codes'], ['Predecessors...', 1, 'f:F15', 'assign-pred', 'assign-predecessors'], ['Successors...', 1, 'f:F15', 'assign-succ', 'assign-successors'],
    ['Steps', 1, null, 'steps'],
  ]],
  ['edit', 'schedule', 'Edit', [
    ['Add', 1, 'cmd:insert-row', 'add'], ['Delete', 1, 'cmd:delete-rows', 'delete'], ['Cut', 1, 'cmd:cut', 'cut'], ['Copy', 1, 'cmd:copy', 'copy'], ['Paste', 1, 'cmd:paste', 'paste'],
    ['Dissolve', 0, null, 'dissolve'], ['Link Activities', 0, 'cmd:link-selected', 'link'], ['Unlink Activities', 0, 'cmd:unlink-selected', 'unlink'], ['Undo', 0, 'cmd:undo', 'undo', null, 'Ctrl+Z'],
    ['Fill Down', 0, 'fill-down', 'fill-down'], ['Select All', 0, 'cmd:select-all', 'select-all', null, 'Ctrl+A'], ['Spell Check', 0, null, 'spell'], ['Private Documents...', 0, 'na:r_launch', 'doc-private'],
    ['Public Documents...', 0, 'na:r_launch', 'doc-public'], ['Discussion', 0, null, 'discussion'], ['Send', 0, null, 'send'], ['Monitor Selected Thresholds', 0, null, 'monitor-selected'],
  ]],
  ['layout', 'schedule', 'Layout', [
    ['New...', 0, null, 'layout-new'], ['Open...', 0, 'gp:layouts', 'layout-open'], ['Save', 0, 'gp:layouts', 'layout-save'], ['Save as...', 0, 'gp:layouts', 'layout-saveas'],
    ['Bars', 1, 'gp:show', 'bars'], ['Columns', 1, 'cols', 'columns'], ['Time Scale', 1, 'gp:time', 'timescale'], ['Filter By', 1, 'cmd:filter', 'filter'], ['Group and Sort by', 1, 'gp:rows', 'group'],
    ['Line Numbers', 1, null, 'line-numbers'], ['Table Font and Row', 0, 'f:F40', 'table-font'], ['User Preferences...', 0, 'f:F40', 'user-prefs'],
  ]],
  ['enterprise', 'plan', 'Enterprise', [
    ['Projects', 1, 'tab:projects', 'projects', 'project-projects'], ['Resources', 1, 'f:F17', 'resources', 'project-resources'], ['Reports', 1, 'tab:reports', 'reports', 'project-reports'],
    ['Tracking', 1, 'f:F54', 'tracking', 'project-tracking'], ['Enterprise Project Structure...', 0, 'f:F214', 'eps'], ['Project Portfolios...', 0, 'f:F75', 'portfolios', 'project-portfolios'],
    ['Roles...', 0, 'f:F51', 'roles', 'project-roles'], ['OBS...', 0, 'f:F21:type=OBS', 'obs', 'project-obs'],
  ]],
  ['print', 'plan', 'Print', [
    ['Print...', 1, 'cmd:print-preview', 'print', 'print-print', 'Ctrl+P'], ['Print Preview', 1, 'f:F47:tab=print', 'print-preview', 'print-preview'],
    ['Page Setup...', 0, 'f:F47:tab=print', 'page-setup', 'print-page-setup'], ['Print Setup...', 0, 'f:F47:tab=print', 'print-setup', 'print-print-setup'],
  ]],
  ['action', 'plan', 'Action', [
    ['Import...', 1, 'f:F16', 'import'], ['Export...', 1, 'f:F12', 'export'], ['Send Project...', 0, null, 'send-project'], ['Check In...', 1, null, 'check-in'], ['Check Out...', 1, null, 'check-out'],
    ['Select Project Portfolio...', 0, 'f:F75', 'portfolio-select'], ['Work Offline', 1, null, 'offline'],
  ]],
  ['admin', 'assist', 'Administrator', [
    ['Users...', 1, 'f:F74', 'users'], ['Security Profiles...', 1, 'f:F74', 'security'], ['Admin Preferences...', 1, 'f:F40', 'admin-prefs', 'admin-preferences'],
    ['Admin Categories...', 1, 'f:F49', 'admin-categories', 'admin-categories'], ['Currencies...', 1, 'f:F64', 'currency', 'admin-currencies'], ['Financial Period Calendars', 1, 'f:F210', 'fin-periods', 'admin-period-calendars'],
  ]],
  ['bottom', 'schedule', 'Bottom Layout', [
    ['Details', 1, 'panel:insp', 'details', 'bottom-details'], ['Activity Usage Spreadsheet', 1, 'f:F14', 'act-sheet', 'bottom-activity-usage'], ['Activity Usage Profile', 1, 'f:F14:tab=hist', 'act-profile'],
    ['Resource Usage Spreadsheet', 1, 'gv:res', 'res-sheet', 'bottom-resource-usage'], ['Resource Usage Profile', 1, 'f:F14:tab=hist', 'res-profile'], ['Trace Logic', 1, 'f:F53', 'trace-logic', 'bottom-trace-logic'],
    ['No Bottom Layout', 0, 'panel:bottom', 'no-bottom', 'bottom-no-bottom'],
  ]],
  ['dictionaries', 'resources', 'Dictionaries', [
    ['Resource Codes...', 1, 'f:F49', 'code-resource', 'dictionaries-resource-codes'], ['Project Codes...', 1, 'f:F49', 'code-project'], ['Activity Codes...', 1, 'f:F49', 'code-activity'], ['Role Codes...', 1, 'f:F49', 'code-role'],
    ['Assignment Codes...', 1, 'f:F49', 'code-assign'], ['User Defined Fields...', 1, 'f:F49', 'udf', 'dictionaries-user-fields'], ['Stored Image...', 1, null, 'stored-image'], ['Calendars...', 1, 'f:F03', 'calendar', 'dictionaries-calendars'],
    ['Resource Shifts...', 0, 'f:F57', 'shifts', 'dictionaries-resource-shifts'], ['Activity Step Templates...', 1, null, 'step-templates'], ['Cost Accounts...', 1, 'f:F58', 'cost-accounts', 'dictionaries-cost-accounts'],
    ['Funding Sources...', 1, 'f:F64', 'funding', 'dictionaries-funding'], ['Resource Curves...', 0, 'f:F210', 'curves', 'dictionaries-resource-curves'],
  ]],
  ['display', 'schedule', 'Display', [
    ['Zoom In', 1, 'zoom:in', 'zoom-in'], ['Zoom Out', 1, 'zoom:out', 'zoom-out'], ['Zoom To Best Fit', 1, 'zoom:fit', 'zoom-fit'], ['New Horizontal Tab Group', 1, 'dock:bottom', 'tabs-h'],
    ['Merge All Tab Groups', 1, 'dock:center', 'tabs-merge'], ['New Vertical Tab Group', 1, 'dock:right', 'tabs-v'], ['Enable Hints', 1, null, 'hints'], ['Expand All', 0, 'cmd:wbs-expand-all', 'expand', 'tools-expand-all'],
    ['Collapse All', 0, 'cmd:wbs-collapse-all', 'collapse', 'tools-collapse-all'], ['Collapse To...', 0, 'act:collapse-to', 'collapse-to'], ['Attachments', 0, null, 'attach'], ['Local Help...', 1, 'act:help', 'help', 'tools-help'],
    ["What's New...", 1, 'cmd:whats-new', 'whats-new', 'tools-what-s-new'], ['Online Help...', 1, 'f:F92', 'help-online'],
  ]],
  ['find', 'schedule', 'Find', [
    ['Find', 1, 'cmd:find', 'find', 'find-find', 'Ctrl+F'], ['Find Next', 1, 'cmd:find-next', 'find-next', 'find-find-next', 'F3'], ['Replace', 1, 'cmd:find', 'replace'],
  ]],
  ['publish', 'plan', 'Publish', [
    ['Project Web Site...', 1, 'f:F65', 'web-site', 'publish-web-site'], ['Activity Layouts...', 1, 'f:F65', 'pub-activity', 'publish-activity-layouts'], ['Tracking Layouts...', 1, 'f:F65', 'pub-tracking', 'publish-tracking-layouts'],
  ]],
  ['reports', 'report', 'Reports', [
    ['Run Reports', 1, 'tab:reports', 'report-run', 'reports-run-reports'], ['Run Batch Reports', 1, 'f:F99', 'report-batch-run', 'reports-batch-reports'], ['Modify', 1, 'f:F47:tab=templates', 'report-modify', 'reports-modify'],
    ['Import', 1, 'f:F47:tab=templates', 'report-import', 'reports-import'], ['Export', 1, 'f:F47:tab=templates', 'report-export', 'reports-export'], ['Report Wizard...', 1, 'f:F47', 'report-wizard', 'reports-wizard'],
    ['Project Checker...', 1, CHECK, 'checker', 'reports-checker'], ['Report Groups...', 1, 'f:F47:tab=templates', 'report-groups'], ['Batch Reports...', 1, 'f:F99', 'report-batch', 'reports-batches'],
  ]],
  ['standard', 'plan', 'Standard', [
    ['New...', 1, 'act:new-project', 'project-new', 'standard-new'], ['Open...', 1, 'cmd:open-storage', 'project-open', 'standard-open', 'Ctrl+O'], ['Close All', 1, 'act:close-all', 'close-all', 'standard-close-all'],
    ['Commit Changes', 0, 'act:save', 'commit', 'standard-commit'], ['Refresh Data', 0, null, 'refresh'],
  ]],
  ['tools', 'schedule', 'Tools', [
    ['Timescaled Logic', 1, 'gv:tl', 'timescaled'], ['Schedule ...', 1, 'calc:cpm', 'schedule', 'action-schedule', 'F9'], ['Level Resources...', 1, 'calc:level', 'level', 'action-level'], ['Progress Spotlight', 1, null, 'spotlight'],
    ['Progress Line', 1, null, 'progress-line'], ['Update Progress...', 1, 'f:F34', 'update-progress', 'action-update-progress'], ['Global Change...', 0, 'f:F211', 'global-change', 'action-global-change'], ['Apply Actuals...', 0, 'f:F34', 'apply-actuals'],
    ['Top Down Estimation...', 0, 'f:F210', 'top-down'], ['Disable Auto-Reorganize', 1, null, 'reorganize'], ['Summarize', 0, null, 'summarize'], ['Job Services...', 0, null, 'job-services'],
    ['Store Period Performance', 0, 'f:F34', 'period-closeout', 'action-store-period'], ['Monitor Thresholds...', 0, 'f:F52', 'monitor'], ['Check Project Integrity...', 0, 'sub:assurance:quality', 'integrity', 'check-quality'],
    ['Recalculate Assignment Costs', 0, 'calc:costs', 'recalc-costs', 'action-assignment-costs'], ['Issue Navigator...', 0, 'f:F76', 'issue-nav', 'action-issue-navigator'], ['Timesheets', 1, null, 'timesheets'],
  ]],
  ['toplayout', 'schedule', 'Top Layout', [
    ['Table', 1, 'tab:data', 'table', 'toplayout-table'], ['Gantt Chart', 1, 'gv:act', 'gantt', 'toplayout-gantt-chart'], ['Activity Network', 1, 'f:F55', 'network', 'toplayout-network'],
    ['Relationship Lines', 1, 'links', 'rel-lines', 'toplayout-relationships'], ['Chart View', 1, 'f:F55:view=wbs', 'chart-view', 'toplayout-chart-view'], ['Activity Usage Spreadsheet', 0, 'f:F14', 'act-sheet', 'toplayout-usage'],
    ['Hide Left Column', 0, null, 'hide-left'], ['Hide Top Window', 0, null, 'hide-top'], ['Resource Usage Spreadsheet', 0, 'gv:res', 'res-sheet', 'toplayout-resource-usage'],
    ['Arrange Children', 0, null, 'arrange'], ['Align Children', 0, null, 'align'], ['Chart Box Template', 0, null, 'box-template'],
  ]],
  ['move', 'schedule', 'Move', [
    ['Move Up', 1, 'cmd:row-up', 'move-up', 'move-move-up'], ['Move Down', 1, 'cmd:row-down', 'move-down', 'move-move-down'], ['Move Left', 1, null, 'move-left', 'move-move-left'], ['Move Right', 1, null, 'move-right', 'move-move-right'],
  ]],
  ['activitycp', 'analyse', 'Activity Critical Path', [
    ['Backward Resource Driven Critical Path', 1, null, 'cp-res-back'], ['Increase Maximum Multiple Critical Path Count', 1, null, 'cp-inc'], ['Maximum Multiple Critical Path Count', 1, null, 'cp-count'],
    ['Decrease Maximum Multiple Critical Path Count', 1, null, 'cp-dec'], ['Select Maximum Multiple Critical Path Count', 1, null, 'cp-select'], ['Enable Group and Sort', 1, null, 'cp-group'],
    ['Backward Activity Critical Path', 1, 'f:F53', 'cp-back'], ['Forward Activity Critical Path', 1, null, 'cp-forward'], ['Activity Critical Path', 1, 'cmd:critical-path', 'cp-both', 'activitycp-critical-path'],
  ]],
  ['check', 'analyse', 'Check Schedule', [
    ['Schedule Check Settings', 1, 'f:F85:tab=own', 'sc-settings'], ['Relationship Types', 1, CHECK, 'sc-rel-types', 'check-dcma'], ['Logic', 1, 'sub:assurance:cleanse', 'sc-logic', 'check-logic'], ['Negative Lags', 1, CHECK, 'sc-neg-lags'],
    ['Positive Lags', 1, CHECK, 'sc-pos-lags'], ['Long Lags', 1, CHECK, 'sc-long-lags'], ['Hard Constraints', 1, CHECK, 'sc-hard'], ['Soft Constraints', 1, CHECK, 'sc-soft'], ['Large Float', 1, CHECK, 'sc-large-float'],
    ['Negative Float', 1, CHECK, 'sc-neg-float'], ['Large Durations', 1, CHECK, 'sc-large-dur'], ['Invalid Progress Dates - Incomplete activities before the data date', 1, CHECK, 'sc-inv-before'],
    ['Invalid Progress Dates - Activities with actual dates after the data date', 1, CHECK, 'sc-inv-after'], ['Resource / Cost - Activities that do not have an expense or a resource assigned', 1, CHECK, 'sc-res-cost'],
    ['Late Activities - Activities scheduled to finish later than the project baseline', 1, CHECK, 'sc-late'], ['Activities Missing Baseline', 1, CHECK, 'sc-no-baseline'], ['Out of Sequence Activities', 1, 'f:F111', 'sc-oos'],
  ]],
];

// The caption or label of a row -> the i18n key (ws/p6bars.js); the same English text is one row, so New... in Layout and Standard read the same.
export const slugOf = (s: string): string => s.replace(/[^a-z0-9]+/gi, '-').toLowerCase().replace(/^-|-$/g, '');
export const p6Key = (s: string): string => 'ws.p6.' + (slugOf(s) + (s.endsWith('...') ? '-dlg' : '')).replace(/-/g, '_'); // Print and Print... are two rows; test:workspace key shape allows no hyphen
// The key of the existing ribbon button a spec stands for: the spec without its window props.
export const twinOf = (spec: string | null | undefined): string | null | undefined => spec && spec.replace(/:\w+=.*$/, '');
