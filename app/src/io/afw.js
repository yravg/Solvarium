// Acumen Fuse workbook (.afw) reader: the metric library only (groups, metrics, filters, thresholds).
//   readAfwMetrics(bytes) -> { groups: [{ name, remarks, metrics: [metric] }] }
// bytes = the DECOMPRESSED workbook (an .afw is gzip; the caller inflates it: node zlib.gunzipSync, browser DecompressionStream('gzip')).
// Format, read from the owner's workbooks (no spec published): a .NET tagged serialization. A member is
//   u24 LE byte length + UTF-16LE name, then its value: 0x02 new string (u32 id, u24 byte length, UTF-16LE), 0x04 reference to an
//   earlier string id (u32), 0x22 object (u32 id), 0x01 empty string, 0x00 null / false; a bool is 1 raw byte, a double 8 raw LE bytes,
//   an int32 4 raw bytes, an enum 2 prefix bytes then the value byte. Members come in alphabetical order inside a class, so a metric
//   starts at AdvancedPrimaryFormula and ends at Weight, and its group's Name follows the group's last metric.
// The scan looks for member names, so a name that also occurs inside text is a false hit; only the members below are read, in their
// expected order, which keeps such hits out.

const INC_KEY = { IncludeComplete: 'complete', IncludeHammock: 'hammock', IncludeInProgress: 'inProgress', IncludeMilestone: 'milestone', IncludeNormal: 'normal', IncludePlanned: 'planned', IncludeSummary: 'summary' };
// Filter operation codes (FilterExpressions.Operation), read against the metric descriptions of the built-in library.
export const AFW_OPS = { 13: '=', 15: '>', 16: '>=', 20: '<', 21: '<=', 35: '<>' };

const u24 = (b, p) => b[p] | (b[p + 1] << 8) | (b[p + 2] << 16);
const u32 = (b, p) => (b[p] | (b[p + 1] << 8) | (b[p + 2] << 16)) + b[p + 3] * 16777216;
const utf16 = new TextDecoder('utf-16le');

function strings(b) {
  // every string definition 0x02 id(4) len(3) text, wherever it sits (a reference can point at one defined inside another class)
  const st = new Map();
  for (let p = 0; p + 8 < b.length; p++) {
    if (b[p] !== 2 || b[p + 7] !== 0) continue;
    const n = u24(b, p + 5);
    if (!n || n & 1 || n > 200000 || p + 8 + n > b.length) continue;
    const id = u32(b, p + 1);
    if (st.has(id) || id > 50000000) continue;
    const t = utf16.decode(b.subarray(p + 8, p + 8 + n));
    if (/^[^\u0000-\u0008\u000b\u000c\u000e-\u001f\ud800-\udfff]*$/.test(t)) st.set(id, t);
  }
  return st;
}

function* members(b) {
  for (let p = 0; p + 6 < b.length; p++) {
    const L = b[p];
    if (L < 2 || L & 1 || b[p + 1] || b[p + 2]) continue;
    const c0 = b[p + 3];
    if (b[p + 4] || !((c0 >= 65 && c0 <= 90) || (c0 >= 97 && c0 <= 122) || c0 === 95)) continue;
    let ok = true;
    for (let i = 0; i < L; i += 2) { const c = b[p + 3 + i]; if (b[p + 4 + i] || !((c >= 48 && c <= 57) || (c >= 65 && c <= 90) || (c >= 97 && c <= 122) || c === 95)) { ok = false; break; } }
    if (!ok) continue;
    yield { key: String.fromCharCode(...Array.from({ length: L / 2 }, (_, i) => b[p + 3 + 2 * i])), at: p + 3 + L };
  }
}

