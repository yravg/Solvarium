// BIM workspace F187 (docs/roadmap/ifc-bim-3d.md step 3, board BM12 in docs/design/ifc3d-canvas): the inner ribbon with the reference
// product's ten tabs, each group and command in the reference's order and name (webinar frames + public help, matrix sections K to T of
// docs/requirements/ifc-bim-3d.coverage.md). Icon = our own p6Icons.js id of the same meaning (owner question Q9: never the reference's
// artwork). Command = [label, icon, matrix row, stage]; stage 'built' is live, any other stage shows the command disabled with that stage.
// A tab marked '?' has contents no public source shows (our best fit). The canvas (docs/design/ifc3d-canvas/ribbon.mjs) reads this file.
export type BimCommand = [label: string, icon: string, row: string, stage: string];
export type BimGroup = [name: string, commands: BimCommand[]];
export type BimRibbonTab = [tab: string, groups: BimGroup[], marker?: string];
export type BimDockEntry = [name: string, side: 'left' | 'right' | 'bottom', row: string, stage: string];
export type BimViewTool = [label: string, icon: string, stage: string];

export interface BimLayout {
  tab: string;
  view: string;
  left: string;
  right: string;
  bottom: string;
  show: Record<string, boolean>;
}

export const BIM_RIBBON: BimRibbonTab[] = [
  ['Manage', [
    ['Information', [['Project Information', 'details', 'BIM-170', 'built'], ['Rename Project', 'layout-saveas', 'BIM-170', 'built']]],
    ['Appearance', [['Element Colors', 'chart-view', 'BIM-171', 'built'], ['Texture Editor', 'stored-image', 'BIM-171', 'built']]],
    ['Modify', [['Sources', 'layout-open', 'BIM-172', 'B3'], ['Families', 'group', 'BIM-172', 'B3'], ['Properties', 'udf', 'BIM-172', 'B3'], ['Tools', 'user-prefs', 'BIM-172', 'B3'], ['Delete Elements', 'delete', 'BIM-172', 'B3'], ['Set Relation', 'link', 'BIM-172', 'B3'], ['Systems', 'trace-logic', 'BIM-172', 'B3']]],
    ['Spatial', [['Edit Spatial Structure', 'wbs', 'BIM-173', 'built'], ['Move to Building/Storey', 'move-right', 'BIM-173', 'built'], ['Move Above/Below Storey', 'move-up', 'BIM-173', 'built'], ['Auto Distribute Elements', 'reorganize', 'BIM-023', 'B3']]],
    ['Review', [['BCF Manager', 'issues', 'BIM-202', 'B4']]],
    ['Report', [['Power BI', 'report-run', 'BIM-203', 'B3']]],
    ['Scripting', [['API Console', 'job-services', 'BIM-204', 'B3']]],
  ]],
  ['Selection', [
    ['Selection', [['Find Elements', 'find', 'BIM-133', 'built'], ['Select Previous', 'cp-back', 'BIM-137', 'built'], ['Select Next', 'cp-forward', 'BIM-137', 'built'], ['Invert Selection', 'select-all', 'BIM-137', 'built'], ['By Type', 'filter', 'BIM-137', 'built'], ['By Color', 'chart-view', 'BIM-137', 'built'], ['Entire Family', 'group', 'BIM-137', 'built'], ['Entire Category', 'code-activity', 'BIM-137', 'built']]],
    ['Clipboard', [['Copy GUIDs', 'copy', 'BIM-137', 'built'], ['Copy Source IDs', 'copy', 'BIM-137', 'built']]],
    ['Assistant', [['AI Assistant', 'hints', 'BIM-137', 'built']]],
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
    ['Schedule', [['Zone Editor', 'tabs-v', 'BIM-181', 'built'], ['Methodology Editor', 'steps', 'BIM-181', 'built'], ['Creation Template', 'step-templates', 'BIM-181', 'B3']]], // zones and methods are ALICE's (F185); the creation template waits for the IS template (Model tab, S3)
  ]],
  ['View', [
    ['Viewers', [['Perspective', 'box-template', 'BIM-114', 'built'], ['Ortho', 'tabs-h', 'BIM-114', 'built'], ['Schedule', 'progress-line', 'BIM-183', 'built'], ['Perspective Color Coded', 'chart-view', 'BIM-141', 'built'], ['Ortho Color Coded', 'chart-view', 'BIM-141', 'built'], ['Level Map', 'layout-new', 'BIM-166', 'built'], ['Assignment', 'assignments', 'BIM-186', 'built'], ['Baseline Schedule', 'baselines', 'BIM-186', 'built']]],
    ['Sectioning', [['Enable Sectioning', 'hide-top', 'BIM-030', 'built'], ['Splitting Planes', 'tabs-merge', 'BIM-031', 'built']]],
    ['Workspace', [['Windows', 'arrange', 'BIM-113', 'built'], ['Export Layout', 'layout-save', 'BIM-113', 'built'], ['Import Layout', 'layout-open', 'BIM-113', 'built'], ['Reset Layout', 'undo', 'BIM-113', 'built']]],
  ]],
  ['Settings', [
    ['Settings', [['General Settings', 'user-prefs', 'BIM-207', 'built'], ['Viewport Settings', 'admin-prefs', 'BIM-207', 'built'], ['Units', 'timescale', 'BIM-207', 'built']]],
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
    ['Sets', [['New Selection Set', 'add', 'BIM-130', 'built'], ['New Smart Set', 'filter', 'BIM-131', 'built'], ['New Folder', 'wbs', 'BIM-130', 'built'], ['Manage Selection Sets', 'details', 'BIM-132', 'built']]],
    ['Update', [['Update All', 'refresh', 'BIM-134', 'built'], ['Update Selected', 'refresh', 'BIM-134', 'built']]],
    ['Templates', [['Templates', 'step-templates', 'BIM-136', 'B3'], ['Import Excel', 'import', 'BIM-136', 'B3'], ['Export Excel', 'export', 'BIM-136', 'B3']]],
  ], '?'],
];
// application menu (frame 0:29:00): left list, Exchange page with two cards
export const APP_MENU: readonly string[] = ['New', 'New from IFC', 'Projects and Versions', 'Online Projects', 'Open', 'Close Project', 'Save', 'Save As', 'Export to IFC', 'Exchange', 'Quit'];
// docks: [name, side, matrix row, stage]
export const DOCKS: readonly BimDockEntry[] = [['Building Explorer', 'left', 'BIM-120', 'built'], ['Selection Sets', 'left', 'BIM-130', 'built'], ['Custom Breakdowns', 'left', 'BIM-140', 'built'],
  ['Properties', 'right', 'BIM-160', 'built'], ['Selection Info', 'right', 'BIM-163', 'built'], ['Materials', 'right', 'BIM-164', 'B3'], ['Documents', 'right', 'BIM-165', 'B3'], ['Level Map', 'right', 'BIM-166', 'built'],
  ['Schedule Editor', 'bottom', 'BIM-182', 'built'], ['Schedule Animation', 'bottom', 'BIM-184', 'built'], ['Quantity Takeoff', 'bottom', 'BIM-190', 'B3'], ['Assigned Items', 'bottom', 'BIM-194', 'B3'], ['Cost Editor', 'bottom', 'BIM-193', 'B3'], ['Clash Detection', 'bottom', 'BIM-200', 'B4'], ['BCF Manager', 'bottom', 'BIM-202', 'B4'], ['Console', 'bottom', 'BIM-204', 'B3']];
