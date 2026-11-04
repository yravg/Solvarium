// IFC / BIM 3D: the CadCraft engine in its own module worker (owner 2026-11-04: engine in a worker). The page never compiles the wasm; this
// worker gets deploy/serve.mjs IFC_WORKER_CSP. One model at a time. Messages from src/bim/ifcClient.js:
//   { id, op: 'open', bytes }  -> { id, ok, schema, meshes } with the mesh buffers transferred, or { id, ok: false, code, message }
//   { id, op: 'close' }        -> frees the model that open id made, if it is still the open one (no reply)
import { loadEngine, openModel, meshes } from './engine.js';

let model = null, openId = 0;
const close = () => { if (model) model.close(); model = null; };

self.onmessage = async ({ data }) => {
  if (data.op === 'close') { if (data.id === openId) close(); return; }
  try {
    close();
    openId = data.id;
    model = openModel(await loadEngine(), data.bytes);
    const parts = meshes(model);
    self.postMessage({ id: data.id, ok: true, schema: model.schema, meshes: parts }, parts.flatMap(e => e.parts.flatMap(p => [p.positions.buffer, p.normals.buffer, p.indices.buffer])));
  } catch (e) {
    close();
    self.postMessage({ id: data.id, ok: false, code: (e && e.code) || '', message: (e && e.message) || String(e) });
  }
};
