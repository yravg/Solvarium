// Agent plan: review an agent's step-by-step plan before it runs (rename, drag to reorder, remove, add), then watch each step run with a live timer,
// and retry from the step that failed.
import { useEffect, useRef, useState } from "react";
import { useCss, useReducedMotion } from "../_shared";

const CSS = `
.yr-agent-plan { width: 100%; max-width: 480px; box-sizing: border-box; padding: 16px; border-radius: 18px; border: 1px solid var(--line);
  background: var(--surface); color: var(--ink); font-family: var(--font); font-size: 13px; display: grid; gap: 12px; }
.yr-agent-plan__top { display: flex; justify-content: space-between; align-items: center; gap: 10px; }
.yr-agent-plan__title { font-weight: 600; font-size: 14px; }
.yr-agent-plan__sub { font-size: 12px; color: var(--ink-dim); margin-top: 2px; }
.yr-agent-plan__clock { font: 600 13px var(--mono); font-variant-numeric: tabular-nums; color: var(--ink-dim); }
.yr-agent-plan__list { position: relative; margin: 0; padding: 0; list-style: none; transition: height 350ms cubic-bezier(.22,1,.36,1); }
.yr-agent-plan__row { position: absolute; left: 0; right: 0; height: 40px; box-sizing: border-box; display: grid; grid-template-columns: 24px 22px 1fr auto; align-items: center; gap: 6px;
  padding: 0 6px 0 4px; border-radius: 10px; background: var(--surface); transition: transform 380ms cubic-bezier(.34,1.3,.64,1), background 200ms, box-shadow 200ms, opacity 250ms;
  animation: yr-agent-plan-in 420ms cubic-bezier(.34,1.56,.64,1) both; }
.yr-agent-plan__row:hover { background: color-mix(in srgb, var(--ink) 4%, var(--surface)); }
.yr-agent-plan__row[data-drag] { transition: background 200ms, box-shadow 200ms; z-index: 2; box-shadow: 0 12px 26px -12px rgba(0,0,0,.5), 0 0 0 1px var(--line-strong); }
.yr-agent-plan__row[data-grab] { box-shadow: 0 0 0 2px var(--accent); z-index: 2; }
.yr-agent-plan__row[data-out] { opacity: 0; transform: scale(.96); pointer-events: none; }
.yr-agent-plan__row[data-run] { background: color-mix(in srgb, var(--accent) 8%, var(--surface)); }
.yr-agent-plan__handle, .yr-agent-plan__icon { width: 24px; height: 28px; border: 0; background: none; color: var(--ink-faint); border-radius: 6px; display: grid; place-items: center; padding: 0; }
.yr-agent-plan__handle { cursor: grab; touch-action: none; }
.yr-agent-plan__handle:hover { color: var(--ink); }
.yr-agent-plan__icon { cursor: pointer; opacity: 0; transition: opacity 150ms, background 150ms, color 150ms; }
.yr-agent-plan__row:hover .yr-agent-plan__icon, .yr-agent-plan__icon:focus-visible { opacity: 1; }
.yr-agent-plan__icon:hover { background: color-mix(in srgb, var(--ink) 8%, transparent); color: var(--ink); }
.yr-agent-plan__icon[data-x]:hover { background: color-mix(in srgb, var(--danger) 14%, transparent); color: var(--danger); }
.yr-agent-plan__handle:focus-visible, .yr-agent-plan__icon:focus-visible, .yr-agent-plan__btn:focus-visible, .yr-agent-plan__text:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
.yr-agent-plan__num { width: 20px; height: 20px; border-radius: 50%; display: grid; place-items: center; font: 600 10.5px var(--mono); color: var(--ink-dim); background: var(--track);
  transition: background 250ms, color 250ms; }
.yr-agent-plan__num[data-s="run"] { background: none; border: 2px solid var(--accent); border-top-color: transparent; box-sizing: border-box; animation: yr-agent-plan-spin .8s linear infinite; }
.yr-agent-plan__num[data-s="done"] { background: var(--ok); color: var(--surface); animation: yr-agent-plan-pop 400ms cubic-bezier(.34,1.56,.64,1); }
.yr-agent-plan__num[data-s="fail"] { background: var(--danger); color: var(--surface); animation: yr-agent-plan-pop 400ms cubic-bezier(.34,1.56,.64,1); }
.yr-agent-plan__row[data-s="fail"] { background: color-mix(in srgb, var(--danger) 9%, var(--surface)); animation: yr-agent-plan-shake 420ms cubic-bezier(.36,.07,.19,.97); }
.yr-agent-plan__row[data-s="fail"] .yr-agent-plan__time { color: var(--danger); }
.yr-agent-plan__text { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; border: 0; background: none; color: var(--ink); font: inherit; text-align: left; padding: 4px 2px; border-radius: 6px; cursor: text; }
.yr-agent-plan__row[data-s="done"] .yr-agent-plan__text { color: var(--ink-dim); }
.yr-agent-plan__input { min-width: 0; font: inherit; color: var(--ink); background: var(--canvas); border: 1px solid var(--accent); border-radius: 6px; padding: 4px 6px; outline: none; }
.yr-agent-plan__time { font: 11.5px var(--mono); color: var(--ink-dim); font-variant-numeric: tabular-nums; padding-right: 4px; }
.yr-agent-plan__row[data-run] .yr-agent-plan__time { color: var(--accent); }
.yr-agent-plan__tools { display: flex; }
.yr-agent-plan__add { display: grid; grid-template-columns: 1fr auto; gap: 6px; }
.yr-agent-plan__add input { min-width: 0; font: inherit; color: var(--ink); background: none; border: 1px dashed var(--line-strong); border-radius: 10px; padding: 8px 10px; outline: none; transition: border-color 200ms; }
.yr-agent-plan__add input:focus { border-style: solid; border-color: var(--accent); }
.yr-agent-plan__foot { display: flex; justify-content: space-between; align-items: center; gap: 8px; flex-wrap: wrap; }
.yr-agent-plan__hint { font-size: 11px; color: var(--ink-faint); }
.yr-agent-plan__btn { border: 1px solid var(--line); background: var(--surface); color: var(--ink); font: 500 12px var(--font); padding: 7px 12px; border-radius: 9px; cursor: pointer;
  transition: transform 160ms cubic-bezier(.34,1.56,.64,1), background 160ms, filter 160ms; white-space: nowrap; }
.yr-agent-plan__btn:hover:not(:disabled) { background: color-mix(in srgb, var(--ink) 6%, transparent); }
.yr-agent-plan__btn[data-primary] { background: var(--accent); border-color: var(--accent); color: var(--on-accent, #fff); font-weight: 600; }
.yr-agent-plan__btn[data-primary]:hover:not(:disabled) { background: var(--accent); filter: brightness(1.08); }
.yr-agent-plan__btn:active:not(:disabled) { transform: scale(.95); }
.yr-agent-plan__btn:disabled { opacity: .45; cursor: default; }
.yr-agent-plan__sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
@keyframes yr-agent-plan-in { from { opacity: 0; } }
@keyframes yr-agent-plan-shake { 20%, 60% { translate: -4px 0; } 40%, 80% { translate: 4px 0; } }
@keyframes yr-agent-plan-spin { to { transform: rotate(360deg); } }
@keyframes yr-agent-plan-pop { from { transform: scale(.5); } }
.yr-agent-plan[data-reduced] * { animation: none !important; transition: none !important; }
`;

