// Spider JSON shape -> .sprj bytes: the inverse of io/sprj.js (the decoder), written against a real Spider file used as the template.
//   encodeSprj(sp, templateBytes?) -> Uint8Array        sp = the shape sprjToSpiderJSON returns (activities, links, resources, assigns ...)
//   setSprjTemplate(bytes)                             the template used when encodeSprj gets none (the browser fetches a shipped Spider demo file)
// How: the template's own layout (sprjLayout: project tag block, tables, dictionaries) is kept byte for byte, and each table the model carries
// is re-encoded in place: its records are built from the rows with the template's dictionary (field code -> tag and type), the record marker and the
// cross-reference blob follow what the decoder reads (link -> activities, assignment -> activity / resource / input rows, cost and material
// sub tables, crews, pools, centres, structures, calendars). A table the model has no array for is copied; an empty array drops the table.
// Gate (scripts/test-industry-demos.mjs): decode(encode(x)) equals x for every generated file, and decode(encode(decode(f))) equals decode(f) for
// Spider's own 1km road files. ASSUMED, not provable here: that SDPM Layout itself opens the result (its format has no public specification;
// the bytes the decoder does not read are copied from the template, a cross-reference blob the decoder does not read follows the layout seen in
// the template, e.g. an activity's [0, preds, succs, assignments, inputs, -1, team, 0]).
import { sprjLayout, KIND_KEY, REPEAT_KIND, STRUCT_FIRST, STRUCT_ROOT, parseTime } from './sprj.js';
import { engineApi } from '../engine/engineApi.js';
import KNOW from './sprjKnowledge.ts';

type ByteInput = Uint8Array | ArrayBuffer | ArrayLike<number>;
type SprjTagTuple = [number, number, any];

let defaultTemplate: Uint8Array | null = null;
const u8 = (b: ByteInput): Uint8Array => (b instanceof Uint8Array ? b : new Uint8Array(b as ArrayBuffer));
/** the template encodeSprj uses when it is called without one */
export function setSprjTemplate(bytes: ByteInput): void { defaultTemplate = u8(bytes); }

// ------------------------------------------------------------------------------------------------ byte builder
class Out {
  parts: Uint8Array[];
  cur: Uint8Array;
  n: number;
  total: number;
  constructor() { this.parts = []; this.cur = new Uint8Array(1 << 16); this.n = 0; this.total = 0; }
  room(k: number): void { if (this.n + k > this.cur.length) { this.flush(); if (k > this.cur.length) this.cur = new Uint8Array(k); } }
  flush(): void { if (this.n) { this.parts.push(this.cur.slice(0, this.n)); this.total += this.n; this.n = 0; } }
  bytes(b: Uint8Array): void { if (b.length > 4096) { this.flush(); this.parts.push(b); this.total += b.length; return; } this.room(b.length); this.cur.set(b, this.n); this.n += b.length; }
  num(k: number, fn: (d: DataView) => void): void { this.room(k); fn(new DataView(this.cur.buffer, this.n, k)); this.n += k; }
  u16(v: number): void { this.num(2, (d) => d.setUint16(0, v, true)); }
  u32(v: number): void { this.num(4, (d) => d.setUint32(0, v >>> 0, true)); }
  i32(v: number): void { this.num(4, (d) => d.setInt32(0, v | 0, true)); }
  f64(v: number): void { this.num(8, (d) => d.setFloat64(0, v, true)); }
  done(): Uint8Array { this.flush(); const r = new Uint8Array(this.total); let p = 0; for (const x of this.parts) { r.set(x, p); p += x.length; } return r; }
}
// strings are single bytes in the file (cp1252 in the decoder): a character cp1252 cannot hold is written as '?'
const CP1252 = new Map<number, number>([...'\u20ac\u0081\u201a\u0192\u201e\u2026\u2020\u2021\u02c6\u2030\u0160\u2039\u0152\u008d\u017d\u008f\u0090\u2018\u2019\u201c\u201d\u2022\u2013\u2014\u02dc\u2122\u0161\u203a\u0153\u009d\u017e\u0178'].map((c, i) => [c.charCodeAt(0), 0x80 + i]));
const enc = (s: string): Uint8Array => { const r = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); r[i] = CP1252.get(c) ?? (c < 256 && !(c >= 0x80 && c < 0xA0) ? c : 63); } return r; };
function putTag(o: Out, tag: number, typ: number, v: any): void {
  const lo = typ & 0x0F;
  o.u16(tag); o.u16(typ);
  if (lo === 5) { const b = enc(String(v)).subarray(0, 0xFFFF); o.u16(b.length); o.bytes(b); }
  else if (lo === 3) o.i32(v);
  else if (lo === 4) o.u32(v);
  else if (lo === 1) o.f64(v);
  else if (lo === 0x0C) { o.u32(v.length); for (const x of v) o.u32(x); }
  else throw new Error('sprjWrite: tag type ' + typ.toString(16) + ' not writable');
}
// a model value (the decoder's text form) -> the stored value of type typ; null = not writable (left out)
function toVal(v: unknown, typ: number): any {
  if (v === undefined || v === null) return null;
  const lo = typ & 0x0F;
  if (lo === 5) return String(v);
  if (v === '' || (Array.isArray(v) && lo !== 0x0C)) return null;
  if (lo === 3) { const n = Number(v); return Number.isInteger(n) ? n : null; }
  if (lo === 1) { const n = Number(v); return Number.isFinite(n) ? n : null; }
  if (lo === 4) { const n = typeof v === 'number' ? v : parseTime(String(v)); return Number.isFinite(n) && n >= 0 ? n : null; }
  if (lo === 0x0C) { const a = (Array.isArray(v) ? v : [v]).map((x) => (typeof x === 'number' ? x : parseTime(String(x)))); return a.every(Number.isFinite) ? a : null; }
  return null;
}
const list = (a: number[]): number[] => [4 * a.length, ...a];
const f64Words = (v: number): [number, number] => { const d = new DataView(new ArrayBuffer(8)); d.setFloat64(0, v, true); return [d.getInt32(0, true), d.getInt32(4, true)]; };

