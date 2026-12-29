// F-04 (F73 NPV field types): the cash flows behind the PROJSETNPV types beyond COST, built from the cost model, the cost centres (F58) and the materials (F59).
//   typeFields({ calc, cmodel, centres, mats, ctx })  -> { COSTCENT, MAT, MATCENT, MATSET }: each a list of { type, code, name, items: [{ date, amount }] }, costs negative
// ASSUMED (the Spider text names the types and no flows): COSTCENT is the money of the cost lines that centre holds (a derived centre sums its parts with their signs);
// MAT, MATCENT and MATSET are the material's own cost plan (consumed quantity times the price in force that day, F59), a centre or a set being the sum of its members;
// funding components never count as cost. COMMON needs no flows: its code names a component, or '*' / ALL means every component (financeCommands.applyRules).
import { centreOfLine } from './costCentres.ts';
import { consumptionEvents, priceAt } from './materials.js';
import { dayToIso } from './ctx.js';

export interface NpvCashFlowItem {
  date: string;
  amount: number;
}

export interface NpvTypeField {
  type: 'COSTCENT' | 'MAT' | 'MATCENT' | 'MATSET';
  code: string;
  name: string;
  items: NpvCashFlowItem[];
}

export interface NpvTypeFieldsResult {
  COSTCENT: NpvTypeField[];
  MAT: NpvTypeField[];
  MATCENT: NpvTypeField[];
  MATSET: NpvTypeField[];
}

interface CostLineLike { comp: string; daily: Map<number, number> | Array<[number, number]> }
interface CostCentreLike { id: string; code: string; name?: string; derived?: Array<{ centre: string; sign?: number }> | null }
interface MatEntryLike { id: string; code: string; name?: string; members?: string[] }

export interface NpvTypeFieldsInput {
  calc: { lines: CostLineLike[] };
  cmodel: { components: Array<{ id: string; funding?: boolean }> };
  centres: { centres: CostCentreLike[] };
  mats: { materials: MatEntryLike[]; centres: MatEntryLike[]; sets: MatEntryLike[] };
  ctx: { startIso: string; [key: string]: unknown } | null;
}

export function typeFields({ calc, cmodel, centres, mats, ctx }: NpvTypeFieldsInput): NpvTypeFieldsResult {
  const startIso = ctx ? ctx.startIso : '';
  const funding = new Set(cmodel.components.filter(c => c.funding).map(c => c.id));
  const costLines = calc.lines.filter(l => !funding.has(l.comp));
  const lineItems = (lines: CostLineLike[]): NpvCashFlowItem[] => lines.flatMap(l => [...l.daily].filter(([, v]) => v > 0).map(([t, v]) => ({ date: dayToIso(startIso, t), amount: -v })));
  const by = new Map(centres.centres.map(c => [c.id, c]));
  const centreItems = (c: CostCentreLike, seen = new Set<string>()): NpvCashFlowItem[] => {
    if (!c.derived) return lineItems(costLines.filter(l => centreOfLine(centres.centres, l) === c.id));
    if (seen.has(c.id)) return [];
    return c.derived.flatMap(p => { const src = by.get(p.centre); return src ? centreItems(src, new Set([...seen, c.id])).map(i => ({ ...i, amount: i.amount * (p.sign || 1) })) : []; });
  };
  const events = (consumptionEvents(mats, ctx) as Array<{ mat: string; t: number; qty: number }>).filter(e => e.qty > 0), byMat = new Map(mats.materials.map(m => [m.id, m]));
  const matItems = (ids: string[]): NpvCashFlowItem[] => events.filter(e => ids.includes(e.mat) && byMat.has(e.mat)).map(e => ({ date: dayToIso(startIso, e.t), amount: -e.qty * priceAt(mats, byMat.get(e.mat), e.t, startIso) }));
  const f = (type: NpvTypeField['type']) => (x: { code: string; name?: string }, items: NpvCashFlowItem[]): NpvTypeField => ({ type, code: x.code, name: x.name || x.code, items });
  return {
    COSTCENT: centres.centres.map(c => f('COSTCENT')(c, centreItems(c))),
    MAT: mats.materials.map(m => f('MAT')(m, matItems([m.id]))),
    MATCENT: mats.centres.map(c => f('MATCENT')(c, matItems(c.members || []))),
    MATSET: mats.sets.map(s => f('MATSET')(s, matItems(s.members || []))),
  };
}
