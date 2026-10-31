// Plan vs actual: each step's bar grows over its dashed planned ghost, overruns turn amber, the steps after it shift right,
// and the expected finish marker slides away from the planned one.
import { useEffect, useRef, useState } from "react";
import { useCss, useReducedMotion } from "../_shared";

const CSS = `
.yr-plan-vs-actual { width: 100%; max-width: 660px; box-sizing: border-box; padding: 16px; border-radius: 18px; border: 1px solid var(--line);
  background: var(--surface); color: var(--ink); font-family: var(--font); font-size: 13px; display: grid; gap: 12px; }
.yr-plan-vs-actual__top { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; flex-wrap: wrap; }
.yr-plan-vs-actual__title { font-weight: 600; font-size: 14px; }
.yr-plan-vs-actual__sum { display: flex; gap: 16px; font-size: 11px; color: var(--ink-dim); }
.yr-plan-vs-actual__sum div { display: grid; gap: 1px; }
.yr-plan-vs-actual__sum b { font: 600 15px var(--mono); color: var(--ink); font-variant-numeric: tabular-nums; transition: color 300ms; }
.yr-plan-vs-actual__chart { position: relative; display: grid; grid-template-columns: minmax(96px, 150px) 1fr; row-gap: 6px; }
.yr-plan-vs-actual__label { display: flex; align-items: center; gap: 7px; height: 28px; font-size: 12px; min-width: 0; padding-right: 10px; border: 0; background: none;
  color: var(--ink); font-family: var(--font); text-align: left; border-radius: 6px; cursor: default; }
.yr-plan-vs-actual__label:focus-visible, .yr-plan-vs-actual__btn:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
.yr-plan-vs-actual__label span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.yr-plan-vs-actual__state { flex: none; width: 14px; height: 14px; border-radius: 50%; border: 1.5px solid var(--line-strong); box-sizing: border-box; display: grid; place-items: center; }
.yr-plan-vs-actual__state[data-s="run"] { border-color: var(--accent); border-top-color: transparent; animation: yr-plan-vs-actual-spin .9s linear infinite; }
.yr-plan-vs-actual__state[data-s="done"] { border: 0; background: var(--ok); color: var(--surface); }
.yr-plan-vs-actual__state[data-s="late"] { border: 0; background: var(--warn); color: var(--surface); }
.yr-plan-vs-actual__lane { position: relative; height: 28px; border-radius: 6px; transition: background 200ms; }
.yr-plan-vs-actual__lane[data-hot] { background: color-mix(in srgb, var(--ink) 5%, transparent); }
.yr-plan-vs-actual__ghost, .yr-plan-vs-actual__bar, .yr-plan-vs-actual__proj { position: absolute; top: 7px; height: 14px; border-radius: 4px; box-sizing: border-box; }
.yr-plan-vs-actual__ghost { border: 1.5px dashed var(--line-strong); z-index: 1; }
.yr-plan-vs-actual__bar { background: var(--accent); transition: width 120ms linear, background 400ms; overflow: hidden; }
.yr-plan-vs-actual__bar[data-late] { background: var(--warn); }
.yr-plan-vs-actual__bar[data-done]:not([data-late]) { background: color-mix(in srgb, var(--accent) 70%, var(--surface)); }
.yr-plan-vs-actual__proj { background: color-mix(in srgb, var(--ink) 9%, transparent); transition: left 500ms cubic-bezier(.34,1.3,.64,1); }
.yr-plan-vs-actual__shift { position: absolute; top: 13px; height: 2px; background: var(--warn); opacity: .7; transition: left 500ms cubic-bezier(.34,1.3,.64,1), width 500ms cubic-bezier(.34,1.3,.64,1); }
.yr-plan-vs-actual__now { position: absolute; top: -4px; bottom: -4px; width: 2px; margin-left: -1px; background: var(--danger); border-radius: 1px; pointer-events: none; transition: left 120ms linear; }
.yr-plan-vs-actual__now::before { content: attr(data-t); position: absolute; top: -16px; left: 50%; transform: translateX(-50%); font: 10px var(--mono); color: var(--danger); white-space: nowrap; }
.yr-plan-vs-actual__fin { position: absolute; bottom: 0; width: 0; border-left: 2px solid var(--c); pointer-events: none; transition: left 500ms cubic-bezier(.34,1.3,.64,1); }
.yr-plan-vs-actual__fin[data-plan] { border-left-style: dashed; border-left-width: 1.5px; }
/* Labels sit to the left of their line on two rows, so they never collide or run past the right edge. */
.yr-plan-vs-actual__fin::after { content: attr(data-t); position: absolute; bottom: 0; right: 5px; font: 600 10px var(--mono); color: var(--c); white-space: nowrap; }
.yr-plan-vs-actual__fin[data-plan]::after { bottom: 14px; font-weight: 400; }
.yr-plan-vs-actual__gap { position: absolute; bottom: 32px; pointer-events: none; background: color-mix(in srgb, var(--c) 10%, transparent);
  transition: left 500ms cubic-bezier(.34,1.3,.64,1), width 500ms cubic-bezier(.34,1.3,.64,1); }
.yr-plan-vs-actual__axis { display: flex; justify-content: space-between; font: 10px var(--mono); color: var(--ink-faint); padding-top: 2px; }
.yr-plan-vs-actual__foot { display: flex; justify-content: space-between; align-items: center; gap: 10px; flex-wrap: wrap; font-size: 12px; color: var(--ink-dim); min-height: 30px; }
.yr-plan-vs-actual__btn { border: 1px solid var(--line); background: var(--surface); color: var(--ink); font: 500 12px var(--font); padding: 5px 10px; border-radius: 8px; cursor: pointer;
  transition: transform 160ms cubic-bezier(.34,1.56,.64,1), background 160ms; }
.yr-plan-vs-actual__btn:hover { background: color-mix(in srgb, var(--ink) 6%, transparent); }
.yr-plan-vs-actual__btn:active { transform: scale(.95); }
@keyframes yr-plan-vs-actual-spin { to { transform: rotate(360deg); } }
.yr-plan-vs-actual[data-reduced] * { animation: none !important; transition: none !important; }
`;

