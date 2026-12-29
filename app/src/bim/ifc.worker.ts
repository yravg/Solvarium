// IFC / BIM 3D: the CadCraft engine in its own module worker.
import { loadEngine, openModel, meshes, spatialTree, elementIndex, properties, findElements, propValues, unitScales, type IfcOpenModel, type IfcFindQuery } from './engine.ts';

export type IfcWorkerRequest =
  | { id: number; op: 'open'; bytes: ArrayBuffer | Uint8Array }
  | { id: number; op: 'close' }
  | { id: number; op: 'props'; model: number; el: number }
  | { id: number; op: 'find'; model: number; ids: number[]; q: IfcFindQuery }
  | { id: number; op: 'values'; model: number; ids: number[]; prop: string };

interface WorkerErrorLike {
  code?: string;
  message?: string;
}

const workerScope = self as unknown as {
  onmessage: ((ev: MessageEvent<IfcWorkerRequest>) => void | Promise<void>) | null;
  postMessage: (msg: unknown, transfer?: Transferable[]) => void;
};

let model: IfcOpenModel | null = null;
let openId = 0;
const close = (): void => { if (model) model.close(); model = null; };
const fail = (id: number, e: unknown): void => {
  const err = e as WorkerErrorLike | null | undefined;
  workerScope.postMessage({ id, ok: false, code: err?.code || '', message: err?.message || String(e) });
};

workerScope.onmessage = async ({ data }: MessageEvent<IfcWorkerRequest>): Promise<void> => {
  if (data.op === 'close') { if (data.id === openId) close(); return; }
  if (data.op === 'props' || data.op === 'find' || data.op === 'values') {
    if (!model || data.model !== openId) { fail(data.id, Object.assign(new Error('the model is closed'), { code: 'closed' })); return; }
    try {
      if (data.op === 'props') workerScope.postMessage({ id: data.id, ok: true, props: properties(model, data.el) });
      else if (data.op === 'values') workerScope.postMessage({ id: data.id, ok: true, values: propValues(model, data.ids, data.prop) });
      else workerScope.postMessage({ id: data.id, ok: true, ids: findElements(model, data.ids, data.q) });
    } catch (e) { fail(data.id, e); }
    return;
  }
  try {
    close();
    openId = data.id;
    model = openModel(await loadEngine(), data.bytes);
    const parts = meshes(model), spatial = await spatialTree(model), index = elementIndex(model, parts.map(e => e.id));
    workerScope.postMessage(
      { id: data.id, ok: true, schema: model.schema, meshes: parts, spatial, index, units: unitScales(model) },
      parts.flatMap(e => e.parts.flatMap(p => [p.positions.buffer, p.normals.buffer, p.indices.buffer])),
    );
  } catch (e) {
    close();
    fail(data.id, e);
  }
};