// the decoder's table names (sprj.js decodeSprj), on the template's layout
function nameTables(L: Record<string, any>): { t: Record<string, any>; key: string | null }[] {
  const repI: Record<number, number> = {}, seen = new Set<string>();
  let structI = 0;
  return L.tables.map((t: Record<string, any>) => {
    let k: string | null = (KIND_KEY as Record<number, string>)[t.kind] ?? null;
    const rk = (REPEAT_KIND as Record<number, string[]>)[t.kind];
    if (rk) { const i = repI[t.kind] || 0; repI[t.kind] = i + 1; k = rk[i] || null; }
    if (t.kind === 118) {
      const nm = (t.records[0] && t.records[0].tags.find(([tg, ty]: [number, number]) => tg === 2 && (ty & 0x0F) === 5)) || [], n = ++structI;
      k = STRUCT_FIRST[n - 1] || (STRUCT_ROOT as Record<string, string>)[String(nm[2] || '').trim().toLowerCase()];
      if (!k || seen.has(k)) k = 'structure_' + n;
    }
    if (k) seen.add(k);
    return { t, key: k };
  });
}

// what each modelled table needs besides its row fields: the marker byte the decoder reads and the cross-reference blob
const MODELLED = new Set<string>(['activities', 'materials', 'resources', 'links', 'assigns', 'costs', 'performance', 'teams', 'assignsResourcesMults', 'assignsResourcesSkills',
  'resourcesMults', 'resourcesSkills', 'costCenters', 'resCenters', 'weeks', 'calendars', 'excepts', 'wbsCont', 'obsCont', 'mbsCont', 'rbsCont', 'monteCarlo', 'actionsLog',
  'layouts', 'trendsProbability']);
const PRESENCE: Record<string, string[]> = { activities: ['Split'], links: ['f_Double'] }; // a field the decoder reads from the presence of its tag: written only when 'Yes'
const DPH_BITS: Record<string, number> = { Duration: 0, Productivity: 4, Hammock: 8, Milestone: 12 };
const TYPE_SF: Record<string, number> = { 'Finish-Start': 0, 'Start-Start': 1, 'Finish-Finish': 2, 'Start-Finish': 3 };
const hmSec = (s: unknown): number => { const m = /^(\d+):(\d\d)$/.exec(String(s).trim()); return m ? +m[1] * 3600 + +m[2] * 60 : NaN; };

/**
 * sp: Spider JSON shape (the decoder's output, or a generated project in that shape). templateBytes: a real .sprj (default: setSprjTemplate).
 * -> Uint8Array, a .sprj that sprjToSpiderJSON reads back to sp on every field it reads. Throws on a missing template or an unknown reference.
 */
