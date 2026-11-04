// The BIM ribbon list lives in the app (one source for the canvas and the window F187); the palette toolbars and dialog tabs below are
// drawn on the canvas only until their windows are built (BM19 to BM24), then they move to the app with them.
export * from '../../../app/src/workspace/logic/bimRibbon.js';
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