export type PlanStep = { id: string; label: string; plan: number; actual?: number };
export type PlanVsActualProps = {
  title: string;
  steps: PlanStep[];
  /** Minutes since the run started */
  now: number;
  /** Clock time of the start, in minutes after midnight */
  startAt: number;
  footer?: React.ReactNode;
};

const clock = (m: number) => `${String(Math.floor(m / 60) % 24).padStart(2, "0")}:${String(Math.floor(m % 60)).padStart(2, "0")}`;
const signed = (m: number) => `${m > 0 ? "+" : m < 0 ? "−" : ""}${Math.abs(Math.round(m))} min`;

export function PlanVsActual({ title, steps, now, startAt, footer }: PlanVsActualProps) {
  useCss("plan-vs-actual", CSS);
  const reduced = useReducedMotion();
  const [hot, setHot] = useState<string | null>(null);
  const labels = useRef<HTMLDivElement>(null);
  const planned = steps.reduce((a, s) => a + s.plan, 0);
  const span = planned * 1.4;
  const pct = (m: number) => `${(Math.min(m, span) / span) * 100}%`;

  // Walk the steps: finished ones use their actual time, the running one at least its plan, the rest follow on.
  let planAt = 0, at = 0, waiting = false;
  const rows = steps.map((s) => {
    const pStart = planAt; planAt += s.plan;
    const start = at;
    const state = s.actual !== undefined ? "done" : !waiting && now >= start ? "run" : "todo";
    if (state !== "done") waiting = true;
    const elapsed = state === "done" ? s.actual! : state === "run" ? now - start : 0;
    at = start + (state === "todo" ? s.plan : Math.max(elapsed, state === "done" ? 0 : s.plan));
    return { ...s, pStart, start, state, elapsed, late: elapsed > s.plan };
  });
  const projected = at;
  const delta = projected - planned;

  const move = (e: React.KeyboardEvent) => {
    const d = e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : 0;
    if (!d) return;
    e.preventDefault();
    const b = [...(labels.current?.querySelectorAll<HTMLButtonElement>(".yr-plan-vs-actual__label") ?? [])];
    b[Math.max(0, Math.min(b.length - 1, b.indexOf(e.target as HTMLButtonElement) + d))]?.focus();
  };
  const h = rows.find((r) => r.id === hot);

  return (
    <section className="yr-plan-vs-actual" data-reduced={reduced ? "" : undefined} aria-label={title}>
      <div className="yr-plan-vs-actual__top">
        <div className="yr-plan-vs-actual__title">{title}</div>
        <div className="yr-plan-vs-actual__sum" aria-live="polite">
          <div>Planned finish<b>{clock(startAt + planned)}</b></div>
          <div>Projected<b style={{ color: delta > 0.5 ? "var(--warn)" : "var(--ok)" }}>{clock(startAt + projected)}</b></div>
          <div>Drift<b style={{ color: delta > 0.5 ? "var(--warn)" : "var(--ink)" }}>{signed(delta)}</b></div>
        </div>
      </div>
      <div className="yr-plan-vs-actual__chart" ref={labels} onKeyDown={move} onPointerLeave={() => setHot(null)}>
        {rows.map((r) => (
          <div key={r.id} style={{ display: "contents" }}>
            <button className="yr-plan-vs-actual__label" onPointerEnter={() => setHot(r.id)} onFocus={() => setHot(r.id)} onBlur={() => setHot(null)}
              aria-label={`${r.label}: planned ${r.plan} min, ${r.state === "done" ? `took ${Math.round(r.elapsed)} min` : r.state === "run" ? `running ${Math.round(r.elapsed)} min` : `starts ${clock(startAt + r.start)}`}`}>
              <span className="yr-plan-vs-actual__state" data-s={r.state === "done" ? (r.late ? "late" : "done") : r.state} aria-hidden="true">
                {r.state === "done" && <svg width="8" height="8" viewBox="0 0 10 10"><path d="M2 5.2 4.2 7.4 8 3" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>}
              </span>
              <span>{r.label}</span>
            </button>
            <div className="yr-plan-vs-actual__lane" data-hot={hot === r.id ? "" : undefined} onPointerEnter={() => setHot(r.id)} aria-hidden="true">
              <span className="yr-plan-vs-actual__ghost" style={{ left: pct(r.pStart), width: pct(r.plan) }} />
              {r.state === "todo" ? (
                <>
                  {r.start > r.pStart + 0.5 && <span className="yr-plan-vs-actual__shift" style={{ left: pct(r.pStart), width: pct(r.start - r.pStart) }} />}
                  <span className="yr-plan-vs-actual__proj" style={{ left: pct(r.start), width: pct(r.plan) }} />
                </>
              ) : (
                <span className="yr-plan-vs-actual__bar" data-late={r.late ? "" : undefined} data-done={r.state === "done" ? "" : undefined}
                  style={{ left: pct(r.start), width: pct(r.elapsed) }} />
              )}
            </div>
          </div>
        ))}
        <span />
        <div style={{ position: "relative", paddingBottom: 32 }}>
          <div className="yr-plan-vs-actual__axis" aria-hidden="true">
            {[0, 0.25, 0.5, 0.75, 1].map((f) => <span key={f}>{clock(startAt + span * f)}</span>)}
          </div>
          {/* The gap between planned and expected finish widens as the run drifts. */}
          <span className="yr-plan-vs-actual__gap" aria-hidden="true" style={{ "--c": delta > 0 ? "var(--warn)" : "var(--ok)", left: pct(Math.min(planned, projected)),
            width: pct(Math.abs(projected - planned)), top: -(rows.length * 34) } as React.CSSProperties} />
          <span className="yr-plan-vs-actual__fin" data-plan="" data-t={`plan ${clock(startAt + planned)}`} aria-hidden="true"
            style={{ "--c": "var(--ink-faint)", left: pct(planned), top: -(rows.length * 34) } as React.CSSProperties} />
          <span className="yr-plan-vs-actual__fin" data-t={`${now >= projected ? "done" : "expected"} ${clock(startAt + projected)}`} aria-hidden="true"
            style={{ "--c": delta > 0.5 ? "var(--warn)" : "var(--ok)", left: pct(projected), top: -(rows.length * 34) } as React.CSSProperties} />
          {now > 0 && now < projected && (
            <span className="yr-plan-vs-actual__now" data-t={clock(startAt + now)} aria-hidden="true"
              style={{ left: pct(now), top: -(rows.length * 34), bottom: 48 }} />
          )}
        </div>
      </div>
      <div className="yr-plan-vs-actual__foot">
        <span>
          {h ? <><b style={{ color: "var(--ink)" }}>{h.label}</b> · planned {h.plan} min{h.state !== "todo" ? `, ${h.state === "done" ? "took" : "so far"} ${Math.round(h.elapsed)} min` : `, now starts ${clock(startAt + h.start)}`}{h.late ? ` (${signed(h.elapsed - h.plan)})` : ""}</>
            : "Dashed outlines are the plan; filled bars are what happened."}
        </span>
        {footer}
      </div>
    </section>
  );
}

