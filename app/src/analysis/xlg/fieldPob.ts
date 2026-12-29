// XLG-128..131 POB monitor (board 53). Pure.
// pobRoster(sources, { date }) -> { rows, excluded }
//   sources: [{ vessel, header: [text], rows: [[cell]] }] (a POB list, crew sheet or manifest as read by io/fieldXlsx.js readPobSheets).
//   Columns are found by their header words. A column whose header names identity data (name, passport, birth date, ID number or expiry,
//   personnel ID, medical detail, phone, e-mail) is never read: its header goes to `excluded` and no cell of it is touched.
//   row: { id, role, company, group, vessel, arrived: ISO, days (on board, the arrival day counts), bed, bosiet: ISO, medical: ISO, departure }
// pobCapacity(rows, beds) -> per vessel POB by company group against beds; pobForecast(start, moves, beds) -> POB per vessel per day with
//   the days over the bed limit; certChecks(rows, date, within) -> expired on board, expiring, the same ID twice or on two vessels.
import { textDate, dayNo, addDays } from './fieldUtil.ts';
import { wasmFieldPobCapacity, wasmFieldPobForecast, wasmFieldPobCertChecks } from '../../engine/analysisWasmBridge.ts';

export const IDENTITY = /\b(names?|nama|surname|given|first name|last name|passport|paspor|birth|dob|lahir|nric|ic ?no|id ?(no|number|card|expiry|exp)|national id|personnel id|employee id|staff no|medical (detail|condition|history)|phone|mobile|e-?mail|address)\b/i;
export const isIdentity = (h: any = undefined) => IDENTITY.test(String(h == null ? '' : h));
const COLS: Record<string, any> = { id: /^(id|person ref|p-?ref|ref|badge)\b/i, role: /\b(role|position|job|function|rank|title)\b/i, company: /\b(company|employer|contractor|organi[sz]ation)\b/i,
  group: /\b(group|dept|department|discipline)\b/i, arrived: /\b(arriv|embark|date on)/i, bed: /\b(bed|bunk|cabin)\b/i,
  bosiet: /\b(bosiet|huet|sea survival|t-?bosiet)\b/i, medical: /\b(medical|oguk|ogup)\b/i, departure: /\b(depart|planned off|disembark)/i };
export const HOURS_PER_DAY = 12; // man-hours = POB x 12 h (standard section 4, owner question 10)

export function companyGroup(company: any = undefined, role: any = undefined): any {
  const c = String(company || ''), r = String(role || '');
  if (/^operator/i.test(c)) return 'Operator B';
  if (/^survey/i.test(c)) return 'Surveyor D';
  if (/^sub\b|^sub\.|subcon/i.test(c) || !/^contractor a/i.test(c)) return 'Subcontract';
  return /master|mate|bosun|\bab\b|deck|crane|engineer|motorman|cook|steward|radio|dp ?op|marine/i.test(r) ? 'Marine' : 'Construction';
}
export const GROUP_ORDER = ['Marine', 'Construction', 'Operator B', 'Surveyor D', 'Subcontract'];

export function pobRoster(sources: any = undefined, { date }: any = undefined) {
  const rows: any[] = [], excluded: any[] = [];
  for (const src of sources) {
    const hdr = src.header.map((h: any = undefined) => String(h == null ? '' : h).trim()), at: Record<string, any> = {};
    hdr.forEach((h: any = undefined, i: any = undefined) => {
      if (!h) return;
      if (isIdentity(h)) { if (!excluded.includes(h)) excluded.push(h); return; }
      for (const [k, re] of (Object.entries(COLS) as [string, any][])) if (at[k] == null && re.test(h)) { at[k] = i; break; }
    });
    if (at.id == null) continue;
    for (const r of src.rows) {
      const cell = (k: any = undefined) => at[k] == null ? null : r[at[k]];
      const id = String(cell('id') == null ? '' : cell('id')).trim();
      if (!id) continue;
      const day = (k: any = undefined) => { const v = cell(k); return v == null || v === '' ? null : textDate(v, date); };
      const arrived = day('arrived'), role = cell('role') || '', company = cell('company') || '';
      rows.push({ id, role: String(role), company: String(company), group: cell('group') ? String(cell('group')) : companyGroup(company, role), vessel: src.vessel,
        arrived, days: arrived ? dayNo(date) - dayNo(arrived) + 1 : null, bed: cell('bed') == null ? '' : String(cell('bed')), bosiet: day('bosiet'), medical: day('medical'), departure: day('departure') });
    }
  }
  return { rows, excluded };
}

