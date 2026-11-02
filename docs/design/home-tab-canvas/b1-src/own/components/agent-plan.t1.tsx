// Agent Plan, template 1: affectUI's Agent Plan (clean style), ported one to one.
// The agent proposes a numbered plan; in draft you drag, rename, remove and add steps, then Run plan turns the list
// into a live checklist with a rail that fills, per-step timers, failure with Retry from here, and a total time.
import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent as ReactPointerEvent } from "react";
import { useReducedMotion } from "../_shared";

export type StepStatus = "pending" | "active" | "done" | "failed" | "skipped";

export type PlanStep = {
  id: string;
  title: string;
  detail?: string;
  tool?: string;
  status?: StepStatus;
  error?: string;
  duration?: number;
};

export type PlanStatus = "draft" | "running" | "done";

export type AgentPlanProps = {
  steps?: PlanStep[];
  defaultSteps?: PlanStep[];
  status?: PlanStatus;
  onChange?: (steps: PlanStep[]) => void;
  onRun?: (steps: PlanStep[]) => void;
  onCancel?: () => void;
  onRetry?: (stepId: string) => void;
  title?: string;
  estimate?: string;
  className?: string;
};

type Drag = { id: string; pointer: number; ids: string[]; from: number; to: number; startY: number; scale: number; dy: number; tops: number[]; heights: number[] };