export type PlanItem = { id: string; label: string };
export type AgentPlanProps = {
  title: string;
  defaultSteps: PlanItem[];
  /** Runs one step; resolve when it is done, reject when it fails (the run halts there and can be retried from that step). The signal aborts when the run is stopped. */
  runStep: (step: PlanItem, index: number, signal: AbortSignal) => Promise<void>;
  /** Preview mode: run on its own after this many ms, retry a failed step, and start over after a finished run, until someone edits */
  autoRunAfter?: number;
};

const ROW = 44;
const fmt = (ms: number) => `${Math.floor(ms / 60000)}:${String(Math.floor((ms / 1000) % 60)).padStart(2, "0")}.${Math.floor((ms / 100) % 10)}`;
const Icon = ({ d }: { d: string }) => <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><path d={d} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg>;

export function AgentPlan({ title, defaultSteps, runStep, autoRunAfter }: AgentPlanProps) {
  useCss("agent-plan", CSS);
  const reduced = useReducedMotion();
  const [steps, setSteps] = useState(defaultSteps);
  const [mode, setMode] = useState<"edit" | "run" | "done" | "failed">("edit");
  const [failed, setFailed] = useState<{ id: string; why: string } | null>(null);
  const [cur, setCur] = useState(-1);
  const [times, setTimes] = useState<Record<string, number>>({});
  const [now, setNow] = useState(0);
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [adding, setAdding] = useState("");
  const [drag, setDrag] = useState<{ id: string; from: number; dy: number; y0: number; s: number } | null>(null);
  const [grab, setGrab] = useState<{ id: string; order: PlanItem[] } | null>(null);
  const [say, setSay] = useState("");
  const [touched, setTouched] = useState(0);
  const runId = useRef(0);
  const abort = useRef<AbortController>();
  const t0 = useRef(0);
  const stepT0 = useRef(0);
  const list = useRef<HTMLOListElement>(null);
  const n = useRef(defaultSteps.length);

  const edit = () => setTouched((t) => t + 1);

  // from > 0 retries from a failed step and keeps the times of the steps before it.
  const run = async (from = 0) => {
    const id = ++runId.current;
    abort.current?.abort();
    const ctl = (abort.current = new AbortController());
    const kept = Object.fromEntries(steps.slice(0, from).map((s) => [s.id, times[s.id] ?? 0]));
    setMode("run"); setTimes(kept); setFailed(null); setEditing(null); setGrab(null);
    t0.current = performance.now() - Object.values(kept).reduce((a, b) => a + b, 0);
    for (let i = from; i < steps.length; i++) {
      setCur(i);
      stepT0.current = performance.now();
      try { await runStep(steps[i], i, ctl.signal); } catch (err) {
        if (id !== runId.current) return;
        const why = err instanceof Error ? err.message : "Step failed";
        setFailed({ id: steps[i].id, why }); setCur(-1); setMode("failed");
        setSay(`Step ${i + 1} failed: ${why}. Retry from step ${i + 1} or edit the plan.`);
        return;
      }
      if (id !== runId.current) return;
      setTimes((t) => ({ ...t, [steps[i].id]: performance.now() - stepT0.current }));
    }
    setCur(-1);
    setMode("done");
    setSay(`Plan finished in ${fmt(performance.now() - t0.current)}`);
  };
  const stop = () => { runId.current++; abort.current?.abort(); setMode("edit"); setCur(-1); setTimes({}); setFailed(null); edit(); };
  const failedAt = failed ? steps.findIndex((s) => s.id === failed.id) : -1;
  const toEdit = () => { setMode("edit"); setTimes({}); setFailed(null); };
  useEffect(() => () => { runId.current++; abort.current?.abort(); }, []);

  // Live clock while running.
  useEffect(() => {
    if (mode !== "run") return;
    const id = setInterval(() => setNow(performance.now()), 100);
    return () => clearInterval(id);
  }, [mode]);

  // Preview mode: run after a quiet moment, then reset and go again, until someone edits.
  useEffect(() => {
    if (!autoRunAfter || reduced || touched || mode === "run" || !steps.length) return;
    const t = setTimeout(() => (mode === "edit" ? run() : mode === "failed" ? run(failedAt) : toEdit()), autoRunAfter);
    return () => clearTimeout(t);
  }, [autoRunAfter, reduced, touched, mode, steps.length]);

  const order = (() => {
    if (!drag) return steps;
    const to = Math.max(0, Math.min(steps.length - 1, Math.round((drag.from * ROW + drag.dy) / ROW)));
    const rest = steps.filter((s) => s.id !== drag.id);
    rest.splice(to, 0, steps[drag.from]);
    return rest;
  })();

  const down = (e: React.PointerEvent, id: string) => {
    if (e.button !== 0 || mode !== "edit") return;
    const el = e.currentTarget as HTMLElement;
    el.setPointerCapture(e.pointerId);
    const s = list.current!.getBoundingClientRect().height / list.current!.offsetHeight || 1;
    setDrag({ id, from: steps.findIndex((x) => x.id === id), dy: 0, y0: e.clientY, s });
  };
  const move = (e: React.PointerEvent) => drag && setDrag({ ...drag, dy: (e.clientY - drag.y0) / drag.s });
  const up = () => {
    if (!drag) return;
    if (order[drag.from] !== steps[drag.from]) { setSteps(order); setSay(`Moved to step ${order.findIndex((s) => s.id === drag.id) + 1}`); }
    setDrag(null); edit();
  };

  const handleKeys = (e: React.KeyboardEvent, i: number) => {
    const s = steps[i];
    if (e.key === " " || e.key === "Enter") {
      e.preventDefault();
      if (grab) { setGrab(null); setSay(`Dropped ${s.label} at step ${i + 1}`); }
      else { setGrab({ id: s.id, order: steps }); setSay(`Picked up ${s.label}. Arrow keys move it, Space drops, Escape cancels.`); }
      return edit();
    }
    if (e.key === "Escape" && grab) { setSteps(grab.order); setGrab(null); return setSay("Move cancelled"); }
    const d = e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : 0;
    if (!d) return;
    e.preventDefault();
    if (grab || e.altKey) {
      const j = i + d;
      if (j < 0 || j >= steps.length) return;
      const next = steps.slice();
      [next[i], next[j]] = [next[j], next[i]];
      setSteps(next); setSay(`${s.label}, step ${j + 1} of ${steps.length}`); edit();
      // Reordering moves the focused node in the DOM, so put focus back on its handle.
      requestAnimationFrame(() => list.current?.querySelector<HTMLButtonElement>(`[data-id="${s.id}"] .yr-agent-plan__handle`)?.focus());
    } else list.current?.querySelectorAll<HTMLButtonElement>(".yr-agent-plan__handle")[i + d]?.focus();
  };

  const startEdit = (s: PlanItem) => { if (mode === "edit") { setEditing(s.id); setDraft(s.label); edit(); } };
  const save = () => {
    const v = draft.trim();
    if (editing && v) setSteps((ss) => ss.map((s) => (s.id === editing ? { ...s, label: v } : s)));
    setEditing(null); edit();
  };
  const remove = (s: PlanItem, i: number) => {
    setSteps((ss) => ss.filter((x) => x.id !== s.id)); setSay(`Removed ${s.label}`); edit();
    requestAnimationFrame(() => list.current?.querySelectorAll<HTMLButtonElement>(".yr-agent-plan__handle")[Math.max(0, i - 1)]?.focus());
  };
  const add = (e: React.FormEvent) => {
    e.preventDefault();
    const v = adding.trim();
    if (!v) return;
    setSteps((ss) => [...ss, { id: `new${n.current++}`, label: v }]); setAdding(""); setSay(`Added ${v}`); edit();
  };

  const total = mode === "run" ? now - t0.current : Object.values(times).reduce((a, b) => a + b, 0);

  return (
    <section className="yr-agent-plan" data-reduced={reduced ? "" : undefined} aria-label={title} onPointerDown={edit} onFocus={edit}>
      <div className="yr-agent-plan__top">
        <div>
          <div className="yr-agent-plan__title">{title}</div>
          <div className="yr-agent-plan__sub">{mode === "edit" ? `${steps.length} steps · review before it runs` : mode === "run" ? `Running step ${cur + 1} of ${steps.length}` : mode === "failed" ? `Stopped at step ${failedAt + 1}: ${failed?.why}` : "All steps done"}</div>
        </div>
        {mode !== "edit" && <span className="yr-agent-plan__clock" aria-label="Total time">{fmt(Math.max(0, total))}</span>}
      </div>
      <ol ref={list} className="yr-agent-plan__list" style={{ height: Math.max(1, steps.length) * ROW }} onPointerMove={move} onPointerUp={up} onPointerCancel={() => setDrag(null)}>
        {steps.map((s, i) => {
          const at = order.indexOf(s);
          const dragging = drag?.id === s.id;
          const state = mode === "edit" ? "todo" : failed?.id === s.id ? "fail" : times[s.id] !== undefined ? "done" : i === cur ? "run" : "todo";
          const ms = state === "done" ? times[s.id] : state === "run" ? Math.max(0, now - stepT0.current) : null;
          return (
            <li key={s.id} data-id={s.id} className="yr-agent-plan__row" data-s={state} data-run={state === "run" ? "" : undefined} data-drag={dragging ? "" : undefined}
              data-grab={grab?.id === s.id ? "" : undefined} style={{ transform: `translateY(${dragging ? drag.from * ROW + drag.dy : at * ROW}px)` }}>
              {mode === "edit" ? (
                <button className="yr-agent-plan__handle" aria-label={`Reorder ${s.label}, step ${i + 1}`} aria-pressed={grab?.id === s.id}
                  onPointerDown={(e) => down(e, s.id)} onKeyDown={(e) => handleKeys(e, i)} onBlur={(e) => e.relatedTarget && grab?.id === s.id && setGrab(null)}>
                  <svg width="10" height="14" viewBox="0 0 10 14" aria-hidden="true">{[3, 7, 11].map((y) => [3, 7].map((x) => <circle key={`${x}${y}`} cx={x} cy={y} r="1.2" fill="currentColor" />))}</svg>
                </button>
              ) : <span />}
              <span className="yr-agent-plan__num" data-s={state} aria-hidden="true">
                {state === "done" ? <Icon d="M3.5 7.2 6 9.6 10.5 4.6" /> : state === "fail" ? <Icon d="M4.5 4.5l5 5M9.5 4.5l-5 5" /> : state === "run" ? "" : i + 1}
              </span>
              {editing === s.id ? (
                <input className="yr-agent-plan__input" value={draft} autoFocus aria-label="Step name" onChange={(e) => setDraft(e.target.value)} onBlur={save}
                  onKeyDown={(e) => { if (e.key === "Enter") save(); if (e.key === "Escape") setEditing(null); }} />
              ) : (
                <button className="yr-agent-plan__text" onDoubleClick={() => startEdit(s)} tabIndex={-1} title={mode === "edit" ? "Double-click to rename" : undefined}>{s.label}</button>
              )}
              {mode === "edit" ? (
                editing !== s.id && (
                  <span className="yr-agent-plan__tools">
                    <button className="yr-agent-plan__icon" aria-label={`Rename ${s.label}`} onClick={() => startEdit(s)}><Icon d="M9 2.5 11.5 5 5 11.5H2.5V9Z" /></button>
                    <button className="yr-agent-plan__icon" data-x="" aria-label={`Remove ${s.label}`} onClick={() => remove(s, i)}><Icon d="M3.5 3.5l7 7M10.5 3.5l-7 7" /></button>
                  </span>
                )
              ) : <span className="yr-agent-plan__time">{state === "fail" ? "failed" : ms === null ? "" : fmt(ms)}</span>}
            </li>
          );
        })}
      </ol>
      {mode === "edit" && (
        <form className="yr-agent-plan__add" onSubmit={add}>
          <input value={adding} onChange={(e) => { setAdding(e.target.value); edit(); }} placeholder="Add a step" aria-label="New step" />
          <button className="yr-agent-plan__btn" type="submit" disabled={!adding.trim()}>Add</button>
        </form>
      )}
      <div className="yr-agent-plan__foot">
        <span className="yr-agent-plan__hint">{mode === "edit" ? "Drag the handle or use Space and arrow keys to reorder." : mode === "run" ? "Each step reports its own time." : mode === "failed" ? "Earlier steps keep their results." : `Finished in ${fmt(total)}`}</span>
        {mode === "edit" && <button className="yr-agent-plan__btn" data-primary="" onClick={() => run()} disabled={!steps.length}>Run plan</button>}
        {mode === "failed" && <span style={{ display: "flex", gap: 6 }}>
          <button className="yr-agent-plan__btn" onClick={toEdit}>Edit plan</button>
          <button className="yr-agent-plan__btn" data-primary="" onClick={() => run(failedAt)}>Retry from step {failedAt + 1}</button>
        </span>}
        {mode === "run" && <button className="yr-agent-plan__btn" onClick={stop}>Stop</button>}
        {mode === "done" && <button className="yr-agent-plan__btn" onClick={toEdit}>Edit plan</button>}
      </div>
      <div className="yr-agent-plan__sr" aria-live="assertive">{say}</div>
    </section>
  );
}

const STEPS: PlanItem[] = [
  { id: "1", label: "Pull last quarter's support tickets" },
  { id: "2", label: "Group tickets by product area" },
  { id: "3", label: "Find the five most common complaints" },
  { id: "4", label: "Draft a summary for the product team" },
  { id: "5", label: "Share the draft in #product-feedback" },
];
// Stand-in for real agent work: each step takes a second or two, and stops early when the run is stopped.
// The third step times out on every other attempt, so the demo shows a failure and a retry.
let tries = 0;
const runStep = (_s: PlanItem, i: number, signal: AbortSignal) => new Promise<void>((resolve, reject) => {
  const fail = i === 2 && tries++ % 2 === 0;
  const t = setTimeout(() => (fail ? reject(new Error("search timed out")) : resolve()), fail ? 900 : 1200 + ((i * 7919) % 1600));
  signal.addEventListener("abort", () => { clearTimeout(t); resolve(); });
});

export function Demo() {
  return (
    <div style={{ width: 460, maxWidth: "100%", padding: 8 }}>
      <AgentPlan title="Weekly feedback digest" defaultSteps={STEPS} runStep={runStep} autoRunAfter={3500} />
    </div>
  );
}
