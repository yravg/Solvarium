// The message handler behind spiderDrag.worker.js, and the shared conversion of removal results to the Map the screens read (kept apart so node
// tests can drive the handler from a worker_threads wrapper, like risk/mcWorkerCore.js).
// Messages in:
//   { type:'init', source, unit, o }   rebuild the net and the resource model from the Spider source, level once; reply { type:'ready', todo } or { type:'error' }
//   { type:'job', from, to }           remove each task todo[from..to) and re-level; reply { type:'part', from, units: [..] }
// Nothing here keeps state besides the prepared context: a worker is stopped by terminating it.
import { networkFromSpider } from './network.js';
import { readSpiderResourceModel, rscDragPrepare, rscDragOne } from './spiderRsc.ts';
import { wasmParityRscDragMap } from '../../engine/analysisWasmBridge.ts';

export interface DragMapNet {
  unit: number;
  tasks: Array<{ code: string; plainCal?: string; cal: string }>;
  calMeta: Record<string, { hoursPerDay?: number } | undefined>;
}

export interface DragEntry {
  h: number;
  d: number;
}

export type DragWorkerInMessage =
  | { type: 'init'; source: unknown; unit?: number; o?: Record<string, unknown> }
  | { type: 'job'; from: number; to: number };

export type DragWorkerOutMessage =
  | { type: 'ready'; todo: number }
  | { type: 'part'; from: number; units: Array<number | null> }
  | { type: 'error'; error: string };

interface PreparedDragContext {
  ok: boolean;
  error?: string;
  todo: number[];
}

/** working units -> { h: hours, d: days of the activity's own mean working day (the drag calendar) } per activity code; the Map runSpiderRscDrag returns */
export function dragMap(net: DragMapNet, unitsByTask: Array<number | null | undefined>): Map<string, DragEntry> {
  const out = new Map<string, DragEntry>();
  const n = net.tasks.length;
  if (n > 0) {
    const uArr = new Float64Array(n);
    const hpd = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      const v = unitsByTask[i];
      uArr[i] = v == null ? NaN : v;
      const t = net.tasks[i];
      hpd[i] = (net.calMeta[t.plainCal || t.cal] || {}).hoursPerDay || 8;
    }
    const w = wasmParityRscDragMap(net.unit, uArr, hpd);
    if (w) {
      for (let i = 0; i < n; i++) {
        if (!Number.isNaN(w[i * 2])) out.set(net.tasks[i].code, { h: w[i * 2], d: w[i * 2 + 1] });
      }
      return out;
    }
  }
  const U = 3600000 / net.unit;
  net.tasks.forEach((t, i) => {
    const val = unitsByTask[i];
    if (val == null) return;
    const h = val / U;
    out.set(t.code, { h, d: h / ((net.calMeta[t.plainCal || t.cal] || {}).hoursPerDay || 8) });
  });
  return out;
}

export function makeDragHandler(post: (msg: DragWorkerOutMessage) => void): (msg: DragWorkerInMessage | null | undefined) => void {
  let ctx: PreparedDragContext | null = null;
  const fail = (err: unknown): void => post({ type: 'error', error: String((err && typeof err === 'object' && 'message' in err && (err as { message: unknown }).message) || err) });
  return function onMessage(msg: DragWorkerInMessage | null | undefined): void {
    if (!msg) return;
    if (msg.type === 'init') {
      try {
        const net = networkFromSpider(msg.source, { unit: msg.unit }), model = readSpiderResourceModel(msg.source);
        ctx = rscDragPrepare(net, model, msg.o || {}) as PreparedDragContext;
        if (!ctx.ok) { post({ type: 'error', error: ctx.error || 'cannot level' }); return; }
        post({ type: 'ready', todo: ctx.todo.length });
      } catch (err) { fail(err); }
      return;
    }
    if (msg.type === 'job') {
      try {
        const units: Array<number | null> = [];
        for (let k = msg.from; k < msg.to; k++) units.push(rscDragOne(ctx, ctx!.todo[k]) as number | null);
        post({ type: 'part', from: msg.from, units });
      } catch (err) { fail(err); }
    }
  };
}
