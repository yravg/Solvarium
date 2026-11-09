// Spider Mode Gantt > Layout (SM-010, P6BP-237): the Layout submenu and the edits of the project's Spider layout table (ext.SPMODES). Pure.
//
//   layoutMenu(t)                         the submenu Spider's Gantt menu carries: Load from file, Save to file, Save to project as current / new /
//                                         existing. Nothing is greyed (S5): a command that cannot run now says why when run (layoutRun.js)
//   currentModeCode(gantt)                the code of the Spider layout in force (st.gantt.layoutId 'm:<code>', set by gtApplyMode), else null
//   unchanged(mode, settings)             the Gantt still shows that Mode as loaded (its columns, zoom and date range): its file text can be saved as it is
//   overwriteMode(project, code, settings) -> { value, prev } | null   Mode <code> takes the Gantt settings now; its panes stay, its file text goes
//   addMode(project, name, settings)      -> { value, prev, copied }    a new Mode from the Gantt settings now (copySpiderModes: a clashing code gets -2)
import { copySpiderModes } from '../p6bp/openLayout.js';
import { modeSettings } from '../../dashboard/panes.js';
import { ganttOfSettings } from '../../io/scnf.js';

export const LAYOUT = [['load', 'Load from file...'], ['save-file', 'Save to file...'], ['save-current', 'Save to project as current'], ['save-new', 'Save to project as new...'], ['save-existing', 'Save to project as existing...']];

export function layoutMenu(t) {
  return { key: 'sp:layout', label: t('ws.spmode.layout'), act: { do: 'submenu' }, sep: true,
    sub: LAYOUT.map(([what, cap], i) => ({ key: 'sp:layout:' + what, label: cap, act: { do: 'sp-layout', what }, ...(i === 2 ? { sep: true } : {}) })) };
}

export const currentModeCode = (gantt) => { const id = String((gantt && gantt.layoutId) || ''); return id.startsWith('m:') ? id.slice(2) : null; };

export function unchanged(mode, settings) {
  const a = modeSettings({ ...mode, panes: [] }), s = settings || {}, same = (x, y) => JSON.stringify(x ?? null) === JSON.stringify(y ?? null);
  return same(a.fieldCols, s.fieldCols) && same(a.rangeFrom, s.rangeFrom) && same(a.rangeTo, s.rangeTo) && (!a.zoom || a.zoom === s.zoom);
}

export function overwriteMode(project, code, settings) {
  const prev = project && project.ext && project.ext.SPMODES;
  const modes = prev && Array.isArray(prev.modes) ? prev.modes : [], i = modes.findIndex(m => m && m.code === code);
  if (i < 0) return null;
  const { source, ...rest } = modes[i], next = modes.slice();
  next[i] = { ...rest, gantt: ganttOfSettings(settings) };
  return { value: { ...prev, modes: next }, prev };
}

const codeOf = (name) => String(name).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'layout';
export const addMode = (project, name, settings) => copySpiderModes(project, [{ code: codeOf(name), name: String(name).trim().slice(0, 120), gantt: ganttOfSettings(settings), panes: [], unknownBits: [] }]);
