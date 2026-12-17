// I-09 3D IFC viewer: element extents read from the file (ifcBind.js), the supported-schema list and its refusal, the BIM edition lock, the camera / projection maths
// (logic/ifcView.js) and the strings. Pure logic, no DOM. Run from app/: node --no-warnings scripts/test-ifc3d.mjs
import { readIfc, IFC_SCHEMAS, schemaSupported, MAX_BOXES } from '../src/workspace/logic/ifcBind.js';
import * as V from '../src/workspace/logic/ifcView.js';
import { readFileSync } from 'node:fs';

let fails = 0;
const ok = (c, m, got) => { console.log((c ? '  ✓ ' : '  ✗ ') + m + (!c && got !== undefined ? '  → ' + JSON.stringify(got) : '')); if (!c) fails++; };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), m, a);
const near = (a, b, m) => ok(a.length === b.length && a.every((x, i) => Math.abs(x - b[i]) < 1e-3), m, a);
const step = (rows, schema = 'IFC4') => "ISO-10303-21;\nHEADER;\nFILE_SCHEMA(('" + schema + "'));\nENDSEC;\nDATA;\n" + rows.join('\n') + "\nENDSEC;\nEND-ISO-10303-21;";

console.log('I-09 supported schemas');
eq(IFC_SCHEMAS, ['IFC2X3', 'IFC4', 'IFC4X3'], 'the support list is IFC2X3, IFC4, IFC4X3');
for (const s of ['IFC2X3', 'IFC4', 'IFC4X3', 'IFC4_ADD2_TC1', 'IFC4X3_ADD2', 'ifc2x3']) ok(schemaSupported(s), s + ' is supported');
for (const s of ['IFC2X2_FINAL', 'IFC2X_PLATFORM', 'IFC4X1', 'IFC5', '']) ok(!schemaSupported(s), s + ' is refused');
{
  let e; try { readIfc(step(["#1=IFCWALL('g',$,'W',$);"], 'IFC2X2_FINAL')); } catch (x) { e = x; }
  ok(e && e.code === 'schema' && e.schema === 'IFC2X2_FINAL' && /IFC2X3, IFC4, IFC4X3/.test(e.message), 'an unsupported schema is refused with its name and the list', e && e.message);
  ok(readIfc(step(["#1=IFCWALL('g',$,'W',$);"], 'IFC2X3')).total === 1 && readIfc(step(["#1=IFCWALL('g',$,'W',$);"], 'IFC4X3_ADD2')).total === 1, 'IFC2X3 and IFC4X3_ADD2 are read');
}

