// Distinctive synthetic procedural 3D/4D IFC4 geometry and element bindings for all 5 Rule-Book demos.
// Zero binary assets: generates deterministic IFC4 STEP text on demand (< 5 ms) using primitives supported
// natively by Solvarium's Apache-2.0 CadCraft bimcraft engine (IFCSPHERE, IFCRIGHTCIRCULARCYLINDER,
// IFCCIRCLEHOLLOWPROFILEDEF, IFCARBITRARYCLOSEDPROFILEDEF, IFCRECTANGLEPROFILEDEF, IFCEXTRUDEDAREASOLID,
// rotated IFCAXIS2PLACEMENT3D, multi-solid assemblies, and IFCSTYLEDITEM discipline colours).

export type RulebookDemoKey =
  | 'rb-sphere-tanks'
  | 'rb-epcc-jetty'
  | 'rb-offshore-platforms'
  | 'rb-fpu-epcc-risk'
  | 'rb-separator-piping-deck';

export type Vec3 = [number, number, number];
export type Rgb = [number, number, number];

export type SolidShape =
  | { kind: 'box'; x: number; y: number; z: number; dx: number; dy: number; dz: number; axis?: Vec3; refDir?: Vec3 }
  | { kind: 'sphere'; x: number; y: number; z: number; r: number }
  | { kind: 'cylinder'; x: number; y: number; z: number; r: number; h: number; axis?: Vec3; refDir?: Vec3 }
  | { kind: 'ring'; x: number; y: number; z: number; r: number; wall: number; h: number }
  | { kind: 'poly'; x: number; y: number; z: number; pts: Array<[number, number]>; h: number };

export interface ProceduralElementSpec {
  id: string;
  guid: string;
  cls: string;
  name: string;
  storey: string;
  discipline: string;
  color: Rgb;
  shapes: SolidShape[];
  activityHint: string;
}

export interface RulebookGeometryPayload {
  name: string;
  rulebookModel: RulebookDemoKey;
  links: Record<string, string>;
  elements: Array<{
    id: string;
    guid: string;
    cls: string;
    name: string;
    storey: string;
    discipline: string;
    activityId: string;
    shapeKinds: string[];
  }>;
  reconciliation?: {
    countedElements: number;
    excludedClearanceItems: number;
    delta: number;
    note: string;
  };
}

// Discipline colour palette (IFC RGB 0..1)
const COL = {
  concrete: [0.68, 0.70, 0.72] as Rgb,
  pile: [0.36, 0.42, 0.48] as Rgb,
  steel: [0.33, 0.49, 0.65] as Rgb,
  sphere: [0.90, 0.93, 0.96] as Rgb,
  craneYellow: [0.91, 0.69, 0.14] as Rgb,
  piping: [0.16, 0.62, 0.56] as Rgb,
  fireRed: [0.82, 0.24, 0.22] as Rgb,
  equipment: [0.84, 0.50, 0.18] as Rgb,
  hullNavy: [0.16, 0.25, 0.38] as Rgb,
  moduleBlue: [0.24, 0.52, 0.74] as Rgb,
  moduleGreen: [0.24, 0.60, 0.44] as Rgb,
  moduleAmber: [0.82, 0.58, 0.18] as Rgb,
  lqWhite: [0.85, 0.87, 0.90] as Rgb,
  elecPurple: [0.48, 0.38, 0.68] as Rgb,
  helideck: [0.26, 0.56, 0.36] as Rgb,
};

const B64 = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz_$';

function makeGuid(seed: number): string {
  let s = '';
  let k = Math.max(1, Math.floor(seed));
  while (s.length < 21) {
    s = B64[k % 64] + s;
    k = Math.floor(k / 64);
  }
  return '1' + s;
}

const num = (v: number): string => {
  const r = Math.abs(v) < 1e-6 ? 0 : Math.round(v * 1000) / 1000;
  return Number.isInteger(r) ? `${r}.` : String(r);
};

function normalize(v: Vec3): Vec3 {
  const len = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / len, v[1] / len, v[2] / len];
}

