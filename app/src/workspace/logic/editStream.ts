// BLK-006 large edit sets stream into the schedule live. `streamEdits` applies a list of agent edits (agent.applyEdits format) in chunks and
// hands the project after each chunk to `onChunk`, yielding to the event loop between chunks so the Gantt repaints and the user can cancel.
// The result equals one applyEdits call over the whole list (tested), so a stream never changes what Accept would give.
import { applyEdits } from '../../agent/agent.ts';
import { tr } from '../../i18n/index.ts';

const tick = (): Promise<void> => new Promise<void>(r => (typeof requestAnimationFrame === 'function' ? requestAnimationFrame(() => r()) : setTimeout(() => r(), 0)));

export async function streamEdits(project: any, edits: any[], { chunk = 50, onChunk = null, shouldStop = null, yieldFn = tick }: { chunk?: number; onChunk?: ((p: any, done: number, total: number) => void) | null; shouldStop?: (() => boolean) | null; yieldFn?: () => Promise<void> } = {}) {
  let p = project, done = 0;
  const size = Math.max(1, chunk | 0);
  while (done < edits.length) {
    if (shouldStop && shouldStop()) return { project: p, done, total: edits.length, stopped: true };
    p = applyEdits(p, edits.slice(done, done + size));
    done = Math.min(edits.length, done + size);
    if (onChunk) onChunk(p, done, edits.length);
    if (done < edits.length) await yieldFn();
  }
  return { project: p, done, total: edits.length, stopped: false };
}

/** Agent Accept of a large set (state/agentChat.js agentDecide): the edits show up in the schedule chunk by chunk, with a progress bar and Cancel.
 *  Resolves true when every edit was shown. The open schedule is put back either way, so the normal Accept (undo, scenario, re-levelling) applies
 *  the whole set once; a chunk the CPM cannot solve is not shown. */
export async function streamAccept(app: any, edits: any[], opts: any = {}) {
  const base = app.project, cpm0 = app.baseline, S = app.schedule(), cs = { label: 'Accept', edits }, show = () => app.setState((s: any) => ({ editRev: s.editRev + 1, convRev: s.convRev + 1 }));
  let stop = false, bar: HTMLDivElement | null = null;
  if (typeof document !== 'undefined') {
    bar = document.body.appendChild(document.createElement('div'));
    bar.setAttribute('role', 'status'); bar.dataset.testid = 'edit-stream';
    bar.style.cssText = 'position:fixed;right:16px;bottom:72px;z-index:9000;background:#171717;color:#F4EFE3;border-radius:8px;padding:10px 12px;font:12px/1.5 system-ui,sans-serif;display:flex;gap:10px;align-items:center';
    bar.appendChild(document.createElement('span'));
    const b = bar.appendChild(document.createElement('button'));
    b.type = 'button'; b.dataset.testid = 'edit-stream-cancel'; b.textContent = tr('ws.pls.es_cancel'); b.onclick = () => { stop = true; };
    b.style.cssText = 'font:inherit;padding:3px 10px;border-radius:4px;border:1px solid #F4EFE3;background:transparent;color:inherit;cursor:pointer';
  }
  try {
    const r = await streamEdits(base, edits, { ...opts, shouldStop: () => stop || !!(opts.shouldStop && opts.shouldStop()), onChunk: (p: any, done: number, total: number) => {
      const cpm = S.cpm(p);
      if (cpm.ok) { S.commit(cs, { project: p, baseline: cpm }); show(); }
      if (bar && bar.firstChild) bar.firstChild.textContent = tr('ws.pls.es_progress', { n: done, total });
    } });
    return !r.stopped;
  } finally { S.commit(cs, { project: base, baseline: cpm0 }); show(); if (bar) bar.remove(); }
}
