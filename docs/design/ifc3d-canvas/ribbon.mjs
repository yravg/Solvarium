// The BIM workspace inner ribbon: the reference product's ten tabs, each group and command in the reference's order and name
// (webinar frames + public help centre, inventory in the shared session notes bexel-ui-inventory.md). Icon = our own p6Icons.js
// id of the same meaning (owner question Q9: never the reference's artwork). [label, icon, matrix row, stage]; a tab marked '?'
// has contents no public source shows (drawn as our best fit). Design source; the app copy lands with the BM12 build.
export const BIM_RIBBON = [
  ['Manage', [
    ['Information', [['Project Information', 'details', 'BIM-170', 'B1'], ['Rename Project', 'layout-saveas', 'BIM-170', 'B1']]],
    ['Appearance', [['Element Colors', 'chart-view', 'BIM-171', 'B2'], ['Texture Editor', 'stored-image', 'BIM-171', 'B2']]],
    ['Modify', [['Sources', 'layout-open', 'BIM-172', 'B3'], ['Families', 'group', 'BIM-172', 'B3'], ['Properties', 'udf', 'BIM-172', 'B3'], ['Tools', 'user-prefs', 'BIM-172', 'B3'], ['Delete Elements', 'delete', 'BIM-172', 'B3'], ['Set Relation', 'link', 'BIM-172', 'B3'], ['Systems', 'trace-logic', 'BIM-172', 'B3']]],
    ['Spatial', [['Edit Spatial Structure', 'wbs', 'BIM-173', 'B2'], ['Move to Building/Storey', 'move-right', 'BIM-173', 'B2'], ['Move Above/Below Storey', 'move-up', 'BIM-173', 'B2'], ['Auto Distribute Elements', 'reorganize', 'BIM-023', 'B3']]],
    ['Review', [['BCF Manager', 'issues', 'BIM-202', 'B4']]],
    ['Report', [['Power BI', 'report-run', 'BIM-203', 'B3']]],
    ['Scripting', [['API Console', 'job-services', 'BIM-204', 'B3']]],
  ]],
  ['Selection', [
    ['Selection', [['Find Elements', 'find', 'BIM-133', 'B1'], ['Select Previous', 'cp-back', 'BIM-137', 'B2'], ['Select Next', 'cp-forward', 'BIM-137', 'B2'], ['Invert Selection', 'select-all', 'BIM-137', 'B2'], ['By Type', 'filter', 'BIM-137', 'B2'], ['By Color', 'chart-view', 'BIM-137', 'B2'], ['Entire Family', 'group', 'BIM-137', 'B2'], ['Entire Category', 'code-activity', 'BIM-137', 'B2']]],
    ['Clipboard', [['Copy GUIDs', 'copy', 'BIM-137', 'B2'], ['Copy Source IDs', 'copy', 'BIM-137', 'B2']]],
    ['Assistant', [['AI Assistant', 'hints', 'BIM-137', 'B2']]],
  ]],
  ['Clash Detection', [
    ['Jobs', [['New Job', 'add', 'BIM-200', 'B4'], ['Templates', 'step-templates', 'BIM-200', 'B4'], ['Update', 'refresh', 'BIM-200', 'B4'], ['Update All', 'recalc-costs', 'BIM-200', 'B4']]],
    ['Review', [['Clash View Mode', 'spotlight', 'BIM-201', 'B4'], ['Options', 'sc-settings', 'BIM-201', 'B4']]],
    ['Report', [['Overview', 'report-groups', 'BIM-200', 'B4'], ['Clash Report', 'reports', 'BIM-201', 'B4'], ['Export', 'export', 'BIM-200', 'B4']]],
  ], '?'],
  ['Cost', [
    ['Cost Editor', [['Cost Editor', 'cost-accounts', 'BIM-193', 'B3'], ['New Classification', 'code-project', 'BIM-193', 'B3'], ['Creation Wizard', 'report-wizard', 'BIM-193', 'B3']]],
    ['Assignment', [['Auto Assign', 'assign-code', 'BIM-193', 'B3'], ['Check Applicable Elements', 'checker', 'BIM-193', 'B3'], ['Assigned Items', 'assignments', 'BIM-194', 'B3']]],
    ['Estimate', [['New Cost Version', 'baselines', 'BIM-194', 'B3'], ['Update Cost Estimate', 'recalc-costs', 'BIM-194', 'B3'], ['Report', 'reports', 'BIM-194', 'B3']]],
    ['Exchange', [['Import', 'import', 'BIM-193', 'B3'], ['Export', 'export', 'BIM-193', 'B3']]],
  ], '?'],
  ['Schedule', [
    ['Schedule', [['Zone Editor', 'tabs-v', 'BIM-181', 'B2'], ['Methodology Editor', 'steps', 'BIM-181', 'B2'], ['Creation Template', 'step-templates', 'BIM-181', 'B2']]],
  ]],
  ['View', [
    ['Viewers', [['Perspective', 'box-template', 'BIM-114', 'B1'], ['Ortho', 'tabs-h', 'BIM-114', 'B1'], ['Schedule', 'progress-line', 'BIM-183', 'B1'], ['Perspective Color Coded', 'chart-view', 'BIM-141', 'B2'], ['Ortho Color Coded', 'chart-view', 'BIM-141', 'B2'], ['Level Map', 'layout-new', 'BIM-166', 'B2'], ['Assignment', 'assignments', 'BIM-186', 'B2'], ['Baseline Schedule', 'baselines', 'BIM-186', 'B2']]],
    ['Sectioning', [['Enable Sectioning', 'hide-top', 'BIM-030', 'B2'], ['Splitting Planes', 'tabs-merge', 'BIM-031', 'B2']]],
    ['Workspace', [['Windows', 'arrange', 'BIM-113', 'B1'], ['Export Layout', 'layout-save', 'BIM-113', 'B1'], ['Import Layout', 'layout-open', 'BIM-113', 'B1'], ['Reset Layout', 'undo', 'BIM-113', 'B1']]],
  ]],
  ['Settings', [
    ['Settings', [['General Settings', 'user-prefs', 'BIM-207', 'B1'], ['Viewport Settings', 'admin-prefs', 'BIM-207', 'B1'], ['Units', 'timescale', 'BIM-207', 'B1']]],
  ]],
  ['Online', [
    ['Work', [['Commit Changes', 'commit', 'BIM-208', 'B3'], ['Get Latest', 'refresh', 'BIM-208', 'B3'], ['Local Project Data', 'projects', 'BIM-208', 'B3'], ['Revisions History', 'baselines', 'BIM-208', 'B3']]],
    ['Team', [['Manage Users', 'users', 'BIM-208', 'B3']]],
    ['Publish', [['New Version', 'pub-activity', 'BIM-208', 'B3'], ['Import from Cloud', 'import', 'BIM-208', 'B3'], ['Launch Portal', 'web-site', 'BIM-208', 'B3']]],
  ]],
  ['Add-ins', [
    ['Data Enrichment', [['Import Properties from Excel', 'import', 'BIM-205', 'B3']]],
    ['Checkers', [['IFC Model Checker', 'integrity', 'BIM-205', 'B3'], ['Property Checker', 'checker', 'BIM-205', 'B3']]],
    ['Exchange', [['Unreal Export', 'export', 'BIM-206', 'B5'], ['GAEB Export', 'export', 'BIM-206', 'B5'], ['GAEB Import', 'import', 'BIM-206', 'B5'], ['Portfolio Publish', 'portfolios', 'BIM-206', 'B5']]],
    ['Help', [['Download More Add-ins', 'attach', 'BIM-205', 'B3'], ['Quick Start Guide', 'help', 'BIM-205', 'B3'], ['API Documentation', 'help-online', 'BIM-205', 'B3']]],
  ]],
  ['Selection Sets', [
    ['Sets', [['New Selection Set', 'add', 'BIM-130', 'B2'], ['New Smart Set', 'filter', 'BIM-131', 'B2'], ['New Folder', 'wbs', 'BIM-130', 'B2'], ['Manage Selection Sets', 'details', 'BIM-132', 'B2']]],
    ['Update', [['Update All', 'refresh', 'BIM-134', 'B2'], ['Update Selected', 'refresh', 'BIM-134', 'B2']]],
    ['Templates', [['Templates', 'step-templates', 'BIM-136', 'B3'], ['Import Excel', 'import', 'BIM-136', 'B3'], ['Export Excel', 'export', 'BIM-136', 'B3']]],
  ], '?'],
];
// application menu (frame 0:29:00): left list, Exchange page with two cards
export const APP_MENU = ['New', 'New from IFC', 'Projects and Versions', 'Online Projects', 'Open', 'Close Project', 'Save', 'Save As', 'Export to IFC', 'Exchange', 'Quit'];
// palette toolbars seen in the frames (0:16:15, 0:24:55, 0:10:10, 0:14:41, 0:45:35, 0:56:15): rows of commands, '|' = separator
export const PALETTE_TOOLS = {
  'Schedule Editor': [['New Schedule', '#schedule', 'Edit', 'Delete', 'Duplicate', '|', 'Export', 'Report', 'Import'], ['New Task', 'New Relation', 'Creation Wizard', '|', 'Copy', 'Delete', '|', 'Task Editor', 'Task Report', '|', 'Selection', 'Find In'], ['Collapse All', 'Expand All', '|', 'Zoom In', 'Zoom Out', 'Scale To Fit']],
  'Schedule Animation': [['Display: Tasks', 'Selection']],
  'Assigned Items': [['Expand All', 'Collapse All', '|', 'New Cost Version', '#version', 'Edit', 'Delete', 'Duplicate', '|', 'Export', 'Import', 'Report', '|', 'Show Mappings', 'Filter by Element Selection'], ['New Cost Assignment', 'Edit', 'Delete', 'Select Elements']],
  'Cost Editor': [['New Classification', '#classification', 'Rename', 'Delete', '|', 'Define Code', 'Export', 'Import', 'Hide Assigned', 'Filter Applicable'], ['Expand All', 'Collapse All', '|', 'New', 'Creation Wizard', 'Delete', 'Edit', '|', 'Auto Assign', 'Assigned', 'Check Applicable Elements', 'Select']],
  'Quantity Takeoff': [['New', 'New Folder', 'Edit', 'Delete', 'Duplicate', '|', 'Selection', 'Templates', '|', 'Organize Takeoffs', 'Export', 'Load']],
  'Console': [['New', 'Save', 'Import', 'Export', '|', 'Execute', 'Show Usings']],
  'Methodology Editor': [['New Methodology', '#methodology', 'Edit', 'Delete', 'Duplicate'], ['Go Up', 'Zoom In', 'Zoom Out', 'Scale To Fit', 'Auto Arrange', '#search', 'Select Items']],
  'Zone Editor': [['New Zone', '#zone', 'Rename', 'Delete', 'Duplicate'], ['Go Up', 'Zoom In', 'Zoom Out', 'Scale To Fit', 'Auto Arrange', '#search', 'Select Items', 'Select Relations']],
};
// Task Editor tabs (0:54:50); Task Report tabs (1:05:20); Schedule Settings tabs (0:15:14)
export const TASK_EDITOR_TABS = ['Time', 'Rules', 'Cost', 'Quantities', 'Resources', 'Activities', 'Properties', 'Documents', 'Settings'];
export const TASK_REPORT_TABS = ['Cost', 'Cumulative Cost', 'Material', 'Labor', 'Equipment', 'Activity'];
export const SCHEDULE_SETTINGS_TABS = ['Time', 'Animation', 'Colors'];
// docks: [name, side, matrix row, stage]
export const DOCKS = [['Building Explorer', 'left', 'BIM-120', 'B1'], ['Selection Sets', 'left', 'BIM-130', 'B2'], ['Custom Breakdowns', 'left', 'BIM-140', 'B2'],
  ['Properties', 'right', 'BIM-160', 'B1'], ['Selection Info', 'right', 'BIM-163', 'B2'], ['Materials', 'right', 'BIM-164', 'B3'], ['Documents', 'right', 'BIM-165', 'B3'], ['Level Map', 'right', 'BIM-166', 'B2'],
  ['Schedule Editor', 'bottom', 'BIM-182', 'B1'], ['Schedule Animation', 'bottom', 'BIM-184', 'B1'], ['Quantity Takeoff', 'bottom', 'BIM-190', 'B3'], ['Assigned Items', 'bottom', 'BIM-194', 'B3'], ['Cost Editor', 'bottom', 'BIM-193', 'B3'], ['Clash Detection', 'bottom', 'BIM-200', 'B4'], ['BCF Manager', 'bottom', 'BIM-202', 'B4'], ['Console', 'bottom', 'BIM-204', 'B3']];