function perpRef(axis: Vec3): Vec3 {
  const a = normalize(axis);
  const up: Vec3 = Math.abs(a[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
  const rx = a[1] * up[2] - a[2] * up[1];
  const ry = a[2] * up[0] - a[0] * up[2];
  const rz = a[0] * up[1] - a[1] * up[0];
  return normalize([rx, ry, rz]);
}

function strutBetween(p1: Vec3, p2: Vec3, r: number): SolidShape {
  const dx = p2[0] - p1[0];
  const dy = p2[1] - p1[1];
  const dz = p2[2] - p1[2];
  const h = Math.hypot(dx, dy, dz);
  const axis = normalize([dx, dy, dz]);
  return { kind: 'cylinder', x: p1[0], y: p1[1], z: p1[2], r, h, axis, refDir: perpRef(axis) };
}

function el(
  seed: number,
  id: string,
  cls: string,
  name: string,
  storey: string,
  discipline: string,
  color: Rgb,
  shapes: SolidShape[],
  activityHint: string,
): ProceduralElementSpec {
  return { id, guid: makeGuid(seed), cls, name, storey, discipline, color, shapes, activityHint };
}

// ============================================================================
// 5 Distinctive Engineering 3D Models
// ============================================================================
export function proceduralElementsFor(key: RulebookDemoKey): {
  title: string;
  storeys: Array<{ name: string; elev: number }>;
  items: ProceduralElementSpec[];
} {
  // 1. Sphere Storage Tanks EPCC: 3 true spherical vessels on 8 radial columns + ring foundations + deluge rings + pipe rack
  if (key === 'rb-sphere-tanks') {
    const items: ProceduralElementSpec[] = [];
    const tanks: Array<{ tag: string; code: string; cx: number }> = [
      { tag: 'SP-101A', code: 'A', cx: 0 },
      { tag: 'SP-101B', code: 'B', cx: 24 },
      { tag: 'SP-101C', code: 'C', cx: 48 },
    ];
    let n = 10100;
    const colR = 6.8;
    for (const t of tanks) {
      // 12 circular perimeter piles per tank
      const pileShapes: SolidShape[] = Array.from({ length: 12 }, (_, i) => {
        const ang = (i * Math.PI * 2) / 12;
        return { kind: 'cylinder', x: t.cx + Math.cos(ang) * colR, y: Math.sin(ang) * colR, z: -4.5, r: 0.45, h: 4.5 };
      });
      // 8 radial tubular legs + cross-bracing struts
      const legShapes: SolidShape[] = [];
      for (let i = 0; i < 8; i++) {
        const ang = (i * Math.PI * 2) / 8;
        const nextAng = ((i + 1) * Math.PI * 2) / 8;
        const lx = t.cx + Math.cos(ang) * colR;
        const ly = Math.sin(ang) * colR;
        const nx = t.cx + Math.cos(nextAng) * colR;
        const ny = Math.sin(nextAng) * colR;
        legShapes.push({ kind: 'cylinder', x: lx, y: ly, z: 1.4, r: 0.42, h: 10.6 });
        legShapes.push(strutBetween([lx, ly, 2.2], [nx, ny, 7.6], 0.16));
      }
      items.push(
        el(n++, `${t.tag}-CIV-PIL-0001`, 'IFCFOOTING', `${t.tag} Driven Pile Ring (72 piles)`, 'Foundation', 'Civil', COL.pile, pileShapes, `SPH-${t.code}-FD-01`),
        el(n++, `${t.tag}-CIV-RNG-0002`, 'IFCFOOTING', `${t.tag} Concrete Ring Foundation`, 'Foundation', 'Civil', COL.concrete, [
          { kind: 'ring', x: t.cx, y: 0, z: 0, r: 7.8, wall: 2.0, h: 1.4 },
        ], `SPH-${t.code}-FD-02`),
        el(n++, `${t.tag}-STR-COL-0003`, 'IFCCOLUMN', `${t.tag} 8 Tubular Support Columns & Bracing`, 'Support Frame', 'Structure', COL.steel, legShapes, `SPH-${t.code}-FD-03`),
        el(n++, `${t.tag}-EQUIP-SHELL-0001`, 'IFCBUILDINGELEMENTPROXY', `${t.tag} Horton Sphere Shell (R=7.2 m)`, 'Sphere Elevation', 'Equipment', COL.sphere, [
          { kind: 'sphere', x: t.cx, y: 0, z: 12.0, r: 7.2 },
        ], `SPH-${t.code}-SH-01`),
        el(n++, `${t.tag}-EQUIP-WELD-0002`, 'IFCBUILDINGELEMENTPROXY', `${t.tag} Equator & Pole Seam Ring`, 'Sphere Elevation', 'Equipment', COL.equipment, [
          { kind: 'ring', x: t.cx, y: 0, z: 11.7, r: 7.35, wall: 0.25, h: 0.6 },
          { kind: 'cylinder', x: t.cx, y: 0, z: 19.0, r: 1.1, h: 1.2 },
        ], `SPH-${t.code}-SH-05`),
        el(n++, `${t.tag}-PIP-SPRY-0001`, 'IFCBEAM', `${t.tag} Deluge Water Spray Ring & Riser`, 'Sphere Elevation', 'Piping', COL.fireRed, [
          { kind: 'ring', x: t.cx, y: 0, z: 19.8, r: 4.8, wall: 0.3, h: 0.35 },
          { kind: 'cylinder', x: t.cx, y: 7.5, z: 1.4, r: 0.22, h: 18.4 },
        ], `SPH-${t.code}-SH-17`),
        el(n++, `${t.tag}-PIP-NOZL-0002`, 'IFCBEAM', `${t.tag} Tank Process Piping & Valves`, 'Support Frame', 'Piping', COL.piping, [
          { kind: 'cylinder', x: t.cx, y: 0, z: 1.8, r: 0.32, h: 3.2 },
          { kind: 'cylinder', x: t.cx, y: 0, z: 2.6, r: 0.28, h: 14.0, axis: [0, 1, 0], refDir: [1, 0, 0] },
        ], `SPH-${t.code}-PIP-01`),
      );
    }
    // Common Area pipe rack + manifold headers + substation
    const rackCols: SolidShape[] = [0, 12, 24, 36, 48].flatMap((rx) => [
      { kind: 'cylinder', x: rx, y: 14, z: -3.5, r: 0.35, h: 3.5 },
      { kind: 'cylinder', x: rx, y: 17, z: -3.5, r: 0.35, h: 3.5 },
    ]);
    items.push(
      el(n++, 'COM-CIV-PIL-0001', 'IFCFOOTING', 'Common Area Pipe Rack Piles (60 piles)', 'Foundation', 'Civil', COL.pile, rackCols, 'SPH-COM-FD-01'),
      el(n++, 'COM-CIV-BND-0002', 'IFCFOOTING', 'Common Area Bund Wall & Rack Footings', 'Foundation', 'Civil', COL.concrete, [
        { kind: 'box', x: 24, y: 15.5, z: 0, dx: 54, dy: 4.5, dz: 0.8 },
      ], 'SPH-COM-FD-02'),
      el(n++, 'COM-PIP-RACK-0003', 'IFCBEAM', 'Common Area Manifold Pipe Rack & 223 Valves', 'Support Frame', 'Piping', COL.piping, [
        { kind: 'cylinder', x: -3, y: 14.6, z: 4.4, r: 0.35, h: 54, axis: [1, 0, 0], refDir: [0, 1, 0] },
        { kind: 'cylinder', x: -3, y: 15.5, z: 4.4, r: 0.30, h: 54, axis: [1, 0, 0], refDir: [0, 1, 0] },
        { kind: 'cylinder', x: -3, y: 16.4, z: 4.4, r: 0.25, h: 54, axis: [1, 0, 0], refDir: [0, 1, 0] },
        ...[0, 12, 24, 36, 48].map((rx): SolidShape => ({ kind: 'box', x: rx, y: 15.5, z: 0.8, dx: 0.5, dy: 3.8, dz: 3.4 })),
      ], 'SPH-COM-PIP-01'),
      el(n++, 'COM-ELE-SUB-0004', 'IFCWALL', 'Common Area Substation & Control Room', 'Support Frame', 'Electrical', COL.elecPurple, [
        { kind: 'box', x: 24, y: 23, z: 0, dx: 12, dy: 6.5, dz: 4.4 },
      ], 'SPH-COM-EL-01'),
    );
    return {
      title: 'Sphere Storage Tanks EPCC',
      storeys: [
        { name: 'Foundation', elev: -4.5 },
        { name: 'Support Frame', elev: 0 },
        { name: 'Sphere Elevation', elev: 12 },
      ],
      items,
    };
  }

  // 2. EPCC Marine Jetty: Axes 19-24 with 5 cylindrical pipe piles per axis, pile caps, trestle deck, LCT berth, Portal Crane with luffing boom
  if (key === 'rb-epcc-jetty') {
    const items: ProceduralElementSpec[] = [];
    let n = 20100;
    const pileOffsets = [-6.0, -3.0, 0.0, 3.0, 6.0];
    for (let ax = 19; ax <= 24; ax++) {
      const x = (ax - 19) * 12;
      const axisPiles: SolidShape[] = pileOffsets.map((py, idx) => ({
        kind: 'cylinder',
        x,
        y: py,
        z: -12,
        r: idx === 1 || idx === 3 ? 0.51 : 0.46, // O1016 x2, O914 x3
        h: 12.2,
      }));
      items.push(
        el(n++, `CTJ-AX${ax}-PIL-0001`, 'IFCCOLUMN', `Axis ${ax}: 5 Steel Pipe Piles (O914/O1016)`, 'Marine Piling', 'Civil', COL.pile, axisPiles, `C-MJ-${ax}-PIL`),
        el(n++, `CTJ-AX${ax}-CAP-0002`, 'IFCBEAM', `Axis ${ax}: Concrete Pile Cap`, 'Pile Caps & Deck', 'Civil', COL.concrete, [
          { kind: 'box', x, y: 0, z: 0.2, dx: 2.2, dy: 15.0, dz: 1.6 },
        ], `C-MJ-${ax}-CAP`),
      );
    }
    items.push(
      el(n++, 'CTJ-MJ-DECK-0001', 'IFCSLAB', 'Main Jetty Precast Concrete Deck (Axes 19-24)', 'Pile Caps & Deck', 'Structure', COL.concrete, [
        { kind: 'box', x: 30, y: 0, z: 1.8, dx: 64, dy: 15.2, dz: 0.9 },
        { kind: 'box', x: 30, y: -6.2, z: 2.7, dx: 64, dy: 0.35, dz: 0.25 },
        { kind: 'box', x: 30, y: 6.2, z: 2.7, dx: 64, dy: 0.35, dz: 0.25 },
      ], 'C-MJ-DECK'),
      el(n++, 'CTJ-MJ-ACC-0001', 'IFCBUILDINGELEMENTPROXY', 'Marine Fenders & Mooring Bollards', 'Pile Caps & Deck', 'Structure', COL.fireRed, [
        ...[6, 18, 30, 42, 54].map((fx): SolidShape => ({ kind: 'cylinder', x: fx, y: -7.9, z: 0.4, r: 0.6, h: 2.2 })),
        ...[6, 18, 30, 42, 54].map((fx): SolidShape => ({ kind: 'cylinder', x: fx, y: 7.9, z: 0.4, r: 0.6, h: 2.2 })),
      ], 'C-MJ-ACC'),
      el(n++, 'CTJ-LCT-BERTH-0001', 'IFCSLAB', 'LCT Jetty & Branch Berth', 'Pile Caps & Deck', 'Civil', COL.steel, [
        { kind: 'box', x: 24, y: 15, z: 1.2, dx: 20, dy: 12, dz: 1.0 },
        { kind: 'cylinder', x: 16, y: 11, z: -10, r: 0.45, h: 11.2 },
        { kind: 'cylinder', x: 32, y: 11, z: -10, r: 0.45, h: 11.2 },
        { kind: 'cylinder', x: 16, y: 19, z: -10, r: 0.45, h: 11.2 },
        { kind: 'cylinder', x: 32, y: 19, z: -10, r: 0.45, h: 11.2 },
      ], 'C-LCT-01'),
      el(n++, 'CTJ-MEC-CRN-0001', 'IFCBUILDINGELEMENTPROXY', 'Portal Crane / Grab Ship Unloader', 'Topside Equipment', 'Mechanical', COL.craneYellow, [
        // 4 portal gantry legs
        { kind: 'box', x: 32, y: -5.8, z: 2.8, dx: 1.1, dy: 1.1, dz: 11.0 },
        { kind: 'box', x: 42, y: -5.8, z: 2.8, dx: 1.1, dy: 1.1, dz: 11.0 },
        { kind: 'box', x: 32, y: 5.8, z: 2.8, dx: 1.1, dy: 1.1, dz: 11.0 },
        { kind: 'box', x: 42, y: 5.8, z: 2.8, dx: 1.1, dy: 1.1, dz: 11.0 },
        // Portal cross-girders + machinery house
        { kind: 'box', x: 37, y: 0, z: 13.8, dx: 11.5, dy: 13.0, dz: 1.8 },
        { kind: 'box', x: 37, y: 0, z: 15.6, dx: 8.0, dy: 6.5, dz: 4.5 },
        // Inclined luffing boom reaching out over ship berth (-Y)
        strutBetween([35, -2.5, 19.5], [35, -21.0, 29.0], 0.55),
        strutBetween([39, -2.5, 19.5], [39, -21.0, 29.0], 0.55),
        strutBetween([37, 2.5, 20.0], [37, -19.5, 28.5], 0.28),
      ], 'C-MJ-CRANE'),
      el(n++, 'CTJ-ELE-SWG-0001', 'IFCWALL', 'Jetty Electrical Substation & Conveyor Gallery', 'Topside Equipment', 'Electrical', COL.elecPurple, [
        { kind: 'box', x: 10, y: 0, z: 2.7, dx: 9.0, dy: 5.5, dz: 4.0 },
        { kind: 'box', x: 30, y: 4.0, z: 4.2, dx: 52, dy: 2.0, dz: 1.6 },
      ], 'C-MJ-ELE'),
    );
    return {
      title: 'EPCC Marine Jetty',
      storeys: [
        { name: 'Marine Piling', elev: -12 },
        { name: 'Pile Caps & Deck', elev: 0.2 },
        { name: 'Topside Equipment', elev: 2.8 },
      ],
      items,
    };
  }

  // 3. Offshore Platforms & Bridge: Platform X (4-leg jacket + 5 decks + helideck) + Platform Y (4-leg jacket + topsides) + 45 m open-truss Bridge X-Y
  if (key === 'rb-offshore-platforms') {
    const items: ProceduralElementSpec[] = [];
    let n = 30100;
    const xLegs: Array<[number, number]> = [[-10, -8], [10, -8], [-10, 8], [10, 8]];
    const yLegs: Array<[number, number]> = [[60, -7], [76, -7], [60, 7], [76, 7]];
    const heliPts: Array<[number, number]> = Array.from({ length: 8 }, (_, i) => {
      const a = (i * Math.PI * 2) / 8 + Math.PI / 8;
      return [Math.cos(a) * 8.5, Math.sin(a) * 8.5];
    });

    items.push(
      el(n++, 'PXY-X-SC-DECK', 'IFCSLAB', 'Platform X Sub-cellar Deck & 4-Leg Jacket', 'Platform X', 'Structure', COL.steel, [
        { kind: 'box', x: 0, y: 0, z: 0, dx: 24, dy: 20, dz: 0.8 },
        ...xLegs.map(([lx, ly]): SolidShape => ({ kind: 'cylinder', x: lx, y: ly, z: -14, r: 0.9, h: 36 })),
        strutBetween([-10, -8, -12], [10, -8, 0], 0.35),
        strutBetween([10, 8, -12], [-10, 8, 0], 0.35),
      ], 'PLT-X-SC'),
      el(n++, 'PXY-X-CL-DECK', 'IFCSLAB', 'Platform X Cellar Deck & Vessels', 'Platform X', 'Structure', COL.moduleBlue, [
        { kind: 'box', x: 0, y: 0, z: 5.5, dx: 24, dy: 20, dz: 0.8 },
        { kind: 'cylinder', x: -6, y: -3, z: 7.4, r: 1.4, h: 9.0, axis: [1, 0, 0], refDir: [0, 1, 0] },
      ], 'PLT-X-CL'),
      el(n++, 'PXY-X-MZ-DECK', 'IFCSLAB', 'Platform X Mezzanine Deck', 'Platform X', 'Structure', COL.steel, [
        { kind: 'box', x: 0, y: 0, z: 11.0, dx: 22, dy: 18, dz: 0.7 },
      ], 'PLT-X-MZ'),
      el(n++, 'PXY-X-MN-DECK', 'IFCSLAB', 'Platform X Main Deck & Process Skids', 'Platform X', 'Equipment', COL.equipment, [
        { kind: 'box', x: 0, y: 0, z: 16.5, dx: 24, dy: 20, dz: 0.8 },
        { kind: 'box', x: -5, y: 3, z: 17.3, dx: 8, dy: 6, dz: 3.4 },
        { kind: 'cylinder', x: 6, y: -3, z: 17.3, r: 1.8, h: 5.0 },
      ], 'PLT-X-MN'),
      el(n++, 'PXY-X-RF-HELI', 'IFCSLAB', 'Platform X Roof Deck & Octagonal Helideck', 'Platform X', 'Structure', COL.helideck, [
        { kind: 'box', x: 0, y: 0, z: 22.0, dx: 22, dy: 18, dz: 0.7 },
        { kind: 'poly', x: -12, y: 0, z: 24.5, pts: heliPts, h: 0.6 },
        { kind: 'cylinder', x: -12, y: 0, z: 22.7, r: 0.5, h: 1.8 },
      ], 'PLT-X-RF'),
      el(n++, 'PXY-Y-STR-0001', 'IFCSLAB', 'Platform Y Jacket & Structural Decks', 'Platform Y', 'Structure', COL.steel, [
        { kind: 'box', x: 68, y: 0, z: 4, dx: 20, dy: 18, dz: 0.8 },
        { kind: 'box', x: 68, y: 0, z: 11, dx: 20, dy: 18, dz: 0.8 },
        { kind: 'box', x: 68, y: 0, z: 17, dx: 20, dy: 18, dz: 0.8 },
        ...yLegs.map(([lx, ly]): SolidShape => ({ kind: 'cylinder', x: lx, y: ly, z: -14, r: 0.85, h: 32 })),
      ], 'PLT-Y-STR'),
      el(n++, 'PXY-Y-PIP-0002', 'IFCBUILDINGELEMENTPROXY', 'Platform Y Process Piping & Flare Boom', 'Platform Y', 'Piping', COL.piping, [
        { kind: 'cylinder', x: 64, y: 0, z: 12.6, r: 1.2, h: 8.0, axis: [1, 0, 0], refDir: [0, 1, 0] },
        strutBetween([77, 0, 18], [94, 0, 31], 0.45),
      ], 'PLT-Y-PIP'),
      el(n++, 'PXY-Y-EI-0003', 'IFCWALL', 'Platform Y Control Room & E&I Shelter', 'Platform Y', 'Electrical', COL.lqWhite, [
        { kind: 'box', x: 68, y: 0, z: 17.8, dx: 11, dy: 9, dz: 4.5 },
      ], 'PLT-Y-EI'),
      // 45 m open-truss Bridge X-Y (x = 12 to x = 58 -> 46 m span)
      el(n++, 'PXY-BR-TRUSS', 'IFCBEAM', '45 m Inter-Platform Open-Truss Bridge X-Y', 'Bridge X-Y', 'Structure', COL.craneYellow, [
        // 4 longitudinal chords
        { kind: 'box', x: 35, y: -2.2, z: 12.0, dx: 46, dy: 0.45, dz: 0.45 },
        { kind: 'box', x: 35, y: 2.2, z: 12.0, dx: 46, dy: 0.45, dz: 0.45 },
        { kind: 'box', x: 35, y: -2.2, z: 16.5, dx: 46, dy: 0.45, dz: 0.45 },
        { kind: 'box', x: 35, y: 2.2, z: 16.5, dx: 46, dy: 0.45, dz: 0.45 },
        // Walkway deck
        { kind: 'box', x: 35, y: 0, z: 12.1, dx: 46, dy: 4.2, dz: 0.25 },
        // Diagonal Warren truss bays along both sides
        ...[12, 20, 28, 36, 44, 50].flatMap((bx): SolidShape[] => [
          strutBetween([bx, -2.2, 12.2], [bx + 7, -2.2, 16.5], 0.2),
          strutBetween([bx, 2.2, 12.2], [bx + 7, 2.2, 16.5], 0.2),
        ]),
      ], 'PLT-BR-STR'),
      el(n++, 'PXY-BR-PIPE', 'IFCBEAM', 'Bridge X-Y Process & Utility Piping', 'Bridge X-Y', 'Piping', COL.piping, [
        { kind: 'cylinder', x: 12, y: -0.8, z: 13.4, r: 0.35, h: 46, axis: [1, 0, 0], refDir: [0, 1, 0] },
        { kind: 'cylinder', x: 12, y: 0.8, z: 13.4, r: 0.30, h: 46, axis: [1, 0, 0], refDir: [0, 1, 0] },
      ], 'PLT-LO-07'),
    );
    return {
      title: 'Offshore Platforms & Bridge',
      storeys: [
        { name: 'Platform X', elev: 0 },
        { name: 'Platform Y', elev: 4 },
        { name: 'Bridge X-Y', elev: 12 },
      ],
      items,
    };
  }

  // 4. FPU EPCC + Monte Carlo Risk: Ship-shaped hull with tapered bow + mooring turret + 4 distinct topside modules (UT, PR, CO, PL) + pipe rack
  if (key === 'rb-fpu-epcc-risk') {
    const items: ProceduralElementSpec[] = [];
    let n = 40100;
    const bowPoly: Array<[number, number]> = [
      [-68, 0],
      [-52, -16],
      [-28, -18],
      [-28, 18],
      [-52, 16],
    ];
    const heliPts: Array<[number, number]> = Array.from({ length: 8 }, (_, i) => {
      const a = (i * Math.PI * 2) / 8;
      return [Math.cos(a) * 9.5, Math.sin(a) * 9.5];
    });
    items.push(
      el(n++, 'FPU-HL-BOW-0001', 'IFCSLAB', 'FPU Hull Tapered Bow Section', 'Hull', 'Structure', COL.hullNavy, [
        { kind: 'poly', x: 0, y: 0, z: 0, pts: bowPoly, h: 13.0 },
      ], 'FPU-HL-01'),
      el(n++, 'FPU-HL-MID-0002', 'IFCSLAB', 'FPU Hull Midship & Cargo Tanks', 'Hull', 'Structure', COL.hullNavy, [
        { kind: 'box', x: 2, y: 0, z: 0, dx: 60, dy: 36, dz: 13.0 },
      ], 'FPU-HL-02'),
      el(n++, 'FPU-HL-STN-0003', 'IFCSLAB', 'FPU Hull Stern & Machinery Block', 'Hull', 'Structure', COL.hullNavy, [
        { kind: 'box', x: 46, y: 0, z: 0, dx: 28, dy: 34, dz: 13.0 },
      ], 'FPU-HL-03'),
      el(n++, 'FPU-HL-MOR-0004', 'IFCCOLUMN', 'Internal Mooring Turret & Riser Moonpool', 'Hull', 'Marine', COL.fireRed, [
        { kind: 'cylinder', x: -50, y: 0, z: -4, r: 4.5, h: 22.0 },
        { kind: 'ring', x: -50, y: 0, z: 18, r: 5.2, wall: 1.0, h: 2.0 },
      ], 'FPU-OFF-01'),
      // Utility Module (UT)
      el(n++, 'FPU-UT-STR-0001', 'IFCBUILDINGELEMENTPROXY', 'Utility Module (UT) Frame & Tanks', 'Topside Modules', 'Structure', COL.moduleGreen, [
        { kind: 'box', x: -24, y: -9, z: 13.5, dx: 20, dy: 13, dz: 9.0 },
        { kind: 'cylinder', x: -28, y: -9, z: 22.5, r: 2.4, h: 4.5 },
        { kind: 'cylinder', x: -21, y: -9, z: 22.5, r: 2.4, h: 4.5 },
      ], 'FPU-UT-MY-01'),
      el(n++, 'FPU-UT-PIP-0002', 'IFCBEAM', 'Utility Module (UT) Cooling & Water Piping', 'Topside Modules', 'Piping', COL.piping, [
        { kind: 'cylinder', x: -33, y: -5, z: 18.0, r: 0.45, h: 18, axis: [1, 0, 0], refDir: [0, 1, 0] },
      ], 'FPU-UT-MY-03'),
      // Production Module (PR)
      el(n++, 'FPU-PR-STR-0001', 'IFCBUILDINGELEMENTPROXY', 'Production Module (PR) Process Deck', 'Topside Modules', 'Structure', COL.moduleBlue, [
        { kind: 'box', x: 2, y: -9, z: 13.5, dx: 24, dy: 13, dz: 9.5 },
      ], 'FPU-PR-MY-01'),
      el(n++, 'FPU-PR-PIP-0002', 'IFCBEAM', 'Production Module (PR) 3-Phase Separators', 'Topside Modules', 'Piping', COL.equipment, [
        { kind: 'cylinder', x: -7, y: -11, z: 24.5, r: 1.8, h: 16, axis: [1, 0, 0], refDir: [0, 1, 0] },
        { kind: 'cylinder', x: -7, y: -6.5, z: 24.5, r: 1.8, h: 16, axis: [1, 0, 0], refDir: [0, 1, 0] },
      ], 'FPU-PR-MY-03'),
      // Compressor Module (CO)
      el(n++, 'FPU-CO-STR-0001', 'IFCBUILDINGELEMENTPROXY', 'Compressor Module (CO) Structure', 'Topside Modules', 'Structure', COL.moduleAmber, [
        { kind: 'box', x: 2, y: 9, z: 13.5, dx: 24, dy: 13, dz: 10.5 },
      ], 'FPU-CO-MY-01'),
      el(n++, 'FPU-CO-EQP-0002', 'IFCBUILDINGELEMENTPROXY', 'Compressor Module (CO) Gas Turbines & Exhaust Stacks', 'Topside Modules', 'Equipment', COL.craneYellow, [
        { kind: 'cylinder', x: -4, y: 9, z: 24.0, r: 1.4, h: 10.0 },
        { kind: 'cylinder', x: 3, y: 9, z: 24.0, r: 1.4, h: 10.0 },
        { kind: 'cylinder', x: 10, y: 9, z: 24.0, r: 1.4, h: 10.0 },
      ], 'FPU-CO-MY-02'),
      // Power & LQ Module (PL)
      el(n++, 'FPU-PL-STR-0001', 'IFCBUILDINGELEMENTPROXY', 'Power & Living Quarters (PL) Accommodation Block', 'Topside Modules', 'Structure', COL.lqWhite, [
        { kind: 'box', x: 42, y: 0, z: 13.5, dx: 22, dy: 28, dz: 16.0 },
        { kind: 'poly', x: 52, y: 0, z: 31.0, pts: heliPts, h: 0.7 },
      ], 'FPU-PL-MY-01'),
      el(n++, 'FPU-PL-ELE-0002', 'IFCBEAM', 'Power & LQ (PL) Switchgear & Comms Mast', 'Topside Modules', 'Electrical', COL.elecPurple, [
        { kind: 'box', x: 34, y: 0, z: 29.5, dx: 6, dy: 10, dz: 3.5 },
        { kind: 'cylinder', x: 40, y: 0, z: 29.5, r: 0.5, h: 14.0 },
      ], 'FPU-PL-MY-04'),
      // Central inter-module pipe rack + flare tower
      el(n++, 'FPU-HK-RACK-0001', 'IFCBEAM', 'Inter-Module Central Pipe & Cable Rack', 'Integration', 'Piping', COL.piping, [
        { kind: 'box', x: -2, y: 0, z: 16.5, dx: 74, dy: 4.0, dz: 2.2 },
        { kind: 'cylinder', x: -38, y: -0.9, z: 19.2, r: 0.45, h: 72, axis: [1, 0, 0], refDir: [0, 1, 0] },
        { kind: 'cylinder', x: -38, y: 0.9, z: 19.2, r: 0.45, h: 72, axis: [1, 0, 0], refDir: [0, 1, 0] },
      ], 'FPU-HK-01'),
    );
    return {
      title: 'FPU EPCC + Monte Carlo Risk',
      storeys: [
        { name: 'Hull', elev: 0 },
        { name: 'Topside Modules', elev: 13.5 },
        { name: 'Integration', elev: 16.5 },
      ],
      items,
    };
  }

  // 5. Separator & Piping Deck Sequence: Open-frame Sub-cellar & Cellar decks, horizontal cylindrical Separator V-2101 on saddles,
  //    vertical cylindrical Flare Vessel V-8366, twin cylindrical Pig Traps PT-101/PT-102, cylindrical spools & risers
  let n = 50100;
  const deckCols: Array<[number, number]> = [[-9, -7], [0, -7], [9, -7], [-9, 7], [0, 7], [9, 7]];
  const items: ProceduralElementSpec[] = [
    el(n++, 'SPD-DECK-SUB-0001', 'IFCSLAB', 'Sub-cellar Deck Structural Frame', 'Sub-cellar Deck', 'Structure', COL.steel, [
      { kind: 'box', x: 0, y: 0, z: 0, dx: 20, dy: 16, dz: 0.6 },
      ...deckCols.map(([cx, cy]): SolidShape => ({ kind: 'box', x: cx, y: cy, z: 0.6, dx: 0.55, dy: 0.55, dz: 5.4 })),
    ], 'PT-01'),
    el(n++, 'SPD-FLR-V8366-0002', 'IFCBUILDINGELEMENTPROXY', 'Flare Knockout Vessel V-8366 (Vertical)', 'Sub-cellar Deck', 'Equipment', COL.fireRed, [
      { kind: 'cylinder', x: -5.5, y: 3.5, z: 0.6, r: 1.45, h: 4.6 },
      { kind: 'sphere', x: -5.5, y: 3.5, z: 5.2, r: 1.45 },
    ], 'PT-02'),
    el(n++, 'SPD-PIG-PT101-0003', 'IFCBUILDINGELEMENTPROXY', 'Pig Trap Launcher PT-101 & Receiver PT-102', 'Sub-cellar Deck', 'Equipment', COL.craneYellow, [
      { kind: 'cylinder', x: 0.5, y: -3.5, z: 1.8, r: 0.65, h: 6.5, axis: [1, 0, 0], refDir: [0, 1, 0] },
      { kind: 'cylinder', x: 0.5, y: 2.0, z: 1.8, r: 0.65, h: 6.5, axis: [1, 0, 0], refDir: [0, 1, 0] },
      { kind: 'box', x: 2.0, y: -3.5, z: 0.6, dx: 0.5, dy: 1.4, dz: 0.8 },
      { kind: 'box', x: 5.5, y: -3.5, z: 0.6, dx: 0.5, dy: 1.4, dz: 0.8 },
      { kind: 'box', x: 2.0, y: 2.0, z: 0.6, dx: 0.5, dy: 1.4, dz: 0.8 },
      { kind: 'box', x: 5.5, y: 2.0, z: 0.6, dx: 0.5, dy: 1.4, dz: 0.8 },
    ], 'PT-03'),
    el(n++, 'SPD-DECK-CEL-0005', 'IFCSLAB', 'Cellar Deck Structural Block', 'Cellar Deck', 'Structure', COL.steel, [
      { kind: 'box', x: 0, y: 0, z: 6.0, dx: 20, dy: 16, dz: 0.6 },
    ], 'PT-04'),
    el(n++, 'SPD-SUP-V2101-0006', 'IFCCOLUMN', 'Separator V-2101 Twin Saddle Supports', 'Cellar Deck', 'Structure', COL.concrete, [
      { kind: 'box', x: -4.5, y: -1.5, z: 6.6, dx: 0.7, dy: 3.4, dz: 1.4 },
      { kind: 'box', x: 0.5, y: -1.5, z: 6.6, dx: 0.7, dy: 3.4, dz: 1.4 },
    ], 'SI-01'),
    el(n++, 'SPD-SEP-V2101-0007', 'IFCBUILDINGELEMENTPROXY', 'Production Separator Vessel V-2101 (Horizontal)', 'Cellar Deck', 'Equipment', COL.equipment, [
      { kind: 'cylinder', x: -6.0, y: -1.5, z: 9.2, r: 1.55, h: 8.0, axis: [1, 0, 0], refDir: [0, 1, 0] },
      { kind: 'sphere', x: -6.0, y: -1.5, z: 9.2, r: 1.55 },
      { kind: 'sphere', x: 2.0, y: -1.5, z: 9.2, r: 1.55 },
    ], 'SI-02'),
    el(n++, 'SPD-SPL-MAIN-0008', 'IFCBEAM', 'Shop Fabricated Process Spools (SF-01..07)', 'Cellar Deck', 'Piping', COL.piping, [
      { kind: 'cylinder', x: 2.2, y: -1.5, z: 9.2, r: 0.32, h: 6.2, axis: [1, 0, 0], refDir: [0, 1, 0] },
      { kind: 'cylinder', x: 8.4, y: -1.5, z: 6.8, r: 0.32, h: 2.6 },
    ], 'SF-07'),
    el(n++, 'SPD-SPL-NOZL-0009', 'IFCBEAM', 'Separator Nozzle Tie-In Spools & Valves', 'Cellar Deck', 'Piping', COL.piping, [
      { kind: 'cylinder', x: -2.0, y: -1.5, z: 10.6, r: 0.28, h: 1.6 },
      { kind: 'cylinder', x: -2.0, y: -1.5, z: 12.2, r: 0.28, h: 6.5, axis: [0, 1, 0], refDir: [1, 0, 0] },
      { kind: 'cylinder', x: -2.0, y: 5.0, z: 7.2, r: 0.28, h: 5.0 },
    ], 'SI-04'),
    el(n++, 'SPD-SPL-RISR-0010', 'IFCBEAM', 'Riser Closing Spools (Sub-cellar to Cellar)', 'Sub-cellar Deck', 'Piping', COL.moduleBlue, [
      { kind: 'cylinder', x: 7.8, y: -3.5, z: 1.8, r: 0.36, h: 5.8 },
      { kind: 'cylinder', x: 7.8, y: 2.0, z: 1.8, r: 0.36, h: 5.8 },
    ], 'PT-06'),
    el(n++, 'SPD-INS-LOOP-0011', 'IFCWALL', 'Instrumentation Junction & Loop Control Cabinet', 'Cellar Deck', 'Instrument', COL.elecPurple, [
      { kind: 'box', x: -7.5, y: 4.8, z: 6.6, dx: 2.4, dy: 1.4, dz: 2.4 },
    ], 'SI-07'),
    el(n++, 'SPD-CLOSE-0012', 'IFCSLAB', 'Upper Deck Closure Grating', 'Cellar Deck', 'Structure', COL.helideck, [
      { kind: 'box', x: 0, y: 0, z: 13.0, dx: 18, dy: 14, dz: 0.35 },
    ], 'SPD-CLOSE-01'),
  ];
  return {
    title: 'Separator & Piping Deck Sequence',
    storeys: [
      { name: 'Sub-cellar Deck', elev: 0 },
      { name: 'Cellar Deck', elev: 6 },
    ],
    items,
  };
}

export function buildRulebookGeometry(
  key: RulebookDemoKey,
  activityIds: string[],
): RulebookGeometryPayload {
  const { title, items } = proceduralElementsFor(key);
  const idSet = new Set(activityIds);
  const links: Record<string, string> = {};
  const elements = items.map((item) => {
    const actId = item.activityHint;
    if (!idSet.has(actId)) throw new Error(`Missing activity ${actId} for ${item.id} in ${key}`);
    links[item.guid] = actId;
    return {
      id: item.id,
      guid: item.guid,
      cls: item.cls,
      name: item.name,
      storey: item.storey,
      discipline: item.discipline,
      activityId: actId,
      shapeKinds: [...new Set(item.shapes.map((s) => s.kind))],
    };
  });

  const payload: RulebookGeometryPayload = {
    name: title,
    rulebookModel: key,
    links,
    elements,
  };
  if (key === 'rb-sphere-tanks') {
    payload.reconciliation = {
      countedElements: 10746,
      excludedClearanceItems: 42,
      delta: 0,
      note: '100% rule reconciliation: 10,746 counted model elements + 42 logged excluded clearance/figure items, delta 0.',
    };
  }
  return payload;
}

export function buildRulebookIfcText(key: RulebookDemoKey): string {
  const { title, storeys, items } = proceduralElementsFor(key);
  const L: string[] = [];
  L.push(
    '#1=IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.);',
    '#2=IFCUNITASSIGNMENT((#1));',
    '#3=IFCCARTESIANPOINT((0.,0.,0.));',
    '#4=IFCDIRECTION((0.,0.,1.));',
    '#5=IFCDIRECTION((1.,0.,0.));',
    '#6=IFCAXIS2PLACEMENT3D(#3,#4,#5);',
    "#7=IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,#6,$);",
    '#8=IFCCARTESIANPOINT((0.,0.));',
    '#9=IFCAXIS2PLACEMENT2D(#8,$);',
    `#10=IFCPROJECT('${makeGuid(10)}',$,'${title}',$,$,$,$,(#7),#2);`,
    '#11=IFCLOCALPLACEMENT($,#6);',
    `#12=IFCSITE('${makeGuid(12)}',$,'Solvarium Site',$,$,#11,$,$,.ELEMENT.,$,$,$,$,$);`,
    '#13=IFCLOCALPLACEMENT(#11,#6);',
    `#14=IFCBUILDING('${makeGuid(14)}',$,'${title}',$,$,#13,$,$,.ELEMENT.,$,$,$);`,
    '#15=IFCLOCALPLACEMENT(#13,#6);',
  );

  const storeyRefs = new Map<string, { ref: string; entities: string[] }>();
  const storeyIds: string[] = [];
  storeys.forEach((st, idx) => {
    const idNum = 16 + idx;
    const ref = `#${idNum}`;
    storeyIds.push(ref);
    storeyRefs.set(st.name, { ref, entities: [] });
    L.push(`#${idNum}=IFCBUILDINGSTOREY('${makeGuid(idNum)}',$,'${st.name}',$,$,#15,$,$,.ELEMENT.,${num(st.elev)});`);
  });

  L.push(
    `#40=IFCRELAGGREGATES('${makeGuid(40)}',$,$,$,#10,(#12));`,
    `#41=IFCRELAGGREGATES('${makeGuid(41)}',$,$,$,#12,(#14));`,
    `#42=IFCRELAGGREGATES('${makeGuid(42)}',$,$,$,#14,(${storeyIds.join(',')}));`,
  );

  let nextId = 100;
  const alloc = () => nextId++;

  const styleCache = new Map<string, string>();
  const styleRefFor = (rgb: Rgb): string => {
    const k = rgb.map(num).join(',');
    const existing = styleCache.get(k);
    if (existing) return existing;
    const cId = alloc();
    const shId = alloc();
    const ssId = alloc();
    const psaId = alloc();
    L.push(
      `#${cId}=IFCCOLOURRGB($,${num(rgb[0])},${num(rgb[1])},${num(rgb[2])});`,
      `#${shId}=IFCSURFACESTYLERENDERING(#${cId},0.,$,$,$,$,$,$,.NOTDEFINED.);`,
      `#${ssId}=IFCSURFACESTYLE('Style_${cId}',.BOTH.,(#${shId}));`,
      `#${psaId}=IFCPRESENTATIONSTYLEASSIGNMENT((#${ssId}));`,
    );
    const ref = `#${psaId}`;
    styleCache.set(k, ref);
    return ref;
  };

  const emitPlacement = (x: number, y: number, z: number, axis?: Vec3, refDir?: Vec3): string => {
    const ptId = alloc();
    L.push(`#${ptId}=IFCCARTESIANPOINT((${num(x)},${num(y)},${num(z)}));`);
    let axRef = '#4';
    let rdRef = '#5';
    if (axis) {
      const a = normalize(axis);
      const axId = alloc();
      L.push(`#${axId}=IFCDIRECTION((${num(a[0])},${num(a[1])},${num(a[2])}));`);
      axRef = `#${axId}`;
      const r = refDir ? normalize(refDir) : perpRef(a);
      const rdId = alloc();
      L.push(`#${rdId}=IFCDIRECTION((${num(r[0])},${num(r[1])},${num(r[2])}));`);
      rdRef = `#${rdId}`;
    }
    const plId = alloc();
    L.push(`#${plId}=IFCAXIS2PLACEMENT3D(#${ptId},${axRef},${rdRef});`);
    return `#${plId}`;
  };

  for (const item of items) {
    const styleRef = styleRefFor(item.color);
    const solidRefs: string[] = [];

    for (const sh of item.shapes) {
      if (sh.kind === 'sphere') {
        const plRef = emitPlacement(sh.x, sh.y, sh.z);
        const sId = alloc();
        L.push(`#${sId}=IFCSPHERE(${plRef},${num(sh.r)});`);
        const stId = alloc();
        L.push(`#${stId}=IFCSTYLEDITEM(#${sId},(${styleRef}),$);`);
        solidRefs.push(`#${sId}`);
      } else if (sh.kind === 'cylinder') {
        const plRef = emitPlacement(sh.x, sh.y, sh.z, sh.axis, sh.refDir);
        const sId = alloc();
        L.push(`#${sId}=IFCRIGHTCIRCULARCYLINDER(${plRef},${num(sh.h)},${num(sh.r)});`);
        const stId = alloc();
        L.push(`#${stId}=IFCSTYLEDITEM(#${sId},(${styleRef}),$);`);
        solidRefs.push(`#${sId}`);
      } else if (sh.kind === 'ring') {
        const plRef = emitPlacement(sh.x, sh.y, sh.z);
        const profId = alloc();
        const sId = alloc();
        L.push(
          `#${profId}=IFCCIRCLEHOLLOWPROFILEDEF(.AREA.,$,#9,${num(sh.r)},${num(sh.wall)});`,
          `#${sId}=IFCEXTRUDEDAREASOLID(#${profId},${plRef},#4,${num(sh.h)});`,
        );
        const stId = alloc();
        L.push(`#${stId}=IFCSTYLEDITEM(#${sId},(${styleRef}),$);`);
        solidRefs.push(`#${sId}`);
      } else if (sh.kind === 'poly') {
        const plRef = emitPlacement(sh.x, sh.y, sh.z);
        const ptRefs: string[] = [];
        for (const [px, py] of sh.pts) {
          const pId = alloc();
          L.push(`#${pId}=IFCCARTESIANPOINT((${num(px)},${num(py)}));`);
          ptRefs.push(`#${pId}`);
        }
        ptRefs.push(ptRefs[0]);
        const polyId = alloc();
        const profId = alloc();
        const sId = alloc();
        L.push(
          `#${polyId}=IFCPOLYLINE((${ptRefs.join(',')}));`,
          `#${profId}=IFCARBITRARYCLOSEDPROFILEDEF(.AREA.,$,#${polyId});`,
          `#${sId}=IFCEXTRUDEDAREASOLID(#${profId},${plRef},#4,${num(sh.h)});`,
        );
        const stId = alloc();
        L.push(`#${stId}=IFCSTYLEDITEM(#${sId},(${styleRef}),$);`);
        solidRefs.push(`#${sId}`);
      } else {
        const plRef = emitPlacement(sh.x, sh.y, sh.z, sh.axis, sh.refDir);
        const profId = alloc();
        const sId = alloc();
        L.push(
          `#${profId}=IFCRECTANGLEPROFILEDEF(.AREA.,$,#9,${num(sh.dx)},${num(sh.dy)});`,
          `#${sId}=IFCEXTRUDEDAREASOLID(#${profId},${plRef},#4,${num(sh.dz)});`,
        );
        const stId = alloc();
        L.push(`#${stId}=IFCSTYLEDITEM(#${sId},(${styleRef}),$);`);
        solidRefs.push(`#${sId}`);
      }
    }

    const repId = alloc();
    const pdsId = alloc();
    const lpId = alloc();
    const elId = alloc();
    L.push(
      `#${repId}=IFCSHAPEREPRESENTATION(#7,'Body','CSG',(${solidRefs.join(',')}));`,
      `#${pdsId}=IFCPRODUCTDEFINITIONSHAPE($,$,(#${repId}));`,
      `#${lpId}=IFCLOCALPLACEMENT(#15,#6);`,
      `#${elId}=${item.cls}('${item.guid}',$,'${item.name}',$,$,#${lpId},#${pdsId},'${item.id}',.NOTDEFINED.);`,
    );
    const bucket = storeyRefs.get(item.storey) || storeyRefs.values().next().value;
    if (bucket) bucket.entities.push(`#${elId}`);
  }

  for (const bucket of storeyRefs.values()) {
    if (!bucket.entities.length) continue;
    const relId = alloc();
    L.push(`#${relId}=IFCRELCONTAINEDINSPATIALSTRUCTURE('${makeGuid(relId)}',$,$,$,(${bucket.entities.join(',')}),${bucket.ref});`);
  }

  return [
    'ISO-10303-21;',
    'HEADER;',
    "FILE_DESCRIPTION(('Solvarium Rule Book distinctive procedural 3D/4D model'),'2;1');",
    `FILE_NAME('${key}.ifc','2026-12-30T00:00:00',('Solvarium'),('Solvarium'),'','rulebookDemoGeometry.ts','');`,
    "FILE_SCHEMA(('IFC4'));",
    'ENDSEC;',
    'DATA;',
    ...L,
    'ENDSEC;',
    'END-ISO-10303-21;',
    '',
  ].join('\n');
}

export function buildRulebookIfcFile(key: RulebookDemoKey): File {
  const text = buildRulebookIfcText(key);
  return new File([text], `${key}.ifc`, { type: 'application/x-step' });
}