export function pobCapacity(rows: any = undefined, beds: any = {}) {
  const vessels = [...new Set([...rows.map((r: any = undefined) => r.vessel), ...Object.keys(beds)])];
  if (vessels.length) {
    const vMap = new Map<string, number>(vessels.map((v: any, i: number) => [v, i]));
    const gList = [...GROUP_ORDER];
    const gMap = new Map<string, number>(gList.map((g, i) => [g, i]));
    for (const r of rows) if (!gMap.has(r.group)) { gMap.set(r.group, gList.length); gList.push(r.group); }
    const vIds = new Uint32Array(rows.length);
    const gIds = new Uint32Array(rows.length);
    for (let i = 0; i < rows.length; i++) { vIds[i] = vMap.get(rows[i].vessel)!; gIds[i] = gMap.get(rows[i].group)!; }
    const bedArr = new Float64Array(vessels.length);
    for (let i = 0; i < vessels.length; i++) bedArr[i] = beds[vessels[i]] == null ? NaN : beds[vessels[i]];
    const wr = wasmFieldPobCapacity(vIds, gIds, bedArr, vessels.length, gList.length);
    if (wr) {
      const stride = 4 + gList.length;
      const per = vessels.map((v: any, i: number) => {
        const o = 5 + i * stride;
        const groups: Record<string, number> = {};
        for (let g = 0; g < gList.length; g++) {
          const cnt = wr[o + 4 + g];
          if (g < GROUP_ORDER.length || cnt > 0) groups[gList[g]] = cnt;
        }
        const b = beds[v] == null ? null : beds[v];
        return { vessel: v, groups, pob: wr[o], beds: b, free: Number.isNaN(wr[o + 1]) ? null : wr[o + 1], over: wr[o + 2] !== 0, manhours: wr[o + 3] };
      });
      return { vessels: per, pob: wr[0], beds: wr[1], free: wr[2], manhours: wr[3], vesselCount: wr[4] };
    }
  }
  const per = vessels.map((v: any = undefined) => {
    const mine = rows.filter((r: any = undefined) => r.vessel === v), groups = Object.fromEntries(GROUP_ORDER.map((g: any = undefined) => [g, 0]));
    for (const r of mine) groups[r.group] = (groups[r.group] || 0) + 1;
    const b = beds[v] == null ? null : beds[v];
    return { vessel: v, groups, pob: mine.length, beds: b, free: b == null ? null : b - mine.length, over: b != null && mine.length > b, manhours: mine.length * HOURS_PER_DAY };
  });
  const tot = (k: any = undefined) => per.reduce((a: any = undefined, p: any = undefined) => a + (p[k] || 0), 0);
  return { vessels: per, pob: tot('pob'), beds: tot('beds'), free: tot('free'), manhours: tot('manhours'), vesselCount: per.filter((p: any = undefined) => p.pob).length };
}

/** start: { vessel: POB at the roster date }, moves: [{ vessel, date, in, out, by }] (actual and planned), beds: { vessel: n } */
export function pobForecast(start: any = undefined, moves: any = undefined, beds: any = {}) {
  const vList = Object.keys(start);
  if (vList.length) {
    const vMap = new Map(vList.map((v, i) => [v, i]));
    const startArr = new Float64Array(vList.length);
    const bedArr = new Float64Array(vList.length);
    for (let i = 0; i < vList.length; i++) { startArr[i] = start[vList[i]]; bedArr[i] = beds[vList[i]] == null ? NaN : beds[vList[i]]; }
    const dates = [...new Set(moves.map((m: any) => m.date))].sort();
    const dMap = new Map<string, number>(dates.map((d: any, i: number) => [d, i]));
    const mv = new Uint32Array(moves.length);
    const md = new Int32Array(moves.length);
    const mi = new Float64Array(moves.length);
    const mo = new Float64Array(moves.length);
    for (let i = 0; i < moves.length; i++) {
      const m = moves[i];
      const vi = vMap.get(m.vessel);
      mv[i] = vi === undefined ? vList.length : vi;
      md[i] = dMap.get(m.date)!;
      mi[i] = m.in || 0;
      mo[i] = m.out || 0;
    }
    const wr = wasmFieldPobForecast(startArr, bedArr, mv, md, mi, mo, vList.length);
    if (wr) {
      const out: Record<string, any> = {};
      let p = 0;
      for (let i = 0; i < vList.length; i++) {
        const v = vList[i];
        const nm = wr[p++] | 0;
        const arr: any[] = [];
        const b = beds[v] == null ? null : beds[v];
        for (let k = 0; k < nm; k++) {
          const m = moves[wr[p++] | 0];
          arr.push({ date: m.date, start: wr[p++], in: m.in || 0, out: m.out || 0, by: m.by || '', end: wr[p++], beds: b, over: wr[p++] });
        }
        out[v] = arr;
      }
      return out;
    }
  }
  const out: Record<string, any> = {};
  for (const v of vList) {
    let pob = start[v];
    out[v] = moves.filter((m: any = undefined) => m.vessel === v).sort((a: any, b: any) => a.date < b.date ? -1 : a.date > b.date ? 1 : 0).map((m: any = undefined) => {
      const s = pob; pob = s + (m.in || 0) - (m.out || 0);
      return { date: m.date, start: s, in: m.in || 0, out: m.out || 0, by: m.by || '', end: pob, beds: beds[v] == null ? null : beds[v], over: beds[v] != null && pob > beds[v] ? pob - beds[v] : 0 };
    });
  }
  return out;
}