export const VIEW_TABS: readonly string[] = ['3D View', '2D\\3D Orthographic View', 'Schedule Viewer', '3D Color Coded View', 'Orthographic Color Coded View'];
// 3D view toolbar, reference order (BIM-150): [label, icon, stage]; 'built' in step 3a (Bim3dView.tsx)
export const VIEW_TOOLS: readonly BimViewTool[] = [['Navigation Mode', 'select-all', 'built'], ['Selection Mode', 'box-template', 'built'], ['Selection Modes', 'cp-select', 'built'], ['Pan', 'move-right', 'built'], ['Zoom', 'zoom-in', 'built'], ['Fit to Bounds', 'zoom-fit', 'built'],
  ['Rotate Mode', 'refresh', 'built'], ['Set Rotate Type', 'cp-both', 'built'], ['Walk Mode', 'spotlight', 'built'], ['Set Aspect Ratio', 'page-setup', 'built'], ['Render Mode', 'stored-image', 'built'], ['Predefined Views', 'tabs-h', 'built'],
  ['Opacity', 'hide-left', 'built'], ['Field of View', 'print-preview', 'built'], ['Measure Distance', 'timescale', 'built'], ['Background', 'layout-new', 'built'], ['Grid Options', 'table', 'built'], ['Screenshot', 'print', 'built'],
  ['Animation Viewpoint', 'baselines', 'built'], ['Animation Scene', 'layout-save', 'built'], ['Spot Elevation', 'move-up', 'B3'], ['Rotate', 'cp-forward', 'B3'], ['Translate', 'move-left', 'B3']];

/** every command of every tab, flat: [tab, group, label, icon, row, stage] */
export const allCommands = (): Array<[string, string, string, string, string, string]> => BIM_RIBBON.flatMap(([tab, groups]) => groups.flatMap(([g, cs]) => cs.map(c => [tab, g, ...c] as [string, string, string, string, string, string])));

// ---------------------------------------------------------------- workspace layout (View > Workspace; kept per browser in api.prefs('F187'))
export const LAYOUT_KIND = 'solvarium-bim-layout';
export const DEFAULT_LAYOUT: Readonly<BimLayout> = Object.freeze({ tab: 'Manage', view: VIEW_TABS[0], left: 'Building Explorer', right: 'Properties', bottom: 'Schedule Editor', show: Object.freeze({ left: true, right: true, bottom: true }) });
/** a stored or imported layout, checked field by field: an unknown tab, view or dock name falls back to the default (trust boundary: a file) */
export function cleanLayout(x: unknown): BimLayout {
  const d = DEFAULT_LAYOUT, o = (x && typeof x === 'object' ? x : {}) as Record<string, any>;
  const pick = (v: unknown, list: readonly string[], def: string): string => (typeof v === 'string' && list.includes(v) ? v : def);
  const dock = (side: 'left' | 'right' | 'bottom'): string[] => DOCKS.filter(k => k[1] === side).map(k => k[0]);
  return {
    tab: pick(o.tab, BIM_RIBBON.map(t => t[0]), d.tab), view: pick(o.view, VIEW_TABS, d.view),
    left: pick(o.left, dock('left'), d.left), right: pick(o.right, dock('right'), d.right), bottom: pick(o.bottom, dock('bottom'), d.bottom),
    show: {
      left: o.show && typeof o.show.left === 'boolean' ? o.show.left : true,
      right: o.show && typeof o.show.right === 'boolean' ? o.show.right : true,
      bottom: o.show && typeof o.show.bottom === 'boolean' ? o.show.bottom : true,
    },
  };
}
