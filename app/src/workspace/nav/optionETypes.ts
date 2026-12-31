export type OptionEMenuId =
  | 'file'
  | 'edit'
  | 'view'
  | 'project'
  | 'schedule'
  | 'resources'
  | 'analysis'
  | 'reports'
  | 'tools'
  | 'help';

export type OptionEToolbarGroupId =
  | 'schedule'
  | 'tracking'
  | 'edit'
  | 'quality'
  | 'toolbar';

export type OptionEAction =
  | { do: 'open'; id: string; props?: Record<string, unknown> }
  | { do: 'tab'; tab: string }
  | { do: 'sub'; tab: string; sub: string }
  | { do: 'calc'; cmd: 'cpm' | 'level' | 'peaks' | 'costs' }
  | { do: 'gantt-view'; view: 'act' | 'res' | 'tl' }
  | { do: 'gantt-zoom'; to: 'in' | 'out' | 'fit' }
  | { do: 'gantt-links' }
  | { do: 'gantt-opts' }
  | { do: 'gantt-columns' }
  | { do: 'gantt-dd' }
  | { do: 'undo' }
  | { do: 'redo' }
  | { do: 'save' }
  | { do: 'home' }
  | { do: 'new-project' }
  | { do: 'close-project' }
  | { do: 'export' }
  | { do: 'add-activity' }
  | { do: 'critical-filter' }
  | { do: 'recent-exports' }
  | { do: 'command-palette' }
  | { do: 'customize-toolbar' }
  | { do: 'level' }
  | { do: 'optimize' }
  | { do: 'glossary' }
  | { do: 'help' }
  | { do: 'tour' }
  | { do: 'welcome' }
  | { do: 'checklist' }
  | { do: 'clear-filter' }
  | { do: 'panel'; sec: 'nav' | 'insp' | 'bottom' }
  | { do: 'status-bar' }
  | { do: 'title-bar' }
  | { do: 'maximise-ui' }
  | { do: 'cascade' }
  | { do: 'tile' }
  | { do: 'close-all' }
  | { do: 'focus'; key: string }
  | { do: 'submenu' };

export interface OptionEMenuItem {
  key: string;
  label: string;
  fid?: string;
  hint?: string;
  icon?: string;
  act: OptionEAction;
  highlight?: boolean;
  sep?: boolean;
  hd?: string;
  disabled?: boolean;
  reason?: string;
  on?: boolean;
  sub?: OptionEMenuItem[];
}

export interface OptionEMenuGroup {
  id: OptionEMenuId;
  label: string;
  accel: string;
  items: OptionEMenuItem[];
}

export interface OptionEToolbarButton {
  id: string;
  groupId: OptionEToolbarGroupId;
  label: string;
  shortLabel: string;
  icon: string;
  tone?: 'pri' | 'hi' | 'std';
  fid?: string;
  hint?: string;
  title: string;
  act: OptionEAction;
  active?: boolean;
  disabled?: boolean;
  badgeCount?: number;
}

export interface OptionEToolbarGroup {
  id: string;
  label: string;
  buttons: OptionEToolbarButton[];
}

export interface OptionECustomPrefs {
  hiddenIds: string[];
  pinnedFids: string[];
  menuVisibility?: Record<string, boolean>;
  menuShortcuts?: Record<string, string[]>;
}

export interface OptionEFeatureDescriptor {
  id: string;
  name: string;
  category: string;
  hotkey?: string | null;
  minRole?: string;
  state?: string;
  gate?: { reason?: string } | null;
  icon?: string | null;
}

export interface OptionEOpenWindow {
  key: string;
  id: string;
  name: string;
  on: boolean;
}

export interface OptionEPanelsState {
  nav?: boolean;
  insp?: boolean;
  bottom?: boolean;
  status?: boolean;
  max?: boolean;
}

export interface OptionEModelCtx {
  features: ReadonlyArray<OptionEFeatureDescriptor>;
  role: string;
  tab: string;
  noProject: boolean;
  canUndo: boolean;
  canRedo: boolean;
  criticalOn: boolean;
  recentExportsCount: number;
  windows: ReadonlyArray<OptionEOpenWindow>;
  panels: OptionEPanelsState;
  saveOff?: string | null;
  titleBarHidden?: boolean;
}

export interface OptionEAppLike {
  project?: unknown;
  state?: {
    tab?: string;
    menu?: string | null;
    ready?: boolean;
    ws?: {
      focus?: string | null;
      wins?: Record<string, { id: string }>;
      panels?: { status?: boolean };
    };
  };
  _wsFeatureList?: OptionEFeatureDescriptor[];
  _wsExtra?: OptionEFeatureDescriptor[];
  _undo?: unknown;
  wsOpen?: (id: string, props?: Record<string, unknown>) => unknown;
  wsFeature?: (id: string) => OptionEFeatureDescriptor | null | undefined;
  wsFeatureName?: (id: string) => string;
  wsRole?: () => string;
  setState?: (patch: Record<string, unknown> | ((prev: Record<string, unknown>) => Record<string, unknown>)) => void;
  forceUpdate?: () => void;
  histInfo?: () => { canUndo?: boolean; canRedo?: boolean } | null;
}

export interface OptionEViewLike {
  onLevel?: () => void;
  onOptimize?: () => void;
  onAddAct?: () => void;
  gtLayoutId?: string;
  gtLayoutPick?: (id: string) => void;
  gtLayoutReset?: () => void;
  mainTabs?: Array<{ key: string; label?: string }>;
}

export interface OptionERecentExportEntry {
  report?: string;
  name?: string;
  projectCode?: string;
  revision?: string;
  parity?: string;
  at?: string;
}
