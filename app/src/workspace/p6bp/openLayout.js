// Open Layout dialog (P6BP-230): the groups of the one list, what Delete may touch, Open vs Apply, arrow keys. Pure: no React.
import { P6_GLOBAL } from './p6Layouts.generated.js';
import { layoutOpenDecision } from '../logic/layoutPresets.js';

/** Grouped by the app a layout comes from (owner, 2026-11-07): Solvarium (the presets, `presets` = [{ id, name }]), Spider Project
 *  (the project's Spider Modes, `spider` = [{ code, name }], ids 'm:<code>'; shown empty), Primavera P6 (the 31 Global layouts),
 *  User (the saved templates), Project (only when there are any). */
export function layoutGroups({ presets = [], spider = [], custom = [], project = [] } = {}) {
  const items = (list) => list.map(t => ({ id: t.id, name: t.name }));
  return [
    { id: 'solv', items: items(presets) },
    { id: 'spider', items: spider.map(m => ({ id: 'm:' + m.code, name: m.name })) },
    { id: 'p6', items: items(P6_GLOBAL) },
    { id: 'user', items: items(custom) },
    ...(project.length ? [{ id: 'project', items: items(project) }] : []),
  ];
}

/** Shipped layouts (Solvarium, Spider Modes of the file, Primavera P6) are read-only; User and Project layouts can be deleted. */
export const canDelete = (group) => group === 'user' || group === 'project';

/** What a button does: Open applies and closes, Apply applies and stays, Cancel closes. With unsaved changes the P6BP-305 prompt runs first; its Cancel keeps the layout and the dialog. */
export function openStep(action, dirty, answer) {
  if (action === 'cancel') return { prompt: false, apply: false, save: false, close: true };
  const d = layoutOpenDecision(dirty, answer);
  if (d === 'prompt') return { prompt: true, apply: false, save: false, close: false };
  if (d === 'keep') return { prompt: false, apply: false, save: false, close: false };
  return { prompt: false, apply: true, save: d === 'save', close: action === 'open' };
}

/** The rows a keyboard reaches: every item of an open group, in list order. */
export const visibleIds = (groups, shut = {}) => groups.flatMap(g => (shut[g.id] ? [] : g.items.map(i => i.id)));

/** Arrow / Home / End from `cur` over `ids`; the same id for any other key. */
export function moveSel(ids, cur, key) {
  if (!ids.length) return cur;
  const i = ids.indexOf(cur);
  if (key === 'Home') return ids[0];
  if (key === 'End') return ids[ids.length - 1];
  if (key === 'ArrowDown') return ids[i < 0 ? 0 : Math.min(ids.length - 1, i + 1)];
  if (key === 'ArrowUp') return ids[i < 0 ? 0 : Math.max(0, i - 1)];
  return cur;
}

/** The group an id sits in, or ''. */
export const groupOf = (groups, id) => (groups.find(g => g.items.some(i => i.id === id)) || {}).id || '';
