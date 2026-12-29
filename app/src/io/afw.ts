// Acumen Fuse workbook (.afw) reader: the metric library (groups, metrics, filters, thresholds), the whole object tree and the
// Acumen Risk results it stores, and Acumen's .riskoutputs per-iteration file.
//   readAfwMetrics(bytes) -> { groups: [{ name, remarks, metrics: [metric] }] }
//   readAfwTree(bytes) -> { root, objs }; readAcumenRiskResults(bytes) -> { iterations, seed, project, activities }
//   readRiskOutputs(bytes) -> { iterations, activities, critical, driving }
// bytes = the DECOMPRESSED workbook (an .afw is gzip; the caller inflates it: node zlib.gunzipSync, browser DecompressionStream('gzip')).
// Format, read from the owner's workbooks (no spec published): a .NET tagged serialization. A member is
//   u24 LE byte length + UTF-16LE name, then its value: 0x02 new string (u32 id, u24 byte length, UTF-16LE), 0x04 reference to an
//   earlier string id (u32), 0x22 object (u32 id), 0x01 empty string, 0x00 null / false; a bool is 1 raw byte, a double 8 raw LE bytes,
//   an int32 4 raw bytes, an enum 2 prefix bytes then the value byte. Members come in alphabetical order inside a class, so a metric
//   starts at AdvancedPrimaryFormula and ends at Weight, and its group's Name follows the group's last metric.
// The scan looks for member names, so a name that also occurs inside text is a false hit; only the members below are read, in their
// expected order, which keeps such hits out.

import { wasmAfwReadMetrics } from '../engine/ioWasmBridge.ts';

export interface AfwFilterExpression {
  left: string | null;
  op: string | null;
  right: string | null;
}

export interface AfwFilter {
  expressions: AfwFilterExpression[];
  include: Record<string, boolean>;
  timePhase: number;
  basis: number;
  prorate: boolean;
}

export interface AfwThreshold {
  color: string;
  description: string;
  fail: boolean;
  min: number;
  name: string | null;
}

export interface AfwMetric {
  name: string | null;
  advancedPrimary: boolean;
  advancedSecondary: boolean;
  advancedTripwire: boolean;
  description: string;
  formula: string;
  percentFormula: string;
  highlightFormula: string;
  remarks: string;
  formulaFormat: string;
  percentFormulaFormat: string;
  basedOnPercent: boolean;
  filters: Record<string, AfwFilter>;
  thresholds: AfwThreshold[];
  weight: number;
  appliesToRibbons: boolean;
  appliesToPhases: boolean;
  type: number;
  usePercentFormula: boolean;
  useHighlightFormula: boolean;
  relationshipBased: boolean;
}

export interface AfwMetricGroup {
  name: string | null;
  remarks: string;
  metrics: AfwMetric[];
}

export interface AfwTreeResult {
  root: Record<string, any>;
  objs: Map<number, any>;
}

export interface RiskOutputsResult {
  version: number;
  iterations: number;
  activities: number;
  critical: Uint8Array;
  driving: Map<number, number>[];
  records: number;
}

const INC_KEY: Record<string, string> = { IncludeComplete: 'complete', IncludeHammock: 'hammock', IncludeInProgress: 'inProgress', IncludeMilestone: 'milestone', IncludeNormal: 'normal', IncludePlanned: 'planned', IncludeSummary: 'summary' };
// Filter operation codes (FilterExpressions.Operation), read against the metric descriptions of the built-in library.
export const AFW_OPS: Record<number, string> = { 13: '=', 15: '>', 16: '>=', 20: '<', 21: '<=', 35: '<>' };

const u24 = (b: Uint8Array, p: number): number => b[p] | (b[p + 1] << 8) | (b[p + 2] << 16);
const u32 = (b: Uint8Array, p: number): number => (b[p] | (b[p + 1] << 8) | (b[p + 2] << 16)) + b[p + 3] * 16777216;
const utf16 = new TextDecoder('utf-16le');

