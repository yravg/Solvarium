// IFC / BIM 3D step 3a (docs/roadmap/ifc-bim-3d.md, boards BM01 / BM16): the three.js scene of src/bim/scene3d.ts, without a GPU.
// Meshes in the shape engine.js meshes() returns become one three.js mesh per part, keyed by element; the bounds, fit and the
// predefined views put the whole model in the frustum; render mode, opacity and the selection change the materials and undo cleanly.
// Node only (fast gate).
import * as THREE from 'three';
import { buildModel, boundsOf, viewPose, VIEWS, RENDER_MODES, setRenderMode, setOpacity, select, setHidden, setStates, setColours, setOwnColours, setDim, elementAt, elementsInRect, combineSel, disposeModel } from '../src/bim/scene3d.ts';
import { clipPlanes, boxOf, faceOf, withFace, planeFromHit, hitAt, snap } from '../src/bim/section.ts';

let fails = 0;
const ok = (c, m) => { console.log((c ? '  ok ' : '  FAIL ') + m); if (!c) fails++; };

// two unit cubes: element 40 at the origin, element 41 moved 10 m along x by its matrix; 41 is half transparent red
const cube = () => {
  const g = new THREE.BoxGeometry(1, 1, 1).toNonIndexed();
  const positions = g.attributes.position.array, normals = g.attributes.normal.array;
  return { positions, normals, indices: Uint32Array.from({ length: positions.length / 3 }, (_, i) => i) };
};
const I = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], T = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 10, 0, 0, 1];
const meshes = [
  { id: 40, parts: [{ ...cube(), matrix: I, color: { x: 0.8, y: 0.8, z: 0.8, w: 1 } }] },
  { id: 41, parts: [{ ...cube(), matrix: T, color: { x: 1, y: 0, z: 0, w: 0.5 } }] },
];

console.log('model from engine meshes');
const m = buildModel(meshes);
ok(m.group.children.length === 2 && m.count === 2, 'one three.js mesh per part, two elements');
ok(m.group.children.every(c => c.isMesh && typeof c.userData.id === 'number'), 'each mesh carries its element id');
const b = boundsOf(m);
ok(Math.abs(b.min.x + 0.5) < 1e-6 && Math.abs(b.max.x - 10.5) < 1e-6, 'bounds use the part matrix: x from -0.5 to 10.5');
ok(m.group.children[1].material.transparent && Math.abs(m.group.children[1].material.opacity - 0.5) < 1e-6, 'the IFC colour alpha is kept');

console.log('fit and predefined views');
ok(VIEWS.join() === 'Top,Bottom,Front,Back,Left,Right,Isometric', 'seven predefined views');
const cam = new THREE.PerspectiveCamera(45, 1.5, 0.01, 1e5);
const inFrustum = (pose) => {
  cam.position.copy(pose.position); cam.up.set(0, 1, 0); cam.lookAt(pose.target); cam.near = pose.near; cam.far = pose.far; cam.updateProjectionMatrix(); cam.updateMatrixWorld();
  const f = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
  return [b.min, b.max, new THREE.Vector3(b.min.x, b.max.y, b.max.z), new THREE.Vector3(b.max.x, b.min.y, b.min.z)].every(p => f.containsPoint(p));
};
for (const v of VIEWS) ok(inFrustum(viewPose(b, v, cam)), v + ': the whole model in view');
const top = viewPose(b, 'Top', cam), center = b.getCenter(new THREE.Vector3());
ok(top.target.distanceTo(center) < 1e-6 && top.position.y > center.y + 1 && Math.abs(top.position.x - center.x) < 1e-3, 'Top looks down on the centre');
const front = viewPose(b, 'Front', cam);
ok(front.position.z > center.z + 1 && Math.abs(front.position.y - center.y) < 1e-3, 'Front looks along -z');
cam.position.set(30, 5, -2);
const fit = viewPose(b, 'Fit', cam, center);
const d0 = new THREE.Vector3(30, 5, -2).sub(center).normalize(), d1 = fit.position.clone().sub(center).normalize();
ok(d0.distanceTo(d1) < 1e-6 && inFrustum(fit), 'Fit keeps the viewing direction and frames the model');
ok(viewPose(new THREE.Box3(), 'Fit', cam) === null, 'an empty model has no pose');