console.log('I-09 element extents');
const wall = [
  "#10=IFCCARTESIANPOINT((0.,0.,0.));", "#11=IFCAXIS2PLACEMENT3D(#10,$,$);", "#12=IFCLOCALPLACEMENT($,#11);",
  "#13=IFCCARTESIANPOINT((10.,5.,3.));", "#14=IFCDIRECTION((0.,1.,0.));", "#15=IFCAXIS2PLACEMENT3D(#13,$,#14);", "#16=IFCLOCALPLACEMENT(#12,#15);",
  "#17=IFCCARTESIANPOINT((0.,0.));", "#18=IFCAXIS2PLACEMENT2D(#17,$);", "#19=IFCRECTANGLEPROFILEDEF(.AREA.,$,#18,4.,2.);", "#21=IFCDIRECTION((0.,0.,1.));",
  "#20=IFCEXTRUDEDAREASOLID(#19,#11,#21,6.);", "#22=IFCSHAPEREPRESENTATION(#99,'Body','SweptSolid',(#20));", "#23=IFCPRODUCTDEFINITIONSHAPE($,$,(#22));",
  "#30=IFCWALL('g1',$,'Wall 1',$,$,#16,#23,$);",
];
{
  const r = readIfc(step(wall)), b = r.boxes[0];
  ok(r.boxes.length === 1 && b.k === 'IfcWall|Wall', 'one box for the wall, keyed by its group', r.boxes);
  near(b.o, [11, 3, 3], 'origin corner: placement chain + rotated profile offset');
  near(b.u, [0, 4, 0], 'edge u: profile X dimension along the rotated local X');
  near(b.v, [-2, 0, 0], 'edge v: profile Y dimension');
  near(b.w, [0, 0, 6], 'edge w: extrusion depth along local Z');
  eq([r.truncated, r.noGeometry], [false, 0], 'nothing truncated, no element without geometry');
}
{
  const r = readIfc(step([...wall, "#31=IFCWALL('g2',$,'Wall 2',$);", "#40=IFCBOUNDINGBOX(#10,2.,3.,4.);", "#41=IFCSHAPEREPRESENTATION(#99,'Box','BoundingBox',(#40));", "#42=IFCPRODUCTDEFINITIONSHAPE($,$,(#41));", "#43=IFCSLAB('g3',$,'Slab',$,$,#12,#42,$);"]));
  eq([r.boxes.length, r.noGeometry, r.total], [2, 1, 3], 'a wall without placement has no box (counted), a bounding box element gets one');
  const s = r.boxes.find(x => x.k === 'IfcSlab|Slab');
  near([...s.o, ...s.u, ...s.v, ...s.w], [0, 0, 0, 2, 0, 0, 0, 3, 0, 0, 0, 4], 'IfcBoundingBox: corner + dimensions');
}
{
  const circ = [...wall.slice(0, 3), "#50=IFCCIRCLEPROFILEDEF(.AREA.,$,$,1.5);", "#51=IFCEXTRUDEDAREASOLID(#50,$,$,6.);", "#52=IFCSHAPEREPRESENTATION(#99,'Body','SweptSolid',(#51));", "#53=IFCPRODUCTDEFINITIONSHAPE($,$,(#52));", "#54=IFCCOLUMN('g4',$,'Round column',$,$,#12,#53,$);"];
  const r = readIfc(step(circ)), b = r.boxes[0];
  ok(r.boxes.length === 1 && r.noGeometry === 0, 'a circle profile extrusion (round column) gets a box', r);
  near([...b.o, ...b.u, ...b.v, ...b.w], [-1.5, -1.5, 0, 3, 0, 0, 0, 3, 0, 0, 0, 6], 'circle: the square box around the radius, extruded along Z');
}
{
  const many = []; for (let i = 0; i < MAX_BOXES + 5; i++) many.push('#' + (100 + i) + "=IFCWALL('g',$,'W" + i + "',$,$,#12,#23,$);");
  const r = readIfc(step([...wall.slice(0, -1), ...many]));
  ok(r.boxes.length === MAX_BOXES && r.truncated === true && r.total === MAX_BOXES + 5, 'boxes are capped at MAX_BOXES and the cut is reported');
}
{
  const t0 = performance.now(), r = readIfc("ISO-10303-21;\nFILE_SCHEMA(('IFC4'));\n" + "#1=IFCWALL('g',$,'W',$,$,#2,#3,$,(((\n".repeat(6000));
  ok(performance.now() - t0 < 1500 && r.boxes.length === 0, 'unclosed entities with placement refs stay linear (' + Math.round(performance.now() - t0) + ' ms)');
}

