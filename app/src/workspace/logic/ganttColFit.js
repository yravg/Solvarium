const FIELD_OF = { id: 'id', name: 'name', code: 'code', dur: 'dur', sd: 'sd', fd: 'fd', tf: 'tf', chg: 'change' };
const LISTS = [['sp', 'spCells'], ['p6', 'p6Cells'], ['lay', 'layCells']];
const P6_DEFS = [{ key: 'p6s' }, { key: 'p6f' }, { key: 'p6d' }];

const matchesDef = (d, k) => {
  if (!d) return false;
  const dk = String(d.key || ''), kk = String(d.k || '');
  return dk === k || kk === k || (k.startsWith('sp_') && kk === k.slice(3));
};

function posOf(k, lists) {
  for (const [ln, an] of LISTS) {
    const defs = ln === 'p6' ? P6_DEFS : ((lists || {})[ln] || []);
    const i = defs.findIndex((d) => matchesDef(d, k));
    if (i >= 0) return [an, i];
  }
  return null;
}

export function rowText(col, r, lists) {
  const k = String(col == null ? '' : col);
  const f = FIELD_OF[k];
  if (f) return String((r && r[f]) ?? '');
  const pos = posOf(k, lists);
  return pos ? String((((r || {})[pos[0]] || [])[pos[1]] || {}).text ?? '') : '';
}

export function sumTextOfCol(col, sum, lists) {
  if (!sum) return null;
  const k = String(col == null ? '' : col);
  if (k === 'dur' || k === 'sd' || k === 'fd') return sum[k] == null ? null : String(sum[k]);
  if (sum.layCells) {
    const defs = (lists && lists.lay) || [];
    const i = defs.findIndex((d) => matchesDef(d, k));
    if (i >= 0 && sum.layCells[i] != null) return String(sum.layCells[i]);
  }
  return null;
}

export function textsOfCol(col, rows, lists, o = {}) {
  const k = String(col == null ? '' : col);
  const f = FIELD_OF[k];
  const hasCol = !!f || !!posOf(k, lists);
  if (!hasCol) return null;
  const colText = o.colText, out = [];
  for (const r of rows || []) {
    if (!r) continue;
    let s;
    if (r.a && colText) {
      const v = colText(k, r.a);
      s = v !== undefined ? String(v) : rowText(k, o.expand ? o.expand(r) : r, lists);
    } else {
      s = rowText(k, r.a && o.expand ? o.expand(r) : r, lists);
    }
    if (k === 'name' && r.lvl) out.push({ text: s, extraPx: r.lvl * 12 });
    else out.push(s);
  }
  const st = sumTextOfCol(k, o.sum, lists);
  if (st != null) out.push(st);
  return out;
}

export function fitWidth(label, texts, extraPx = 0) {
  let px = (String(label == null ? '' : label).length + 2) * 7 + 16;
  for (const t of texts || []) {
    const obj = t && typeof t === 'object';
    const s = String(obj ? (t.text ?? '') : (t ?? ''));
    const pad = obj && t.extraPx ? t.extraPx : extraPx;
    const w = s.length * 7 + 16 + pad;
    if (w > px) px = w;
  }
  return Math.max(28, Math.min(700, Math.round(px)));
}