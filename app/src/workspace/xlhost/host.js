// XLG-231 add-in host logic (F144), pure so node tests read it: command search, what a click opens, the status line.
import { COMMANDS, menuItem, keyOf } from './ribbon.js';

// commands whose label (in the shown language) or group contains every word of the query; native inert ones are left out
export function searchCommands(q, t) {
  const words = String(q || '').toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const all = COMMANDS.filter(c => c.feature).flatMap(c => [c, ...(c.menu || []).map(m => menuItem(c, m))]);
  return all.filter(c => {
    const text = (t(keyOf(c.tab, c.id)) + ' ' + t('ws.xlh.t_' + c.tab) + ' ' + t('ws.xlh.g_' + c.tab + '_' + c.group) + ' ' + c.feature).toLowerCase();
    return words.every(w => text.includes(w));
  }).slice(0, 12);
}

// what a ribbon click does: { kind: 'none' } for an inert native command, { kind: 'menu', items } for a drop-down, else { kind: 'open', cmd }
export function clickOf(cmd) {
  if (!cmd || !cmd.feature) return { kind: 'none' };
  if (cmd.menu && cmd.menu.length) return { kind: 'menu', items: cmd.menu.map(m => menuItem(cmd, m)) };
  return { kind: 'open', cmd };
}

// the status line of the linked book: no book, does not solve, moved bars to write back, or in sync
export function statusOf({ linked, solved, moved }) {
  if (!linked) return { key: 'ws.xlh.st_none', tone: '' };
  if (!solved) return { key: 'ws.xlh.st_unsolved', tone: 'warn' };
  if (moved > 0) return { key: moved === 1 ? 'ws.xlh.st_moved_one' : 'ws.xlh.st_moved', tone: 'warn', n: moved };
  return { key: 'ws.xlh.st_sync', tone: 'ok' };
}

// the card a missing feature belongs to, from the add-in PRD's id plan (docs/plans/xlg-addin-host.prd.md)
export function cardOf(feature) {
  const n = +String(feature).slice(1);
  if (n >= 145 && n <= 151) return 'XLG-233';
  if (n >= 152 && n <= 158) return 'XLG-234';
  if (n >= 159 && n <= 160) return 'XLG-235';
  if (n >= 137 && n <= 139) return 'XLG-236';
  return 'XLG-231';
}
