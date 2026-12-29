// Intelligent Scheduling S2 (docs/roadmap/intelligent-scheduling.md; PRD rev B SOLIS-002 scope from a BoQ, 030 zone sets, 031 "Create relations").
// A BoQ sheet (.csv or .xlsx) -> scope items + unit costs + zone sets, the generate() input with no hand editing. Pure; the file is untrusted.
//   boqRows(bytes) -> { ok, rows, sheet } | { ok: false, error }       CSV through ALICE csvRows; .xlsx: the first visible, non-personal sheet
//   guessMapping(header) -> { code, desc, qty, unit, unitCost, zones: [col] }   columns by header name (case and spaces ignored), -1 = none
//   mappingKey(header)  the saved-mapping key: the same header names find the same mapping again
//   scopeFromRows(rows, mapping) -> { scope, costItems, errors, skipped }   rows after the header; a blank code (subtotal, note) is skipped
//   zoneSetsFrom(scope, mapping, header) -> zone sets, one per zone column, items in the order the BoQ lists them
//   createRelations(zoneSet, order?) -> { ok, zoneSet } | { ok: false, error }   FS chain copied to children; validation as ALICE setSequences
import { strFromU8 } from 'fflate';
import { safeUnzip } from '../../io/safeZip.js';
import { toU8, listSheets, parseSharedStrings, parseSheet } from '../../io/xlsxGantt.js';
import { MAX_UPLOAD_BYTES } from '../../io/uploadGuard.js';
import { PERSONAL_SHEET } from '../../io/fieldXlsx.js';
import { csvRows, slug } from '../alice/recipeMatrix.ts';
import { findCycle } from '../../engine/engine.js';

export type BoqRowsResult =
  | { ok: true; rows: unknown[][]; sheet: string }
  | { ok: false; error: string };

export interface BoqMapping {
  code: number;
  desc: number;
  qty: number;
  unit: number;
  unitCost: number;
  zones: number[];
}

export interface BoqScopeItem {
  id: string;
  code: string;
  desc: string;
  qty: number;
  unit: string;
  tags: Record<string, string>;
}

export interface BoqScopeResult {
  scope: BoqScopeItem[];
  costItems: Record<string, { unitCost: number }>;
  errors: string[];
  skipped: number;
}

export interface BoqZoneLink {
  pred: string;
  succ: string;
  type: string;
  lag: number;
  lagType: string;
  copyToChildren: boolean;
}

export interface BoqZoneItem {
  id: string;
  name: string;
  match: Record<string, string>;
}

export interface BoqZoneSet {
  id: string;
  name: string;
  items: BoqZoneItem[];
  links: BoqZoneLink[];
}

export type CreateRelationsResult = {
  ok: boolean;
  zoneSet?: BoqZoneSet;
  error?: string;
};

const key = (h: unknown): string => String(h ?? '').toLowerCase().replace(/\s+/g, '');
const txt = (v: unknown): string => (v == null ? '' : String(v).trim());
const NAMES: Record<'code' | 'desc' | 'qty' | 'unit' | 'unitCost', string[]> = {
  code: ['code', 'itemcode', 'boqcode', 'costcode', 'itemno', 'item', 'ref'],
  desc: ['description', 'desc', 'itemdescription', 'workitem', 'name'],
  qty: ['qty', 'quantity', 'qnty', 'qty.'],
  unit: ['unit', 'uom', 'units'],
  unitCost: ['unitrate', 'unitcost', 'unitprice', 'rate', 'price'],
};
const ZONE = /^(building|bldg|bld|block|tower|level|floor|storey|story|zone|section|area|location|sector|phase|chainage|km|segment)\b/;

export function boqRows(input: unknown): BoqRowsResult {
  try {
    const u8 = toU8(input) as Uint8Array;
    if (u8.length > MAX_UPLOAD_BYTES) return { ok: false, error: 'the file is larger than ' + Math.round(MAX_UPLOAD_BYTES / 1048576) + ' MB' };
    if (!(u8[0] === 0x50 && u8[1] === 0x4b)) return { ok: true, rows: (csvRows(u8) as unknown[][]).filter((r) => r.some((c) => txt(c) !== '')), sheet: 'CSV' };
    const pkg = safeUnzip(u8) as Record<string, Uint8Array>;
    if (!pkg['xl/workbook.xml']) return { ok: false, error: 'not an Excel workbook (no xl/workbook.xml)' };
    const sst = parseSharedStrings(pkg['xl/sharedStrings.xml'] && strFromU8(pkg['xl/sharedStrings.xml']));
    const s = (listSheets(pkg) as Array<{ path: string; hidden?: boolean; name: string }>).find((x) => pkg[x.path] && !x.hidden && !PERSONAL_SHEET.test(x.name));
    if (!s) return { ok: false, error: 'no visible sheet to read' };
    const { rows } = parseSheet(strFromU8(pkg[s.path]), sst) as { rows: Map<number, Map<number, { v?: unknown }>> }, out: unknown[][] = [];
    for (const r of [...rows.keys()].sort((a, b) => a - b)) {
      const arr: unknown[] = [];
      for (const [c, cell] of rows.get(r)!) arr[c - 1] = cell.v ?? '';
      out.push(Array.from(arr, (v) => v ?? ''));
    }
    return { ok: true, rows: out.filter((r) => r.some((c) => txt(c) !== '')), sheet: s.name };
  } catch (e) {
    return { ok: false, error: 'the file could not be read: ' + (e && typeof e === 'object' && 'message' in e && (e as { message?: string }).message ? (e as { message: string }).message : String(e)) };
  }
}

