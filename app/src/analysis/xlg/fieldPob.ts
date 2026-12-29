// XLG-128..131 POB monitor (board 53). Pure.
// pobRoster(sources, { date }) -> { rows, excluded }
//   sources: [{ vessel, header: [text], rows: [[cell]] }] (a POB list, crew sheet or manifest as read by io/fieldXlsx.js readPobSheets).
//   Columns are found by their header words. A column whose header names identity data (name, passport, birth date, ID number or expiry,
//   personnel ID, medical detail, phone, e-mail) is never read: its header goes to `excluded` and no cell of it is touched.
//   row: { id, role, company, group, vessel, arrived: ISO, days (on board, the arrival day counts), bed, bosiet: ISO, medical: ISO, departure }
// pobCapacity(rows, beds) -> per vessel POB by company group against beds; pobForecast(start, moves, beds) -> POB per vessel per day with
//   the days over the bed limit; certChecks(rows, date, within) -> expired on board, expiring, the same ID twice or on two vessels.
import { textDate, dayNo, addDays } from './fieldUtil.ts';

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
  const out: Record<string, any> = {};
  for (const v of Object.keys(start)) {
    let pob = start[v];
    out[v] = moves.filter((m: any = undefined) => m.vessel === v).sort((a: any, b: any) => a.date < b.date ? -1 : a.date > b.date ? 1 : 0).map((m: any = undefined) => {
      const s = pob; pob = s + (m.in || 0) - (m.out || 0);
      return { date: m.date, start: s, in: m.in || 0, out: m.out || 0, by: m.by || '', end: pob, beds: beds[v] == null ? null : beds[v], over: beds[v] != null && pob > beds[v] ? pob - beds[v] : 0 };
    });
  }
  return out;
}

export function certChecks(rows: any = undefined, date: any = undefined, within: any = 30): any {
  const lim = addDays(date, within), expired = [], expiring = [], seen = new Map();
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
