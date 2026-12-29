// Selection > AI Assistant (BIM-137): select elements by a plain sentence, offline. A rule reader, not a language model: it finds the
// element classes, storeys, names, families and schedule states the sentence names and ANDs them; what it did not understand is
// reported back, never guessed. English and Indonesian words. Pure, so test:bim-panes runs it in Node.
//   parseAsk(text, { classes, storeys }) -> { cls: [], notCls: [], storeys: [], name, family, linked: true | false | null, critical, all, unknown: [] }
//   runAsk(q, index, { levels, linked, float }) -> ids: index = [{ id, cls, name, family }], levels = Map id -> storey name,
//     linked = Set of linked ids, float = Map id -> total float (working days)

export interface AskQuery {
  cls: string[];
  notCls: string[];
  storeys: string[];
  name: string;
  family: string;
  linked: boolean | null;
  critical: boolean;
  all: boolean;
  unknown: string[];
}

export interface AskParseOptions {
  classes?: string[];
  storeys?: string[];
}

export interface AskElement {
  id: number;
  cls: string;
  name?: string;
  family?: string;
}

export interface AskRunContext {
  levels?: Map<number, string>;
  linked?: Set<number>;
  float?: Map<number, number>;
}

const SYN: Record<string, string> = { dinding: 'wall', pintu: 'door', jendela: 'window', pelat: 'slab', kolom: 'column', balok: 'beam', tangga: 'stair', atap: 'roof', railing: 'railing', pagar: 'railing', fondasi: 'footing', pondasi: 'footing', ruang: 'space', furnitur: 'furnishingelement', furniture: 'furnishingelement', pipa: 'pipesegment', pipe: 'pipesegment', duct: 'ductsegment', curtain: 'curtainwall', plate: 'plate', member: 'member', covering: 'covering', ceiling: 'covering', plafon: 'covering' };
const FILLER = new Set(['select', 'pilih', 'show', 'find', 'cari', 'tampilkan', 'me', 'the', 'a', 'an', 'all', 'every', 'semua', 'seluruh', 'and', 'dan', 'on', 'at', 'in', 'of', 'di', 'pada', 'yang', 'that', 'are', 'is', 'which', 'with', 'dengan', 'elements', 'element', 'elemen', 'objects', 'items', 'level', 'storey', 'story', 'floor', 'please', 'tolong', 'only', 'hanya', 'to', 'activity', 'activities', 'aktivitas', 'an', 'any']);
const base = (c: string): string => c.replace(/^Ifc/i, '').replace(/(StandardCase|ElementedCase)$/i, '').toLowerCase();
const sing = (w: string): string => (w.length > 3 && /(ss)$/.test(w) ? w : w.length > 4 && /(ches|shes|xes)$/.test(w) ? w.slice(0, -2) : w.length > 3 && /s$/.test(w) ? w.slice(0, -1) : w);

export function parseAsk(text: string | null | undefined, { classes = [], storeys = [] }: AskParseOptions = {}): AskQuery {
  const q: AskQuery = { cls: [], notCls: [], storeys: [], name: '', family: '', linked: null, critical: false, all: false, unknown: [] };
  let s = ' ' + String(text || '').toLowerCase().replace(/[“”]/g, '"') + ' ';
  const take = (re: RegExp, f: (m: string[]) => void): void => {
    s = s.replace(re, (...m) => { f(m as string[]); return ' '; });
  };
  take(/\b(?:named|called|bernama|nama)\s+"([^"]+)"/g, (m) => { q.name = m[1].trim(); });
  take(/\b(?:named|called|bernama|nama)\s+([^\s,]+)/g, (m) => { q.name = m[1].trim(); });
  take(/\b(?:family|type|tipe|famili)\s+"([^"]+)"/g, (m) => { q.family = m[1].trim(); });
  take(/\b(?:family|type|tipe|famili)\s+([^\s,]+)/g, (m) => { q.family = m[1].trim(); });
  take(/\b(?:not linked|unlinked|without (?:an? )?activit(?:y|ies)|belum (?:di)?tautkan|tanpa aktivitas|tidak tertaut)\b/g, () => { q.linked = false; });
  take(/\b(?:linked|tertaut|ditautkan)\b/g, () => { if (q.linked == null) q.linked = true; });
  take(/\b(?:critical|kritis)\b/g, () => { q.critical = true; });
  for (const st of [...storeys].sort((a, b) => b.length - a.length)) {
    const k = st.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    take(new RegExp('(^|[^a-z0-9])' + k + '(?![a-z0-9])', 'g'), () => { if (!q.storeys.includes(st)) q.storeys.push(st); });
  }
  take(/\b(?:level|storey|story|floor|lantai|lt\.?)\s+(\d+)\b/g, (m) => {
    const st = storeys.find((x) => new RegExp('(^|\\D)' + m[1] + '(\\D|$)').test(x));
    if (st) { if (!q.storeys.includes(st)) q.storeys.push(st); } else q.unknown.push(m[0].trim());
  });
  const byBase = new Map<string, string[]>();
  for (const c of classes) byBase.set(base(c), [...(byBase.get(base(c)) || []), c]);
  let neg = false;
  for (const raw of s.split(/[\s,;.!?]+/).filter(Boolean)) {
    if (/^(?:except|but|not|no|kecuali|bukan|tanpa|selain)$/.test(raw)) { neg = true; continue; }
    if (/^(?:all|everything|semua|seluruh|semuanya)$/.test(raw)) { q.all = true; continue; }
    const w = SYN[raw] || SYN[sing(raw)] || sing(raw), cs = byBase.get(w) || byBase.get(raw);
    if (cs) { const to = neg ? q.notCls : q.cls; for (const c of cs) if (!to.includes(c)) to.push(c); continue; }
    if (!FILLER.has(raw) && !/^\d+$/.test(raw)) q.unknown.push(raw);
  }
  return q;
}

export const askUnderstood = (q: AskQuery): boolean =>
  q.all || q.cls.length > 0 || q.notCls.length > 0 || q.storeys.length > 0 || !!q.name || !!q.family || q.linked != null || q.critical;

export function runAsk(q: AskQuery, index: AskElement[], { levels = new Map(), linked = new Set(), float = new Map() }: AskRunContext = {}): number[] {
  if (!askUnderstood(q)) return [];
  const has = (v: unknown, k: string): boolean => String(v || '').toLowerCase().includes(k.toLowerCase());
  return index.filter((e) => (!q.cls.length || q.cls.includes(e.cls)) && !q.notCls.includes(e.cls)
    && (!q.storeys.length || q.storeys.includes(levels.get(e.id) ?? ''))
    && (!q.name || has(e.name, q.name)) && (!q.family || has(e.family, q.family))
    && (q.linked == null || linked.has(e.id) === q.linked)
    && (!q.critical || (float.has(e.id) && (float.get(e.id) as number) <= 0))).map((e) => e.id);
}
