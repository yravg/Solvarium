// T-17-14 (UX-14 / QA-17): keyboard model of the Gantt activity table as an ARIA treegrid. Pure: the view passes the row list
// (the same rows it draws: { key, isGroup, isAsg, gOpen, lvl, aid }) and the focused row index; it gets back one action.
//   ArrowDown / ArrowUp   next / previous row             Home / End   first / last row
//   PageDown / PageUp     ten rows on                     ArrowRight   open a closed phase, else step into its first child
//   ArrowLeft             close an open phase, else go to the parent phase
//   Enter / F2            activity: open its properties; phase: open or close it
//   Space                 select the activity
//   ArrowRight / + / =    activity with assignments: open them, then step into the first row   ArrowLeft / -   close them, then go to the parent
//                         an assignment row: ArrowLeft goes to its crew or activity
//   Shift+F10 / ContextMenu   the row's context menu
export const PAGE = 10;

/** The parent phase of row i: the nearest row above with a lower level that is a phase. -1 when none. */
export function parentRow(rows, i) {
  const lv = (rows[i] && rows[i].lvl) || 0;
  for (let j = i - 1; j >= 0; j--) if (rows[j].isGroup && (rows[j].lvl || 0) < lv) return j;
  return -1;
}

const clamp = (n, i) => Math.max(0, Math.min(n - 1, i));

/** -> null | { focus: index } | { toggle: index } | { open: index } | { select: index } | { menu: index } | { asg: index, dir: 1 | -1 | 2 | -2 } (1 / -1 step in / out, 2 / -2 open / close only).
 *  `full` (optional) gives the drawn row of a lazy stub, which is the one that knows whether it has assignments. */
export function gridAction(rows, i, e, full) {
  const n = rows.length; if (!n) return null;
  const key = e.key, r = rows[i], hasAsg = !!(r && r.aid && !r.isAsg && !r.isGroup && (full ? full(r) : r).hasAsg);
  if (e.altKey || e.ctrlKey || e.metaKey) return null;
  if ((e.shiftKey && key === 'F10') || key === 'ContextMenu') return r && !r.isGroup ? { menu: i } : null;
  if (e.shiftKey && key !== '+') return null; // + is Shift+= on most keyboards
  switch (key) {
    case 'ArrowDown': return { focus: clamp(n, i + 1) };
    case 'ArrowUp': return { focus: clamp(n, i - 1) };
    case 'Home': return { focus: 0 };
    case 'End': return { focus: n - 1 };
    case 'PageDown': return { focus: clamp(n, i + PAGE) };
    case 'PageUp': return { focus: clamp(n, i - PAGE) };
    case 'ArrowRight':
      if (r && r.isGroup && !r.gOpen) return { toggle: i };
      if (r && r.isGroup && rows[i + 1] && (rows[i + 1].lvl || 0) > (r.lvl || 0)) return { focus: i + 1 };
      return hasAsg ? { asg: i, dir: 1 } : null;
    case 'ArrowLeft': {
      if (r && r.isGroup && r.gOpen) return { toggle: i };
      if (hasAsg && (full ? full(r) : r).asgOpen) return { asg: i, dir: -1 };
      if (r && r.asgNew) for (let j = i - 1; j >= 0; j--) if ((rows[j].lvl || 0) < (r.lvl || 0)) return { focus: j };
      const p = parentRow(rows, i);
      return p >= 0 ? { focus: p } : null;
    }
    case 'Enter': case 'F2':
      if (!r) return null;
      return r.isGroup ? { toggle: i } : r.aid && !r.isAsg ? { open: i } : null;
    case '+': case '=': return hasAsg ? { asg: i, dir: 2 } : null;
    case '-': return hasAsg ? { asg: i, dir: -2 } : null;
    case ' ': return r && r.aid && !r.isGroup && !r.isAsg ? { select: i } : null;
    default: return null;
  }
}

/** The row that carries tabIndex 0 (roving tabindex): the focused row, else the selected activity, else the first row. */
export function activeRowKey(rows, focusKey, selectedId) {
  if (focusKey && rows.some(r => r.key === focusKey)) return focusKey;
  const s = selectedId ? rows.find(r => r.aid === selectedId && !r.isAsg) : null;
  return s ? s.key : rows.length ? rows[0].key : null;
}