console.log('render mode, opacity, selection');
ok(RENDER_MODES.join() === 'Shaded,Wireframe,Shaded with edges', 'three render modes');
setRenderMode(m, 'Wireframe');
ok(m.group.children.every(c => c.material.wireframe), 'Wireframe');
setRenderMode(m, 'Shaded with edges');
ok(m.group.children.every(c => !c.material.wireframe && c.children.some(k => k.isLineSegments && k.visible)), 'Shaded with edges adds edge lines');
setRenderMode(m, 'Shaded');
ok(m.group.children.every(c => !c.material.wireframe && c.children.every(k => !k.visible)), 'Shaded hides the edges again');
setOpacity(m, 40);
ok(Math.abs(m.group.children[0].material.opacity - 0.4) < 1e-6 && Math.abs(m.group.children[1].material.opacity - 0.2) < 1e-6 && m.group.children[0].material.transparent, 'opacity 40 % times the IFC alpha');
setOpacity(m, 100);
ok(m.group.children[0].material.opacity === 1 && !m.group.children[0].material.transparent, 'opacity 100 % is opaque again');
setOpacity(m, 3);
ok(Math.abs(m.group.children[0].material.opacity - 0.1) < 1e-6, 'opacity is never below 10 %');
setOpacity(m, 100);
const before = m.group.children[0].material;
select(m, [40]);
ok(m.group.children[0].material !== before && m.group.children[0].material === m.highlight && m.group.children[1].material !== m.highlight, 'selected element drawn with the highlight');
select(m, []);
ok(m.group.children[0].material === before, 'clearing the selection restores the material');
setRenderMode(m, 'Wireframe'); select(m, [41]);
ok(m.highlight.wireframe, 'the highlight follows the render mode');
setRenderMode(m, 'Shaded'); select(m, []);
const ray = new THREE.Raycaster(new THREE.Vector3(10, 0, 20), new THREE.Vector3(0, 0, -1));
ok(elementAt(m, ray) === 41, 'a ray finds the element id');
ok(elementAt(m, new THREE.Raycaster(new THREE.Vector3(5, 50, 20), new THREE.Vector3(0, 0, -1))) === null, 'a ray that misses gives null');
disposeModel(m);
ok(m.group.children.length === 0, 'dispose empties the group');

console.log('4D state colours (step 6, BM06 / BM07)');
const m4 = buildModel(meshes), own40 = m4.group.children[0].material;
setStates(m4, new Map([[40, 'progress'], [41, 'notstarted']]), { progress: '#F59E0B', done: '', future: 'Transparent', unlinked: 'Transparent' });
ok(m4.group.children[0].material.color.getHexString() === 'f59e0b', 'in progress takes the progress colour');
ok(m4.group.children[1].material.opacity < 0.3 && m4.group.children[1].visible, 'not started is shown transparent');
select(m4, [40]);
ok(m4.group.children[0].material === m4.highlight, 'the selection still wins over the state colour');
select(m4, []);
ok(m4.group.children[0].material.color.getHexString() === 'f59e0b', 'clearing the selection returns to the state colour');
setStates(m4, new Map([[40, 'done']]), { progress: '#F59E0B', done: '#16A34A', future: 'Hidden', unlinked: 'Hidden' });
ok(m4.group.children[0].material.color.getHexString() === '16a34a' && !m4.group.children[1].visible, 'done colour; an unlinked element can be hidden');
setHidden(m4, new Set([40]));
ok(!m4.group.children[0].visible, 'hidden by the user stays hidden whatever its state');
setHidden(m4, new Set());
setStates(m4, new Map([[40, 'done']]), { progress: '#F59E0B', done: '', future: 'Hidden', unlinked: 'Transparent' });
ok(m4.group.children[0].material === own40, 'done with no done colour keeps the element colour');
setColours(m4, new Map([[40, '#D72735'], [41, '#D72735']]));
ok(m4.group.children[0].material.color.getHexString() === 'd72735' &&
  m4.group.children[1].material.opacity === 0.15, 'overlay colours preserve playback translucency');
setColours(m4, null);
ok(m4.group.children[0].material === own40 && m4.group.children[1].material.opacity === 0.15,
  'clearing an overlay restores playback materials immediately');