console.log('I-09 camera and projection');
{
  const cam = V.homeCamera();
  eq([cam.yaw, cam.pitch, cam.zoom], [45, 35, 1], 'home camera is isometric: yaw 45, pitch 35, zoom 1');
  const c1 = V.orbit(cam, 20, -500);
  ok(c1.yaw === 65 && c1.pitch === V.PITCH[0], 'orbit adds yaw and clamps the pitch', c1);
  ok(V.orbit(V.orbit(cam, 0, 500), 0, 500).pitch === V.PITCH[1], 'pitch is clamped at the top');
  ok(V.zoomBy(cam, 1e9).zoom === V.ZOOM[1] && V.zoomBy(cam, 1e-9).zoom === V.ZOOM[0], 'zoom is clamped');
  eq(V.keyOrbit('ArrowLeft', V.homeCamera()).yaw, 45 - V.KEY_STEP, 'ArrowLeft orbits one step');
  eq(V.keyOrbit('Home', V.orbit(cam, 90, 10)), V.homeCamera(), 'Home returns to the isometric view');
  ok(V.keyOrbit('Tab', cam) === null, 'other keys are not handled');
  const boxes = [{ k: 'a', o: [0, 0, 0], u: [2, 0, 0], v: [0, 2, 0], w: [0, 0, 2] }, { k: 'b', o: [10, 0, 0], u: [2, 0, 0], v: [0, 2, 0], w: [0, 0, 2] }];
  const sc = V.scene(boxes, { a: 'done', b: 'progress' }, cam, 400, 300);
  eq(sc.items.length, 2, 'two boxes in the scene');
  ok(sc.items.every(i => i.faces.length === 3), 'a box shows exactly its three front faces');
  ok(sc.items[0].depth >= sc.items[1].depth, 'drawn far to near');
  const pts = sc.items.flatMap(i => i.faces.flatMap(f => f.pts));
  ok(pts.every(p => p[0] >= 0 && p[0] <= 400 && p[1] >= 0 && p[1] <= 300), 'every projected point is inside the canvas at zoom 1');
  const sc2 = V.scene(boxes, {}, V.orbit(cam, 180, 0), 400, 300);
  ok(sc2.items[0].k !== sc.items[0].k, 'turning 180 degrees swaps which box is drawn first');
  ok(sc.items.every(i => i.st === 'done' || i.st === 'progress'), 'state travels with each box');
  ok(V.scene(boxes, {}, cam, 400, 300).items.every(i => i.st === 'unbound'), 'a group with no state is unbound');
  const f0 = sc.items[0].faces[0].pts, mid = [(f0[0][0] + f0[2][0]) / 2, (f0[0][1] + f0[2][1]) / 2];
  ok(V.pick(sc, mid[0], mid[1]) === sc.items[0].k || V.pick(sc, mid[0], mid[1]) === sc.items[1].k, 'pick returns the group under a point');
  eq(V.pick(sc, -50, -50), '', 'pick returns nothing outside the model');
  const rec = []; const g = new Proxy({}, { get: (_, p) => (...a) => { rec.push(p); }, set: (_, p) => { rec.push('set:' + p); return true; } });
  V.draw(g, sc, 400, 300, { done: { fill: '#0f0', stroke: '#000' }, progress: { fill: '#ff0', stroke: '#000' }, notstarted: { fill: '#eee', stroke: '#000' }, unbound: { fill: 'transparent', stroke: '#888', dash: [3, 3] } });
  ok(rec.filter(x => x === 'fill').length >= 6 && rec.filter(x => x === 'stroke').length >= 6, 'draw fills and strokes every face (' + rec.length + ' calls)');
  eq(V.scene([], {}, cam, 400, 300).items, [], 'an empty model draws nothing');
}

console.log('I-09 BIM edition lock');
{
  const E = await import('../src/workspace/logic/editions.js'), PV = await import('../src/workspace/logic/plansView.js');
  const row = PV.EDITION_MATRIX.find(r => r.id === 'bim');
  ok(row && row.flags.length === 4, 'the F37 matrix has a bim row');
  eq(['open', 'free', 'viewer', 'pro'].map(e => E.flagRefusal('bim', E.clean({ edition: e }))), [null, null, null, null], 'open, free, viewer and pro have BIM (default edition unchanged)');
  const lite = E.flagRefusal('bim', E.clean({ edition: 'lite' }));
  ok(typeof lite === 'string' && /Lite/.test(lite), 'Lite is refused with the "not in your edition" text', lite);
  ok(E.flagRefusal('nonsense', E.clean({ edition: 'lite' })) === null, 'an unknown flag never blocks');
}

console.log('I-09 strings');
{
  const imex = await import('../src/i18n/ws/imex.json', { with: { type: 'json' } }).then(m => m.default || m);
  const keys = ['if_view', 'if_view_tiles', 'if_view_3d', 'if_view_tip', 'if_3d_label', 'if_3d_help', 'if_3d_reopen', 'if_3d_reset', 'if_3d_hover', 'if_3d_cut', 'if_3d_nogeo', 'if_schemas', 'if_schema_bad', 'if_legend_unbound', 'if_3d_assumed'];
  ok(keys.every(k => imex.en['ws.imx.' + k] && imex.id['ws.imx.' + k]), 'EN + ID for every viewer string', keys.filter(k => !imex.en['ws.imx.' + k] || !imex.id['ws.imx.' + k]));
  const ed = readFileSync(new URL('../src/i18n/ws/edshell.json', import.meta.url), 'utf8') + readFileSync(new URL('../src/i18n/ws/a11y.json', import.meta.url), 'utf8');
  ok(/ws\.ed\.row_bim/.test(ed) && /ws\.ed\.flag_bim/.test(ed), 'matrix row + flag labels exist');
}
console.log(fails ? '\n' + fails + ' FAILED' : '\nall passed');
process.exit(fails ? 1 : 0);
