// IFC / BIM 3D: the page side of src/bim/ifc.worker.js. openIfc(arrayBuffer) -> { schema, meshes, spatial, index, props(el), close() };
// the buffer is transferred to the worker (the caller must not reuse it). Errors keep the engine's codes: 'engine' (also when the worker
// itself fails to start), 'schema', 'broken'. The worker starts on the first open and lives as long as the page.
export { LICENCE } from './engine.js';

let w = null, seq = 0;
const wait = new Map();
const fail = (message) => Object.assign(new Error(message), { code: 'engine' });

function worker() {
  if (w) return w;
  w = new Worker(new URL('./ifc.worker.js', import.meta.url), { type: 'module' });
  w.onmessage = ({ data }) => {
    const p = wait.get(data.id);
    if (!p) return;
    wait.delete(data.id);
    if (data.ok) p.res(data); else p.rej(Object.assign(new Error(data.message), { code: data.code }));
  };
  w.onerror = (e) => {
    for (const p of wait.values()) p.rej(fail('the IFC worker did not start: ' + ((e && e.message) || 'blocked or missing')));
    wait.clear();
    w.terminate(); w = null;
  };
  return w;
}

const call = (msg, transfer = []) => { const id = ++seq; return [id, new Promise((res, rej) => { wait.set(id, { res, rej }); worker().postMessage({ id, ...msg }, transfer); })]; };

export function openIfc(bytes) {
  const [id, done] = call({ op: 'open', bytes }, [bytes]);
  return done.then(r => ({
    schema: r.schema, meshes: r.meshes, spatial: r.spatial, index: r.index, units: r.units,
    props: (el) => call({ op: 'props', model: id, el })[1].then(x => x.props),
    find: (ids, q) => call({ op: 'find', model: id, ids, q })[1].then(x => x.ids),
    close: () => { if (w) w.postMessage({ id, op: 'close' }); }, // closes only this model
  }));
}