const STEPS: (PlanStep & { real: number })[] = [
  { id: "s1", label: "Read the ticket and logs", plan: 6, real: 5 },
  { id: "s2", label: "Reproduce the bug", plan: 10, real: 16 },
  { id: "s3", label: "Write a failing test", plan: 6, real: 6 },
  { id: "s4", label: "Fix the date parser", plan: 14, real: 19 },
  { id: "s5", label: "Run the full suite", plan: 9, real: 8 },
  { id: "s6", label: "Open a pull request", plan: 5, real: 4 },
];
const total = STEPS.reduce((a, s) => a + s.real, 0);

export function Demo() {
  const reduced = useReducedMotion();
  const [now, setNow] = useState(reduced ? total : 0);
  const [playing, setPlaying] = useState(true);
  const finished = now >= total;

  useEffect(() => {
    if (!playing || reduced) return;
    // Finished runs wait a moment, then start over.
    if (finished) { const t = setTimeout(() => setNow(0), 4500); return () => clearTimeout(t); }
    const id = setInterval(() => setNow((n) => Math.min(total, n + 0.3)), 100);
    return () => clearInterval(id);
  }, [playing, reduced, finished]);

  let t = 0;
  const steps = STEPS.map(({ real, ...s }) => { t += real; return now >= t ? { ...s, actual: real } : s; });

  return (
    <div style={{ width: 640, maxWidth: "100%", padding: 8 }}>
      <PlanVsActual title="Fix: invoices dated a day early" steps={steps} now={now} startAt={14 * 60}
        footer={!reduced && (
          <span style={{ display: "flex", gap: 6 }}>
            <button className="yr-plan-vs-actual__btn" onClick={() => setPlaying(!playing)}>{playing ? "Pause" : "Play"}</button>
            <button className="yr-plan-vs-actual__btn" onClick={() => { setNow(0); setPlaying(true); }}>Restart</button>
          </span>
        )} />
    </div>
  );
}