function strings(b: Uint8Array): Map<number, string> {
  // every string definition 0x02 id(4) len(3) text, wherever it sits (a reference can point at one defined inside another class)
  const st = new Map<number, string>();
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

function* members(b: Uint8Array): Generator<{ key: string; at: number }> {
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
export function readAfwMetrics(b: Uint8Array): { groups: AfwMetricGroup[] } {
  if (!(b instanceof Uint8Array)) throw new Error('readAfwMetrics: bytes expected');
  const w = wasmAfwReadMetrics<{ groups: AfwMetricGroup[] }>(b);
  if (w && Array.isArray(w.groups)) return w;
  const st = strings(b);
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const str = (p: number): string | null => {
    const t = b[p];
    if (t === 2) { const n = u24(b, p + 5); return utf16.decode(b.subarray(p + 8, p + 8 + n)); }
    if (t === 4) return st.get(u32(b, p + 1)) ?? null;
    if (t === 1) return '';
    return null;
  };
  const groups: AfwMetricGroup[] = [];
  let open: AfwMetric[] = [], m: AfwMetric | null = null, flt: AfwFilter | null = null, thr: AfwThreshold | null = null, closed = false, last: AfwMetricGroup | null = null;
  for (const { key, at } of members(b)) {
    if (key === 'AdvancedPrimaryFormula') {
      m = { name: null, advancedPrimary: !!b[at], advancedSecondary: false, advancedTripwire: false, description: '', formula: '', percentFormula: '', highlightFormula: '', remarks: '', formulaFormat: '', percentFormulaFormat: '', basedOnPercent: false, filters: {}, thresholds: [], weight: 0, appliesToRibbons: true, appliesToPhases: true, type: 0, usePercentFormula: false, useHighlightFormula: false, relationshipBased: false };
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
      case 'AppliesToPhases': m.appliesToPhases = !!b[at]; break;
      case 'AppliesToRibbons': m.appliesToRibbons = !!b[at]; break;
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
        flt = m.filters[key.replace('Filter', '').toLowerCase()] = { expressions: [], include: {}, timePhase: 0, basis: 0, prorate: true }; thr = null; break;
      // a filter's Phase Analyzer settings (Acumen help, Metrics form inclusions; enums): Time Phase 0 All / 1 Start / 2 Finish,
      // Date Basis 0 Scheduled / 1 Late / 2 Baseline, Prorating 1 On / 0 Off
      case 'PhaseAnalysisBasis': if (flt) flt.basis = b[at + 2]; break;
      case 'ProrateSwitch': if (flt) flt.prorate = b[at + 2] === 1; break;
      case 'TimePhaseFilter': if (flt) flt.timePhase = b[at + 2]; break;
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

// ---- the whole object tree (ACC-RISK.5): Acumen Risk's stored results ----
// Read from the owner's workbooks (no spec published). The root is 02 u32 id, u16 member count, members. Values:
//   0x22 object: u32 id, type spec (02 u32 id + u24 length + ASCII .NET type name, or 04 + u32 earlier type id), then
//        u16 member count + members; a custom collection writes u16 0 and u32 n tagged items instead; an ISerializable class
//        (SortedSet, comparers) writes 02 u32, a flag byte, u32 n, n (key, value) pairs; a List / Dictionary / array writes
//        a byte, u32 n and n elements (a Guid / DateTime element or key carries a 00 marker; KeyValuePair = 00 key value).
//   0x20 boxed enum (type spec, 00, int32), 0x40 boxed primitive (code byte, value), 0x42 System.Type, 0x01 null.
//   A primitive member is raw bytes without a tag; its size is learnt per class.member the first time (the next member
//   header or the next tag must follow it): 8 double, 4 int32, 1 bool, 6 enum (00 00 int32), 7 nullable enum, 9 / 10
//   DateTime (ticks), 17 / 18 Guid; a null Nullable<T> is the single byte 01.
const PRIM: Record<string, number> = { 'System.Double': 8, 'System.Int32': 4, 'System.Boolean': 1, 'System.DateTime': 8, 'System.Int64': 8, 'System.Single': 4, 'System.Guid': 16, 'System.Decimal': 16, 'Acumen.Fuse.Business.Shift': 5 };
const BOXED: Record<number, number> = { 0: 4, 0x21: 1, 0x71: 5, 0x66: 16, 9: 8, 0x65: 8, 8: 4, 3: 1, 0x0d: 8, 0x0b: 8, 0x0c: 4 };
const RAW = [8, 4, 1, 6, 10, 17, 2, 9, 12, 16, 3, 5, 7, 18, 11];
const COLL = /^(System\.Collections\.|Acumen\.MVVM\.ObservableCollectionEx|Acumen\.Utils\.Serialization\.SerializableDictionary)/;
const TICKS0 = 621355968000000000n;
const latin1 = new TextDecoder('latin1');
const bareType = (t: string): string => { let d = 0; for (let k = 0; k < t.length; k++) { const c = t[k]; if (c === '[') d++; else if (c === ']') d--; else if (c === ',' && d === 0) return t.slice(0, k); } return t; };
function genArgs(t: string): string[] {
  const i = t.indexOf('[['); if (i < 0) return [];
  const starts: number[] = []; let d = 0;
  for (let k = i + 1; k < t.length; k++) { const c = t[k]; if (c === '[') { if (d === 0) starts.push(k + 1); d++; } else if (c === ']') { d--; if (d < 0) break; } }
  return starts.map((s) => bareType(t.slice(s)));
}

/** Parses a decompressed .afw into { root, objs } (objs: object / string id -> value, to resolve { ref } values). */
export function readAfwTree(b: Uint8Array): AfwTreeResult {
  if (!(b instanceof Uint8Array)) throw new Error('readAfwTree: bytes expected');
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const U24 = (p: number): number => u24(b, p), U32 = (p: number): number => u32(b, p), u16 = (p: number): number => b[p] | (b[p + 1] << 8);
  const hex = (p: number, n: number): string => Array.from(b.subarray(p, p + n), (x) => x.toString(16).padStart(2, '0')).join('');
  const types = new Map<number, string>([[0x0e, 'System.Collections.Generic.List`1[[System.Guid, mscorlib]], mscorlib']]); // built in, never written
  const objs = new Map<number, any>(), strs = new Map<number, string>(), kinds = new Map<string, 'tag' | number>();
  let V: any, zeroNext = false;
  const err = (p: number, m: string): Error => new Error(`readAfwTree: ${m} at byte ${p}: ${hex(p, 16)}`);
  const header = (p: number): { name: string; at: number } | null => {
    const L = U24(p); if (L < 2 || L > 120 || L & 1 || p + 3 + L > b.length) return null;
    for (let i = 0; i < L; i += 2) { const c = b[p + 3 + i]; if (b[p + 4 + i] || !((c >= 48 && c <= 57) || (c >= 65 && c <= 90) || (c >= 97 && c <= 122) || c === 95)) return null; }
    const c0 = b[p + 3]; if (!((c0 >= 65 && c0 <= 90) || c0 === 95 || (c0 >= 97 && c0 <= 122))) return null;
    return { name: utf16.decode(b.subarray(p + 3, p + 3 + L)), at: p + 3 + L };
  };
  // what may start right after the last member of an object (its size cannot be checked against a next header)
  const follows = (q: number): boolean => q === b.length || [0x22, 2, 4, 1, 0x40, 0x42].includes(b[q]) || (b[q] === 0x20 && [2, 4].includes(b[q + 1])) || (zeroNext && b[q] === 0) || (b[q + 1] === 0 && b[q] > 0 && !!header(q + 2));
  const typeSpec = (p: number): [string, number] => {
    if (b[p] === 2) { const n = U24(p + 5), s = latin1.decode(b.subarray(p + 8, p + 8 + n)); types.set(U32(p + 1), s); return [s, p + 8 + n]; }
    if (b[p] === 4) { const s = types.get(U32(p + 1)); if (s == null) throw err(p, 'unknown type ref'); return [s, p + 5]; }
    throw err(p, 'bad type spec');
  };
  const ticks = (p: number): number => Number(((dv.getBigUint64(p, true) & 0x3fffffffffffffffn) - TICKS0) / 10000n); // ms since 1970
  const raw = (p: number, L: number): number | boolean | string => {
    if (L === 8) return dv.getFloat64(p, true);
    if (L === 4) return dv.getInt32(p, true);
    if (L === 1) return !!b[p];
    if (L === 6) return dv.getInt32(p + 2, true);
    if (L === 7) return dv.getInt32(p + 3, true);
    if (L === 10 || L === 9) return ticks(p + L - 8);
    if (L === 17) return hex(p + 1, 16);
    if (L === 18) return hex(p + 2, 16);
    return hex(p, L);
  };
  function tagged(p: number): number | null {
    const t = b[p];
    if (t === 1) { V = null; return p + 1; }
    if (t === 2 && b[p + 5] === 1 && (U24(p + 5) & 1)) { // ASSUMED: 02 id, flag 01, u32 n = an untyped array (tagged items, or raw items of one size)
      const n = U32(p + 6), arr: any[] = []; if (n > b.length - p || n > 5000000) throw err(p, 'array size'); let q = p + 10;
      if (n && ![1, 2, 4, 0x22, 0x40, 0x42].includes(b[q])) {
        for (const z of [1, 4, 8, 2, 16, 17, 9, 5, 13]) if (header(q + n * z) || follows(q + n * z)) { for (let i = 0; i < n; i++) arr.push(raw(q + i * z, z)); V = arr; return q + n * z; }
        throw err(q, 'raw array');
      }
      for (let i = 0; i < n; i++) { const next = tagged(q); if (next == null) throw err(q, 'array item'); q = next; arr.push(V); }
      objs.set(U32(p + 1), arr); V = arr; return q;
    }
    if (t === 2) { const n = U24(p + 5), s = utf16.decode(b.subarray(p + 8, p + 8 + n)); strs.set(U32(p + 1), s); V = s; return p + 8 + n; }
    if (t === 4) { const id = U32(p + 1); V = strs.has(id) ? strs.get(id) : { ref: id }; return p + 5; }
    if (t === 0x22) return object(p);
    if (t === 0x20) { const [ty, q] = typeSpec(p + 1); V = { enum: bareType(ty), v: dv.getInt32(q + 1, true) }; return q + 5; }
    if (t === 0x40) { const c = b[p + 1], sz = BOXED[c]; if (!sz) throw err(p, 'boxed code'); V = c === 9 ? dv.getFloat64(p + 2, true) : sz === 4 ? dv.getInt32(p + 2, true) : sz === 1 ? !!b[p + 2] : hex(p + 2, sz); return p + 2 + sz; }
    if (t === 0x42) {
      const c = b[p + 5];
      if (c === 0x6a) { const n = U24(p + 6), s = utf16.decode(b.subarray(p + 9, p + 9 + n)); strs.set(U32(p + 1), s); V = s; return p + 9 + n; }
      if (c === 0xfc) { const n = U24(p + 6); V = { type: latin1.decode(b.subarray(p + 9, p + 9 + n)) }; return n ? p + 9 + n : p + 10; }
      throw err(p, 'boxed type');
    }
    return null;
  }
  function elem(p: number, ty: string): number {
    if (ty === 'Acumen.Fuse.Business.VirtualProject' && b[p] === 2 && header(p + 7)) {
      const o: Record<string, any> = { $t: ty }; objs.set(U32(p + 1), o);
      const q = membersTree(p + 7, u16(p + 5), ty, o); V = o; return q;
    }
    if (PRIM[ty] != null) { const L = PRIM[ty]; V = ty === 'System.DateTime' ? ticks(p) : ty === 'System.Guid' ? hex(p, 16) : raw(p, L); return p + L; }
    if (/^System\.Collections\.Generic\.KeyValuePair`2/.test(ty)) {
      if (b[p] !== 0) throw err(p, 'key / value marker');
      const [k, v] = genArgs(ty); let q = elem(p + 1, k); const kv = V; q = elem(q, v); V = [kv, V]; return q;
    }
    const q = tagged(p); if (q == null) throw err(p, 'element of ' + ty); return q;
  }
  const marker = (t: string): number => (/^System\.(Guid|DateTime)$/.test(t) ? 1 : 0);
  function object(p: number): number {
    const id = U32(p + 1), [ty, q0] = typeSpec(p + 5), tn = bareType(ty); let q = q0;
    if (b[q] === 2 && !header(q + 2) && b[q + 5] === 0 && (U32(q + 6) === 0 || [2, 4].includes(b[q + 10]))) { // ISerializable
      const n = U32(q + 6), o: Record<string, any> = { $t: tn }; q += 10;
      for (let i = 0; i < n; i++) { const qk = tagged(q); if (qk == null) throw err(p, 'invalid key'); q = qk; const k = V; const qv = tagged(q); if (typeof k !== 'string' || k === '__proto__' || qv == null) throw err(p, 'invalid key'); q = qv; o[k] = V; }
      objs.set(id, o); V = o; return q;
    }
    const isArr = tn.endsWith('[]');
    if (COLL.test(tn) || isArr) {
      const ga = genArgs(ty), out: any[] = [];
      if (/Dictionary`2|SortedList`2/.test(tn)) {
        const n = U32(q + 1); q += 5;
        for (let i = 0; i < n; i++) { q = elem(q + marker(ga[0]), ga[0]); const k = V, z = zeroNext; zeroNext = !!marker(ga[0]); q = elem(q + marker(ga[1]), ga[1]); zeroNext = z; out.push([k, V]); }
      } else {
        let n: number; if (/^System\.Collections\.Generic\.(List|SortedSet)`1/.test(tn) || isArr) { n = U32(q + 1); q += 5; } else { n = U32(q); q += 4; }
        if (n > b.length - q || n > 5000000) throw err(q, 'collection size');
        const et = isArr ? tn.slice(0, -2) : ga[0], m = marker(et);
        for (let i = 0; i < n; i++) { const next = b[q] === 0x40 ? tagged(q) : elem(q + m, et); if (next == null) throw err(q, 'collection item'); q = next; out.push(V); }
      }
      objs.set(id, out); V = out; return q;
    }
    const o: Record<string, any> = { $t: tn }; objs.set(id, o);
    const cnt = u16(q);
    if (!(cnt === 0 ? (header(q + 2) || q + 2 >= b.length) : header(q + 2))) { // custom collection: u32 n tagged items
      const n = U32(q), items: any[] = []; q += 4;
      for (let i = 0; i < n; i++) { const r = tagged(q); if (r == null) throw err(q, 'item of ' + ty); q = r; items.push(V); }
      o.$items = items; V = o; return q;
    }
    q = membersTree(q + 2, cnt, tn, o);
    // ASSUMED: a collection subclass writes its members, then u32 n + n items, then the derived class's own member block
    if (cnt && !header(q) && b[q + 3] === 0 && ((U32(q) > 0 && U32(q) < 1e7 && [0x22, 2, 4].includes(b[q + 4])) || (b[q] === 0 && header(q + 4)))) {
      const n = U32(q), items: any[] = []; q += 4;
      for (let i = 0; i < n; i++) { const r = tagged(q); if (r == null) throw err(q, 'item of ' + ty); q = r; items.push(V); }
      o.$items = items;
      const c2 = u16(q); if (c2 && header(q + 2)) q = membersTree(q + 2, c2, tn + '#2', o);
    }
    V = o; return q;
  }
  function membersTree(q: number, cnt: number, cls: string, o: Record<string, any>): number {
    for (let m = 0; m < cnt; m++) { const h = header(q); if (!h) throw err(q, `member ${m + 1} of ${cnt} of ${cls}`); q = value(h.at, cls + '.' + h.name, m === cnt - 1); if (h.name === '__proto__') throw err(q, 'invalid member'); o[h.name] = V; }
    return q;
  }
  function value(p: number, key: string, last: boolean): number {
    if (key === 'Acumen.Fuse.Business.Activity.Wbs' || key === 'Acumen.Fuse.Business.VirtualActivity.Wbs' || key === 'Acumen.Fuse.Business.AcumenActivity.Wbs') {
      if (b[p] === 1) { V = null; return p + 1; }
      if (b[p] !== 0 || b[p + 1] !== 0 || p + 18 > b.length) throw err(p, 'invalid nullable Guid for ' + key);
      V = raw(p, 18); return p + 18;
    }
    if (/\.(UseUncertainty|IsEnabled|IsMitigating|UseAbsoluteMapping)$/.test(key) && (b[p] === 0 || b[p] === 1) && (header(p + 1) || last)) { V = b[p] === 1; return p + 1; }
    const k = kinds.get(key);
    if (k === 'tag') { const q = tagged(p); if (q == null) throw err(p, 'tag expected for ' + key); return q; }
    if (typeof k === 'number') {
      if (b[p] === 1 && k > 1 && (header(p + 1) || (last && follows(p + 1))) && !header(p + k)) { V = null; return p + 1; }
      V = raw(p, k); return p + k;
    }
    const t = b[p];
    if ([1, 2, 4, 0x20, 0x22, 0x40, 0x42].includes(t)) {
      try { const q = tagged(p); if (q != null && (header(q) || (last && (follows(q) || (t !== 1 && t !== 4))))) { if (t !== 1 && t !== 4) kinds.set(key, 'tag'); return q; } } catch (e) { if (t === 0x22 || t === 0x42) throw e; }
    }
    if (last) for (const L of RAW) {
      const q = p + L;
      if (b[q] === 0x22 && b[q + 5] === 4 && types.has(U32(q + 6)) && u16(q + 10) && header(q + 12)) { kinds.set(key, L); V = raw(p, L); return q; }
    }
    for (const L of RAW) if (header(p + L) || (last && follows(p + L))) { kinds.set(key, L); V = raw(p, L); return p + L; }
    throw err(p, 'cannot size ' + key);
  }
  if (b[0] !== 2) throw err(0, 'not a workbook');
  const root: Record<string, any> = { $t: 'ROOT' };
  const end = membersTree(7, u16(5), 'ROOT', root);
  if (end !== b.length) throw err(end, 'trailing bytes');
  return { root, objs };
}

// Acumen Risk results stored in a workbook (Projects[0], after a Risk run): per activity id the deterministic duration (days),
// the Finish / Start histograms ([ms since 1970, iterations]), the Duration (hours) and TotalFloat histograms, the criticality
// counts (events: [[event id, iterations]]) and the duration contributions (sums over the iterations, minutes).
export function readAcumenRiskResults(b: Uint8Array): Record<string, any> {
  return storedRisk(readAfwTree(b), 0);
}

export function storedRisk({ root, objs }: AfwTreeResult, index: number): Record<string, any> {
  const entry = root.Projects?.[index];
  const P = entry?.ref != null ? objs.get(entry.ref) : entry;
  if (!P) throw new Error('readAcumenRiskResults: no project');
  const deref = (v: any): any => (v && v.ref != null ? objs.get(v.ref) : v);
  const parts = (t: any) => t && { events: (t.Events || []).map(([e, v]: [any, any]) => { const o = deref(e); return [o ? o.Id ?? o.Name ?? null : null, v]; }), logic: t.Logic ?? 0, uncertainty: t.Uncertainty ?? 0 };
  const table = (t: any) => (t && t.Table) || null;
  const res = (r: any) => r && { deterministicDuration: r.DeterministicDuration, finish: table(r.Finish), start: table(r.Start), duration: table(r.Duration), totalFloat: table(r.TotalFloat), criticality: parts(r.Criticality), projectContribution: parts(r.ProjectDurationContribution), selfContribution: parts(r.SelfDurationContribution) };
  const ra = P.RiskAnalysis || {}, s = ra.Settings || {}, o = ra.Outputs || {};
  const activities = new Map<any, any>(), activityIds: any[] = [];
  for (const a0 of P.ActivityList || []) { const a = deref(a0), id = a ? deref(a.Id) ?? a.Id : null; activityIds.push(id); if (a && a.RiskAnalysisResults) activities.set(id, res(a.RiskAnalysisResults)); }
  return {
    iterations: o.IterationsRun ?? s.Iterations ?? null, seed: o.Seed ?? s.Seed ?? null, exposureAt: (s.Tornado && s.Tornado.CalculateRiskExposureAt) || null, project: res(P.RiskAnalysisResults), activities, activityIds,
    register: riskRegister(deref(P.RiskRegister), deref)
  };
}

// The workbook's Risk Register in readRiskRegister's shape (acumenRisk.js), plus each event's Seed (its own Random, acumen.js
// simulateAcumen); the Excel export has no Seed. Link durations are minutes in the workbook, hours here (the export's unit).
// Type 0 = Threat (every event seen), else Opportunity; DistributionType 0 = Triangle (the only one seen; others read as Triangle).
function riskRegister(RR: Record<string, any> | null, deref: (v: any) => any) {
  if (!RR || !RR.Events) return null;
  const side = (l: Record<string, any>, s: string) => ({
    minProb: l[s + 'MinProbability'], maxProb: l[s + 'MaxProbability'], minDur: l[s + 'MinRemainingDuration'] / 60,
    mlDur: l[s + 'ModeRemainingDuration'] / 60, maxDur: l[s + 'MaxRemainingDuration'] / 60
  });
  const events = RR.Events.map(deref).map((e: Record<string, any>) => ({
    id: deref(e.Id) ?? e.Id, seed: e.Seed, enabled: e.IsEnabled !== false, absolute: e.UseAbsoluteMapping === true,
    type: e.Type ? 'Opportunity' : 'Threat', name: deref(e.Name) ?? e.Name, shape: 'tri', prob: e.CurrentProbabilityImpact, sched: e.ScheduleImpact,
    mitigation: { enabled: e.IsMitigating === true, duration: (e.MitigationDuration || 0) / 60, durationUnit: 'h', cost: e.MitigationCost },
    post: { prob: e.MitigatedProbabilityImpact, sched: e.MitigatedScheduleImpact }
  }));
  const links = (RR.ActivityEvents || []).map(deref).map((l: Record<string, any>) => {
    const a = deref(l.Activity), ev = deref(l.Event);
    return { act: a && (deref(a.Id) ?? a.Id), risk: ev && (deref(ev.Id) ?? ev.Id), cur: side(l, 'Current'), post: side(l, 'Mitigated'), mitDur: (l.MitigationDuration || 0) / 60, mitDurUnit: 'h' };
  });
  return { events, links, steps: [], template: null };
}

// .riskoutputs (Acumen's per-iteration file next to the workbook), not compressed, little endian:
//   u32 version (3), u64, then the u64 offsets of the three sections at bytes 12, 24 and 36.
//   section 1: u32 count, count x (u32 iteration, u32 activity index in ActivityList order, u8 critical)
//   section 2: u32 iterations, per iteration u32 m and m x (u32 relationship index, int32 minutes): the critical driving
//              relationships of that iteration with the change of the predecessor's own duration (sampled - deterministic)
//   section 3: u32 iterations, then 4 bytes per iteration (zeros in every file seen; not read)
export function readRiskOutputs(b: Uint8Array, { summary = false }: { summary?: boolean } = {}): RiskOutputsResult {
  if (!(b instanceof Uint8Array) || b.length < 48) throw new Error('readRiskOutputs: bytes expected');
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const off = (p: number): number => Number(dv.getBigUint64(p, true));
  const s1 = off(12), s2 = off(24), s3 = off(36);
  if (dv.getUint32(0, true) !== 3 || s1 !== 44 || s2 < s1 + 4 || s3 < s2 + 4 || s3 + 4 > b.length) throw new Error('Unsupported or invalid riskoutputs header');
  if (s1 + 4 > b.length || s2 + 4 > b.length) throw new Error('readRiskOutputs: bad section offsets');
  const N = dv.getUint32(s2, true), count = dv.getUint32(s1, true), n = N ? count / N : 0;
  if (!n || n > 500000 || N > 100000 || !Number.isInteger(n) || s1 + 4 + 9 * count !== s2 || dv.getUint32(s3, true) !== N || s3 + 4 + 4 * N !== b.length) throw new Error('readRiskOutputs: section 1 is not iterations x activities');
  const critical = new Uint8Array(count).fill(2); // [iteration * activities + activity]
  for (let r = 0; r < count; r++) {
    const p = s1 + 4 + 9 * r, it = dv.getUint32(p, true), a = dv.getUint32(p + 4, true);
    if (it >= N || a >= n || b[p + 8] > 1 || critical[it * n + a] !== 2) throw new Error('readRiskOutputs: section 1 record out of range');
    critical[it * n + a] = b[p + 8];
  }
  const driving: Map<number, number>[] = []; let records = 0;
  let p = s2 + 4;
  for (let i = 0; i < N; i++) {
    const m = dv.getUint32(p, true); p += 4;
    records += m;
    if (p + 8 * m > s3) throw new Error('readRiskOutputs: section 2 is cut short');
    if (summary) { p += 8 * m; continue; }
    const mp = new Map<number, number>();
    for (let k = 0; k < m; k++, p += 8) mp.set(dv.getUint32(p, true), dv.getInt32(p + 4, true));
    driving.push(mp);
  }
  if (p !== s3) throw new Error('Invalid driving section length');
  return { version: dv.getUint32(0, true), iterations: N, activities: n, critical, driving, records };
}
