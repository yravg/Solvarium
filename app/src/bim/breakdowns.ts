// IFC / BIM 3D, B2 Custom Breakdowns and the colour-coded views (board BM15; matrix BIM-140, BIM-141, BIM-061, BIM-063), pure.

export const GROUP_BY: string[] = ['Category', 'Family', 'Building Level', 'Property', 'Property Range', 'Total Float'];
export type GroupByKind = string;
export const FLOAT = '@float';
const FLOAT_BANDS: ReadonlyArray<readonly [number, string]> = [[0, '0 or less (critical)'], [5, '1 – 5 days'], [20, '6 – 20 days'], [Infinity, '21 days or more']];
export const COLOUR_RULES: string[] = ['Discrete', 'Gradient'];
export type ColourRule = string;
export const NO_VALUE = '(no value)';
export const PALETTE: readonly string[] = ['#2563EB', '#F59E0B', '#16A34A', '#DC2626', '#7C3AED', '#0891B2', '#DB2777', '#65A30D', '#EA580C', '#4F46E5', '#0D9488', '#CA8A04'];
const HEX = /^#[0-9a-f]{6}$/i;
const str = (x: unknown, n = 120): string => (typeof x === 'string' ? x.slice(0, n) : '');
const int = (x: unknown, lo: number, hi: number, d: number): number => {
  const n = Math.round(Number(x));
  return Number.isFinite(n) && n >= lo && n <= hi ? n : d;
};

export interface BreakdownRule {
  by: GroupByKind;
  prop: string;
  start: number;
  len: number;
  step: number;
}

export interface Breakdown {
  id: string;
  name: string;
  rules: BreakdownRule[];
  colour: ColourRule;
  legend: Record<string, string>;
}

export interface BreakdownNode {
  key: string;
  label: string;
  kind: 'root' | 'group';
  ids: any[];
  children: BreakdownNode[];
  colour?: string;
}

export interface BreakdownElement {
  id: number;
  cls?: string;
  family?: string;
}

function cleanRule(r: unknown): BreakdownRule | null {
  if (!r || typeof r !== 'object') return null;
  const o = r as Record<string, unknown>;
  if (!GROUP_BY.includes(o.by as GroupByKind)) return null;
  const by = o.by as GroupByKind;
  const prop = by === 'Property' || by === 'Property Range' ? str(o.prop).trim() : '';
  if ((by === 'Property' || by === 'Property Range') && !prop) return null;
  const step = Number(o.step);
  return {
    by,
    prop,
    start: by === 'Property' ? int(o.start, 0, 999, 0) : 0,
    len: by === 'Property' ? int(o.len, 0, 999, 0) : 0,
    step: by === 'Property Range' ? (step > 0 && Number.isFinite(step) ? step : 1) : 0,
  };
}

export function cleanBreakdowns(x: unknown): Breakdown[] {
  const seen = new Set<string>();
  return (Array.isArray(x) ? x : [])
    .filter((b): b is Record<string, unknown> & { id: string } => !!b && typeof b === 'object' && typeof (b as Record<string, unknown>).id === 'string' && !!(b as Record<string, unknown>).id && !seen.has((b as { id: string }).id) && !!seen.add((b as { id: string }).id))
    .slice(0, 200)
    .map((b) => ({
      id: b.id.slice(0, 40),
      name: str(b.name) || 'Breakdown',
      rules: (Array.isArray(b.rules) ? b.rules : []).map(cleanRule).filter((r): r is BreakdownRule => r !== null).slice(0, 5),
      colour: COLOUR_RULES.includes(b.colour as ColourRule) ? (b.colour as ColourRule) : 'Discrete',
      legend: Object.fromEntries(
        Object.entries(b.legend && typeof b.legend === 'object' ? (b.legend as Record<string, unknown>) : {})
          .filter((entry): entry is [string, string] => typeof entry[0] === 'string' && typeof entry[1] === 'string' && HEX.test(entry[1]))
          .slice(0, 5000),
      ),
    }))
    .filter((b) => b.rules.length > 0);
}

export const breakdownsOf = (project: { ext?: { F187?: { breakdowns?: unknown } } } | null | undefined): Breakdown[] =>
  cleanBreakdowns(project && project.ext && project.ext.F187 && project.ext.F187.breakdowns);
export const nextBreakdownId = (list: ReadonlyArray<{ id: string }>): string =>
  'b' + (list.reduce((m, b) => Math.max(m, Number(b.id.slice(1)) || 0), 0) + 1);
export const propsOf = (bd: Breakdown | null | undefined): string[] =>
  [...new Set(((bd && bd.rules) || []).filter((r) => r.prop).map((r) => r.prop))];

