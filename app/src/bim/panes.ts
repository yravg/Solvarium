// IFC / BIM 3D step 4 (boards BM18, BM25): the pure parts of the Settings tab and Project Information.

export const UNIT_SYSTEMS = ['Metric', 'Imperial'] as const;
export type UnitSystem = (typeof UNIT_SYSTEMS)[number];
export const QTY_KINDS = ['Length', 'Area', 'Volume', 'Weight'] as const;
export type QtyKind = (typeof QTY_KINDS)[number];
export const BACKGROUNDS = ['Gradient', 'Light', 'Dark'] as const;
export type ViewportBackground = (typeof BACKGROUNDS)[number];
export const SHOW_AS = ['Transparent', 'Hidden', 'Shown'] as const;
export type ShowAsMode = (typeof SHOW_AS)[number];

const UNITS: Record<UnitSystem, Record<QtyKind, readonly [string, number]>> = {
  Metric: { Length: ['m', 1], Area: ['m²', 1], Volume: ['m³', 1], Weight: ['kg', 1] },
  Imperial: { Length: ['ft', 3.280839895], Area: ['ft²', 10.763910417], Volume: ['ft³', 35.314666721], Weight: ['lb', 2.204622622] },
};

export interface BimSettings {
  tooltip: boolean;
  zoomOnSelect: boolean;
  background: ViewportBackground;
  selection: string;
  edges: boolean;
  system: UnitSystem;
  decimals: Record<QtyKind, number>;
  animProgress: string;
  animDone: string;
  animFuture: ShowAsMode;
  animUnlinked: ShowAsMode;
}

export interface BimSpatialNode {
  id: number;
  type?: string;
  name?: string;
  guid?: string;
  children?: BimSpatialNode[];
}

export interface BimIndexEntry {
  id: number;
  cls: string;
  family?: string;
  systems: Array<{ id: number; name?: string }>;
}

export interface BimModelStats {
  elements: number;
  buildings: number;
  storeys: number;
  categories: number;
  families: number;
  systems: number;
}

export interface BuildingStoreys {
  id: number;
  guid?: string;
  name: string;
  storeys: Array<{ id: number; guid?: string; name: string; ids: number[] }>;
}

export const unitOf = (system: UnitSystem, kind: QtyKind): string => (UNITS[system] || UNITS.Metric)[kind][0];

export const DEFAULT_SETTINGS: Readonly<BimSettings> = Object.freeze({
  tooltip: true, zoomOnSelect: false,
  background: 'Gradient', selection: '#0A7473', edges: false,
  system: 'Metric', decimals: Object.freeze({ Length: 2, Area: 2, Volume: 2, Weight: 0 }),
  animProgress: '#F59E0B', animDone: '', animFuture: 'Transparent', animUnlinked: 'Transparent',
});

export function cleanSettings(x: unknown): BimSettings {
  const o = (x && typeof x === 'object' ? x : {}) as Record<string, unknown>, d = DEFAULT_SETTINGS;
  const bool = (v: unknown, def: boolean): boolean => (typeof v === 'boolean' ? v : def);
  const hex = (v: unknown): v is string => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v);
  const dec = (o.decimals && typeof o.decimals === 'object' ? o.decimals : {}) as Record<string, unknown>;
  const decimals = Object.fromEntries(
    QTY_KINDS.map((k) => [k, Number.isInteger(dec[k]) && (dec[k] as number) >= 0 && (dec[k] as number) <= 6 ? (dec[k] as number) : d.decimals[k]]),
  ) as Record<QtyKind, number>;
  return {
    tooltip: bool(o.tooltip, d.tooltip),
    zoomOnSelect: bool(o.zoomOnSelect, d.zoomOnSelect),
    background: BACKGROUNDS.includes(o.background as ViewportBackground) ? (o.background as ViewportBackground) : d.background,
    selection: hex(o.selection) ? o.selection : d.selection,
    edges: bool(o.edges, d.edges),
    system: UNIT_SYSTEMS.includes(o.system as UnitSystem) ? (o.system as UnitSystem) : d.system,
    animProgress: hex(o.animProgress) ? o.animProgress : d.animProgress,
    animDone: o.animDone === '' || hex(o.animDone) ? (o.animDone as string) : d.animDone,
    animFuture: SHOW_AS.includes(o.animFuture as ShowAsMode) ? (o.animFuture as ShowAsMode) : d.animFuture,
    animUnlinked: SHOW_AS.includes(o.animUnlinked as ShowAsMode) ? (o.animUnlinked as ShowAsMode) : d.animUnlinked,
    decimals,
  };
}

export function fmtQty(kind: QtyKind | string, value: unknown, scale: number | null | undefined, s: any): string {
  if (typeof value !== 'number' || !QTY_KINDS.includes(kind as QtyKind)) return value == null ? '' : String(value);
  const k = kind as QtyKind;
  const d = s.decimals[k];
  if (scale == null) return value.toFixed(d) + ' (file units)';
  const [u, f] = (UNITS[s.system as UnitSystem] || UNITS.Metric)[k];
  return (value * scale * f).toFixed(d) + ' ' + u;
}

export function modelStats({ spatial, index }: { spatial?: BimSpatialNode | null; index: BimIndexEntry[] }): BimModelStats {
  const count = (type: string): number => {
    let n = 0;
    const go = (x: BimSpatialNode): void => { if (x.type === type) n++; (x.children || []).forEach(go); };
    if (spatial) go(spatial);
    return n;
  };
  const fam = new Set(index.map((e) => e.cls + '\u0000' + (e.family || '')));
  const sys = new Set(index.flatMap((e) => e.systems.map((s) => s.id)));
  return { elements: index.length, buildings: count('IfcBuilding'), storeys: count('IfcBuildingStorey'), categories: new Set(index.map((e) => e.cls)).size, families: fam.size, systems: sys.size };
}

export function storeysOf(spatial: any, index: any): BuildingStoreys[] {
  const have = new Set((index || []).map((e: any) => e.id)), out: BuildingStoreys[] = [];
  const under = (n: BimSpatialNode, acc: number[]): number[] => {
    if (have.has(n.id)) acc.push(n.id);
    (n.children || []).forEach((c) => under(c, acc));
    return acc;
  };
  const walk = (n: BimSpatialNode): void => {
    if (/^IfcBuilding$/i.test(n.type || '')) {
      out.push({
        id: n.id,
        guid: n.guid,
        name: n.name || 'Building',
        storeys: (n.children || []).filter((c) => /storey/i.test(c.type || '')).map((c) => ({
          id: c.id,
          guid: c.guid,
          name: c.name || 'Storey',
          ids: under(c, []),
        })),
      });
    } else (n.children || []).forEach(walk);
  };
  if (spatial) walk(spatial);
  return out;
}
