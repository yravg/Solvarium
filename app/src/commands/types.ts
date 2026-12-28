export type CommandCategory =
  | 'Navigation'
  | 'File'
  | 'Scheduling'
  | 'Analysis'
  | 'Scenarios'
  | 'Blueprints'
  | 'Drive'
  | 'Coordinate'
  | 'Gantt'
  | 'Settings';

export interface CommandAppLike {
  state?: Record<string, unknown> & {
    tab?: string;
    ready?: boolean;
    role?: string;
    selection?: string | string[] | null;
    simple?: { on?: boolean; tab?: string };
    gantt?: Record<string, unknown>;
  };
  project?: {
    id?: string;
    name?: string;
    dataDate?: number;
    activities?: Array<{
      id: string;
      name: string;
      dur?: number;
      wbs?: string;
      segments?: Array<{ start: number; finish: number }>;
      [key: string]: unknown;
    }>;
    [key: string]: unknown;
  } | null;
  setState?: (patch: Record<string, unknown> | ((prev: Record<string, unknown>) => Record<string, unknown>)) => void;
  wsOpen?: (featureId: string, props?: Record<string, unknown>) => unknown;
  wsFeature?: (featureId: string) => { id: string; name?: string } | null;
  wsRole?: () => string;
  wsRecent?: () => string[];
  wsApi?: () => {
    commit?: (project: unknown, label: string) => { ok: boolean; error?: string };
    select?: (ids: string[]) => void;
    role?: () => string;
    prefs?: (fid: string) => { get: <T>(k: string, fb: T) => T; set: (k: string, v: unknown) => void };
  };
  schedule?: () => unknown;
  solveCpm?: () => unknown;
  runCpm?: () => unknown;
  level?: () => unknown;
  undo?: () => unknown;
  redo?: () => unknown;
  toastNote?: (msg: string) => void;
  toastUndo?: (msg: string) => void;
  showInGantt?: (ids: string[], label?: string) => void;
  simpleOpen?: (kind: string, src?: string) => void;
  simpleToggle?: (on?: boolean) => void;
  simpleOpenFull?: (kind?: string) => void;
  onExport?: (fmt?: string) => void;
  openSettings?: (section?: string) => void;
  [key: string]: unknown;
}

export interface CommandContext {
  app: CommandAppLike | null;
  mode: 'full' | 'simple';
  selectedIds: string[];
  openScreen: (featureId: string, props?: Record<string, unknown>) => void;
  setTab: (tab: string, sub?: string) => void;
  openFloatPaths: () => void;
  dispatchCommandEvent: (name: string, detail?: Record<string, unknown>) => void;
  toast: (message: string) => void;
}

export interface CommandDef {
  id: string;
  title: string;
  category: CommandCategory;
  shortcut?: string;
  aliases: string[];
  description?: string;
  screenId?: string;
  legacyId?: string;
  when?: (ctx: CommandContext) => { ok: boolean; reason?: string };
  execute: (ctx: CommandContext) => void | Promise<void>;
}

export interface CommandSearchMatch {
  command: CommandDef;
  score: number;
  matchedAlias?: string;
}

export interface LegacyWorkspaceCommand {
  id: string;
  label: string;
  group?: string;
  groupLabel?: string;
  keys?: string[];
  lock?: { tag: string; tip: string } | null;
  run?: (app: unknown) => void;
  [key: string]: unknown;
}
