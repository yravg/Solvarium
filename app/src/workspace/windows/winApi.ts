// Shared workspace-window host contract used by migrated window modules.
// The host (WindowHost / wsApi) is a wide JS object; this names the fields windows actually call.

export interface WinActivity {
  id: string;
  name?: string;
  kind?: string;
  status?: string;
  dur?: number;
  preds?: unknown[];
  req?: Record<string, unknown>;
  actStart?: unknown;
  [key: string]: any;
}

export interface WinResource {
  id: string;
  name?: string;
  [key: string]: any;
}

export interface WinProject {
  name?: string;
  key?: string;
  id?: string;
  code?: string;
  activities: WinActivity[];
  resources?: WinResource[];
  materials?: any[];
  calendars?: any;
  links?: any[];
  ext?: Record<string, any>;
  [key: string]: any;
}

export interface WinPrefs {
  get: (k: string, def?: unknown) => unknown;
  set: (k: string, v: unknown) => void;
}

export interface WinApp {
  state?: Record<string, any>;
  project?: WinProject | null;
  [key: string]: any;
}

export interface WinApi {
  t: (k: string, v?: Record<string, unknown>) => string;
  project: () => WinProject | null;
  engine: () => any;
  cpm: () => any;
  ext: (id: string) => any;
  setExt: (id: string, val: unknown, label?: string) => unknown;
  toast: (msg: string) => void;
  open: (id: string, props?: any) => void;
  role: () => string;
  prefs: (id: string) => WinPrefs;
  commit: (project: unknown, label?: string) => any;
  select: (ids: any) => void;
  selection: () => any;
  goTab: (tab: string) => void;
  tip: (text: string) => Record<string, unknown>;
  on?: (ev: string, fn: (...args: any[]) => void) => () => void;
  app: WinApp;
  [key: string]: any;
}

export interface WinWindowProps {
  api: any;
  win?: any;
  props?: any;
  close?: () => void;
  [key: string]: any;
}