/** Reads the metric groups of a decompressed .afw workbook. */
export function readAfwMetrics(b) {
  if (!(b instanceof Uint8Array)) throw new Error('readAfwMetrics: bytes expected');
  const st = strings(b);
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const str = (p) => {
    const t = b[p];
    if (t === 2) { const n = u24(b, p + 5); return utf16.decode(b.subarray(p + 8, p + 8 + n)); }
    if (t === 4) return st.get(u32(b, p + 1)) ?? null;
    if (t === 1) return '';
    return null;
  };
  const groups = [];
  let open = [], m = null, flt = null, thr = null, closed = false, last = null;
  for (const { key, at } of members(b)) {
    if (key === 'AdvancedPrimaryFormula') {
      m = { name: null, advancedPrimary: !!b[at], advancedSecondary: false, advancedTripwire: false, description: '', formula: '', percentFormula: '', highlightFormula: '', remarks: '', formulaFormat: '', percentFormulaFormat: '', basedOnPercent: false, filters: {}, thresholds: [], weight: 0, type: 0, usePercentFormula: false, useHighlightFormula: false, relationshipBased: false };
      open.push(m); flt = null; thr = null; closed = false; continue;
    }
    if (!m) continue;
    if (closed) {
      // after a metric's Weight: a Name here names the group of the metrics read since the last group
      if (key === 'Name') { const name = str(at); if (open.length) groups.push({ name, remarks: '', metrics: open }); last = groups[groups.length - 1] || null; open = []; }
      else if (key === 'Remarks' && last && !last.remarks) last.remarks = str(at) || '';
      continue;
    }
    switch (key) {
      case 'AdvancedSecondaryFormula': m.advancedSecondary = !!b[at]; break;
      case 'AdvancedTripwireFormula': m.advancedTripwire = !!b[at]; break;
      case 'BaseMetricsOnPercentFormula': m.basedOnPercent = !!b[at]; break;
      case 'Description': if (thr) thr.description = str(at) || ''; else if (m.name == null) m.description = str(at) || ''; break;
      case 'Formula': if (m.name == null) m.formula = str(at) || ''; break;
      case 'FormulaFormat': if (m.name == null) m.formulaFormat = str(at) || ''; break;
      case 'HighlightFormula': if (m.name == null) m.highlightFormula = str(at) || ''; break;
      case 'IsRelationshipBased': m.relationshipBased = !!b[at]; break;
      case 'Name': if (m.name == null) m.name = str(at); else if (thr) { thr.name = str(at); thr = null; } break;
      case 'PercentFormula': m.percentFormula = str(at) || ''; break;
      case 'PercentFormulaFormat': m.percentFormulaFormat = str(at) || ''; break;
      case 'PrimaryFilter': case 'SecondaryFilter': case 'TripwireFilter':
        flt = m.filters[key.replace('Filter', '').toLowerCase()] = { expressions: [], include: {} }; thr = null; break;
      case 'LeftField': if (flt) flt.expressions.push({ left: str(at), op: null, right: null }); break;
      case 'Operation': if (flt && flt.expressions.length) flt.expressions[flt.expressions.length - 1].op = AFW_OPS[b[at + 2]] || null; break;
      case 'RightField': if (flt && flt.expressions.length) flt.expressions[flt.expressions.length - 1].right = str(at); break;
      case 'Remarks': m.remarks = str(at) || ''; flt = null; break;
      case 'Color': thr = { color: str(at) || '', description: '', fail: false, min: 0, name: '' }; m.thresholds.push(thr); flt = null; break;
      case 'Fail': if (thr) thr.fail = !!b[at]; break;
      case 'MinValue': if (thr) thr.min = dv.getFloat64(at, true); break;
      case 'Type': if (!thr) m.type = b[at + 2]; break;
      case 'UseHighlightFormula': m.useHighlightFormula = !!b[at]; break;
      case 'UsePercentFormula': m.usePercentFormula = !!b[at]; break;
      case 'Weight': m.weight = dv.getInt32(at, true); closed = true; break;
      default:
        if (INC_KEY[key] && flt) flt.include[INC_KEY[key]] = !!b[at];
    }
  }
  return { groups };
}