setStates(m4, null);
ok(m4.group.children[0].material === own40 && m4.group.children[1].visible && m4.group.children[1].material === m4.group.children[1].userData.mat, '4D off restores every element');
setOpacity(m4, 50);
ok(Math.abs(m4.group.children[0].material.opacity - 0.5) < 1e-9, 'opacity still applies after 4D');
ok(elementAt(m4, ray) === 41, 'picks after 4D off');

console.log('window select and selection modes (BIM-151)');
const mw = buildModel(meshes), wcam = new THREE.PerspectiveCamera(45, 1, 0.1, 1000);
wcam.position.set(5, 0, 30); wcam.lookAt(5, 0, 0); wcam.updateMatrixWorld(); wcam.updateProjectionMatrix();
const half = new THREE.Vector3(10.5, 0, 0).project(wcam).x;
ok(elementsInRect(mw, wcam, { x0: -1, y0: -1, x1: 1, y1: 1 }, false).join() === '40,41', 'a window around both selects both');
ok(elementsInRect(mw, wcam, { x0: -1, y0: -1, x1: 0, y1: 1 }, false).join() === '40', 'inside (left to right): only the element fully in the window');
ok(elementsInRect(mw, wcam, { x0: -0.02, y0: -0.02, x1: 0.02, y1: 0.02 }, false).length === 0, 'inside: a window in the gap selects nothing');
ok(elementsInRect(mw, wcam, { x0: half - 0.05, y0: -0.05, x1: 1, y1: 0.05 }, true).join() === '41', 'touching (right to left): an element the window crosses');
mw.group.children[1].visible = false;
ok(elementsInRect(mw, wcam, { x0: -1, y0: -1, x1: 1, y1: 1 }, false).join() === '40', 'hidden elements are not window-selected');
ok(combineSel([1, 2], [2, 3], 'New').join() === '2,3' && combineSel([1, 2], [2, 3], 'Add').join() === '1,2,3' && combineSel([1, 2], [2, 3], 'Intersect').join() === '2' && combineSel([1, 2], [2, 3], 'Subtract').join() === '1', 'selection modes: new, add, intersect, subtract');

console.log('Isolate With Dim (BIM-153)');
const md = buildModel(meshes), own0 = md.group.children[0].material;
setDim(md, [40]);
ok(md.group.children[0].material === own0 && md.group.children[1].material.opacity < 0.2, 'the rest is a ghost, the kept element is untouched');
select(md, [41]);
ok(md.group.children[1].material === md.highlight, 'a dimmed element can still be selected');
select(md, []); setDim(md, null);
ok(md.group.children[1].material === md.group.children[1].userData.mat, 'ending the dim restores the colour');

console.log('Colour-coded views (BIM-141)');
const mc = buildModel(meshes);
setColours(mc, new Map([[40, '#2563EB']]), false);
ok(mc.group.children[0].material.color.getHexString() === '2563eb' && mc.group.children[1].material === mc.group.children[1].userData.mat && mc.group.children[1].visible, 'a coloured element takes its breakdown colour; the rest keeps its own');
setColours(mc, new Map([[40, '#2563EB']]), true);
ok(!mc.group.children[1].visible, 'Show Only Colored Elements hides the rest');
setColours(mc, null);
ok(mc.group.children[1].visible && mc.group.children[0].material === mc.group.children[0].userData.mat, 'ending the colour view restores colours and visibility');