export const VIEW_TABS = ['3D View', '2D\\3D Orthographic View', 'Schedule Viewer', '3D Color Coded View', 'Orthographic Color Coded View'];
// 3D view toolbar, reference order (BIM-150): [label, icon, stage]
export const VIEW_TOOLS = [['Navigation Mode', 'select-all', 'B1'], ['Selection Mode', 'box-template', 'B1'], ['Selection Modes', 'cp-select', 'B1'], ['Pan', 'move-right', 'B1'], ['Zoom', 'zoom-in', 'B1'], ['Fit to Bounds', 'zoom-fit', 'B1'],
  ['Rotate Mode', 'refresh', 'B1'], ['Set Rotate Type', 'cp-both', 'B1'], ['Walk Mode', 'spotlight', 'B2'], ['Set Aspect Ratio', 'page-setup', 'B2'], ['Render Mode', 'stored-image', 'B1'], ['Predefined Views', 'tabs-h', 'B1'],
  ['Opacity', 'hide-left', 'B1'], ['Field of View', 'print-preview', 'B2'], ['Measure Distance', 'timescale', 'B2'], ['Background', 'layout-new', 'B2'], ['Grid Options', 'table', 'B2'], ['Screenshot', 'print', 'B2'],
  ['Animation Viewpoint', 'baselines', 'B2'], ['Animation Scene', 'layout-save', 'B2'], ['Spot Elevation', 'move-up', 'B3'], ['Rotate', 'cp-forward', 'B3'], ['Translate', 'move-left', 'B3']];
