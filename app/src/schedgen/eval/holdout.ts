// SchedGen holdout: a frozen split of the corpus by source id (a hash, never a name) and the cases a library is gated on. A case passes when the
// library predicts what a held-out project actually shows: the median duration of a work type within a factor of 2, a succession the project
// uses is known to the library, and its dominant link type matches. Rows feed scripts/lib-holdout.mjs gate() (no lost case, at least one gained).
//
// Contract
//   isHoldoutSource(id)              -> true for about one source in four (FNV-1a of the id, bits mixed; the part after '#' and a 'spiderjson:' prefix
//                                       are ignored so two exports of one project fall on the same side). Frozen 2026-11-11: changing it voids the baseline.
//   holdoutRows(lib, held)           -> [{ q, pass }]   held: [{ id, f (extractFeatures result) }]
import { hash32 } from '../rng.ts';
import { typeView, succView } from '../learn/library.ts';
import { wasmSchedgenHoldoutDurEval } from '../../engine/analysisWasmBridge.ts';

export interface HoldoutCaseRow {
  q: string;
  pass: boolean;
}

export interface HeldFeatureItem {
  id: string;
  f: {
    industry: string;
    acts: Array<{ type?: string; dur: number }>;
    succ: Array<[string, string, string]>;
  };
}

export function isHoldoutSource(id: string): boolean {
  let h = hash32(String(id).replace(/^spiderjson:/, 'spider:').split('#')[0]);
  h ^= h >>> 16; h = Math.imul(h, 0x45d9f3b) >>> 0; h ^= h >>> 16;
  return (h >>> 0) % 4 === 0;
}

export function holdoutRows(lib: any, held: HeldFeatureItem[]): HoldoutCaseRow[] {
  const rows: HoldoutCaseRow[] = [];
  for (const { id, f } of held) {
    const typesSet = new Set<string>();
    for (const a of f.acts) if (a.type && a.type !== 'MS' && a.type !== 'UNK' && a.dur > 0) typesSet.add(a.type);
    const typeList = [...typesSet].sort();
    if (typeList.length > 0 && f.acts.length >= 16) {
      const tIdx = new Map<string, number>(typeList.map((t, i) => [t, i]));
      const aType: number[] = [], aDur: number[] = [];
      for (const a of f.acts) {
        if (a.type && a.type !== 'MS' && a.type !== 'UNK' && a.dur > 0) {
          aType.push(tIdx.get(a.type)!); aDur.push(a.dur);
        }
      }
      const libDur = Float64Array.from(typeList, (t) => { const v = typeView(lib, f.industry, t); return v && v.dur ? v.dur : NaN; });
      const w = wasmSchedgenHoldoutDurEval(Uint32Array.from(aType), Float64Array.from(aDur), typeList.length, libDur);
      if (w) {
        for (let i = 0; i < typeList.length; i++) if (w[i] >= 0) rows.push({ q: 'dur:' + id + ':' + typeList[i], pass: w[i] === 1 });
      } else {
        const durs: Record<string, number[]> = {};
        for (const a of f.acts) if (a.type && a.type !== 'MS' && a.type !== 'UNK' && a.dur > 0) (durs[a.type] ||= []).push(a.dur);
        for (const [t, ds] of Object.entries(durs).sort()) {
          const med = [...ds].sort((a, b) => a - b)[ds.length >> 1], v = typeView(lib, f.industry, t);
          rows.push({ q: 'dur:' + id + ':' + t, pass: !!(v && v.dur && Math.abs(Math.log(v.dur / med)) <= Math.LN2) });
        }
      }
    } else {
      const durs: Record<string, number[]> = {};
      for (const a of f.acts) if (a.type && a.type !== 'MS' && a.type !== 'UNK' && a.dur > 0) (durs[a.type] ||= []).push(a.dur);
      for (const [t, ds] of Object.entries(durs).sort()) {
        const med = [...ds].sort((a, b) => a - b)[ds.length >> 1], v = typeView(lib, f.industry, t);
        rows.push({ q: 'dur:' + id + ':' + t, pass: !!(v && v.dur && Math.abs(Math.log(v.dur / med)) <= Math.LN2) });
      }
    }
    const pairs: Record<string, Record<string, number>> = {};
    for (const [a, b, lt] of f.succ) if (a && b && a !== 'UNK' && b !== 'UNK' && a !== 'MS' && b !== 'MS') { const k = a + '>' + b; (pairs[k] ||= {})[lt] = (pairs[k][lt] || 0) + 1; }
    for (const [k, types] of Object.entries(pairs).sort()) {
      const [a, b] = k.split('>'), sv = succView(lib, f.industry, a, b), dom = Object.entries(types).sort((x, y) => y[1] - x[1])[0][0];
      rows.push({ q: 'succ:' + id + ':' + k, pass: !!sv });
      if (sv) rows.push({ q: 'type:' + id + ':' + k, pass: (dom === 'SS') === (sv.ss >= 0.5) });
    }
  }
  return rows;
}
