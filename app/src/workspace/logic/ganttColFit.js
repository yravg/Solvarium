const FIELD_OF = { id: 'id', name: 'name', code: 'code', dur: 'dur', sd: 'sd', fd: 'fd', tf: 'tf', chg: 'change' }; // the row-model field behind each fixed column key
const LISTS = [['sp', 'spCells'], ['p6', 'p6Cells'], ['lay', 'layCells']];
const P6_DEFS = [{ key: 'p6s' }, { key: 'p6f' }, { key: 'p6d' }]; // the P6 date trio, in the order headCols declares it

const domKey = (d) => String((d && (d.key || d.k)) || '');

function posOf(k, lists) {
  for (const [ln, an] of LISTS) {
    const defs = ln === 'p6' ? P6_DEFS : ((lists || {})[ln] || []);
    const i = defs.findIndex((d) => domKey(d) === k);
    if (i >= 0) return [an, i];
  }
  return null;
}

export function rowText(col, r, lists) { // the text one column shows on one row, read from the row model the renderer built
  const k = String(col == null ? '' : col);
  const f = FIELD_OF[k];
  if (f) return String((r && r[f]) ?? '');
  const pos = posOf(k, lists);
  return pos ? String((((r || {})[pos[0]] || [])[pos[1]] || {}).text ?? '') : '';
}

export function textsOfCol(col, rows, lists) { // the displayed text of every rendered row; null when the table does not hold this column
  const k = String(col == null ? '' : col);
  const f = FIELD_OF[k];
  if (f) return (rows || []).map((r) => String((r && r[f]) ?? ''));
  if (!posOf(k, lists)) return null;
  return (rows || []).map((r) => rowText(k, r, lists));
}

export function fitWidth(label, texts) { // the width that shows the longest text of the column (header included): tableEngine.autofit's estimator, about 7 px per character plus padding, clamped 28..700 px
  let n = String(label == null ? '' : label).length + 2;
  for (const t of texts || []) { const l = String(t == null ? '' : t).length; if (l > n) n = l; }
  return Math.max(28, Math.min(700, Math.round(n * 7 + 16)));
}