console.log('Sections and measure (BIM-030 to BIM-032)');
{
  const ms = buildModel(meshes), b3 = boundsOf(ms), box = boxOf(b3);
  ok(clipPlanes(null).length === 0 && clipPlanes({ box, planes: [] }).length === 6, 'a section box is six clip planes');
  const keep = (planes, v) => planes.every(pl => pl.distanceToPoint(v) >= -1e-9);
  const c = b3.getCenter(new THREE.Vector3());
  ok(keep(clipPlanes({ box, planes: [] }), c) && !keep(clipPlanes({ box, planes: [] }), c.clone().add(new THREE.Vector3(0, 1000, 0))), 'the box keeps what is inside, cuts what is outside');
  const lower = withFace(box, 'Top', c.y);
  ok(faceOf(lower, 'Top') === c.y && !keep(clipPlanes({ box: lower, planes: [] }), new THREE.Vector3(c.x, c.y + 0.01, c.z)), 'moving the Top face cuts above it');
  ok(faceOf(withFace(box, 'Top', box.min[1] - 5), 'Top') > box.min[1] && faceOf(withFace(box, 'Left', NaN), 'Left') === box.min[0], 'a face never passes its opposite face; a bad value is ignored');
  const pl = planeFromHit(new THREE.Vector3(0, 0, 2), new THREE.Vector3(0, 0, 1));
  ok(keep(clipPlanes({ box: null, planes: [pl] }), new THREE.Vector3(0, 0, 1)) && !keep(clipPlanes({ box: null, planes: [pl] }), new THREE.Vector3(0, 0, 3)), 'a plane from a face cuts away the side the face looks at');
  ok(!keep(clipPlanes({ box: null, planes: [{ ...pl, off: 1.5 }] }), new THREE.Vector3(0, 0, 1)), 'moving a plane (offset) cuts further in');
  const down = new THREE.Raycaster(new THREE.Vector3(0.1, 1000, 0.1), new THREE.Vector3(0, -1, 0)), h = hitAt(ms, down);
  ok(h && h.id != null && h.normal.y > 0.9 && h.verts.length === 3, 'hitAt gives the element, the face normal towards the camera and its corners');
  const cut = clipPlanes({ box: withFace(box, 'Top', h.point.y - 0.01), planes: [] }), h2 = hitAt(ms, down, null, cut);
  ok(!h2 || h2.point.y < h.point.y, 'a hit in the cut part is skipped');
  const ident = (v) => [v.x * 100, v.z * 100];
  const sn = snap({ point: h.verts[0].clone().add(new THREE.Vector3(0.01, 0, 0)), verts: h.verts }, ident, 10);
  ok(sn.snapped && sn.point.distanceTo(h.verts[0]) < 1e-9 && !snap({ point: new THREE.Vector3(999, 0, 999), verts: h.verts }, ident, 10).snapped, 'measure snaps to a near corner, not to a far one');
}

console.log('Element Colors (BIM-171)');
{
  const mo = buildModel(meshes), src0 = mo.group.children[0].material;
  setOwnColours(mo, new Map([[40, '#00FF00']]));
  ok(mo.group.children[0].material.color.getHexString() === '00ff00' && mo.group.children[1].material === mo.group.children[1].userData.mat, 'an element takes its own colour; the rest keeps the source');
  select(mo, [40]);
  ok(mo.group.children[0].material === mo.highlight, 'the selection stays on top of an own colour');
  select(mo, []); setDim(mo, [41]);
  ok(mo.group.children[0].material.opacity < 0.2, 'Isolate With Dim stays on top of an own colour');
  setDim(mo, null); setOwnColours(mo, null);
  ok(mo.group.children[0].material === src0, 'Source colour returns the IFC material');
  // Texture Editor (BIM-171): a textured element gets box UVs and a mapped material, tinted by its own colour; null returns the source
  setOwnColours(mo, new Map([[40, '#00FF00']]), new Map([[40, { p: 'Brick', s: 1 }]]));
  const tm = mo.group.children[0].material, g0 = mo.group.children[0].geometry;
  ok(tm.map && tm.map.image.width === 64 && tm.color.getHexString() === '00ff00' && g0.attributes.uv && g0.attributes.uv.count === g0.attributes.position.count, 'a texture maps the element (box UVs on every vertex), tinted by its own colour');
  setOwnColours(mo, null, new Map([[40, { p: 'Brick', s: 1 }]]));
  ok(mo.group.children[0].material.color.getHexString() === 'ffffff' && mo.group.children[0].material.map === tm.map, 'without an own colour the texture shows untinted; one map per pattern');
  setOpacity(mo, 50);
  ok(mo.group.children[0].material.opacity === 0.5, 'opacity reaches a textured element');
  setOpacity(mo, 100); setOwnColours(mo, null, null);
  ok(mo.group.children[0].material === src0 && !mo.tex, 'no texture returns the IFC material');
}

console.log(fails ? '\n' + fails + ' failed' : '\nall passed');
process.exit(fails ? 1 : 0);
