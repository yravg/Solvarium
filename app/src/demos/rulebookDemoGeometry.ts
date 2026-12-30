// Lightweight synthetic procedural 3D/4D IFC4 geometry and element bindings for the 5 Rule-Book demos.
// Zero binary assets: generates deterministic IFC4 STEP text on demand (< 5 ms) compatible with F187 web-ifc.

export type RulebookDemoKey =
  | 'rb-sphere-tanks'
  | 'rb-epcc-jetty'
  | 'rb-offshore-platforms'
  | 'rb-fpu-epcc-risk'
  | 'rb-separator-piping-deck';

export interface ProceduralElementSpec {
  id: string;
  guid: string;
  cls: string;
  name: string;
  storey: string;
  discipline: string;
  x: number;
  y: number;
  z: number;
  dx: number;
  dy: number;
  dz: number;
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
  }>;
  reconciliation?: {
    countedElements: number;
    excludedClearanceItems: number;
    delta: number;
    note: string;
  };
}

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

const num = (v: number): string => (Number.isInteger(v) ? `${v}.` : String(v));

function spec(
  seed: number,
  id: string,
  cls: string,
  name: string,
  storey: string,
  discipline: string,
  x: number,
  y: number,
  z: number,
  dx: number,
  dy: number,
  dz: number,
  activityHint: string,
): ProceduralElementSpec {
  return { id, guid: makeGuid(seed), cls, name, storey, discipline, x, y, z, dx, dy, dz, activityHint };
}