export function certChecks(rows: any = undefined, date: any = undefined, within: any = 30): any {
  const lim = addDays(date, within);
  if (rows.length) {
    const pList: string[] = [];
    const pMap = new Map<string, number>();
    const vList: string[] = [];
    const vMap = new Map<string, number>();
    const seenV: string[][] = [];
    const pIds = new Uint32Array(rows.length);
    const vIds = new Uint32Array(rows.length);
    const bDays = new Int32Array(rows.length);
    const mDays = new Int32Array(rows.length);
    const NONE = -2147483648;
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      let pi = pMap.get(r.id);
      if (pi === undefined) { pi = pList.length; pList.push(r.id); pMap.set(r.id, pi); seenV.push([]); }
      seenV[pi].push(r.vessel);
      let vi = vMap.get(r.vessel);
      if (vi === undefined) { vi = vList.length; vList.push(r.vessel); vMap.set(r.vessel, vi); }
      pIds[i] = pi; vIds[i] = vi;
      bDays[i] = r.bosiet ? dayNo(r.bosiet) : NONE;
      mDays[i] = r.medical ? dayNo(r.medical) : NONE;
    }
    const wr = wasmFieldPobCertChecks(pIds, vIds, bDays, mDays, dayNo(date), dayNo(lim));
    if (wr) {
      let p = 0;
      const nExp = wr[p++];
      const expired: any[] = [];
      for (let k = 0; k < nExp; k++) {
        const r = rows[wr[p++]];
        const cert = wr[p++] === 0 ? 'bosiet' : 'medical';
        expired.push({ id: r.id, vessel: r.vessel, cert, date: r[cert] });
      }
      const nExping = wr[p++];
      const expiring: any[] = [];
      for (let k = 0; k < nExping; k++) {
        const r = rows[wr[p++]];
        const cert = wr[p++] === 0 ? 'bosiet' : 'medical';
        expiring.push({ id: r.id, vessel: r.vessel, cert, date: r[cert] });
      }
      const nDup = wr[p++];
      const duplicates: any[] = [];
      for (let k = 0; k < nDup; k++) {
        const pid = wr[p++];
        const two = wr[p++];
        duplicates.push({ id: pList[pid], vessels: seenV[pid], kind: two ? 'two vessels' : 'twice' });
      }
      return { expired, expiring, duplicates };
    }
  }
  const expired = [], expiring = [], seen = new Map();
  for (const r of rows) {
    for (const cert of ['bosiet', 'medical']) {
      const d = r[cert];
      if (!d) continue;
      if (d < date) expired.push({ id: r.id, vessel: r.vessel, cert, date: d });
      else if (d <= lim) expiring.push({ id: r.id, vessel: r.vessel, cert, date: d });
    }
    seen.set(r.id, [...(seen.get(r.id) || []), r.vessel]);
  }
  const duplicates = [...seen].filter(([, v]: any = undefined) => v.length > 1).map(([id, v]: any = undefined) => ({ id, vessels: v, kind: new Set(v).size > 1 ? 'two vessels' : 'twice' }));
  // one entry per person and certificate: the same person twice on the roster is the duplicate check, not two expiries
  const once = (list: any = undefined) => [...new Map(list.map((e: any = undefined) => [e.id + '|' + e.cert, e])).values()];
  return { expired: once(expired), expiring: once(expiring), duplicates };
}
