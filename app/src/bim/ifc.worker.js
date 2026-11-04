// IFC / BIM 3D: the CadCraft engine in its own module worker (owner 2026-11-04: engine in a worker). The page never compiles the wasm; this
// worker gets deploy/serve.mjs IFC_WORKER_CSP. One model at a time. Messages from src/bim/ifcClient.js:
//   { id, op: 'open', bytes }  -> { id, ok, schema, meshes, spatial, index } with the mesh buffers transferred, or { id, ok: false, code, message }
//   { id, op: 'props', model, el } -> { id, ok, props } (engine.js properties) for the model that open id made
//   { id, op: 'close' }        -> frees the model that open id made, if it is still the open one (no reply)
//   { id, op: 'find', model, ids, q } -> { id, ok, ids } (engine.js findElements over `ids`)
//   { id, op: 'values', model, ids, prop } -> { id, ok, values } (engine.js propValues: { elementId: value })
import { loadEngine, openModel, meshes, spatialTree, elementIndex, properties, findElements, propValues, unitScales } from './engine.js';

let model = null, openId = 0;
const close = () => { if (model) model.close(); model = null; };
const fail = (id, e) => self.postMessage({ id, ok: false, code: (e && e.code) || '', message: (e && e.message) || String(e) });

self.onmessage = async ({ data }) => {
  if (data.op === 'close') { if (data.id === openId) close(); return; }
  if (data.op === 'props' || data.op === 'find' || data.op === 'values') {
    if (!model || data.model !== openId) { fail(data.id, Object.assign(new Error('the model is closed'), { code: 'closed' })); return; }
    try {
      if (data.op === 'props') self.postMessage({ id: data.id, ok: true, props: properties(model, data.el) });
      else if (data.op === 'values') self.postMessage({ id: data.id, ok: true, values: propValues(model, data.ids, data.prop) });
      else self.postMessage({ id: data.id, ok: true, ids: findElements(model, data.ids, data.q) });
    } catch (e) { fail(data.id, e); }
    return;
  }
  try {
    close();
    openId = data.id;
    model = openModel(await loadEngine(), data.bytes);
    const parts = meshes(model), spatial = await spatialTree(model), index = elementIndex(model, parts.map(e => e.id));
    self.postMessage({ id: data.id, ok: true, schema: model.schema, meshes: parts, spatial, index, units: unitScales(model) }, parts.flatMap(e => e.parts.flatMap(p => [p.positions.buffer, p.normals.buffer, p.indices.buffer])));
  } catch (e) {
    close();
    fail(data.id, e);
  }
};