export function guessMapping(header: unknown[] | null | undefined): BoqMapping {
  const k = (header || []).map(key);
  const m: BoqMapping = { code: -1, desc: -1, qty: -1, unit: -1, unitCost: -1, zones: [] };
  for (const [f, names] of Object.entries(NAMES) as Array<[keyof typeof NAMES, string[]]>) {
    m[f] = names.map((n) => k.indexOf(n)).find((i) => i >= 0) ?? -1;
  }
  const taken = [m.code, m.desc, m.qty, m.unit, m.unitCost];
  k.forEach((h, i) => { if (ZONE.test(h) && !taken.includes(i)) m.zones.push(i); });
  return m;
}

export const mappingKey = (header: unknown[] | null | undefined): string => (header || []).map(key).join('|');

export function scopeFromRows(rows: unknown[][], m: BoqMapping): BoqScopeResult {
  const scope: BoqScopeItem[] = [], costItems: Record<string, { unitCost: number }> = {}, errors: string[] = [], header = rows[0] || [];
  let skipped = 0;
  rows.slice(1).forEach((r, i) => {
    const code = txt(r[m.code]), n = i + 2; // n: the row number as the sheet shows it, header = row 1
    if (!code) { skipped++; return; }
    const qty = m.qty >= 0 ? r[m.qty] : 1;
    if (txt(qty) === '' || !Number.isFinite(Number(qty))) { errors.push('row ' + n + ': quantity "' + txt(qty) + '" is not a number'); return; }
    const tags = Object.fromEntries(m.zones.map((c) => [slug(header[c]) as string, txt(r[c])]).filter(([, v]) => v !== ''));
    scope.push({ id: 'R' + n, code, desc: m.desc >= 0 ? txt(r[m.desc]) : '', qty: Number(qty), unit: m.unit >= 0 ? txt(r[m.unit]) : '', tags });
    const uc = m.unitCost >= 0 ? r[m.unitCost] : null;
    if (txt(uc) !== '' && Number.isFinite(Number(uc)) && !costItems[code]) costItems[code] = { unitCost: Number(uc) };
  });
  return { scope, costItems, errors, skipped };
}

export function zoneSetsFrom(scope: BoqScopeItem[], m: BoqMapping, header: unknown[]): BoqZoneSet[] {
  return m.zones.map((c) => {
    const id = slug(header[c]) as string, names = [...new Set(scope.map((s) => s.tags[id]).filter((v): v is string => v != null))];
    return { id, name: txt(header[c]), items: names.map((v) => ({ id: id + ':' + v, name: v, match: { [id]: v } })), links: [] };
  });
}

export function createRelations(zs: BoqZoneSet | Record<string, any>, order: string[] = (zs as BoqZoneSet).items.map((z) => z.id)): CreateRelationsResult {
  const zset = zs as BoqZoneSet;
  const ids = new Set(zset.items.map((z) => z.id));
  const bad = order.filter((x) => !ids.has(x));
  if (bad.length) return { ok: false, error: 'no zone ' + bad.join(', ') + ' in ' + zset.name };
  if (new Set(order).size !== order.length) return { ok: false, error: 'a zone appears twice in ' + order.join(' > ') };
  const links: BoqZoneLink[] = [...(zset.links || [])];
  for (let i = 1; i < order.length; i++) if (!links.some((l) => l.pred === order[i - 1] && l.succ === order[i])) links.push({ pred: order[i - 1], succ: order[i], type: 'FS', lag: 0, lagType: 'hours', copyToChildren: true });
  const acts = zset.items.map((z) => ({ id: z.id, preds: links.filter((l) => l.succ === z.id).map((l) => ({ id: l.pred })) }));
  return findCycle(acts) ? { ok: false, error: 'this order loops with the zone relations already there' } : { ok: true, zoneSet: { ...zset, links } };
}
