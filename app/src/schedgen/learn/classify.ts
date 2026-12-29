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
