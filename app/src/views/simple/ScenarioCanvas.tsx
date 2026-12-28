import CanvasTask from './CanvasTask.tsx';
import type { CanvasTaskSource } from './CanvasTask.tsx';
import { taskRecord, restoreTasks, taskText as C } from './canvasTask.ts';
import type { LinkedTaskRecord, LinkedTaskResult } from './canvasTask.ts';
import React, { useRef, useState, useLayoutEffect } from 'react';
import type { PointerEvent } from 'react';
import { text as T } from './plannerDesk.ts';
import { loadCanvasBoard, saveCanvasBoard } from './scenarioStore.ts';
import type { CanvasBoardState, CanvasExtraItem, CanvasView } from './scenarioTypes.ts';

export interface ScenarioCanvasCard extends LinkedTaskResult {
  day: number;
}

export interface ScenarioCanvasResult {
  cards: ScenarioCanvasCard[];
  name?: string;
  version?: string;
}

export interface ScenarioCanvasProps {
  app: Record<string, any>;
  print: (testId: string, pair?: Array<Record<string, any>>) => React.ReactNode;
  startDate: string;
  scope: string;
  result: ScenarioCanvasResult;
  fork: (card: Record<string, any>) => void;
  saved: Record<string, string>;
  toggle: () => void;
  ask: (q: string) => void;
  prompt: string;
}

interface CanvasNode {
  id: string;
  x: number;
  y: number;
  label: string;
  parent?: string;
  title?: string;
  body?: string;
  r?: ScenarioCanvasCard;
  summary?: LinkedTaskRecord['summary'];
  days?: number | null;
}

interface DragState {
  id: number;
  sx: number;
  sy: number;
  view: CanvasView;
  node: CanvasNode | null;
}

interface EditingTaskState {
  source: CanvasTaskSource;
  task?: (LinkedTaskRecord & { label?: string }) | null;
}

const width = 252;
const height = 246;
const gap = 36;
const limit = (z: number): number => Math.min(2.5, Math.max(0.12, z));
const initialExtra: LinkedTaskRecord[] = [];
const probability = (r: { probability?: number | null; done?: number; total?: number }): string =>
  r.probability == null ? (r.done === r.total ? T.closed : T.missing) : (r.probability * 100).toFixed(1) + '%';
function position(i: number, n: number): { x: number; y: number } {
  return { x: i * (width + gap), y: i === 0 && n > 1 ? 44 : 0 };
}