let counter = 0;
const newId = () => `step-${Date.now().toString(36)}-${(counter++).toString(36)}`;
const RAYS = Array.from({ length: 8 }, (_, i) => i);
const move = <T,>(list: T[], from: number, to: number) => {
  const next = list.slice();
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
};
/** The translateY a row is drawn at right now, mid-transition included. */
const currentY = (el: HTMLElement) => {
  const t = getComputedStyle(el).transform;
  if (!t || t === "none") return 0;
  try {
    return new DOMMatrixReadOnly(t).m42;
  } catch {
    return 0;
  }
};
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : undefined);
const pad2 = (n: number) => String(n).padStart(2, "0");
const long = (s: number) => {
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ${pad2(s % 60)}s`;
  const h = Math.floor(m / 60);
  return h < 24 ? `${h}h ${pad2(m % 60)}m` : `${Math.floor(h / 24)}d ${h % 24}h`;
};
/** Step time: tenths under 10 s. */
const stepTime = (ms?: number) => {
  const s = Math.max(0, num(ms) ?? 0) / 1000;
  return s < 10 ? `${s.toFixed(1)}s` : s < 60 ? `${Math.round(s)}s` : long(Math.round(s));
};
/** Total time: whole seconds, at least 1 s. */
const wholeTime = (ms?: number) => {
  const s = Math.max(1, Math.round((num(ms) ?? 0) / 1000));
  return s < 60 ? `${s}s` : long(s);
};
const count = new Intl.NumberFormat("en");

// One shared 100 ms ticker for every running timer on the page.
const ticker = { subs: new Set<() => void>(), id: 0 };
function useNow(active: boolean) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    const tick = () => setNow(Date.now());
    tick();
    ticker.subs.add(tick);
    ticker.id ||= window.setInterval(() => ticker.subs.forEach((f) => f()), 100);
    return () => {
      ticker.subs.delete(tick);
      if (!ticker.subs.size) {
        window.clearInterval(ticker.id);
        ticker.id = 0;
      }
    };
  }, [active]);
  return now;
}

function Elapsed({ since, whole }: { since?: number; whole?: boolean }) {
  const now = useNow(since !== undefined);
  const ms = since === undefined ? 0 : now - since;
  return <>{whole ? wholeTime(ms) : stepTime(ms)}</>;
}

const LABEL: Record<StepStatus, string> = { pending: "Pending", active: "In progress", done: "Done", failed: "Failed", skipped: "Skipped" };

export function AgentPlan({ steps, defaultSteps = [], status = "draft", onChange, onRun, onCancel, onRetry, title, estimate, className }: AgentPlanProps) {
  const [own, setOwn] = useState(defaultSteps);
  const list = steps ?? own;
  const draft = status === "draft";
  const listRef = useRef(list);
  listRef.current = list;
  const [editing, setEditing] = useState<{ id: string; value: string } | null>(null);
  const editingRef = useRef(editing);
  editingRef.current = editing;
  const [adding, setAdding] = useState("");
  const [removing, setRemoving] = useState<string[]>([]);
  const [dragging, setDragging] = useState<string | null>(null);
  const [announce, setAnnounce] = useState("");
  const [total, setTotal] = useState<number | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const addRef = useRef<HTMLInputElement>(null);
  const rows = useRef(new Map<string, HTMLLIElement>());
  const lastTops = useRef(new Map<string, number>());
  const drag = useRef<Drag | null>(null);
  const focusAfter = useRef<string | null>(null);
  const entering = useRef(new Set<string>());
  const timers = useRef(new Set<number>());
  const startedAt = useRef(new Map<string, number>());
  const took = useRef(new Map<string, number>());
  const runStart = useRef<number | null>(null);
  const lastStatus = useRef(new Map<string, StepStatus>());
  const hintId = useId();
  const reduced = useReducedMotion();
  const later = (fn: () => void, ms: number) => {
    const t = window.setTimeout(() => {
      timers.current.delete(t);
      fn();
    }, ms);
    timers.current.add(t);
  };
  useEffect(() => {
    const set = timers.current;
    return () => set.forEach((t) => window.clearTimeout(t));
  }, []);

  const commit = (next: PlanStep[]) => {
    if (steps === undefined) setOwn(next);
    onChange?.(next);
  };
  // The same text twice in a row would not be read again, so the repeat gets a no-break space.
  const say = (text: string) => setAnnounce((prev) => (prev === text ? `${text} ` : text));

  // FLIP: when the order changes, rows glide from where they were.
  const order = list.map((s) => s.id).join("\n");
  const lastOrder = useRef(order);
  useLayoutEffect(() => {
    const changed = lastOrder.current !== order;
    lastOrder.current = order;
    const tops = new Map<string, number>();
    const animate = changed && !reduced;
    rows.current.forEach((el, id) => {
      const top = el.offsetTop;
      tops.set(id, top);
      if (!changed) return;
      const before = lastTops.current.get(id);
      if (animate && before !== undefined && before !== top) {
        el.style.transition = "none";
        el.style.transform = `translateY(${before - top}px)`;
        el.getBoundingClientRect();
      }
      el.style.transition = "";
      el.style.transform = "";
    });
    lastTops.current = tops;
    if (focusAfter.current) {
      const el = rows.current.get(focusAfter.current);
      focusAfter.current = null;
      if (el && document.activeElement !== el) el.focus();
    }
  });

  const lastPlanStatus = useRef(status);
  useLayoutEffect(() => {
    const before = lastPlanStatus.current;
    lastPlanStatus.current = status;
    if (status === "running" && (runStart.current === null || before === "done")) runStart.current = Date.now();
    if (status === "draft") {
      runStart.current = null;
      setTotal(null);
    }
    if (status === "done") {
      const sum = listRef.current.reduce((s, step) => s + (num(step.duration) ?? took.current.get(step.id) ?? 0), 0);
      setTotal(runStart.current === null ? sum : Date.now() - runStart.current);
    }
  }, [status]);
  useLayoutEffect(() => {
    list.forEach((step) => {
      const s = step.status ?? "pending";
      if (s === "active") {
        if (!startedAt.current.has(step.id)) startedAt.current.set(step.id, Date.now());
      } else if (startedAt.current.has(step.id)) {
        if (s === "done") took.current.set(step.id, Date.now() - startedAt.current.get(step.id)!);
        startedAt.current.delete(step.id);
      }
      if (s === "pending") took.current.delete(step.id);
    });
  });
  useEffect(() => {
    const lines: string[] = [];
    list.forEach((step, i) => {
      const s = step.status ?? "pending";
      const before = lastStatus.current.get(step.id);
      if (!draft && before !== undefined && before !== s) {
        if (s === "done") lines.push(`Step ${i + 1} done: ${step.title}`);
        if (s === "failed") lines.push(`Step ${i + 1} failed: ${step.title}${step.error ? `. ${step.error}` : ""}`);
        if (s === "skipped") lines.push(`Step ${i + 1} skipped`);
      }
      lastStatus.current.set(step.id, s);
    });
    if (lines.length) say(lines.join(". "));
  });
  useEffect(() => {
    if (status === "running") say("Running plan");
    if (status === "done" && total !== null) say(`Plan done in ${wholeTime(total)}`);
  }, [status, total]);
  useEffect(() => {
    if (!draft) {
      setEditing(null);
      setAdding("");
    }
  }, [draft]);

  const focusStep = (id?: string) => {
    if (id) rows.current.get(id)?.focus();
    else addRef.current?.focus();
  };
  const moveBy = (id: string, by: number) => {
    const cur = listRef.current;
    const from = cur.findIndex((s) => s.id === id);
    const to = from + by;
    if (from < 0 || to < 0 || to >= cur.length) return;
    focusAfter.current = id;
    commit(move(cur, from, to));
    say(`Moved “${cur[from].title}” to position ${to + 1} of ${cur.length}`);
  };
  const remove = (id: string) => {
    if (!draft || removing.includes(id)) return;
    const cur = listRef.current;
    const i = cur.findIndex((s) => s.id === id);
    if (i < 0) return;
    const el = rows.current.get(id);
    if (el?.contains(document.activeElement)) focusStep((cur[i + 1] ?? cur[i - 1])?.id);
    say(`Removed “${cur[i].title}”`);
    if (!el || reduced) {
      commit(cur.filter((s) => s.id !== id));
      return;
    }
    // Pin the height so the row can collapse to 0 before it leaves the list.
    el.style.height = `${el.offsetHeight}px`;
    el.getBoundingClientRect();
    setRemoving((r) => [...r, id]);
    later(() => {
      el.style.height = "";
      setRemoving((r) => r.filter((x) => x !== id));
      commit(listRef.current.filter((s) => s.id !== id));
    }, 260);
  };
  const startEdit = (id: string) => {
    if (!draft) return;
    const step = listRef.current.find((s) => s.id === id);
    if (step) setEditing({ id, value: step.title });
  };
  const endEdit = (save: boolean, refocus = false) => {
    const e = editingRef.current;
    if (!e) return;
    editingRef.current = null;
    setEditing(null);
    if (refocus) focusAfter.current = e.id;
    const value = e.value.trim();
    const step = listRef.current.find((s) => s.id === e.id);
    if (save && step && value && value !== step.title) {
      commit(listRef.current.map((s) => (s.id === e.id ? { ...s, title: value } : s)));
      say(`Renamed to “${value}”`);
    }
  };
  const add = () => {
    const text = adding.trim();
    if (!text) return;
    const id = newId();
    entering.current.add(id);
    commit([...listRef.current, { id, title: text }]);
    setAdding("");
    say(`Added “${text}” as step ${listRef.current.length + 1}`);
  };
  const onStepKey = (e: KeyboardEvent<HTMLLIElement>, id: string) => {
    if (!draft || e.target !== e.currentTarget) return;
    const cur = listRef.current;
    const i = cur.findIndex((s) => s.id === id);
    if (e.altKey && (e.key === "ArrowUp" || e.key === "ArrowDown")) {
      e.preventDefault();
      moveBy(id, e.key === "ArrowUp" ? -1 : 1);
    } else if (e.key === "ArrowUp" || e.key === "ArrowDown") {
      e.preventDefault();
      const next = cur[i + (e.key === "ArrowUp" ? -1 : 1)];
      if (next) focusStep(next.id);
      else if (e.key === "ArrowDown") addRef.current?.focus();
    } else if (e.key === "Enter" || e.key === "F2") {
      e.preventDefault();
      startEdit(id);
    } else if (e.key === "Delete" || e.key === "Backspace") {
      e.preventDefault();
      remove(id);
    }
  };
  const dragStart = (e: ReactPointerEvent<HTMLSpanElement>, id: string) => {
    if (!draft || e.button !== 0 || editingRef.current || removing.length) return;
    const ids = listRef.current.map((s) => s.id);
    const els = ids.map((x) => rows.current.get(x));
    if (els.some((el) => !el)) return;
    const all = els as HTMLLIElement[];
    const from = ids.indexOf(id);
    const row = all[from];
    // Inside a scaled preview the pointer moves in screen pixels; rows move in layout pixels.
    const scale = row.offsetHeight ? row.getBoundingClientRect().height / row.offsetHeight : 1;
    e.preventDefault();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {}
    drag.current = { id, pointer: e.pointerId, ids, from, to: from, startY: e.clientY, scale: scale || 1, dy: 0, tops: all.map((el) => el.offsetTop), heights: all.map((el) => el.offsetHeight) };
    setDragging(id);
  };
  const dragMove = (e: ReactPointerEvent<HTMLSpanElement>) => {
    const d = drag.current;
    if (!d || d.pointer !== e.pointerId) return;
    const last = d.ids.length - 1;
    const min = d.tops[0] - d.tops[d.from];
    const max = d.tops[last] + d.heights[last] - (d.tops[d.from] + d.heights[d.from]);
    d.dy = Math.min(max, Math.max(min, (e.clientY - d.startY) / d.scale));
    rows.current.get(d.id)?.style.setProperty("transform", `translateY(${d.dy}px)`);
    const middle = d.tops[d.from] + d.dy + d.heights[d.from] / 2;
    let to = 0;
    d.ids.forEach((_, i) => {
      if (i !== d.from && d.tops[i] + d.heights[i] / 2 < middle) to++;
    });
    if (to === d.to) return;
    d.to = to;
    const h = d.heights[d.from];
    d.ids.forEach((id, i) => {
      if (i === d.from) return;
      const shift = d.from < to && i > d.from && i <= to ? -h : to < d.from && i >= to && i < d.from ? h : 0;
      const el = rows.current.get(id);
      if (el) el.style.transform = shift ? `translateY(${shift}px)` : "";
    });
  };
  const dragEnd = (e: ReactPointerEvent<HTMLSpanElement>) => {
    const d = drag.current;
    if (!d || d.pointer !== e.pointerId) return;
    drag.current = null;
    setDragging(null);
    if (d.to === d.from) {
      const el = rows.current.get(d.id);
      if (el) el.style.transform = "";
      return;
    }
    // Rows glide from where they are drawn now into their new place.
    rows.current.forEach((el, id) => {
      lastTops.current.set(id, el.offsetTop + currentY(el));
      el.style.transition = "none";
      el.style.transform = "";
    });
    const cur = listRef.current;
    const step = cur.find((s) => s.id === d.id);
    commit(move(cur, d.from, d.to));
    requestAnimationFrame(() => rows.current.forEach((el) => (el.style.transition = "")));
    if (step) say(`Moved “${step.title}” to position ${d.to + 1} of ${cur.length}`);
  };

  const n = list.length;
  const stateOf = (s: PlanStep) => s.status ?? "pending";
  const active = list.findIndex((s) => stateOf(s) === "active");
  const failed = list.findIndex((s) => stateOf(s) === "failed");
  const finished = list.filter((s) => stateOf(s) === "done" || stateOf(s) === "skipped").length;
  let phase = "draft";
  let statusText = "";
  if (status === "done") {
    phase = "done";
    statusText = `Done in ${wholeTime(total ?? 0)}`;
  } else if (status === "running") {
    if (failed >= 0 && active < 0) {
      phase = "failed";
      statusText = `Stopped · step ${count.format(failed + 1)} failed`;
    } else {
      phase = "running";
      statusText = `Running · ${count.format(active >= 0 ? active + 1 : Math.min(finished + 1, n))} of ${count.format(n)}`;
    }
  }

  return (
    <div ref={rootRef} className={["ui-plc", className].filter(Boolean).join(" ")} data-status={status} data-dragging={dragging ? "" : undefined}>
      <style href="ui-agent-plan-clean" precedence="default">{CSS}</style>
      <div className="ui-plc__card">
        <div className="ui-plc__head">
          <div className="ui-plc__meta">
            <span className="ui-plc__state">
              <span className="ui-plc__state-icon" aria-hidden="true">
                <svg viewBox="0 0 16 16">
                  <path d="M6.5 4.5h7M6.5 8h7M6.5 11.5h7" />
                  <circle cx="3.25" cy="4.5" r=".6" />
                  <circle cx="3.25" cy="8" r=".6" />
                  <circle cx="3.25" cy="11.5" r=".6" />
                </svg>
              </span>
              <span className="ui-plc__state-label">
                Plan · {count.format(n)} {n === 1 ? "step" : "steps"}
              </span>
            </span>
            {draft && estimate ? (
              <span className="ui-plc__estimate" title={estimate}>
                <svg viewBox="0 0 16 16" aria-hidden="true">
                  <circle cx="8" cy="8" r="6" />
                  <path d="M8 5v3.2l2 1.3" />
                </svg>
                <span>
                  <span className="ui-plc__sr">Estimated time </span>
                  {estimate}
                </span>
              </span>
            ) : null}
          </div>
          {title && <h3 className="ui-plc__title" dir="auto">{title}</h3>}
        </div>
        <p id={hintId} className="ui-plc__sr">Press Enter to rename, Alt plus arrow keys to move, Delete to remove.</p>
        <ol className="ui-plc__list" aria-label={title ? `Plan: ${title}` : "Plan"}>
          {list.map((step, i) => {
            const s = stateOf(step);
            const isEditing = draft && editing?.id === step.id;
            const time = num(step.duration) ?? took.current.get(step.id);
            const since = startedAt.current.get(step.id);
            return (
              <li
                key={step.id}
                ref={(el) => {
                  if (el) rows.current.set(step.id, el);
                  return () => {
                    rows.current.delete(step.id);
                  };
                }}
                className="ui-plc__step"
                data-step={draft ? undefined : s}
                data-dragging={dragging === step.id ? "" : undefined}
                data-removing={removing.includes(step.id) ? "" : undefined}
                data-enter={entering.current.has(step.id) ? "" : undefined}
                onAnimationEnd={(e) => {
                  if (e.target === e.currentTarget) entering.current.delete(step.id);
                }}
                tabIndex={draft && !isEditing ? 0 : undefined}
                aria-describedby={draft ? hintId : undefined}
                aria-current={s === "active" && !draft ? "step" : undefined}
                onKeyDown={(e) => onStepKey(e, step.id)}
              >
                {draft && (
                  <span className="ui-plc__grip" aria-hidden="true" title="Drag to reorder" onPointerDown={(e) => dragStart(e, step.id)} onPointerMove={dragMove} onPointerUp={dragEnd} onPointerCancel={dragEnd}>
                    <svg viewBox="0 0 16 16">
                      <circle cx="6" cy="4" r="1.1" />
                      <circle cx="10" cy="4" r="1.1" />
                      <circle cx="6" cy="8" r="1.1" />
                      <circle cx="10" cy="8" r="1.1" />
                      <circle cx="6" cy="12" r="1.1" />
                      <circle cx="10" cy="12" r="1.1" />
                    </svg>
                  </span>
                )}
                <span className="ui-plc__marker" aria-hidden="true">
                  {draft || s === "pending" ? (
                    <span className="ui-plc__num">{i + 1}</span>
                  ) : s === "active" ? (
                    <Spinner />
                  ) : s === "done" ? (
                    <svg viewBox="0 0 16 16" className="ui-plc__mark">
                      <path d="M4.2 8.4 6.8 11l5-5.6" pathLength={1} className="ui-plc__draw" />
                    </svg>
                  ) : s === "failed" ? (
                    <svg viewBox="0 0 16 16" className="ui-plc__mark">
                      <path d="M8 4.2v4.4M8 11.6h.01" />
                    </svg>
                  ) : (
                    <svg viewBox="0 0 16 16" className="ui-plc__mark">
                      <path d="M5 8h6" />
                    </svg>
                  )}
                </span>
                <div className="ui-plc__main">
                  {isEditing ? (
                    <input
                      className="ui-plc__edit"
                      dir="auto"
                      value={editing!.value}
                      aria-label={`Rename step ${i + 1}`}
                      autoFocus
                      onFocus={(e) => e.currentTarget.select()}
                      onChange={(e) => setEditing({ id: step.id, value: e.target.value })}
                      onBlur={() => endEdit(true)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          endEdit(true, true);
                        } else if (e.key === "Escape") {
                          e.preventDefault();
                          e.stopPropagation();
                          endEdit(false, true);
                        }
                      }}
                    />
                  ) : (
                    <span className="ui-plc__name" dir="auto" onDoubleClick={() => startEdit(step.id)}>
                      {step.title}
                    </span>
                  )}
                  {(step.detail || step.tool) && (
                    <span className="ui-plc__sub">
                      {step.detail && <span className="ui-plc__detail" dir="auto">{step.detail}</span>}
                      {step.tool && <code className="ui-plc__tool" title={step.tool}>{step.tool}</code>}
                    </span>
                  )}
                  {!draft && <span className="ui-plc__sr">, {LABEL[s]}</span>}
                  {!draft && s === "failed" && (
                    <span className="ui-plc__fail">
                      <span className="ui-plc__error" dir="auto">{step.error ?? "This step failed"}</span>
                      {onRetry && (
                        <button type="button" className="ui-plc__retry" onClick={() => onRetry(step.id)}>
                          <svg viewBox="0 0 16 16" aria-hidden="true">
                            <path d="M13 8a5 5 0 1 1-1.6-3.7" />
                            <path d="M13 3v2.6h-2.6" />
                          </svg>
                          Retry from here
                        </button>
                      )}
                    </span>
                  )}
                </div>
                <span className="ui-plc__aside">
                  {draft ? (
                    <button type="button" className="ui-plc__remove" aria-label={`Remove step ${i + 1}: ${step.title}`} onClick={() => remove(step.id)}>
                      <svg viewBox="0 0 16 16" aria-hidden="true">
                        <path d="M4.5 4.5l7 7M11.5 4.5l-7 7" />
                      </svg>
                    </button>
                  ) : s === "active" ? (
                    <span className="ui-plc__time" aria-hidden="true">
                      <Elapsed since={since} />
                    </span>
                  ) : s === "done" && time !== undefined ? (
                    <span className="ui-plc__time ui-plc__time--done">
                      <span className="ui-plc__sr">took </span>
                      {stepTime(time)}
                    </span>
                  ) : s === "skipped" ? (
                    <span className="ui-plc__time" aria-hidden="true">Skipped</span>
                  ) : null}
                </span>
                {i < n - 1 && <span className="ui-plc__rail" aria-hidden="true" />}
              </li>
            );
          })}
        </ol>
        <div className="ui-plc__tail" inert={!draft}>
          <div className="ui-plc__tail-inner">
            <label className="ui-plc__add">
              <span className="ui-plc__add-icon" aria-hidden="true">
                <svg viewBox="0 0 16 16">
                  <path d="M8 4.5v7M4.5 8h7" />
                </svg>
              </span>
              <input
                ref={addRef}
                value={adding}
                placeholder="Add step"
                aria-label="Add a step at the end"
                enterKeyHint="done"
                onChange={(e) => setAdding(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    add();
                  } else if (e.key === "Escape") setAdding("");
                  else if (e.key === "ArrowUp" && !adding) {
                    const last = listRef.current[listRef.current.length - 1];
                    if (last) {
                      e.preventDefault();
                      focusStep(last.id);
                    }
                  }
                }}
              />
            </label>
          </div>
        </div>
        <div key={phase} className="ui-plc__foot" data-phase={phase}>
          {phase === "draft" ? (
            <>
              <span className="ui-plc__hint" aria-hidden="true">Drag to reorder · double-click to rename</span>
              <span className="ui-plc__actions">
                {onCancel && (
                  <button type="button" className="ui-plc__btn ui-plc__btn--secondary" onClick={onCancel}>
                    Cancel
                  </button>
                )}
                <button type="button" className="ui-plc__btn ui-plc__btn--primary ui-plc__run" disabled={!n} onClick={() => onRun?.(listRef.current)}>
                  Run plan
                  <svg viewBox="0 0 16 16" aria-hidden="true">
                    <path d="M5.5 3.8v8.4L12 8z" />
                  </svg>
                </button>
              </span>
            </>
          ) : (
            <>
              <span className="ui-plc__status">
                <span className="ui-plc__status-icon" aria-hidden="true">
                  {phase === "running" ? (
                    <Spinner />
                  ) : phase === "done" ? (
                    <svg viewBox="0 0 16 16" className="ui-plc__badge">
                      <circle cx="8" cy="8" r="7" />
                      <path d="M5.2 8.2 7.1 10l3.7-4" pathLength={1} className="ui-plc__draw" />
                    </svg>
                  ) : (
                    <svg viewBox="0 0 16 16" className="ui-plc__badge">
                      <circle cx="8" cy="8" r="7" />
                      <path d="M8 4.8v3.8M8 11.2h.01" />
                    </svg>
                  )}
                </span>
                <span className={phase === "running" ? "ui-plc__status-label ui-plc__shimmer" : "ui-plc__status-label"} data-text={statusText}>
                  {statusText}
                </span>
              </span>
              {phase === "running" ? (
                <span className="ui-plc__elapsed" aria-hidden="true">
                  <Elapsed since={runStart.current ?? undefined} whole />
                </span>
              ) : phase === "done" && onRun ? (
                <span className="ui-plc__actions">
                  <button type="button" className="ui-plc__btn ui-plc__btn--secondary ui-plc__again" onClick={() => onRun(listRef.current)}>
                    <svg viewBox="0 0 16 16" aria-hidden="true">
                      <path d="M13 8a5 5 0 1 1-1.6-3.7" />
                      <path d="M13 3v2.6h-2.6" />
                    </svg>
                    Run again
                  </button>
                </span>
              ) : null}
            </>
          )}
        </div>
      </div>
      <p className="ui-plc__sr" role="status" aria-live="polite">{announce}</p>
    </div>
  );
}

function Spinner() {
  return (
    <svg className="ui-plc__spinner" viewBox="0 0 16 16">
      {RAYS.map((i) => (
        <line key={i} x1="8" y1="1.75" x2="8" y2="4.75" transform={`rotate(${i * 45} 8 8)`} style={{ animationDelay: `${(i - 8) * 100}ms` }} />
      ))}
    </svg>
  );
}

const CSS = `.ui-plc{--ui-plc-card: #ffffff;--ui-plc-ink: rgba(0, 0, 0, 0.88);--ui-plc-strong: #000000;--ui-plc-text: rgba(0, 0, 0, 0.61);--ui-plc-muted: rgba(0, 0, 0, 0.45);--ui-plc-faint: rgba(0, 0, 0, 0.27);--ui-plc-icon: rgba(0, 0, 0, 0.447);--ui-plc-line: rgba(0, 0, 0, 0.06);--ui-plc-ring: rgba(0, 0, 0, 0.1);--ui-plc-rail: rgba(0, 0, 0, 0.08);--ui-plc-fill: rgba(0, 0, 0, 0.06);--ui-plc-wash: rgba(0, 0, 0, 0.03);--ui-plc-chip: rgba(0, 0, 0, 0.045);--ui-plc-accent: rgba(0, 96, 226, 0.765);--ui-plc-on-accent: #ffffff;--ui-plc-red: #e5484d;--ui-plc-red-bg: rgba(229, 72, 77, 0.08);--ui-plc-primary: rgba(0, 0, 0, 0.88);--ui-plc-primary-hover: rgba(0, 0, 0, 0.78);--ui-plc-on-primary: #fcfcfc;--ui-plc-raise-hover: #fafafa;--ui-plc-shine: rgba(255, 255, 255, 0.82);--ui-plc-shadow: 0 0 0 0.5px rgba(0, 0, 0, 0.06), 0 1px 1px -1px rgba(0, 0, 0, 0.1), 0 1px 2px 0 rgba(0, 0, 0, 0.05);--ui-plc-shadow-pop: 0 0 0 0.5px rgba(0, 0, 0, 0.08), 0 12px 28px -10px rgba(0, 0, 0, 0.16), 0 1px 2px 0 rgba(0, 0, 0, 0.05);--ui-plc-focus: rgba(0, 96, 226, 0.35);--ui-plc-edit-glow: rgba(0, 96, 226, 0.1);--ui-plc-ease: cubic-bezier(0.22, 1, 0.36, 1);--ui-plc-inset: 30px;container-type: inline-size;position: relative;box-sizing: border-box;display: grid;grid-template-columns: minmax(0, 1fr);width: 100%;max-width: 440px;color: var(--ui-plc-ink);font-family: "Inter", "InterVariable", ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;font-size: 13px;font-weight: 400;line-height: 20px;text-align: left;-webkit-font-smoothing: antialiased}.ui-plc__card{position: relative;border-radius: 10px;background: var(--ui-plc-card);box-shadow: var(--ui-plc-shadow)}.ui-plc:not([data-status="draft"]){--ui-plc-inset: 10px}.ui-plc[data-dragging]{cursor: grabbing;user-select: none;-webkit-user-select: none}.ui-plc *, .ui-plc *::before, .ui-plc *::after{box-sizing: border-box}.ui-plc svg{display: block;width: 100%;height: 100%;overflow: visible}:where(.ui-plc) button{margin: 0;padding: 0;border: 0;background: none;font: inherit;letter-spacing: inherit;color: inherit;cursor: pointer}.ui-plc__sr{position: absolute;width: 1px;height: 1px;margin: -1px;padding: 0;overflow: hidden;clip: rect(0 0 0 0);white-space: nowrap;border: 0}.ui-plc__head{display: grid;grid-template-columns: minmax(0, 1fr);gap: 4px;padding: 16px 16px 10px}.ui-plc__meta{display: flex;align-items: center;gap: 10px;min-height: 16px;font-size: 12px;line-height: 16px;color: var(--ui-plc-muted)}.ui-plc__state{display: inline-flex;align-items: center;gap: 6px;flex: none}.ui-plc__state-label{overflow: hidden;text-overflow: ellipsis;white-space: nowrap;font-variant-numeric: tabular-nums}.ui-plc__state-icon{flex: none;width: 16px;height: 16px;color: var(--ui-plc-icon);fill: none;stroke: currentColor;stroke-width: 1.1;stroke-linecap: round;stroke-linejoin: round}.ui-plc__state-icon circle[r=".6"]{fill: currentColor}.ui-plc__estimate{display: inline-flex;align-items: center;min-width: 0;gap: 6px;margin-left: auto;white-space: nowrap;font-variant-numeric: tabular-nums}.ui-plc__estimate > span{overflow: hidden;text-overflow: ellipsis}.ui-plc__estimate svg{flex: none;width: 16px;height: 16px;color: var(--ui-plc-icon);fill: none;stroke: currentColor;stroke-width: 1.1;stroke-linecap: round;stroke-linejoin: round}.ui-plc__title{margin: 0;color: var(--ui-plc-strong);font-size: 15px;font-weight: 500;line-height: 24px;text-wrap: balance;overflow-wrap: anywhere;text-align: start}.ui-plc__list{position: relative;margin: 0;padding: 0 6px 6px;list-style: none}.ui-plc__step{position: relative;display: grid;grid-template-columns: 20px minmax(0, 1fr) auto;column-gap: 10px;align-items: start;padding: 8px 10px 8px var(--ui-plc-inset);border-radius: 6px;outline: none;transition: transform 420ms var(--ui-plc-ease), padding 420ms var(--ui-plc-ease), height 260ms var(--ui-plc-ease), opacity 180ms ease, background-color 140ms ease, box-shadow 200ms ease}.ui-plc[data-status="draft"] .ui-plc__step:hover{background: var(--ui-plc-wash)}.ui-plc__step:focus-visible{outline: 2px solid var(--ui-plc-focus);outline-offset: 0}.ui-plc__step[data-dragging]{z-index: 2;background: var(--ui-plc-card) !important;box-shadow: var(--ui-plc-shadow-pop);transition: background-color 140ms ease, box-shadow 200ms ease}.ui-plc__step[data-removing]{height: 0 !important;padding-top: 0;padding-bottom: 0;overflow: hidden;opacity: 0;pointer-events: none}.ui-plc__step[data-enter]{animation: ui-plc-enter 380ms var(--ui-plc-ease) both}.ui-plc__grip{position: absolute;top: 8px;left: 6px;display: grid;place-items: center;width: 18px;height: 20px;border-radius: 5px;color: var(--ui-plc-faint);fill: currentColor;cursor: grab;touch-action: none;opacity: 0;transition: opacity 140ms ease, color 140ms ease, background-color 140ms ease}.ui-plc__grip svg{width: 16px;height: 16px}.ui-plc__step:hover .ui-plc__grip, .ui-plc__step:focus-visible .ui-plc__grip, .ui-plc__step[data-dragging] .ui-plc__grip{opacity: 1}.ui-plc__grip:hover, .ui-plc__step[data-dragging] .ui-plc__grip{color: var(--ui-plc-icon);background: var(--ui-plc-fill)}.ui-plc__step[data-dragging] .ui-plc__grip{cursor: grabbing}.ui-plc__marker{position: relative;z-index: 1;display: grid;place-items: center;width: 20px;height: 20px;border-radius: 50%;background: var(--ui-plc-card);box-shadow: inset 0 0 0 0.5px var(--ui-plc-ring), 0 1px 1px -1px rgba(0, 0, 0, 0.1);color: var(--ui-plc-muted);font-size: 11px;font-weight: 500;line-height: 1;font-variant-numeric: tabular-nums;transition: background-color 320ms ease, color 320ms ease, box-shadow 320ms ease}.ui-plc__marker > *{grid-area: 1 / 1;animation: ui-plc-pop 360ms var(--ui-plc-ease) both}.ui-plc__num{animation: none !important}.ui-plc__marker .ui-plc__spinner{width: 14px;height: 14px}.ui-plc__mark{width: 12px !important;height: 12px !important;fill: none;stroke: currentColor;stroke-width: 1.6;stroke-linecap: round;stroke-linejoin: round}.ui-plc__step[data-step="active"] .ui-plc__marker{box-shadow: none;color: var(--ui-plc-accent)}.ui-plc__step[data-step="done"] .ui-plc__marker{background: var(--ui-plc-accent);box-shadow: none;color: var(--ui-plc-on-accent)}.ui-plc__step[data-step="failed"] .ui-plc__marker{background: var(--ui-plc-red-bg);box-shadow: none;color: var(--ui-plc-red)}.ui-plc__step[data-step="skipped"] .ui-plc__marker{box-shadow: none;outline: 1px dashed var(--ui-plc-faint);outline-offset: -1px}.ui-plc__draw{stroke-dasharray: 1;stroke-dashoffset: 1;animation: ui-plc-draw 420ms var(--ui-plc-ease) 80ms forwards}.ui-plc__spinner line{stroke: currentColor;stroke-width: 1.4;stroke-linecap: round;opacity: 0.18;animation: ui-plc-ray 800ms linear infinite}.ui-plc__main{display: grid;gap: 2px;min-width: 0}.ui-plc__name{color: var(--ui-plc-ink);font-weight: 500;overflow-wrap: anywhere;text-align: start;transition: color 300ms ease}.ui-plc[data-status="draft"] .ui-plc__name{cursor: text}.ui-plc__step[data-step="pending"] .ui-plc__name{color: var(--ui-plc-text)}.ui-plc__step[data-step="skipped"] .ui-plc__name{color: var(--ui-plc-muted);text-decoration: line-through;text-decoration-color: var(--ui-plc-faint)}.ui-plc__sub{display: flex;flex-wrap: wrap;align-items: center;gap: 4px 8px;min-width: 0;color: var(--ui-plc-muted);font-size: 12px;line-height: 16px}.ui-plc__detail{min-width: 0;overflow-wrap: anywhere;white-space: pre-line;text-align: start}.ui-plc__tool{padding: 0 5px;border-radius: 5px;background: var(--ui-plc-chip);color: var(--ui-plc-text);font-family: ui-monospace, "SF Mono", Menlo, monospace;font-size: 11px;line-height: 16px;letter-spacing: 0;white-space: nowrap;max-width: 100%;overflow: hidden;text-overflow: ellipsis}.ui-plc__edit{width: calc(100% + 14px);height: 28px;margin: -4px -7px;padding: 0 6px;border: 0;border-radius: 6px;background: var(--ui-plc-card);box-shadow: 0 0 0 0.5px var(--ui-plc-focus), 0 0 0 3px var(--ui-plc-edit-glow);color: var(--ui-plc-ink);font: inherit;font-weight: 500;letter-spacing: inherit;outline: none}.ui-plc__fail{display: grid;justify-items: start;gap: 8px;margin-top: 4px;animation: ui-plc-fade 360ms var(--ui-plc-ease) both}.ui-plc__error{color: var(--ui-plc-red);font-size: 12px;line-height: 16px;overflow-wrap: anywhere;white-space: pre-line;text-align: start}.ui-plc__retry, .ui-plc__btn{display: inline-flex;align-items: center;gap: 6px;height: 28px;padding: 0 10px;border-radius: 6px;font-size: 13px;font-weight: 500;white-space: nowrap;transition: background-color 140ms ease, opacity 140ms ease, transform 160ms var(--ui-plc-ease)}.ui-plc__retry, .ui-plc__btn--secondary{background: var(--ui-plc-card);box-shadow: var(--ui-plc-shadow);color: var(--ui-plc-strong)}.ui-plc__retry, .ui-plc__again{padding: 0 10px 0 8px}.ui-plc__retry svg, .ui-plc__btn--secondary svg{width: 16px;height: 16px;color: var(--ui-plc-icon);fill: none;stroke: currentColor;stroke-width: 1.1;stroke-linecap: round;stroke-linejoin: round}.ui-plc__retry:hover, .ui-plc__btn--secondary:hover{background: var(--ui-plc-raise-hover)}.ui-plc__retry:active, .ui-plc__btn:active{transform: scale(0.97)}.ui-plc__aside{display: flex;align-items: center;min-height: 20px;color: var(--ui-plc-muted);font-size: 12px;font-variant-numeric: tabular-nums;white-space: nowrap}.ui-plc__time{animation: ui-plc-fade 300ms ease both}.ui-plc__step[data-step="active"] .ui-plc__time{color: var(--ui-plc-ink)}.ui-plc__remove{display: grid;place-items: center;width: 28px;height: 28px;margin: -4px -6px -4px 0;border-radius: 6px;color: var(--ui-plc-icon);fill: none;stroke: currentColor;stroke-width: 1.1;stroke-linecap: round;opacity: 0;transition: opacity 140ms ease, color 140ms ease, background-color 140ms ease}.ui-plc__remove svg{width: 16px;height: 16px}.ui-plc__step:hover .ui-plc__remove, .ui-plc__step:focus-visible .ui-plc__remove, .ui-plc__remove:focus-visible{opacity: 1}.ui-plc__remove:hover{color: var(--ui-plc-ink);background: var(--ui-plc-wash)}.ui-plc__remove:focus-visible, .ui-plc__retry:focus-visible, .ui-plc__btn:focus-visible{outline: 2px solid var(--ui-plc-focus);outline-offset: 1px}.ui-plc__rail{position: absolute;top: 31px;bottom: -5px;left: calc(var(--ui-plc-inset) + 9.5px);width: 1px;overflow: hidden;background: var(--ui-plc-rail);opacity: 0;pointer-events: none;transition: opacity 300ms ease}.ui-plc:not([data-status="draft"]) .ui-plc__rail{opacity: 1;transition-delay: 240ms}.ui-plc__rail::after{content: "";position: absolute;inset: 0;background: var(--ui-plc-accent);transform: scaleY(0);transform-origin: top;transition: transform 560ms var(--ui-plc-ease)}.ui-plc__step[data-step="done"] .ui-plc__rail::after, .ui-plc__step[data-step="skipped"] .ui-plc__rail::after{transform: scaleY(1)}.ui-plc__tail{display: grid;grid-template-rows: 1fr;transition: grid-template-rows 420ms var(--ui-plc-ease), opacity 260ms ease}.ui-plc:not([data-status="draft"]) .ui-plc__tail{grid-template-rows: 0fr;opacity: 0}.ui-plc__tail-inner{min-height: 0;overflow: hidden}.ui-plc__add{display: grid;grid-template-columns: 20px minmax(0, 1fr);column-gap: 10px;align-items: center;margin: -4px 6px 8px;padding: 6px 10px 6px var(--ui-plc-inset);border-radius: 6px;cursor: text;transition: background-color 140ms ease}.ui-plc__add:hover, .ui-plc__add:focus-within{background: var(--ui-plc-wash)}.ui-plc__add-icon{display: grid;place-items: center;width: 20px;height: 20px;color: var(--ui-plc-icon);fill: none;stroke: currentColor;stroke-width: 1.1;stroke-linecap: round}.ui-plc__add-icon svg{width: 16px;height: 16px}.ui-plc__add input{width: 100%;min-width: 0;height: 20px;padding: 0;border: 0;background: none;color: var(--ui-plc-ink);font: inherit;letter-spacing: inherit;outline: none}.ui-plc__add input::placeholder{color: var(--ui-plc-faint);opacity: 1}.ui-plc__foot{display: flex;align-items: center;gap: 12px;min-height: 48px;padding: 0 10px 0 16px;border-top: 0.5px solid var(--ui-plc-line);color: var(--ui-plc-muted);font-size: 12px;line-height: 16px}.ui-plc__foot > *{animation: ui-plc-fade 320ms var(--ui-plc-ease) both}.ui-plc__hint{min-width: 0;overflow: hidden;text-overflow: ellipsis;white-space: nowrap}.ui-plc__actions{display: flex;flex: none;gap: 8px;margin-left: auto}.ui-plc__btn--primary{padding: 0 8px 0 10px;background: var(--ui-plc-primary);color: var(--ui-plc-on-primary)}.ui-plc__btn--primary:hover{background: var(--ui-plc-primary-hover)}.ui-plc__btn--primary:disabled{opacity: 0.4;cursor: default;transform: none}.ui-plc__btn--primary svg{width: 16px;height: 16px;fill: currentColor}.ui-plc__status{display: inline-flex;align-items: center;gap: 8px;min-width: 0;color: var(--ui-plc-ink);font-size: 13px;line-height: 20px}.ui-plc__status-icon{flex: none;width: 16px;height: 16px;color: var(--ui-plc-accent)}.ui-plc__status-icon .ui-plc__spinner{width: 14px;height: 14px;margin: 1px}.ui-plc__badge circle{fill: currentColor}.ui-plc__badge path{fill: none;stroke: var(--ui-plc-on-accent);stroke-width: 1.4;stroke-linecap: round;stroke-linejoin: round}.ui-plc__foot[data-phase="failed"] .ui-plc__status-icon{color: var(--ui-plc-red-bg)}.ui-plc__foot[data-phase="failed"] .ui-plc__badge path{stroke: var(--ui-plc-red);stroke-width: 1.6}.ui-plc__foot[data-phase="failed"] .ui-plc__status{color: var(--ui-plc-red)}.ui-plc__status-label{position: relative;overflow: hidden;text-overflow: ellipsis;white-space: nowrap;font-variant-numeric: tabular-nums}.ui-plc__foot[data-phase="done"] .ui-plc__status-label{font-weight: 500}.ui-plc__shimmer{color: var(--ui-plc-muted)}.ui-plc__shimmer::after{content: attr(data-text);content: attr(data-text) / "";position: absolute;inset: 0;white-space: nowrap;color: transparent;background: linear-gradient(90deg, transparent 38%, var(--ui-plc-shine) 50%, transparent 62%) 100% 0 / 300% 100% no-repeat;-webkit-background-clip: text;background-clip: text;animation: ui-plc-sweep 1.6s linear infinite;pointer-events: none}.ui-plc__elapsed{margin-left: auto;padding-right: 6px;color: var(--ui-plc-faint);font-variant-numeric: tabular-nums;white-space: nowrap}@media (hover: none){.ui-plc__grip, .ui-plc__remove{opacity: 1}}@media (pointer: coarse){.ui-plc__foot{min-height: 56px}.ui-plc__btn, .ui-plc__retry{height: 36px}.ui-plc__remove{width: 36px;height: 36px;margin: -8px -10px -8px 0}.ui-plc__grip::after{content: "";position: absolute;inset: -8px -6px}}@container (max-width: 400px){.ui-plc__hint{display: none}}@container (max-width: 340px){.ui-plc__head{padding: 14px 14px 10px}.ui-plc__list{padding-inline: 4px}.ui-plc__step, .ui-plc__add{column-gap: 8px;padding-right: 8px}.ui-plc__add{margin-inline: 4px}.ui-plc__foot{padding-left: 14px}}@keyframes ui-plc-fade{from{opacity: 0;transform: translateY(3px)}to{opacity: 1;transform: none}}@keyframes ui-plc-enter{from{opacity: 0;transform: translateY(6px)}to{opacity: 1;transform: none}}@keyframes ui-plc-pop{from{opacity: 0;transform: scale(0.5)}to{opacity: 1;transform: none}}@keyframes ui-plc-draw{to{stroke-dashoffset: 0}}@keyframes ui-plc-ray{0%{opacity: 1}100%{opacity: 0.18}}@keyframes ui-plc-sweep{from{background-position: 100% 0}to{background-position: 0% 0}}@media (prefers-reduced-motion: reduce){.ui-plc *, .ui-plc *::before, .ui-plc *::after{animation-duration: 1ms !important;animation-delay: 0ms !important;animation-iteration-count: 1 !important;transition-duration: 1ms !important;transition-delay: 0ms !important}.ui-plc__spinner line{opacity: 0.6}.ui-plc__draw{stroke-dashoffset: 0}.ui-plc__shimmer::after{display: none}}:where([data-reduce="1"]) .ui-plc *, :where([data-reduce="1"]) .ui-plc *::before, :where([data-reduce="1"]) .ui-plc *::after{animation-duration: 1ms !important;animation-delay: 0ms !important;animation-iteration-count: 1 !important;transition-duration: 1ms !important;transition-delay: 0ms !important}:where([data-reduce="1"]) .ui-plc__spinner line{opacity: 0.6}:where([data-reduce="1"]) .ui-plc__draw{stroke-dashoffset: 0}:where([data-reduce="1"]) .ui-plc__shimmer::after{display: none}:where(.dark, [data-theme="dark"]) .ui-plc{--ui-plc-card: #1c1c1e;--ui-plc-ink: rgba(255, 255, 255, 0.9);--ui-plc-strong: #ffffff;--ui-plc-text: rgba(255, 255, 255, 0.62);--ui-plc-muted: rgba(255, 255, 255, 0.46);--ui-plc-faint: rgba(255, 255, 255, 0.3);--ui-plc-icon: rgba(255, 255, 255, 0.5);--ui-plc-line: rgba(255, 255, 255, 0.08);--ui-plc-ring: rgba(255, 255, 255, 0.14);--ui-plc-rail: rgba(255, 255, 255, 0.1);--ui-plc-fill: rgba(255, 255, 255, 0.08);--ui-plc-wash: rgba(255, 255, 255, 0.04);--ui-plc-chip: rgba(255, 255, 255, 0.07);--ui-plc-accent: #4d8dff;--ui-plc-red: #ff6b70;--ui-plc-red-bg: rgba(229, 72, 77, 0.14);--ui-plc-primary: rgba(255, 255, 255, 0.9);--ui-plc-primary-hover: rgba(255, 255, 255, 0.8);--ui-plc-on-primary: #1c1c1e;--ui-plc-raise-hover: #232326;--ui-plc-shine: #ffffff;--ui-plc-shadow: 0 0 0 0.5px rgba(255, 255, 255, 0.1), 0 1px 2px 0 rgba(0, 0, 0, 0.4);--ui-plc-shadow-pop: 0 0 0 0.5px rgba(255, 255, 255, 0.12), 0 12px 28px -10px rgba(0, 0, 0, 0.6);--ui-plc-focus: rgba(77, 141, 255, 0.5);--ui-plc-edit-glow: rgba(77, 141, 255, 0.14)}:where(.dark, [data-theme="dark"]) .ui-plc__marker{box-shadow: inset 0 0 0 0.5px var(--ui-plc-ring)}`;

/* Demo: the plan plays itself – the Memo step moves up, the plan runs, the slides step fails once and retries.
   The first real click or key press stops the autoplay and hands the plan to you. */

const PLAN: PlanStep[] = [
  { id: "revenue", title: "Pull Q3 revenue and ARR", detail: "Monthly revenue, ARR and net retention", tool: "stripe.query" },
  { id: "launches", title: "Summarize product launches", detail: "Shipped projects and adoption", tool: "linear.search" },
  { id: "slides", title: "Build the KPI slides", detail: "Six charts in the board template", tool: "slides.create" },
  { id: "memo", title: "Draft the board memo", detail: "One page, wins, risks and asks", tool: "docs.write" },
  { id: "email", title: "Send the draft to Maya for review", tool: "gmail.draft" },
];
const STEP_MS: Record<string, number> = { revenue: 1300, launches: 1100, slides: 1400, memo: 1250, email: 900 };
const FLAKY = "slides";

const strip = (list: PlanStep[]) => list.map(({ status, error, duration, ...rest }) => rest);

function DemoBody() {
  const [steps, setSteps] = useState(PLAN);
  const [status, setStatus] = useState<PlanStatus>("draft");
  const rootRef = useRef<HTMLDivElement>(null);
  const autoplay = useRef(true);
  const scriptTimers = useRef<number[]>([]);
  const runTimers = useRef<number[]>([]);
  const statusRef = useRef(status);
  statusRef.current = status;
  const failOnce = useRef(true);
  const after = (bag: { current: number[] }, fn: () => void, ms: number) => {
    bag.current.push(window.setTimeout(fn, ms));
  };
  const clear = (bag: { current: number[] }) => {
    bag.current.forEach((t) => window.clearTimeout(t));
    bag.current = [];
  };
  const click = (selector: string) => rootRef.current?.querySelector<HTMLElement>(selector)?.click();
  const patch = (id: string, change: Partial<PlanStep>) => setSteps((list) => list.map((s) => (s.id === id ? { ...s, ...change } : s)));
  const runFrom = (list: PlanStep[], i: number) => {
    if (i >= list.length) {
      setStatus("done");
      if (autoplay.current) after(scriptTimers, script, 3600);
      else after(runTimers, reset, 3200);
      return;
    }
    const step = list[i];
    patch(step.id, { status: "active", error: undefined });
    const ms = STEP_MS[step.id] ?? 1200;
    after(
      runTimers,
      () => {
        if (step.id === FLAKY && failOnce.current) {
          failOnce.current = false;
          patch(step.id, { status: "failed", error: "Slides API timed out after 30s" });
          if (autoplay.current) after(scriptTimers, () => click(".ui-plc__retry"), 1700);
          return;
        }
        patch(step.id, { status: "done" });
        runFrom(list, i + 1);
      },
      ms,
    );
  };
  const run = (final: PlanStep[]) => {
    clear(runTimers);
    failOnce.current = true;
    const list = strip(final);
    setSteps(list);
    setStatus("running");
    after(runTimers, () => runFrom(list, 0), 350);
  };
  const retry = (id: string) => {
    clear(runTimers);
    let next: PlanStep[] = [];
    setSteps((list) => {
      const from = list.findIndex((s) => s.id === id);
      next = list.map((s, i) => (i >= from ? { ...s, status: "pending" as const, error: undefined } : s));
      return next;
    });
    after(runTimers, () => runFrom(next, next.findIndex((s) => s.id === id)), 250);
  };
  const reset = () => {
    setSteps((list) => strip(list));
    setStatus("draft");
  };
  const script = () => {
    clear(runTimers);
    setSteps(PLAN);
    setStatus("draft");
    after(
      scriptTimers,
      () =>
        setSteps((list) => {
          const i = list.findIndex((s) => s.id === "memo");
          if (i < 1) return list;
          const next = list.slice();
          const [memo] = next.splice(i, 1);
          next.splice(i - 1, 0, memo);
          return next;
        }),
      1500,
    );
    after(scriptTimers, () => click(".ui-plc__run"), 3000);
  };
  useEffect(() => {
    script();
    return () => {
      clear(scriptTimers);
      clear(runTimers);
    };
  }, []);
  const takeOver = (trusted: boolean) => {
    if (!trusted || !autoplay.current) return;
    autoplay.current = false;
    clear(scriptTimers);
    if (statusRef.current === "done") after(runTimers, reset, 1200);
  };
  return (
    <div
      ref={rootRef}
      className="pl-demo"
      style={{ display: "grid", gridTemplateColumns: "minmax(0, 440px)", justifyContent: "center", width: "100%" }}
      onPointerDownCapture={(e) => takeOver(e.nativeEvent.isTrusted)}
      onKeyDownCapture={(e) => takeOver(e.nativeEvent.isTrusted)}
    >
      <AgentPlan
        title="Prepare the Q3 board update"
        estimate="~2 min"
        steps={steps}
        status={status}
        onChange={setSteps}
        onRun={run}
        onCancel={() => {
          clear(runTimers);
          setSteps(PLAN);
          setStatus("draft");
        }}
        onRetry={retry}
      />
    </div>
  );
}

// affectUI's item-page stage rules for this demo; the preview's <html> carries class "stage" there too.
const STAGE_CSS_SITE = `.stage .pl-demo{align-self:start;margin-top:56px}@media (width<=760px){.stage .pl-demo{margin-top:70px}}`;

export function Demo() {
  return (
    <>
      <style href="t1-stage-agent-plan" precedence="default">{STAGE_CSS_SITE}</style>
      <DemoBody />
    </>
  );
}