export function encodeSprj(sp: Record<string, any>, templateBytes?: ByteInput): Uint8Array {
  const tbRaw = templateBytes ? u8(templateBytes) : defaultTemplate;
  if (!tbRaw) throw new Error('encodeSprj: no template (pass a Spider .sprj or call setSprjTemplate)');
  const tb: Uint8Array = tbRaw;
  const L: Record<string, any> = sprjLayout(tb), named = nameTables(L), K: Record<string, any> = KNOW;
  const rows = (k: string): Record<string, any>[] => (Array.isArray(sp[k]) ? sp[k] : []);
  const idx = (k: string, f = 'Code'): Map<string, number> => { const m = new Map<string, number>(); rows(k).forEach((r, i) => { const c = String(r[f] ?? ''); if (!m.has(c)) m.set(c, i); }); return m; };
  const actI = idx('activities'), resI = idx('resources'), matI = idx('materials'), costRow = idx('costs'), skillI = idx('resourcesSkills'), weekI = idx('weeks'), excI = idx('excepts');
  // a reference by code -> row index; an empty code (a row whose reference the decoder could not resolve) -> an index past every table, which reads back empty
  const must = (m: Map<string, number>, code: unknown, what: string): number => { if (code === undefined || code === '') return 0x3FFFFFFF; const i = m.get(String(code)); if (i === undefined) throw new Error(`encodeSprj: ${what} "${code}" not found`); return i; };
  // a record lists its cost rows by sub table number n (0x3F00 + n), so the order of the cost rows of any one object tells the order of n:
  // n follows that order (a topological sort of the costs), ties in the costs table's own order
  const costI = new Map<string, number>();
  {
    const after = new Map<string, Set<string>>(), indeg = new Map<string, number>([...costRow.keys()].map((c) => [c, 0]));
    for (const k of ['activitiesCosts', 'assignsCosts', 'resourcesCosts', 'teamsCosts']) {
      let prev: string | null = null, obj: string | null = null;
      for (const r of rows(k)) {
        const o = k + '|' + r.OperCode + '|' + r.ResCode + '|' + r.TeamCode, c = String(r.CostCode);
        if (o === obj && prev !== null && prev !== c && !(after.get(prev) || new Set()).has(c)) {
          let s = after.get(prev); if (!s) { s = new Set(); after.set(prev, s); } s.add(c);
          indeg.set(c, (indeg.get(c) || 0) + 1);
        }
        obj = o; prev = c;
      }
    }
    const ready = [...costRow.keys()].filter((c) => !indeg.get(c));
    while (ready.length) {
      ready.sort((a, c) => costRow.get(a)! - costRow.get(c)!);
      const c = ready.shift()!; costI.set(c, costI.size);
      for (const d of after.get(c) || []) { indeg.set(d, indeg.get(d)! - 1); if (!indeg.get(d)) ready.push(d); }
    }
    for (const c of costRow.keys()) if (!costI.has(c)) costI.set(c, costI.size); // a cycle (orders that contradict): table order
  }
  const asgI = new Map<string, number>(); rows('assigns').forEach((r, i) => { const k = r.OperCode + '\u0001' + r.ResCode; if (!asgI.has(k)) asgI.set(k, i); });
  const group = (k: string, f: string): Map<string, number[]> => { const m = new Map<string, number[]>(); rows(k).forEach((r, i) => { const c = String(r[f] ?? ''); let arr = m.get(c); if (!arr) { arr = []; m.set(c, arr); } arr.push(i); }); return m; };
  const linkPred = group('links', 'SuccCode'), linkSucc = group('links', 'PredCode'), asgOfAct = group('assigns', 'OperCode'), asgOfRes = group('assigns', 'ResCode');
  const teamOf = new Map<string, number>(); rows('teams').forEach((r, i) => { if (!teamOf.has(String(r.OperCode))) teamOf.set(String(r.OperCode), i); });
  const perfAct = new Map<number, number[]>(), perfAsg = new Map<number, number[]>();
  rows('performance').forEach((r, i) => {
    if (r.ResCode) {
      const a = asgI.get(r.OperCode + '\u0001' + r.ResCode);
      if (a === undefined) throw new Error(`encodeSprj: performance row ${i} names no assignment`);
      let arr = perfAsg.get(a); if (!arr) { arr = []; perfAsg.set(a, arr); } arr.push(i);
    } else {
      const a = must(actI, r.OperCode, 'activity');
      let arr = perfAct.get(a); if (!arr) { arr = []; perfAct.set(a, arr); } arr.push(i);
    }
  });

  // cost and material sub tables of each record: key 'table|code' -> { costs: Map n -> {typ: v}, mats: Map m -> {typ: v} }
  const subs = new Map<string, { costs: Map<number, Record<number, any>>; mats: Map<number, Record<number, any>> }>();
  const sub = (key: string) => { let s = subs.get(key); if (!s) { s = { costs: new Map(), mats: new Map() }; subs.set(key, s); } return s; };
  const put = (map: Map<number, Record<number, any>>, n: number, vals: [number, unknown][]): void => {
    let o = map.get(n); if (!o) { o = {}; map.set(n, o); }
    for (const [t, v] of vals) { const x = toVal(v, 1); if (x !== null) o[t] = x; }
  };
  const costVals = (r: Record<string, any>): [number, unknown][] => [[0x1001, r.Plan ?? '0'], [0x2001, r.Fact], [1, r.Fix], [0x3401, r.Hour], [0x4401, r.PerVolume]];
  const matVals = (r: Record<string, any>): [number, unknown][] => [[0x1001, r.Plan], [0x2001, r.Fact], [1, r.Fix], [65, r.FixPes], [129, r.FixExp], [193, r.FixOpt], [0x3401, r.Hour], [0x3441, r.HourPes], [0x3481, r.HourExp], [0x34C1, r.HourOpt],
    [0x4401, r.PerVolume], [0x4441, r.PerVolumePes], [0x4481, r.PerVolumeExp], [0x44C1, r.PerVolumeOpt]];
  // the decoder lists the cost / material rows of the assignments in assignment order, so two assignments of one resource to one activity are told
  // apart by walking that order: a row goes to the first matching assignment at or after the previous row's that does not hold its code yet
  // (the same for the teams: an activity can have several)
  const rowCursor = (table: string, keyOf: (r: Record<string, any>, sub: boolean) => string) => {
    let cur = 0; const held = new Map<number, Set<unknown>>(), all = rows(table);
    return (r: Record<string, any>, code: unknown): string => {
      const key = keyOf(r, true);
      for (let j = cur; j < all.length; j++) {
        if (keyOf(all[j], false) !== key) continue;
        let h = held.get(j); if (!h) { h = new Set(); held.set(j, h); }
        if (h.has(code)) continue;
        h.add(code); cur = j; return table + '|' + j;
      }
      throw new Error(`encodeSprj: ${table} row for "${key}" not found`);
    };
  };
  const asgOf = (x: Record<string, any>): string => x.OperCode + '\u0001' + x.ResCode;
  const teamOfRow = (x: Record<string, any>, isSub: boolean): string => x.OperCode + '\u0001' + (isSub ? x.TeamCode : x.Code);
  const cursors: Record<string, (r: Record<string, any>, code: unknown) => string> = { assignsCosts: rowCursor('assigns', asgOf), assignsMaterials: rowCursor('assigns', asgOf), teamsCosts: rowCursor('teams', teamOfRow), teamsMaterials: rowCursor('teams', teamOfRow) };
  const cursorKey = (r: Record<string, any>, k: string): string => cursors[k](r, r.CostCode ?? r.MatCode);
  const subSpecs: [string, (r: Record<string, any>, k: string) => string, (r: Record<string, any>) => [number, unknown][], 'costs' | 'mats'][] = [
    ['activitiesCosts', (r) => 'activities|' + r.OperCode, costVals, 'costs'], ['assignsCosts', cursorKey, costVals, 'costs'],
    ['resourcesCosts', (r) => 'resources|' + r.ResCode, costVals, 'costs'], ['teamsCosts', cursorKey, costVals, 'costs'],
    ['activitiesMaterials', (r) => 'activities|' + r.OperCode, matVals, 'mats'], ['assignsMaterials', cursorKey, matVals, 'mats'], ['resourcesMaterials', (r) => 'resources|' + r.ResCode, matVals, 'mats'],
    ['teamsMaterials', cursorKey, matVals, 'mats'], ['wbsMaterials', (r) => 'wbsCont|' + r.PhaseCode, matVals, 'mats'], ['obsMaterials', (r) => 'obsCont|' + r.PhaseCode, matVals, 'mats'],
  ];
  for (const [k, key, vals, kind] of subSpecs) {
    for (const r of rows(k)) {
      const s = sub(key(r, k));
      if (kind === 'costs') put(s.costs, must(costI, r.CostCode, 'cost'), vals(r)); else put(s.mats, must(matI, r.MatCode, 'material'), vals(r));
    }
  }
  for (const r of rows('materialsCosts')) put(sub('materials|' + r.MatCode).costs, must(costI, r.CostCode, 'cost'), [[1, r.Fix], [65, r.FixPes], [129, r.FixExp], [193, r.FixOpt]]);
  // user field values: the field's own value tag (a dictionary entry of the template)
  const ufTag = new Map<string, any>(Object.values(L.userfields).map((e: any) => [e.code, e]));
  const ufv = new Map<string, SprjTagTuple[]>();
  for (const r of rows('userFieldsValues')) {
    const e = ufTag.get(r.Code); if (!e) continue; // a user field the template has no dictionary entry for cannot be stored
    const key = (r.ObjType === 'R' ? 'resources|' : 'activities|') + r.ObjCode;
    let arr = ufv.get(key); if (!arr) { arr = []; ufv.set(key, arr); }
    arr.push([e.tag, e.typ, r.Value]);
  }

  // record blobs (int32 words) and marker bytes, per table
  const tmplRecs = new Map<string | null, Record<string, any>[]>(named.map(({ t, key }) => [key, t.records]));
  const tmplMarker = (key: string, i: number): Uint8Array => { const rs = tmplRecs.get(key) || []; const r = rs[Math.min(i, rs.length - 1)]; return r ? Uint8Array.from(r.marker) : new Uint8Array(4); };
  const perfTails: { act: Uint8Array; asg: Uint8Array; actM: Uint8Array | null; asgM: Uint8Array | null } = { act: new Uint8Array(0), asg: new Uint8Array(0), actM: null, asgM: null };
  for (const r of tmplRecs.get('performance') || []) {
    const isAct = r.marker[1] === 0x40;
    if (isAct && !perfTails.actM) { perfTails.actM = Uint8Array.from(r.marker); perfTails.act = Uint8Array.from(r.blob.subarray(8)); }
    if (!isAct && !perfTails.asgM) { perfTails.asgM = Uint8Array.from(r.marker); perfTails.asg = Uint8Array.from(r.blob.subarray(8)); }
  }
  // a structure's tree from Level and row order (the decoded rows carry no parent): a node's children are the following nodes one level deeper,
  // until a node at its level or above (rows in tree order); a node left without a parent takes the nearest node one level up, before it, else after
  const structChildren = (k: string): number[][] => {
    const ns = rows(k), lv = ns.map((r) => Number(r.Level) || 1), parent = new Array<number>(ns.length).fill(-1);
    ns.forEach((_r, i) => { for (let j = i + 1; j < ns.length && lv[j] > lv[i]; j++) if (lv[j] === lv[i] + 1 && parent[j] < 0) parent[j] = i; });
    ns.forEach((_r, j) => {
      if (lv[j] <= 1 || parent[j] >= 0) return;
      for (let d = 1; d < ns.length && parent[j] < 0; d++) for (const i of [j - d, j + d]) if (i >= 0 && i < ns.length && lv[i] === lv[j] - 1 && parent[j] < 0) parent[j] = i;
    });
    return ns.map((_r, i) => parent.map((p, j) => (p === i ? j : -1)).filter((j) => j >= 0));
  };
  const STRUCT: Record<string, [string | null, Map<string, number> | null]> = { wbsCont: ['wbsObjects', actI], obsCont: ['obsObjects', resI], mbsCont: ['mbsObjects', matI], rbsCont: [null, null] };
  const structMembers: Record<string, { by: Map<string, number[]>; children: number[][] }> = {};
  for (const [k, [objs, mi]] of Object.entries(STRUCT)) {
    const by = new Map<string, number[]>();
    if (objs && mi) for (const o of rows(objs)) { const i = mi.get(String(o.ObjCode)); if (i !== undefined) { const pk = String(o.ParentCode); let arr = by.get(pk); if (!arr) { arr = []; by.set(pk, arr); } arr.push(i); } }
    structMembers[k] = { by, children: structChildren(k) };
  }
  const contOf = (k: string, f: string) => group(k, f);
  const multCont = contOf('resourcesMultsCont', 'ResMultCode'), skillCont = contOf('resourcesSkillsCont', 'ResPoolCode'), ccCont = contOf('costCentersCont', 'CentCode'), rcCont = contOf('resCentersCont', 'CentCode');
  const daysOf = group('days', 'WeekCode'), excOfCal = group('calendarsExcepts', 'Calen');

  function recordShape(key: string, r: Record<string, any>, i: number): { m: Uint8Array; words: number[] | null; tail?: Uint8Array | null; raw?: Uint8Array } {
    const m = tmplMarker(key, i);
    let blob: number[] = [0], tail: Uint8Array | null = null;
    switch (key) {
      case 'activities': {
        m[0] = (m[0] & ~0x0E) | (r.Alap === 'ALAP' ? 2 : 0) | (DPH_BITS[r.DPH] ?? 0);
        const t = teamOf.get(String(r.Code));
        blob = [0, ...list(linkPred.get(String(r.Code)) || []), ...list(linkSucc.get(String(r.Code)) || []), ...list(asgOfAct.get(String(r.Code)) || []), ...list(perfAct.get(i) || []), -1, ...list(t === undefined ? [] : [t]), 0];
        break;
      }
      case 'resources': blob = [0, ...list(asgOfRes.get(String(r.Code)) || []), 0, 0, 0]; break;
      case 'materials': blob = [0, 0x10000 | (0x7000 + i), 0]; break;
      case 'costs': blob = [0, 0x10000 | (0x3F00 + costI.get(String(r.Code))!), 0]; break;
      case 'links': {
        const vol = r.LagType === 'Volume', unit2 = vol ? r.LagUnit === '% of volume' : r.LagUnit === 'Day';
        m[0] = (m[0] & 0x88) | ((TYPE_SF[r.TypeSF] ?? 0) << 4) | (vol ? 1 : 0) | (unit2 ? 2 : 0) | (r.Severity === 'Strict' ? 4 : 0) | (r.f_ResourLink === 'Yes' ? 0x40 : 0);
        m[1] = (m[1] & ~1) | (r.f_UseInSched === 'No' ? 1 : 0);
        blob = [must(actI, r.PredCode, 'activity'), must(actI, r.SuccCode, 'activity')];
        break;
      }
      case 'assigns': {
        m[0] = (m[0] & ~0x02) | (r.Variable === 'Yes' ? 2 : 0);
        const a = asgI.get(r.OperCode + '\u0001' + r.ResCode);
        blob = [must(actI, r.OperCode, 'activity'), must(resI, r.ResCode, 'resource'), ...list(a === i ? perfAsg.get(i) || [] : []), 0];
        break;
      }
      case 'performance': {
        const act = !r.ResCode, src = act ? perfTails.actM : perfTails.asgM;
        if (src) m.set(src); m[1] = act ? 0x40 : 0xC0;
        blob = [4, act ? must(actI, r.OperCode, 'activity') : asgI.get(r.OperCode + '\u0001' + r.ResCode)!];
        tail = act ? perfTails.act : perfTails.asg;
        break;
      }
      case 'teams': blob = r.OperCode ? [0, (0xC0000000 | must(actI, r.OperCode, 'activity')) | 0, 0] : []; break;
      case 'assignsResourcesMults': case 'assignsResourcesSkills': {
        const cont = key === 'assignsResourcesMults' ? multCont : skillCont, mem = new Set((cont.get(String(r.Code)) || []).map((j) => rows(key === 'assignsResourcesMults' ? 'resourcesMultsCont' : 'resourcesSkillsCont')[j].ResCode));
        const asg = (asgOfAct.get(String(r.OperCode)) || []).filter((j) => mem.has(rows('assigns')[j].ResCode));
        blob = [...list(asg), must(actI, r.OperCode, 'activity'), 0];
        break;
      }
      case 'resourcesMults': case 'resourcesSkills': {
        const crew = key === 'resourcesMults', mem = ((crew ? multCont : skillCont).get(String(r.Code)) || []).map((j) => rows(crew ? 'resourcesMultsCont' : 'resourcesSkillsCont')[j]), n = mem.length;
        const ids: number[] = [], nums: number[] = [], loads: number[] = [];
        for (const c of mem) {
          const pool = crew && !resI.has(String(c.ResCode)) && skillI.has(String(c.ResCode));
          ids.push(pool ? skillI.get(String(c.ResCode))! : must(resI, c.ResCode, 'resource'));
          nums.push(crew ? ((Number(c.Number) || 0) | (pool ? 0x10000000 : 0)) : (c.Prior ? Number(c.Prior) : 0x7FFFFFFF));
          loads.push(...f64Words(Number(c.Load) || 0));
        }
        blob = [4 * n, ...ids, ((4 * n) << 8) | 1, 0x280400, ...nums, ((8 * n) << 8) | 1, 0x500800, ...loads, ((8 * n) << 8) | 1, 0x500800, ...new Array<number>(2 * n).fill(0)];
        break;
      }
      case 'costCenters': {
        const mem = (ccCont.get(String(r.Code)) || []).map((j) => rows('costCentersCont')[j]);
        const of = (ty: string, mp: Map<string, number>) => mem.filter((c) => c.ObjType === ty).map((c) => mp.get(String(c.ObjCode))).filter((x): x is number => x !== undefined);
        const comps = of('C', costRow);
        blob = [0, ...list(of('M', matI)), ...list(of('R', resI)), -65536, -32769, -32769, 1342210047, ((4 * comps.length) << 16) | 1, ...comps.map((c) => c << 16)];
        break;
      }
      case 'resCenters': blob = list((rcCont.get(String(r.Code)) || []).map((j) => must(resI, rows('resCentersCont')[j].ObjCode, 'resource'))); break;
      case 'weeks': {
        const secs: [number, number][] = [];
        for (const j of daysOf.get(String(r.Code)) || []) {
          const d = rows('days')[j], dn = Number(d.DayNumber) - 1, s = hmSec(d.Start), f = hmSec(d.Fin);
          if (dn >= 0 && dn < 7 && s === s && f === f && f > s) secs.push([dn * 86400 + s, dn * 86400 + f]);
        }
        const w = secs.flat();
        blob = [0, ((4 * w.length) << 8) | 1, 0xA80400, ...w];
        break;
      }
      case 'calendars': blob = [0, r.WeekCode !== undefined && weekI.has(String(r.WeekCode)) ? weekI.get(String(r.WeekCode))! : 0, ...list((excOfCal.get(String(r.Code)) || []).map((j) => must(excI, rows('calendarsExcepts')[j].Except, 'exception')))]; break;
      case 'excepts': blob = [0, 0]; break;
      case 'wbsCont': case 'obsCont': case 'mbsCont': case 'rbsCont': {
        const s = structMembers[key];
        blob = [0, ...list(s.by.get(String(r.Code)) || []), ...list(s.children[i]), -65536 + (Number(r.Level) || 1), -32769, -32769];
        break;
      }
      default: { // opaque tables (trendsProbability, layouts, monteCarlo, actionsLog): the template record's blob
        const rs = tmplRecs.get(key) || [], tr = rs[Math.min(i, rs.length - 1)];
        return { m, words: null, raw: tr ? Uint8Array.from(i < rs.length - 1 || rs.length === 1 ? tr.blob : rs[0].blob) : new Uint8Array(4) };
      }
    }
    return { m, words: blob, tail };
  }

  // the tags of one record: every row field the table's dictionary knows, then the sub tables and user field values
  function recordTags(key: string, t: Record<string, any>, r: Record<string, any>, i: number): SprjTagTuple[] {
    const dict = new Map<string, { tag: number; typ: number }>(); for (const e of t.dict) if (!dict.has(e.code)) dict.set(e.code, e);
    const inv: Record<string, Record<string, string>> = {};
    for (const [f, mp] of Object.entries((K.enums[key] || {}) as Record<string, Record<string, string>>)) inv[f] = Object.fromEntries(Object.entries(mp).map(([a, c]) => [c, a]));
    const tags: SprjTagTuple[] = [];
    for (const [f, v0] of Object.entries(r)) {
      if ((PRESENCE[key] || []).includes(f) && v0 !== 'Yes') continue;
      const e = dict.get(f) || (f === 'Code' && key !== 'links' ? { tag: 1, typ: 5 } : f === 'Name' ? { tag: 2, typ: 5 } : f === 'Calen' ? { tag: 0x19, typ: 5 } : null);
      if (!e) continue;
      const v = toVal(inv[f] && String(v0) in inv[f] ? inv[f][String(v0)] : v0, e.typ);
      if (v !== null) tags.push([e.tag, e.typ, v]);
    }
    const subKey = key + '|' + (key === 'assigns' || key === 'teams' ? i : r.Code), s = subs.get(subKey);
    if (s) {
      for (const [n, vals] of s.costs) for (const [ty, v] of Object.entries(vals)) tags.push([0x3F00 + n, +ty, v]);
      for (const [mm, vals] of s.mats) for (const [ty, v] of Object.entries(vals)) tags.push([0x7000 + mm, +ty, v]);
    }
    for (const [tg, ty, v0] of ufv.get(key + '|' + r.Code) || []) { const v = toVal(v0, ty); if (v !== null && (key === 'activities' || key === 'resources')) tags.push([tg, ty, v]); }
    return tags;
  }

  function encodeTable(o: Out, t: Record<string, any>, key: string, rs: Record<string, any>[]): void {
    o.bytes(tb.subarray(t.off, t.off + 3)); o.u32(4 * rs.length); o.bytes(tb.subarray(t.off + 7, t.start)); // the header: kind, 4N, constants
    rs.forEach((r, i) => {
      const tags = recordTags(key, t, r, i), { m, words, tail, raw } = recordShape(key, r, i);
      if (!tags.length) tags.push([0x3F00, 0x1001, 0]); // a row with no field (Spider's Monte Carlo rows can be): one cost sub tag, which the decoder does not read on such a table
      if (tags.length * 12 >= 0x4000) throw new Error(`encodeSprj: ${key} row ${i} has too many fields`);
      o.u16(t.kind); o.u32(12 * tags.length);
      for (const [tg, ty, v] of tags) putTag(o, tg, ty, v);
      o.bytes(m);
      if (raw) o.bytes(raw); else { for (const w of words || []) o.i32(w); if (tail) o.bytes(tail); }
    });
  }

  // ---------------------------------------------------------------------------------------- assemble
  const o = new Out();
  const tabs = [...named].sort((a, c) => a.t.off - c.t.off);
  // project header: name, then the project tag block with the model's values
  const pr = L.project, P = sp.project || {};
  let p = 4; p += 4 + new DataView(tb.buffer, tb.byteOffset).getUint32(p, true); p += 4; // signature, format version
  const nameLen = new DataView(tb.buffer, tb.byteOffset).getUint32(p, true);
  o.bytes(tb.subarray(0, p));
  const pname = enc(String(P.Name ?? pr.projectName)); o.u32(pname.length); o.bytes(pname);
  if (pr.at === undefined) throw new Error('encodeSprj: the template has no project tag block');
  o.bytes(tb.subarray(p + 4 + nameLen, pr.at));
  const base = String(P.Code ?? '').replace(/_(opt|pes|exp)$/i, ''), scen = (sp._sprj && sp._sprj.scenario_projects) || [base + '_opt', base + '_pes', base + '_exp'];
  const setP: Record<number, any> = { 0x2: P.Name, 0x47: P.Code, 0x147: P.Code, 0x43: P.Version, 0x53: P.CurTime, 0x54: P.DirTime, 0x32: P.Notes, 0x6b: scen[0], 0x177: scen[1], 0x17a: scen[2] };
  o.u32(12 * pr.tags.length);
  let q = pr.at + 4;
  const dv = new DataView(tb.buffer, tb.byteOffset, tb.byteLength);
  for (const [tag, typ, v] of pr.tags as SprjTagTuple[]) {
    const lo = typ & 0x0F, len = lo === 5 ? 6 + dv.getUint16(q + 4, true) : lo === 1 ? 12 : lo === 0x0C ? 8 + 4 * dv.getUint32(q + 4, true) : 8;
    const nv = tag in setP && setP[tag] !== undefined ? toVal(setP[tag], typ) : null;
    if (nv !== null && nv !== v) putTag(o, tag, typ, nv); else o.bytes(tb.subarray(q, q + len));
    q += len;
  }
  let pos = q;
  for (let k = 0; k < tabs.length; k++) {
    const { t, key } = tabs[k], recs = t.records, last = recs[recs.length - 1];
    if (!recs.length || !key || !MODELLED.has(key) || !Array.isArray(sp[key])) continue; // copied with the bytes around it
    let end = last.blobOff + last.blob.length;
    if (k + 1 < tabs.length && tabs[k + 1].t.off < end) end = tabs[k + 1].t.off;
    o.bytes(tb.subarray(pos, t.off));
    if (sp[key].length) encodeTable(o, t, key, sp[key]);
    pos = end;
  }
  o.bytes(tb.subarray(pos));
  return engineApi.preserveSprj(tb, o.done());
}