export default function ScenarioCanvas({ app, print, startDate, scope, result, fork, saved, toggle, ask, prompt }: ScenarioCanvasProps) {
  const [narrow, compact] = useState<boolean>(() => window.matchMedia('(max-width:720px)').matches);
  const [board, set] = useState<CanvasBoardState>(() => loadCanvasBoard(app, scope));
  const [failed, fail] = useState<boolean>(false);
  const viewport = useRef<HTMLDivElement | null>(null);
  const drag = useRef<DragState | null>(null);
  const arrange = useRef<boolean>(false);
  const { cards } = result;
  const roots = cards.map((r, i) => ({ id: 'live' + i, r, ...(narrow ? { x: 0, y: i * (height + gap) } : position(i, cards.length)) }));
  const [editing, edit] = useState<EditingTaskState | null>(null);
  const focusTask = useRef<string | null>(null);
  const branchKey = React.useMemo(
    () => JSON.stringify([prompt, startDate, cards.map((r) => [r.title, r.driver, r.end, r.run, r.total, r.target, r.dataDate])]),
    [cards, prompt, startDate],
  );
  const tasks = ((board.branches?.[branchKey] as LinkedTaskRecord[] | undefined) || initialExtra);
  const linked = React.useMemo(() => restoreTasks(tasks, roots), [tasks, cards, narrow]);
  const nodes: CanvasNode[] = [...roots, ...board.extra, ...linked].map((n: Record<string, any>, i: number) => ({
    ...n,
    ...board.positions[n.id],
    label: String(i + 1).padStart(2, '0') + ' · ' + (n.r?.title || C.todo),
  })) as CanvasNode[];
  const lookup = (id: string | null | undefined): CanvasNode | undefined => (id ? nodes.find((n) => n.id === id) : undefined);
  const update = (patch: Partial<CanvasBoardState>): void => set((prev) => ({ ...prev, ...patch }));
  const persist = (items: LinkedTaskRecord[]): void => update({ branches: { ...board.branches, [branchKey]: items } });

  const submit = (body: string, r: LinkedTaskResult | null): void => {
    if (!editing) return;
    const { source, task } = editing;
    const id = task?.id || 'task-' + Date.now();
    let x = source.x;
    let y = source.y + height + 64;
    if (task) {
      x = task.x;
      y = task.y;
    } else {
      while (nodes.some((n) => Math.abs(n.x - x) < width + 16 && Math.abs(n.y - y) < height + 36)) {
        x += width + gap;
      }
    }
    const next = taskRecord(id, source.id, body, r, x, y);
    focusTask.current = id;
    arrange.current = true;
    edit(null);
    persist(task ? tasks.map((t) => (t.id === id ? next : t)) : [...tasks, next]);
  };

  const view: CanvasView = board.view || { x: 24, y: 64, z: 1 };
  const fit = (focus: CanvasNode | null | undefined = null): void => {
    const el = viewport.current;
    if (!el || !nodes.length) return;
    const left = Math.min(...nodes.map((n) => n.x));
    const top = Math.min(...nodes.map((n) => n.y));
    const w = Math.max(...nodes.map((n) => n.x)) - left + width;
    const h = Math.max(...nodes.map((n) => n.y)) - top + height;
    const z = limit(Math.min(1.15, (el.clientWidth - 64) / w, (el.clientHeight - 72) / h));
    if (focus && z < 0.78) {
      const scale = limit(Math.min(1, (el.clientWidth - 32) / width, (el.clientHeight - 44) / (height + 36)));
      update({ view: { z: scale, x: el.clientWidth / 2 - (focus.x + width / 2) * scale, y: el.clientHeight / 2 - (focus.y + height / 2 + 12) * scale } });
    } else {
      update({ view: { z, x: (el.clientWidth - w * z) / 2 - left * z, y: (el.clientHeight - h * z) / 2 - top * z } });
    }
  };

  useLayoutEffect(() => {
    const mq = window.matchMedia('(max-width:720px)');
    const resize = (): void => { arrange.current = true; compact(mq.matches); };
    mq.addEventListener('change', resize);
    return () => mq.removeEventListener('change', resize);
  }, []);

  useLayoutEffect(() => {
    if (!board.view || arrange.current) {
      arrange.current = false;
      fit(lookup(focusTask.current));
      focusTask.current = null;
    }
  }, [board.extra.length, narrow, tasks]);

  useLayoutEffect(() => {
    const el = viewport.current;
    if (!el) return;
    let w = el.clientWidth;
    const resizer = new ResizeObserver(() => {
      if (w !== el.clientWidth && el.clientWidth > 0) {
        w = el.clientWidth;
        fit();
      }
    });
    resizer.observe(el);
    return () => resizer.disconnect();
  }, [board.positions, board.extra, cards, narrow]);

  useLayoutEffect(() => {
    if (!drag.current) {
      const ok = saveCanvasBoard(app, scope, board);
      fail(!ok);
    }
  }, [app, board, scope]);

  function zoom(factor: number, x = (viewport.current?.clientWidth || 0) / 2, y = (viewport.current?.clientHeight || 0) / 2): void {
    const z = limit(view.z * factor);
    update({ view: { z, x: x - ((x - view.x) * z) / view.z, y: y - ((y - view.y) * z) / view.z } });
  }

  useLayoutEffect(() => {
    const el = viewport.current;
    if (!el) return;
    const wheel = (e: WheelEvent): void => {
      e.preventDefault();
      const b = el.getBoundingClientRect();
      zoom(Math.exp(-e.deltaY * 0.0018), e.clientX - b.left, e.clientY - b.top);
    };
    el.addEventListener('wheel', wheel, { passive: false });
    return () => el.removeEventListener('wheel', wheel);
  }, [view]);

  function start(e: PointerEvent<HTMLElement>, node: CanvasNode | null): void {
    if (e.button !== 0 || drag.current) return;
    e.preventDefault();
    e.stopPropagation();
    viewport.current?.setPointerCapture(e.pointerId);
    drag.current = { id: e.pointerId, sx: (e as unknown as { clientX: number }).clientX, sy: (e as unknown as { clientY: number }).clientY, view, node };
  }

  function move(e: PointerEvent<HTMLElement>): void {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    const ptr = e as unknown as { clientX: number; clientY: number };
    const dx = ptr.clientX - d.sx;
    const dy = ptr.clientY - d.sy;
    const n = d.node;
    if (n) update({ positions: { ...board.positions, [n.id]: { x: n.x + dx / d.view.z, y: n.y + dy / d.view.z } } });
    else update({ view: { ...d.view, x: d.view.x + dx, y: d.view.y + dy } });
  }

  function end(e: PointerEvent<HTMLElement>): void {
    if (drag.current?.id === e.pointerId) {
      drag.current = null;
      update({});
    }
  }

  function add(n?: CanvasNode): void {
    const id = 'item-' + Date.now();
    const el = viewport.current;
    const x = ((el?.clientWidth || 0) / 2 - view.x) / view.z - width / 2;
    const y = ((el?.clientHeight || 0) / 2 - view.y) / view.z - 70;
    const item: CanvasExtraItem = n && n.r
      ? {
          id,
          x: n.x,
          y: Math.max(...nodes.filter((v) => Math.abs(v.x - n.x) < width).map((v) => v.y)) + height + gap,
          title: n.r.title,
          body: [prompt, n.r.name, n.r.end + ' · ' + probability(n.r), n.r.p80 ? 'P80 ' + n.r.p80 : '', T.target + ' ' + n.r.target].filter(Boolean).join('\n'),
        }
      : { id, x, y, body: '' };
    arrange.current = !!n;
    update({ extra: [...board.extra, item] });
  }

  function remove(id: string): void {
    const positions = { ...board.positions };
    delete positions[id];
    update({ positions, extra: board.extra.filter((n) => n.id !== id) });
  }

  const driver = cards[1]?.driver;
  const openTask = (n: CanvasNode | undefined): void => {
    if (n && n.r) edit({ source: n as CanvasTaskSource });
  };
  const keyDirs: Record<string, [number, number]> = {
    ArrowRight: [-50, 0],
    ArrowLeft: [50, 0],
    ArrowUp: [0, 50],
    ArrowDown: [0, -50],
  };

  return (
    <section className="pd-canvas" aria-label={T.canvasLabel}>
      <div className="pd-tools">
        <b>{T.canvas}</b>
        <button onClick={() => add()} data-testid="canvas-note">{T.note}</button>
        <button onClick={toggle}>{T.details}</button>
        {print('canvas-print')}
        {driver && <button onClick={() => ask(`Compare scenarios #${driver} 10 days delay vs 5 days recovery`)}>{T.refine}</button>}
        <span className="pd-space" />
        <button aria-label={T.zoomOut} onClick={() => zoom(0.8)}>−</button>
        <output>{Math.round(view.z * 100)}%</output>
        <button aria-label={T.zoomIn} onClick={() => zoom(1.25)}>+</button>
        <button onClick={() => fit()} data-testid="canvas-fit">{T.fit}</button>
      </div>
      <div
        ref={viewport}
        className="pd-viewport"
        tabIndex={0}
        data-testid="canvas-viewport"
        aria-label={T.guide}
        style={{ backgroundPosition: `${view.x}px ${view.y}px`, backgroundSize: `${Math.max(10, 24 * view.z)}px ${Math.max(10, 24 * view.z)}px` }}
        onPointerDown={(e) => start(e, null)}
        onPointerMove={move}
        onPointerUp={end}
        onPointerCancel={end}
        onLostPointerCapture={end}
        onKeyDown={(e: React.KeyboardEvent<HTMLDivElement>) => {
          if (e.target !== e.currentTarget) return;
          const dir = keyDirs[e.key];
          if (dir) {
            e.preventDefault();
            update({ view: { ...view, x: view.x + dir[0], y: view.y + dir[1] } });
          }
          if (e.key === '+' || e.key === '-') zoom(e.key === '+' ? 1.25 : 0.8);
          if (e.key === '0') fit();
        }}
      >
        <div className="pd-plane" style={{ transform: `translate(${view.x}px,${view.y}px) scale(${view.z})` }} data-testid="canvas-plane">
          <svg className="pd-links" width="1" height="1">
            {nodes.slice(1, cards.length).map((n) => (
              <path
                key={n.id}
                d={narrow ? `M${nodes[0].x} ${nodes[0].y + 32} h-18 V${n.y + 32} H${n.x}` : `M${nodes[0].x + width / 2} ${nodes[0].y} v-38 H${n.x + width / 2} V${n.y}`}
              />
            ))}
            {linked.map((t) => {
              const a = lookup(t.parent);
              const b = lookup(t.id);
              if (!a || !b) return null;
              const x = a.x + width / 2;
              const y = a.y + height;
              const u = b.x + width / 2;
              const v = b.y;
              return <path key={t.id} data-parent={a.id} data-child={b.id} d={`M${x} ${y} C${x} ${y + 38} ${u} ${v - 38} ${u} ${v}`} />;
            })}
          </svg>
          {nodes.map(({ r, ...n }, i) => {
            const parentNode = n.parent ? lookup(n.parent) : undefined;
            return (
              <article
                key={n.id}
                data-testid={'canvas-' + n.id}
                className={'pd-node ' + (editing?.source.id === n.id ? 'is-source ' : '') + (n.parent ? 'is-linked' : r ? 'is-live' : n.title ? 'is-pin' : 'is-note')}
                style={{ left: n.x, top: n.y, width, minHeight: r ? height : 148 }}
                onPointerDown={(e: PointerEvent<HTMLElement>) => e.stopPropagation()}
              >
                <header data-testid={'drag-' + n.id} onPointerDown={(e) => start(e, { ...n, r })}>
                  <span>{r || n.parent ? String(i + 1).padStart(2, '0') : n.title ? T.archived : T.label}</span>
                  <b>{r?.title || n.title || (n.parent ? C.pending : T.note)}</b>
                </header>
                {r && (
                  <button type="button" className="ct-plus" data-testid={'plus-' + n.id} aria-label={C.new + ' ' + n.label} title={C.new + ' ' + n.label} onClick={() => openTask(lookup(n.id))}>
                    +
                  </button>
                )}
                {n.parent ? (
                  <>
                    <div className="ct-parent">{C.source} {parentNode?.label}</div>
                    {r && parentNode?.r && (
                      <>
                        <strong>{r.end}</strong>
                        <div>{r.day > parentNode.r.day ? '+' : ''}{r.day - parentNode.r.day} d {C.parent}</div>
                      </>
                    )}
                    <p className="ct-summary" title={n.body}>{r?.detail || n.body}</p>
                    <div className="ct-buttons">
                      <button
                        data-testid={'open-' + n.id}
                        onClick={() => {
                          if (parentNode && parentNode.r) {
                            edit({ source: parentNode as CanvasTaskSource, task: lookup(n.id) as LinkedTaskRecord & { label?: string } });
                          }
                        }}
                      >
                        {r ? C.review : C.open}
                      </button>
                      {r?.changed && parentNode?.r && (
                        <>
                          <button disabled={!!saved[n.id]} onClick={() => fork({ ...r, taskId: n.id, taskLabel: n.label, taskBody: n.body })}>{saved[n.id] || T.save}</button>
                          {print('print-' + n.id, [parentNode.r, r])}
                        </>
                      )}
                      {!linked.some((t) => t.parent === n.id) && <button onClick={() => persist(tasks.filter((t) => t.id !== n.id))}>{C.remove}</button>}
                    </div>
                  </>
                ) : r ? (
                  <>
                    <strong>{r.end}</strong>
                    <div>{T.finish} · {r.day - cards[0].day > 0 ? '+' : ''}{r.day - cards[0].day} d</div>
                    <h3>{probability(r)} {r.probability != null && <small>{T.onTime}</small>}</h3>
                    {r.probability != null && <progress max={1} value={r.probability} />}
                    <p>{r.p80 ? 'P80 ' + r.p80 + ' · ' + (r.driver || T.current) : result.version}</p>
                    <div className="pd-actions">
                      <button onClick={() => add({ ...n, r })}>{T.pin}</button>
                      {i > 0 && <button disabled={!!saved[r.title]} onClick={() => fork(r)}>{saved[r.title] || T.save}</button>}
                    </div>
                  </>
                ) : (
                  <>
                    {n.title ? (
                      <p>{n.body}</p>
                    ) : (
                      <textarea
                        aria-label={T.label}
                        maxLength={800}
                        value={n.body || ''}
                        onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) =>
                          update({ extra: board.extra.map((a) => (a.id === n.id ? { ...a, body: e.target.value } : a)) })
                        }
                      />
                    )}
                    <button onClick={() => remove(n.id)}>{n.title ? T.unpin : T.remove}</button>
                  </>
                )}
              </article>
            );
          })}
        </div>
      </div>
      {editing && <CanvasTask {...editing} start={startDate} close={() => edit(null)} submit={submit} />}
      <footer>{failed ? T.error : T.local} · {T.guide} <b>{result.version || result.name} · {T.target} {cards[0].target}</b></footer>
    </section>
  );
}
