// IFC / BIM 3D: the page side of src/bim/ifc.worker.ts, plus direct Rust/WASM IFCX & offline SLV snapshot handles.
export { LICENCE } from './engine.ts';
import { engineApi } from '../engine/engineApi.js';
import {
  detectModelFormat,
  importIfcOrIfcx,
  modelSnapshotToWorkerResult,
  type BimModelSnapshot,
} from '../io/ifcExchange.ts';

export interface IfcError extends Error {
  code: string;
}

export interface OpenIfcOptions {
  signal?: AbortSignal;
}

export interface IfcModelHandle {
  schema: string;
  meshes: unknown[];
  spatial: unknown;
  index: unknown[];
  units: Record<string, number | null>;
  props: (el: number) => Promise<unknown>;
  find: (ids: number[], q: unknown) => Promise<number[]>;
  values: (ids: number[], prop: string) => Promise<Record<number, unknown>>;
  close: () => void;
}

interface PendingCall {
  res: (value: Record<string, unknown>) => void;
  rej: (err: unknown) => void;
}

let w: Worker | null = null;
let seq = 0;
const wait = new Map<number, PendingCall>();
const fail = (message: string): IfcError => Object.assign(new Error(message), { code: 'engine' });

function worker(): Worker {
  if (w) return w;
  w = new Worker(new URL('./ifc.worker.ts', import.meta.url), { type: 'module' });
  w.onmessage = ({ data }: MessageEvent<Record<string, unknown>>) => {
    const p = wait.get(data.id as number);
    if (!p) return;
    wait.delete(data.id as number);
    if (data.ok) p.res(data);
    else p.rej(Object.assign(new Error(String(data.message || '')), { code: String(data.code || 'engine') }));
  };
  w.onerror = (e: ErrorEvent) => {
    for (const p of wait.values()) p.rej(fail('the IFC worker did not start: ' + ((e && e.message) || 'blocked or missing')));
    wait.clear();
    w?.terminate();
    w = null;
  };
  return w;
}

const call = (msg: Record<string, unknown>, transfer: Transferable[] = []): [number, Promise<Record<string, unknown>>] => {
  const id = ++seq;
  return [id, new Promise((res, rej) => { wait.set(id, { res, rej }); worker().postMessage({ id, ...msg }, transfer); })];
};

export function openSnapshot(snapshot: BimModelSnapshot): IfcModelHandle {
  return modelSnapshotToWorkerResult(snapshot) as IfcModelHandle;
}

export function openIfc(bytes: ArrayBuffer, { signal }: OpenIfcOptions = {}): Promise<IfcModelHandle> {
  const fmt = detectModelFormat(bytes);
  if (fmt === 'ifcx') {
    return Promise.resolve(engineApi.load())
      .catch(() => {})
      .then(() => {
        const parsed = importIfcOrIfcx(bytes, 'model.ifcx');
        if (!parsed.ok || !parsed.model) {
          throw Object.assign(new Error(parsed.errors?.[0] || 'invalid IFCX file'), { code: parsed.errorCode || 'broken' });
        }
        return openSnapshot(parsed.model);
      });
  }
  const [id, done] = call({ op: 'open', bytes }, [bytes]);
  if (signal) signal.addEventListener('abort', () => {
    if (!wait.has(id)) return;
    for (const q of wait.values()) q.rej(Object.assign(new Error('cancelled'), { code: 'cancel' }));
    wait.clear();
    w?.terminate();
    w = null;
  }, { once: true });
  return done.then((r) => ({
    schema: r.schema as string,
    meshes: r.meshes as unknown[],
    spatial: r.spatial,
    index: r.index as unknown[],
    units: r.units as Record<string, number | null>,
    props: (el: number) => call({ op: 'props', model: id, el })[1].then((x) => x.props),
    find: (ids: number[], q: unknown) => call({ op: 'find', model: id, ids, q })[1].then((x) => x.ids as number[]),
    values: (ids: number[], prop: string) => call({ op: 'values', model: id, ids, prop })[1].then((x) => x.values as Record<number, unknown>),
    close: () => { if (w) w.postMessage({ id, op: 'close' }); },
  }));
}
