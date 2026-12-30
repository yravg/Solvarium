// SchedGen activity classifier: activity name -> work type (knowledge.ts TYPES), a multinomial naive Bayes over word tokens that is trained by
// counting, so new names add incrementally. Seeded from the type names and keywords (weight SEED_W); every ingested project adds its labelled
// names. Pure, deterministic.
//
// Contract
//   tokens(name)                       -> lowercase stems, stop words and numbers dropped
//   seedClassifier()                   -> { v, docs: { T: n }, tok: { token: { T: n } }, tot: { T: n } } from TYPES only
//   trainName(cls, name, type, w = 1)  -> cls (mutated): adds one labelled name
//   classify(cls, name, dur)           -> { type, conf 0..1, alt } ; dur 0 -> type 'MS' (milestone), conf 1; no token known -> { type: null, conf: 0 }
import { TYPES } from '../knowledge.ts';
import { requireAnalysisWasm, wasmSchedgenClassifyBatch } from '../../engine/analysisWasmBridge.ts';

export interface NameClassifier {
  v: number;
  docs: Record<string, number>;
  tok: Record<string, Record<string, number>>;
  tot: Record<string, number>;
}

export interface ClassificationResult {
  type: string | null;
  conf: number;
  alt: string | null;
}

const STOP = new Set(['and', 'the', 'of', 'to', 'for', 'in', 'on', 'at', 'a', 'an', 'with', 'by', 'from', 'all', 'zone', 'level', 'section', 'area', 'part', 'phase', 'stage', 'works', 'work', 'de', 'la', 'e', 'do', 'da', 'dan']);
const stem = (w: string): string => (w.length > 5 ? w.replace(/(ings|ing|ions|ion|ed|es|s)$/, '') : w.length > 3 ? w.replace(/s$/, '') : w);
export function tokens(name: unknown): string[] {
  return String(name || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').split(/[^a-z]+/)
    .filter(w => w.length > 1 && !STOP.has(w)).map(stem);
}
const SEED_W = 3;

export function trainName(cls: NameClassifier, name: string, type: string | null | undefined, w = 1): NameClassifier {
  if (!type) return cls;
  cls.docs[type] = (cls.docs[type] || 0) + w;
  for (const t of tokens(name)) {
    const row = cls.tok[t] || (cls.tok[t] = {});
    row[type] = (row[type] || 0) + w;
    cls.tot[type] = (cls.tot[type] || 0) + w;
  }
  return cls;
}

export function seedClassifier(): NameClassifier {
  const cls: NameClassifier = { v: 1, docs: {}, tok: {}, tot: {} };
  for (const [id, t] of Object.entries(TYPES)) { trainName(cls, t.n, id, SEED_W); trainName(cls, t.kw, id, SEED_W); }
  return cls;
}

export function classify(cls: NameClassifier, name: unknown, dur?: number): ClassificationResult {
  if (dur === 0) return { type: 'MS', conf: 1, alt: null };
  const toks = tokens(name).filter(t => cls.tok[t]);
  if (!toks.length) return { type: null, conf: 0, alt: null };
  const types = Object.keys(cls.docs), V = Object.keys(cls.tok).length, N = types.reduce((s, t) => s + cls.docs[t], 0);
  const sc: [string, number][] = types.map((t): [string, number] => {
    let l = Math.log(cls.docs[t] / N);
    for (const k of toks) l += Math.log((((cls.tok[k] || {})[t] || 0) + 0.1) / ((cls.tot[t] || 0) + 0.1 * V));
    return [t, l];
  }).sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1));
  const mx = sc[0][1], z = sc.reduce((s, [, l]) => s + Math.exp(l - mx), 0);
  return { type: sc[0][0], conf: Math.round((1 / z) * 1000) / 1000, alt: sc[1] ? sc[1][0] : null };
}

export function classifyBatch(
  cls: NameClassifier,
  items: ReadonlyArray<{ name: unknown; dur?: number }>,
): ClassificationResult[] {
  const n = items.length;
  if (!n) return [];
  const types = Object.keys(cls.docs).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  const tLen = types.length;
  if (tLen > 0) {
    const typeIdx = new Map<string, number>();
    const docCounts = new Float64Array(tLen);
    const totCounts = new Float64Array(tLen);
    for (let t = 0; t < tLen; t++) {
      typeIdx.set(types[t], t);
      docCounts[t] = cls.docs[types[t]] || 0;
      totCounts[t] = cls.tot[types[t]] || 0;
    }
    const vocabSize = Object.keys(cls.tok).length;
    const tokIdMap = new Map<string, number>();
    const usedToks: string[] = [];
    const actDurs = new Float64Array(n);
    const actTokOffsets = new Uint32Array(n + 1);
    const actTokIdsList: number[] = [];
    for (let i = 0; i < n; i++) {
      const it = items[i];
      actDurs[i] = it.dur === 0 ? 0 : Number.NaN;
      actTokOffsets[i] = actTokIdsList.length;
      if (it.dur === 0) continue;
      for (const tk of tokens(it.name)) {
        if (!cls.tok[tk]) continue;
        let tid = tokIdMap.get(tk);
        if (tid === undefined) {
          tid = usedToks.length;
          tokIdMap.set(tk, tid);
          usedToks.push(tk);
        }
        actTokIdsList.push(tid);
      }
    }
    actTokOffsets[n] = actTokIdsList.length;
    const tokOffsets = new Uint32Array(usedToks.length + 1);
    const tokTypesList: number[] = [];
    const tokCountsList: number[] = [];
    for (let u = 0; u < usedToks.length; u++) {
      tokOffsets[u] = tokTypesList.length;
      const row = cls.tok[usedToks[u]];
      for (const [ty, cnt] of Object.entries(row)) {
        const ti = typeIdx.get(ty);
        if (ti !== undefined && cnt > 0) {
          tokTypesList.push(ti);
          tokCountsList.push(cnt);
        }
      }
    }
    tokOffsets[usedToks.length] = tokTypesList.length;
    const raw = requireAnalysisWasm(
      'classifyBatch',
      wasmSchedgenClassifyBatch(
        docCounts,
        totCounts,
        vocabSize,
        tokOffsets,
        Uint32Array.from(tokTypesList),
        Float64Array.from(tokCountsList),
        actDurs,
        actTokOffsets,
        Uint32Array.from(actTokIdsList),
      ),
      new Float64Array(n * 3),
    );
    const out: ClassificationResult[] = new Array(n);
    for (let i = 0; i < n; i++) {
      const b = i * 3;
      const ti = raw[b];
      const ai = raw[b + 1];
      out[i] = {
        type: ti === -2 ? 'MS' : ti >= 0 ? types[ti | 0] : null,
        conf: raw[b + 2],
        alt: ai >= 0 ? types[ai | 0] : null,
      };
    }
    return out;
  }
  return items.map((it) => classify(cls, it.name, it.dur));
}