const fmt = (n: number): string => String(Math.round(n * 1e6) / 1e6);
function valueOf(r: BreakdownRule, e: BreakdownElement, levels: Map<number, string>, vals: Record<string, Record<number, unknown>> | null | undefined): string {
  if (r.by === 'Category') return String(e.cls || '').replace(/^Ifc/, '') || NO_VALUE;
  if (r.by === 'Family') return String(e.family || '').split(':')[0].trim() || NO_VALUE;
  if (r.by === 'Building Level') return levels.get(e.id) || NO_VALUE;
  if (r.by === 'Total Float') {
    const f = ((vals && vals[FLOAT]) || {})[e.id] as number | null | undefined;
    return f == null || !Number.isFinite(f) ? NO_VALUE : (FLOAT_BANDS.find(([hi]) => f <= hi)?.[1] ?? NO_VALUE);
  }
  const v = ((vals && vals[r.prop]) || {})[e.id];
  if (v == null || v === '') return NO_VALUE;
  if (r.by === 'Property') {
    const s = String(v);
    return (r.start || r.len ? s.substr(Math.max(0, (r.start || 1) - 1), r.len || undefined) : s) || NO_VALUE;
  }
  const n = Number(v);
  if (!Number.isFinite(n)) return NO_VALUE;
  const lo = Math.floor(n / r.step) * r.step;
  return fmt(lo) + ' – ' + fmt(lo + r.step);
}
const sortKey = (label: string): [number, number, string] => {
  const n = parseFloat(label);
  return label === NO_VALUE ? [2, 0, label] : Number.isFinite(n) ? [0, n, label] : [1, 0, label];
};
const byLabel = (a: BreakdownNode, b: BreakdownNode): number => {
  const x = sortKey(a.label), y = sortKey(b.label);
  return x[0] - y[0] || x[1] - y[1] || x[2].localeCompare(y[2], undefined, { numeric: true });
};
const mix = (a: string, b: string, t: number): string =>
  '#' + [0, 2, 4].map((i) => Math.round(parseInt(a.slice(1 + i, 3 + i), 16) * (1 - t) + parseInt(b.slice(1 + i, 3 + i), 16) * t).toString(16).padStart(2, '0')).join('');

export function groupTree(
  bd: Breakdown | null | undefined,
  index: BreakdownElement[] | null | undefined,
  levels: Map<number, string>,
  vals?: Record<string, Record<number, unknown>> | null,
): { root: BreakdownNode; leaves: BreakdownNode[] } {
  const build = (items: BreakdownElement[], depth: number, path: string): BreakdownNode[] => {
    const m = new Map<string, BreakdownElement[]>();
    for (const e of items) {
      const v = valueOf(bd!.rules[depth], e, levels, vals);
      if (!m.has(v)) m.set(v, []);
      m.get(v)!.push(e);
    }
    const nodes: BreakdownNode[] = [...m].map(([label, els]): BreakdownNode => {
      const key = path ? path + ' / ' + label : label;
      if (depth + 1 < bd!.rules.length) {
        const children = build(els, depth + 1, key);
        return { key, label, kind: 'group', ids: children.flatMap((c) => c.ids), children };
      }
      return { key, label, kind: 'group', ids: els.map((e) => e.id), children: [] };
    }).sort(byLabel);
    return nodes;
  };
  const children = bd && bd.rules.length ? build(index || [], 0, '') : [];
  const ordered: BreakdownNode[] = [];
  const walk = (n: BreakdownNode): void => {
    if (n.children.length) n.children.forEach(walk);
    else ordered.push(n);
  };
  children.forEach(walk);
  ordered.forEach((l, i) => {
    l.colour = bd && HEX.test(bd.legend[l.key] || '')
      ? bd.legend[l.key]
      : bd && bd.colour === 'Gradient'
        ? (l.label === NO_VALUE ? '#9CA3AF' : mix('#2563EB', '#DC2626', ordered.length > 1 ? i / (ordered.length - 1) : 0))
        : PALETTE[i % PALETTE.length];
  });
  return { root: { key: 'root', label: bd ? 'Breakdown: ' + bd.name : 'Breakdown', kind: 'root', ids: children.flatMap((c) => c.ids), children }, leaves: ordered };
}

export function colourMap(leaves: ReadonlyArray<{ ids: number[]; colour?: string }> | null | undefined): Map<number, string> {
  const m = new Map<number, string>();
  for (const l of leaves || []) {
    if (!l.colour) continue;
    for (const id of l.ids) m.set(id, l.colour);
  }
  return m;
}
