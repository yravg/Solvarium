// Spider Mode Gantt > Layout (SM-010, P6BP-237): the Layout submenu and edits of ext.SPMODES. Pure.
import { copySpiderModes } from '../p6bp/openLayout.ts';
import { modeSettings } from '../../dashboard/panes.js';
import { ganttOfSettings } from '../../io/scnf.ts';

export type SpiderLayoutAction = 'load' | 'save-file' | 'save-current' | 'save-new' | 'save-existing';

export interface OverwriteModeResult {
  value: Record<string, any>;
  prev: Record<string, any>;
}

export const LAYOUT: ReadonlyArray<[SpiderLayoutAction, string]> = [
  ['load', 'Load from file...'],
  ['save-file', 'Save to file...'],
  ['save-current', 'Save to project as current'],
  ['save-new', 'Save to project as new...'],
  ['save-existing', 'Save to project as existing...'],
];

export function layoutMenu(t: (k: string) => string) {
  return {
    key: 'sp:layout', label: t('ws.spmode.layout'), act: { do: 'submenu' }, sep: true,
    sub: LAYOUT.map(([what, cap], i) => ({ key: 'sp:layout:' + what, label: cap, act: { do: 'sp-layout', what }, ...(i === 2 ? { sep: true } : {}) })),
  };
}

export const currentModeCode = (gantt: Record<string, any> | null | undefined): string | null => {
  const id = String((gantt && gantt.layoutId) || '');
  return id.startsWith('m:') ? id.slice(2) : null;
};

export function unchanged(mode: Record<string, any>, settings: Record<string, any> | null | undefined): boolean {
  const a = modeSettings({ ...mode, panes: [] }), s = settings || {}, same = (x: unknown, y: unknown) => JSON.stringify(x ?? null) === JSON.stringify(y ?? null);
  return same(a.fieldCols, s.fieldCols) && same(a.rangeFrom, s.rangeFrom) && same(a.rangeTo, s.rangeTo) && (!a.zoom || a.zoom === s.zoom);
}

export function overwriteMode(project: Record<string, any> | null | undefined, code: string, settings: Record<string, any>): OverwriteModeResult | null {
  const prev = project && project.ext && project.ext.SPMODES;
  const modes = prev && Array.isArray(prev.modes) ? prev.modes : [], i = modes.findIndex((m: any) => m && m.code === code);
  if (i < 0) return null;
  const { source: _source, ...rest } = modes[i], next = modes.slice();
  next[i] = { ...rest, gantt: ganttOfSettings(settings) };
  return { value: { ...prev, modes: next }, prev };
}

const codeOf = (name: unknown): string => String(name).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'layout';
export const addMode = (project: Record<string, any>, name: string, settings: Record<string, any>) =>
  copySpiderModes(project, [{ code: codeOf(name), name: String(name).trim().slice(0, 120), gantt: ganttOfSettings(settings), panes: [], unknownBits: [] }]);