export function proceduralElementsFor(key: RulebookDemoKey): { title: string; storeys: Array<{ name: string; elev: number }>; items: ProceduralElementSpec[] } {
  if (key === 'rb-sphere-tanks') {
    const items: ProceduralElementSpec[] = [];
    const tanks: Array<{ tag: string; code: string; cx: number }> = [
      { tag: 'SP-101A', code: 'A', cx: 0 },
      { tag: 'SP-101B', code: 'B', cx: 22 },
      { tag: 'SP-101C', code: 'C', cx: 44 },
    ];
    let n = 10100;
    for (const t of tanks) {
      items.push(
        spec(n++, `${t.tag}-CIV-PIL-0001`, 'IFCFOOTING', `${t.tag} Pile Group`, 'Foundation', 'Civil', t.cx, 0, -4, 14, 14, 4, `SPH-${t.code}-FD-01`),
        spec(n++, `${t.tag}-CIV-RNG-0002`, 'IFCFOOTING', `${t.tag} Ring Foundation`, 'Foundation', 'Civil', t.cx, 0, 0, 14, 14, 1.5, `SPH-${t.code}-FD-02`),
        spec(n++, `${t.tag}-STR-COL-0003`, 'IFCCOLUMN', `${t.tag} Support Columns & Bracing`, 'Support Frame', 'Structure', t.cx - 5, -5, 1.5, 1.2, 1.2, 8, `SPH-${t.code}-FD-03`),
        spec(n++, `${t.tag}-STR-COL-0004`, 'IFCCOLUMN', `${t.tag} Support Columns East`, 'Support Frame', 'Structure', t.cx + 5, 5, 1.5, 1.2, 1.2, 8, `SPH-${t.code}-FD-03`),
        spec(n++, `${t.tag}-EQUIP-SHELL-0001`, 'IFCBUILDINGELEMENTPROXY', `${t.tag} Equator Shell Course`, 'Sphere Elevation', 'Equipment', t.cx, 0, 9.5, 13, 13, 6, `SPH-${t.code}-SH-01`),
        spec(n++, `${t.tag}-EQUIP-SHELL-0002`, 'IFCBUILDINGELEMENTPROXY', `${t.tag} Bottom & Top Pole Courses`, 'Sphere Elevation', 'Equipment', t.cx, 0, 15.5, 10, 10, 4, `SPH-${t.code}-SH-05`),
        spec(n++, `${t.tag}-PIP-SPRY-0001`, 'IFCBEAM', `${t.tag} Deluge Water Spray Ring`, 'Sphere Elevation', 'Piping', t.cx, 0, 19.8, 11, 1.2, 0.8, `SPH-${t.code}-SH-17`),
      );
    }
    items.push(
      spec(n++, 'COM-CIV-PIL-0001', 'IFCFOOTING', 'Common Area Pipe Rack Piles', 'Foundation', 'Civil', 22, 14, -4, 48, 4, 4, 'SPH-COM-FD-01'),
      spec(n++, 'COM-PIP-RACK-0002', 'IFCBEAM', 'Common Area Manifold & Valve Rack', 'Support Frame', 'Piping', 22, 14, 4, 48, 3, 1.5, 'SPH-COM-PIP-01'),
      spec(n++, 'COM-ELE-SUB-0003', 'IFCWALL', 'Common Area Control & Substation', 'Support Frame', 'Electrical', 22, 20, 0, 10, 6, 4, 'SPH-COM-EL-01'),
    );
    return {
      title: 'Sphere Storage Tanks EPCC',
      storeys: [
        { name: 'Foundation', elev: -4 },
        { name: 'Support Frame', elev: 0 },
        { name: 'Sphere Elevation', elev: 9.5 },
      ],
      items,
    };
  }

  if (key === 'rb-epcc-jetty') {
    const items: ProceduralElementSpec[] = [];
    let n = 20100;
    for (let ax = 19; ax <= 24; ax++) {
      const x = (ax - 19) * 12;
      items.push(
        spec(n++, `CTJ-AX${ax}-PIL-0001`, 'IFCCOLUMN', `Axis ${ax} Pipe Piles (5x)`, 'Marine Piling', 'Civil', x, 0, -10, 1.2, 12, 10, `C-MJ-${ax}-PIL`),
        spec(n++, `CTJ-AX${ax}-CAP-0002`, 'IFCBEAM', `Axis ${ax} Concrete Pile Cap`, 'Pile Caps & Deck', 'Civil', x, 0, 0, 2.4, 14, 1.8, `C-MJ-${ax}-CAP`),
        spec(n++, `CTJ-AX${ax}-DEC-0003`, 'IFCSLAB', `Axis ${ax} Jetty Deck Bay`, 'Pile Caps & Deck', 'Structure', x + 6, 0, 1.8, 12, 14, 0.8, `C-MJ-DECK`),
      );
    }
    items.push(
      spec(n++, 'CTJ-LCT-BERTH-0001', 'IFCSLAB', 'LCT Jetty & Branch Platform', 'Pile Caps & Deck', 'Civil', 24, 18, 0.5, 22, 10, 1.2, 'C-LCT-01'),
      spec(n++, 'CTJ-MEC-CRN-0001', 'IFCBUILDINGELEMENTPROXY', 'Portal Crane / Grab Ship Unloader', 'Topside Equipment', 'Mechanical', 36, 0, 2.6, 10, 12, 16, 'C-MJ-CRANE'),
      spec(n++, 'CTJ-ELE-SWG-0001', 'IFCWALL', 'Jetty Electrical & Conveyor Control', 'Topside Equipment', 'Electrical', 12, 0, 2.6, 8, 6, 4, 'C-MJ-ELE'),
    );
    return {
      title: 'EPCC Marine Jetty',
      storeys: [
        { name: 'Marine Piling', elev: -10 },
        { name: 'Pile Caps & Deck', elev: 0 },
        { name: 'Topside Equipment', elev: 2.6 },
      ],
      items,
    };
  }

  if (key === 'rb-offshore-platforms') {
    const items: ProceduralElementSpec[] = [];
    let n = 30100;
    const xDecks: Array<[string, number, string]> = [
      ['Sub-cellar Deck', 0, 'PLT-X-SC'],
      ['Cellar Deck', 5, 'PLT-X-CL'],
      ['Mezzanine Deck', 10, 'PLT-X-MZ'],
      ['Main Deck', 15, 'PLT-X-MN'],
      ['Roof Deck', 20, 'PLT-X-RF'],
    ];
    for (const [label, z, hint] of xDecks) {
      items.push(
        spec(n++, `PXY-X-${z}-SLAB`, 'IFCSLAB', `Platform X ${label}`, 'Platform X', 'Structure', 0, 0, z, 24, 20, 0.9, hint),
        spec(n++, `PXY-X-${z}-COL`, 'IFCCOLUMN', `Platform X ${label} Framing`, 'Platform X', 'Structure', -10, -8, z, 1.4, 1.4, 5, hint),
      );
    }
    items.push(
      spec(n++, 'PXY-Y-CELLAR', 'IFCSLAB', 'Platform Y Cellar Deck', 'Platform Y', 'Structure', 68, 0, 4, 20, 18, 0.9, 'PLT-Y-STR'),
      spec(n++, 'PXY-Y-MAIN', 'IFCSLAB', 'Platform Y Main Deck', 'Platform Y', 'Structure', 68, 0, 12, 20, 18, 0.9, 'PLT-Y-PIP'),
      spec(n++, 'PXY-Y-EQP', 'IFCBUILDINGELEMENTPROXY', 'Platform Y Process Package', 'Platform Y', 'Equipment', 68, 0, 13, 12, 10, 5, 'PLT-Y-EI'),
      spec(n++, 'PXY-BR-TRUSS', 'IFCBEAM', '45 m Inter-Platform Bridge X-Y', 'Bridge X-Y', 'Structure', 35, 0, 13, 45, 4.5, 4.5, 'PLT-BR-STR'),
      spec(n++, 'PXY-BR-PIPE', 'IFCBEAM', 'Bridge X-Y Process & Utility Lines', 'Bridge X-Y', 'Piping', 35, 0, 14.2, 45, 2.2, 1.2, 'PLT-LO-07'),
    );
    return {
      title: 'Offshore Platforms & Bridge',
      storeys: [
        { name: 'Platform X', elev: 0 },
        { name: 'Platform Y', elev: 4 },
        { name: 'Bridge X-Y', elev: 13 },
      ],
      items,
    };
  }

  if (key === 'rb-fpu-epcc-risk') {
    const items: ProceduralElementSpec[] = [];
    let n = 40100;
    items.push(
      spec(n++, 'FPU-HL-BOW-0001', 'IFCSLAB', 'FPU Hull Bow Section', 'Hull', 'Structure', -42, 0, 0, 28, 36, 12, 'FPU-HL-01'),
      spec(n++, 'FPU-HL-MID-0002', 'IFCSLAB', 'FPU Hull Midship & Cargo Tanks', 'Hull', 'Structure', 0, 0, 0, 56, 36, 12, 'FPU-HL-02'),
      spec(n++, 'FPU-HL-STN-0003', 'IFCSLAB', 'FPU Hull Stern & Machinery', 'Hull', 'Structure', 42, 0, 0, 28, 36, 12, 'FPU-HL-03'),
      spec(n++, 'FPU-HL-MOR-0004', 'IFCCOLUMN', 'Spread Mooring Turret & Fairleads', 'Hull', 'Marine', -56, 0, 2, 8, 8, 12, 'FPU-OFF-01'),
      spec(n++, 'FPU-UT-D1-STR-0001', 'IFCBUILDINGELEMENTPROXY', 'Utility Module (UT) Structure', 'Topside Modules', 'Structure', -28, -8, 13, 22, 14, 10, 'FPU-UT-MY-01'),
      spec(n++, 'FPU-UT-D2-PIP-0002', 'IFCBEAM', 'Utility Module (UT) Piping & Systems', 'Topside Modules', 'Piping', -28, -8, 23, 20, 12, 2, 'FPU-UT-MY-03'),
      spec(n++, 'FPU-PR-D1-STR-0001', 'IFCBUILDINGELEMENTPROXY', 'Production Module (PR) Structure', 'Topside Modules', 'Structure', -2, -8, 13, 24, 14, 11, 'FPU-PR-MY-01'),
      spec(n++, 'FPU-PR-D2-PIP-0002', 'IFCBEAM', 'Production Module (PR) Separators & Piping', 'Topside Modules', 'Piping', -2, -8, 24, 22, 12, 2, 'FPU-PR-MY-03'),
      spec(n++, 'FPU-CO-D1-STR-0001', 'IFCBUILDINGELEMENTPROXY', 'Compressor Module (CO) Structure', 'Topside Modules', 'Structure', -2, 10, 13, 24, 14, 12, 'FPU-CO-MY-01'),
      spec(n++, 'FPU-CO-D2-EQP-0002', 'IFCBEAM', 'Compressor Module (CO) Gas Compression', 'Topside Modules', 'Equipment', -2, 10, 25, 22, 12, 2.5, 'FPU-CO-MY-02'),
      spec(n++, 'FPU-PL-D1-STR-0001', 'IFCBUILDINGELEMENTPROXY', 'Power & LQ Module (PL) Structure', 'Topside Modules', 'Structure', 32, 0, 13, 22, 28, 14, 'FPU-PL-MY-01'),
      spec(n++, 'FPU-PL-D2-ELE-0002', 'IFCBEAM', 'Power & LQ Module (PL) Switchgear & E&I', 'Topside Modules', 'Electrical', 32, 0, 27, 20, 24, 2, 'FPU-PL-MY-04'),
      spec(n++, 'FPU-HK-RACK-0001', 'IFCBEAM', 'Inter-Module Pipe & Cable Rack', 'Integration', 'Piping', 0, 1, 16, 76, 4, 3, 'FPU-HK-01'),
    );
    return {
      title: 'FPU EPCC + Monte Carlo Risk',
      storeys: [
        { name: 'Hull', elev: 0 },
        { name: 'Topside Modules', elev: 13 },
        { name: 'Integration', elev: 16 },
      ],
      items,
    };
  }

  // rb-separator-piping-deck
  let n = 50100;
  const items: ProceduralElementSpec[] = [
    spec(n++, 'SPD-DECK-SUB-0001', 'IFCSLAB', 'Sub-cellar Deck Framing', 'Sub-cellar Deck', 'Structure', 0, 0, 0, 20, 16, 0.8, 'PT-01'),
    spec(n++, 'SPD-FLR-V8366-0002', 'IFCBUILDINGELEMENTPROXY', 'Flare Vessel V-8366', 'Sub-cellar Deck', 'Equipment', -5, 4, 0.8, 3.5, 3.5, 4.5, 'PT-02'),
    spec(n++, 'SPD-PIG-PT101-0003', 'IFCBEAM', 'Pig Trap Launcher PT-101', 'Sub-cellar Deck', 'Equipment', 4, -4, 1.2, 6, 1.8, 1.8, 'PT-03'),
    spec(n++, 'SPD-PIG-PT102-0004', 'IFCBEAM', 'Pig Trap Receiver PT-102', 'Sub-cellar Deck', 'Equipment', 4, 2, 1.2, 6, 1.8, 1.8, 'PT-03'),
    spec(n++, 'SPD-DECK-CEL-0005', 'IFCSLAB', 'Cellar Deck Block', 'Cellar Deck', 'Structure', 0, 0, 6, 20, 16, 0.8, 'PT-04'),
    spec(n++, 'SPD-SUP-V2101-0006', 'IFCCOLUMN', 'Separator Saddle Supports', 'Cellar Deck', 'Structure', -2, -2, 6.8, 2, 4, 1.4, 'SI-01'),
    spec(n++, 'SPD-SEP-V2101-0007', 'IFCBUILDINGELEMENTPROXY', 'Production Separator Vessel V-2101', 'Cellar Deck', 'Equipment', -2, -2, 8.2, 8, 3.2, 3.2, 'SI-02'),
    spec(n++, 'SPD-SPL-MAIN-0008', 'IFCBEAM', 'Shop Fabricated Process Spools', 'Cellar Deck', 'Piping', 5, -2, 8.5, 7, 1.4, 1.2, 'SF-07'),
    spec(n++, 'SPD-SPL-NOZL-0009', 'IFCBEAM', 'Separator Nozzle Tie-in Spools', 'Cellar Deck', 'Piping', 2, 2, 8.5, 6, 1.2, 1.2, 'SI-04'),
    spec(n++, 'SPD-SPL-RISR-0010', 'IFCBEAM', 'Riser Closing Spools', 'Sub-cellar Deck', 'Piping', 8, 0, 2.4, 4, 2, 4, 'PT-06'),
    spec(n++, 'SPD-INS-LOOP-0011', 'IFCWALL', 'Instrumentation Junction & Loop Cabinet', 'Cellar Deck', 'Instrument', -7, -5, 6.8, 2, 1.5, 2.2, 'SI-07'),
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
  const fallbackId = activityIds[0] || '';
  const links: Record<string, string> = {};
  const elements = items.map((el) => {
    const actId = idSet.has(el.activityHint)
      ? el.activityHint
      : (activityIds.find((id) => id.includes(el.activityHint)) || fallbackId);
    if (actId) links[el.guid] = actId;
    return {
      id: el.id,
      guid: el.guid,
      cls: el.cls,
      name: el.name,
      storey: el.storey,
      discipline: el.discipline,
      activityId: actId,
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

  let n = 100;
  for (const el of items) {
    const p = n;
    n += 8;
    L.push(
      `#${p}=IFCCARTESIANPOINT((${num(el.x)},${num(el.y)},${num(el.z)}));`,
      `#${p + 1}=IFCAXIS2PLACEMENT3D(#${p},#4,#5);`,
      `#${p + 2}=IFCLOCALPLACEMENT(#15,#${p + 1});`,
      `#${p + 3}=IFCRECTANGLEPROFILEDEF(.AREA.,$,#${p + 7},${num(el.dx)},${num(el.dy)});`,
      `#${p + 4}=IFCEXTRUDEDAREASOLID(#${p + 3},#6,#4,${num(el.dz)});`,
      `#${p + 5}=IFCSHAPEREPRESENTATION(#7,'Body','SweptSolid',(#${p + 4}));`,
      `#${p + 6}=IFCPRODUCTDEFINITIONSHAPE($,$,(#${p + 5}));`,
      `#${p + 7}=IFCAXIS2PLACEMENT2D(#3,$);`,
      `#${n}=${el.cls}('${el.guid}',$,'${el.name}',$,$,#${p + 2},#${p + 6},$,.NOTDEFINED.);`,
    );
    const bucket = storeyRefs.get(el.storey) || storeyRefs.values().next().value;
    if (bucket) bucket.entities.push(`#${n}`);
    n += 1;
  }

  let relId = n + 10;
  for (const bucket of storeyRefs.values()) {
    if (!bucket.entities.length) continue;
    L.push(`#${relId}=IFCRELCONTAINEDINSPATIALSTRUCTURE('${makeGuid(relId)}',$,$,$,(${bucket.entities.join(',')}),${bucket.ref});`);
    relId += 1;
  }

  return [
    'ISO-10303-21;',
    'HEADER;',
    "FILE_DESCRIPTION(('Solvarium Rule Book synthetic procedural 3D/4D model'),'2;1');",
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
