// The message handler behind spiderDrag.worker.js, and the shared conversion of removal results to the Map the screens read (kept apart so node
// tests can drive the handler from a worker_threads wrapper, like risk/mcWorkerCore.js).
// Messages in:
//   { type:'init', source, unit, o }   rebuild the net and the resource model from the Spider source, level once; reply { type:'ready', todo } or { type:'error' }
//   { type:'job', from, to }           remove each task todo[from..to) and re-level; reply { type:'part', from, units: [..] }
// Nothing here keeps state besides the prepared context: a worker is stopped by terminating it.
import { networkFromSpider } from './network.js';
import { readSpiderResourceModel, rscDragPrepare, rscDragOne } from './spiderRsc.js';

/** working units -> { h: hours, d: days of the activity's own mean working day (the drag calendar) } per activity code; the Map runSpiderRscDrag returns */
export function dragMap(net, unitsByTask) {
  const U = 3600000 / net.unit, out = new Map();
  net.tasks.forEach((t, i) => {
    if (unitsByTask[i] == null) return;
    const h = unitsByTask[i] / U;
    out.set(t.code, { h, d: h / ((net.calMeta[t.plainCal || t.cal] || {}).hoursPerDay || 8) });
  });
  return out;
}

export function makeDragHandler(post) {
  let ctx = null;
  const fail = (err) => post({ type: 'error', error: String((err && err.message) || err) });
  return function onMessage(msg) {
    if (!msg) return;
    if (msg.type === 'init') {
      try {
        const net = networkFromSpider(msg.source, { unit: msg.unit }), model = readSpiderResourceModel(msg.source);
        ctx = rscDragPrepare(net, model, msg.o || {});
        if (!ctx.ok) { post({ type: 'error', error: ctx.error || 'cannot level' }); return; }
        post({ type: 'ready', todo: ctx.todo.length });
      } catch (err) { fail(err); }
      return;
    }
    if (msg.type === 'job') {
      try {
        const units = [];
        for (let k = msg.from; k < msg.to; k++) units.push(rscDragOne(ctx, ctx.todo[k]));
        post({ type: 'part', from: msg.from, units });
      } catch (err) { fail(err); }
    }
  };
}