/**
 * A template that lacks a table (the 1km road sample has no calendar exceptions): the table and its dictionary are taken from another Spider
 * sample (donor) and inserted before the template's links table, where Spider writes the calendar tables. -> new template bytes (the template
 * itself when nothing is missing). kinds: the table kinds to take (default 146, the calendar exceptions).
 */
export function withDonorTables(templateBytes: ByteInput, donorBytes: ByteInput, kinds: number[] = [146]): Uint8Array {
  const tb = u8(templateBytes), db = u8(donorBytes), T = sprjLayout(tb), D = sprjLayout(db);
  const blocks: Uint8Array[] = [];
  for (const k of kinds) {
    if (T.tables.some((t: any) => t.kind === k)) continue;
    const t = D.tables.find((x: any) => x.kind === k);
    if (!t) throw new Error('withDonorTables: the donor has no table of kind ' + k);
    const dictEnd = t.dict[t.dict.length - 1].end, next = D.tables.filter((x: any) => x.off > t.off).map((x: any) => x.off).sort((a: number, c: number) => a - c)[0];
    blocks.push(db.subarray(t.off, Math.min(next ?? db.length, dictEnd + 12)));
  }
  if (!blocks.length) return tb;
  const at = (T.tables.find((t: any) => t.kind === 114) || T.tables[T.tables.length - 1]).off, o = new Out();
  o.bytes(tb.subarray(0, at)); for (const b of blocks) o.bytes(b); o.bytes(tb.subarray(at));
  return o.done();
}
