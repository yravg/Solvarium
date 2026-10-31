// Fan-out grid: one agent splits a big job across many workers; every task is a cell that fills in live, with retries, failures, cost, time left and task details on hover.
import { useEffect, useRef, useState } from "react";
import { useCss, useReducedMotion } from "../_shared";

const CSS = `
.yr-fan-out-grid { width: 100%; max-width: 560px; box-sizing: border-box; padding: 16px; border-radius: 18px; border: 1px solid var(--line);
  background: var(--surface); color: var(--ink); font-family: var(--font); font-size: 13px; display: grid; gap: 12px; }
.yr-fan-out-grid__head { display: grid; grid-template-columns: 32px 1fr auto; gap: 10px; align-items: center; }
.yr-fan-out-grid__mark { width: 32px; height: 32px; border-radius: 9px; display: grid; place-items: center; background: var(--accent); color: var(--on-accent, #fff); font-weight: 600; }
.yr-fan-out-grid__meta { display: grid; gap: 1px; text-align: right; font: 600 13px var(--mono); font-variant-numeric: tabular-nums; }
.yr-fan-out-grid__meta span { font: 11px var(--font); color: var(--ink-dim); }
@media (max-width: 420px) { .yr-fan-out-grid__head { grid-template-columns: 32px 1fr; } .yr-fan-out-grid__meta { grid-column: 1 / -1; grid-auto-flow: column; justify-content: start; gap: 12px; text-align: left; } }
.yr-fan-out-grid__job { font-weight: 600; }
.yr-fan-out-grid__sub { font-size: 12px; color: var(--ink-dim); }
.yr-fan-out-grid__stats { display: grid; grid-template-columns: repeat(4, 1fr); gap: 6px; }
.yr-fan-out-grid__stat { padding: 7px 9px; border-radius: 10px; background: color-mix(in srgb, var(--ink) 4%, transparent); display: grid; gap: 1px; }
.yr-fan-out-grid__stat b { font-size: 17px; font-weight: 600; font-variant-numeric: tabular-nums; }
.yr-fan-out-grid__stat span { font-size: 11px; color: var(--ink-dim); display: flex; align-items: center; gap: 5px; }
.yr-fan-out-grid__key { width: 7px; height: 7px; border-radius: 2px; }
.yr-fan-out-grid__bar { height: 4px; border-radius: 2px; background: var(--track); overflow: hidden; }
.yr-fan-out-grid__bar span { display: block; height: 100%; background: var(--ok); transition: width 400ms cubic-bezier(.22,1,.36,1); }
.yr-fan-out-grid__wrap { position: relative; }
.yr-fan-out-grid__grid { display: grid; gap: 4px; }
.yr-fan-out-grid__tip { position: absolute; z-index: 3; width: 184px; box-sizing: border-box; padding: 9px 11px; border-radius: 11px; border: 1px solid var(--line-strong);
  background: var(--surface); box-shadow: 0 16px 34px -18px rgba(0,0,0,.6); pointer-events: none; display: grid; gap: 3px; font-size: 11.5px; color: var(--ink-dim);
  transform: translate(-50%, calc(-100% - 8px)); animation: yr-fan-out-grid-tip 260ms cubic-bezier(.34,1.56,.64,1); transition: left 180ms cubic-bezier(.22,1,.36,1), top 180ms cubic-bezier(.22,1,.36,1); }
.yr-fan-out-grid__tip[data-below] { transform: translate(-50%, 8px); }
.yr-fan-out-grid__tip b { color: var(--ink); font-size: 12px; }
.yr-fan-out-grid__tip dl { margin: 2px 0 0; display: grid; grid-template-columns: auto 1fr; gap: 2px 10px; }
.yr-fan-out-grid__tip dt { color: var(--ink-faint); }
.yr-fan-out-grid__tip dd { margin: 0; text-align: right; color: var(--ink); font-family: var(--mono); font-variant-numeric: tabular-nums; }
.yr-fan-out-grid__tipbar { height: 3px; border-radius: 2px; background: var(--track); overflow: hidden; margin-top: 3px; }
.yr-fan-out-grid__tipbar span { display: block; height: 100%; background: var(--accent); transition: width 340ms linear; }
@keyframes yr-fan-out-grid-tip { from { opacity: 0; scale: .92; } }
.yr-fan-out-grid__cell { position: relative; aspect-ratio: 1; border-radius: 5px; border: 0; padding: 0; background: var(--track); overflow: hidden; cursor: default;
  transition: background 300ms, transform 300ms cubic-bezier(.34,1.56,.64,1); color: var(--surface); }
.yr-fan-out-grid__cell:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
.yr-fan-out-grid__cell:hover { transform: scale(1.12); z-index: 1; }
.yr-fan-out-grid__fill { position: absolute; left: 0; right: 0; bottom: 0; background: var(--accent); transition: height 340ms linear; }
.yr-fan-out-grid__cell[data-s="r"] { background: color-mix(in srgb, var(--accent) 22%, var(--track)); }
.yr-fan-out-grid__cell[data-s="r"]::after { content: ""; position: absolute; inset: 0; background: linear-gradient(110deg, transparent 30%, color-mix(in srgb, white 35%, transparent) 50%, transparent 70%);
  background-size: 250% 100%; animation: yr-fan-out-grid-shine 1.1s linear infinite; }
.yr-fan-out-grid__cell[data-s="d"] { background: var(--ok); animation: yr-fan-out-grid-pop 420ms cubic-bezier(.34,1.56,.64,1); }
.yr-fan-out-grid__cell[data-s="t"] { background: var(--warn); animation: yr-fan-out-grid-shake 380ms ease; }
.yr-fan-out-grid__cell[data-s="f"] { background: var(--danger); }
.yr-fan-out-grid__cell svg { position: absolute; inset: 22%; width: 56%; height: 56%; }
.yr-fan-out-grid__foot { display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; min-height: 30px; font-size: 12px; color: var(--ink-dim); }
.yr-fan-out-grid__ctrl { display: flex; align-items: center; gap: 6px; }
.yr-fan-out-grid__btn { border: 1px solid var(--line); background: var(--surface); color: var(--ink); font: 500 12px var(--font); padding: 5px 10px; border-radius: 8px; cursor: pointer;
  transition: transform 160ms cubic-bezier(.34,1.56,.64,1), background 160ms; min-width: 28px; }
.yr-fan-out-grid__btn:hover:not(:disabled) { background: color-mix(in srgb, var(--ink) 6%, transparent); }
.yr-fan-out-grid__btn:active:not(:disabled) { transform: scale(.94); }
.yr-fan-out-grid__btn:disabled { opacity: .45; cursor: default; }
.yr-fan-out-grid__btn:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.yr-fan-out-grid__n { font: 600 12px var(--mono); min-width: 18px; text-align: center; color: var(--ink); font-variant-numeric: tabular-nums; }
@keyframes yr-fan-out-grid-shine { from { background-position: 150% 0; } to { background-position: -100% 0; } }
@keyframes yr-fan-out-grid-pop { 0% { transform: scale(.6); } 100% { transform: scale(1); } }
@keyframes yr-fan-out-grid-shake { 25% { transform: translateX(-2px); } 75% { transform: translateX(2px); } }
.yr-fan-out-grid[data-reduced] * { animation: none !important; transition: none !important; }
`;

/** q queued, r running, d done, t waiting to retry, f failed for good */
export type FanCell = { id: string; label: string; s: "q" | "r" | "d" | "t" | "f"; p: number; dur: number; att: number; w?: number; /** dollars spent so far */ cost?: number; /** seconds of work so far */ secs?: number };
export type FanOutGridProps = {
  job: string;
  cells: FanCell[];
  workers: number;
  onWorkers: (n: number) => void;
  paused: boolean;
  onPause: (paused: boolean) => void;
  onRetryFailed: () => void;
  /** Estimated seconds until every task is through */
  etaSec: number;
  columns?: number;
};

const money = (v: number) => `$${v.toFixed(2)}`;
const clock = (s: number) => (s = Math.ceil(s), `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`);

const STATE = { q: "queued", r: "running", d: "done", t: "retrying", f: "failed" };

export function FanOutGrid({ job, cells, workers, onWorkers, paused, onPause, onRetryFailed, etaSec, columns = 12 }: FanOutGridProps) {
  useCss("fan-out-grid", CSS);
  const reduced = useReducedMotion();
  const [focus, setFocus] = useState<{ id: string; x: number; y: number; h: number } | null>(null);
  const grid = useRef<HTMLDivElement>(null);
  const count = (s: FanCell["s"]) => cells.filter((c) => c.s === s).length;
  const done = count("d"), failed = count("f");
  const finished = done + failed === cells.length;
  const live = cells.find((c) => c.id === focus?.id);
  const spent = cells.reduce((a, c) => a + (c.cost ?? 0), 0);
  const show = (c: FanCell, el: HTMLElement) => {
    const w = grid.current?.offsetWidth ?? 0;
    setFocus({ id: c.id, x: Math.max(92, Math.min(w - 92, el.offsetLeft + el.offsetWidth / 2)), y: el.offsetTop, h: el.offsetHeight });
  };

  const keys = (e: React.KeyboardEvent, i: number) => {
    const d = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: columns, ArrowUp: -columns }[e.key];
    if (!d) return;
    e.preventDefault();
    grid.current?.querySelectorAll<HTMLButtonElement>("button")[Math.max(0, Math.min(cells.length - 1, i + d))]?.focus();
  };

  return (
    <section className="yr-fan-out-grid" data-reduced={reduced ? "" : undefined} aria-label={`Fan-out: ${job}`}>
      <div className="yr-fan-out-grid__head">
        <span className="yr-fan-out-grid__mark" aria-hidden="true">A</span>
        <div>
          <div className="yr-fan-out-grid__job">{job}</div>
          <div className="yr-fan-out-grid__sub">Atlas split this into {cells.length} tasks across {workers} workers{paused ? " · paused" : finished ? " · finished" : ""}</div>
        </div>
        <div className="yr-fan-out-grid__meta">
          <div>{money(spent)} <span>spent</span></div>
          <div>{finished ? "0:00" : clock(etaSec)} <span>{paused ? "left, paused" : "left"}</span></div>
        </div>
      </div>
      <div className="yr-fan-out-grid__stats" aria-live="polite">
        {([["d", "done", "var(--ok)"], ["r", "running", "var(--accent)"], ["t", "retrying", "var(--warn)"], ["f", "failed", "var(--danger)"]] as const).map(([s, label, c]) => (
          <div key={s} className="yr-fan-out-grid__stat"><b>{count(s)}</b><span><i className="yr-fan-out-grid__key" style={{ background: c }} />{label}</span></div>
        ))}
      </div>
      <div className="yr-fan-out-grid__bar" role="progressbar" aria-valuemin={0} aria-valuemax={cells.length} aria-valuenow={done} aria-label="Tasks done">
        <span style={{ width: `${(done / cells.length) * 100}%` }} />
      </div>
      <div className="yr-fan-out-grid__wrap">
      <div className="yr-fan-out-grid__grid" ref={grid} style={{ gridTemplateColumns: `repeat(${columns}, 1fr)` }} onPointerLeave={() => setFocus(null)}>
        {cells.map((c, i) => (
          <button key={c.id} className="yr-fan-out-grid__cell" data-s={c.s} tabIndex={i === 0 ? 0 : -1} onKeyDown={(e) => keys(e, i)}
            onFocus={(e) => show(c, e.currentTarget)} onBlur={() => setFocus(null)} onPointerEnter={(e) => show(c, e.currentTarget)}
            onKeyUp={(e) => e.key === "Escape" && setFocus(null)} aria-describedby={focus?.id === c.id ? `${c.id}-tip` : undefined}
            aria-label={`${c.label}, ${STATE[c.s]}${c.att > 1 ? `, attempt ${c.att}` : ""}`}>
            {c.s === "r" && <span className="yr-fan-out-grid__fill" style={{ height: `${(c.p / c.dur) * 100}%` }} />}
            {c.s === "d" && <svg viewBox="0 0 10 10" aria-hidden="true"><path d="M2 5.2 4.2 7.4 8 3" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" /></svg>}
            {c.s === "f" && <svg viewBox="0 0 10 10" aria-hidden="true"><path d="M3 3l4 4M7 3 3 7" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg>}
            {c.s === "t" && <svg viewBox="0 0 10 10" aria-hidden="true"><path d="M7.6 4A3 3 0 1 0 8 5.5M8 2v2H6" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" /></svg>}
          </button>
        ))}
      </div>
      {live && focus && (
        <div id={`${live.id}-tip`} role="tooltip" className="yr-fan-out-grid__tip" data-below={focus.y < 120 ? "" : undefined}
          style={{ left: focus.x, top: focus.y < 120 ? focus.y + focus.h : focus.y }}>
          <b>{live.label}</b>
          <span style={{ color: live.s === "f" ? "var(--danger)" : live.s === "t" ? "var(--warn)" : live.s === "d" ? "var(--ok)" : undefined }}>
            {STATE[live.s]}{live.w !== undefined && live.s === "r" ? ` on worker ${live.w + 1}` : ""}
          </span>
          <dl>
            <dt>Attempt</dt><dd>{Math.max(1, live.att)} of 3</dd>
            <dt>Time</dt><dd>{live.secs ? clock(live.secs) : "–"}</dd>
            <dt>Cost</dt><dd>{money(live.cost ?? 0)}</dd>
          </dl>
          {live.s === "r" && <div className="yr-fan-out-grid__tipbar"><span style={{ width: `${(live.p / live.dur) * 100}%` }} /></div>}
        </div>
      )}
      </div>
      <div className="yr-fan-out-grid__foot">
        <span>
          {Math.round((done / cells.length) * 100)}% done · point at a task for details
        </span>
        <span className="yr-fan-out-grid__ctrl">
          <span>Workers</span>
          <button className="yr-fan-out-grid__btn" aria-label="Fewer workers" disabled={workers <= 2} onClick={() => onWorkers(workers - 2)}>−</button>
          <span className="yr-fan-out-grid__n" aria-live="polite">{workers}</span>
          <button className="yr-fan-out-grid__btn" aria-label="More workers" disabled={workers >= 16} onClick={() => onWorkers(workers + 2)}>+</button>
          <button className="yr-fan-out-grid__btn" onClick={() => onPause(!paused)} disabled={finished}>{paused ? "Resume" : "Pause"}</button>
          <button className="yr-fan-out-grid__btn" onClick={onRetryFailed} disabled={!failed}>Retry failed</button>
        </span>
      </div>
    </section>
  );
}

const ITEMS = ["hero", "thumb", "zoom", "swatch"];
const fresh = (): FanCell[] => Array.from({ length: 48 }, (_, i) => ({ id: `c${i}`, label: `SKU ${1040 + Math.floor(i / 4)} ${ITEMS[i % 4]} image`, s: "q", p: 0, dur: 1, att: 0 }));

const SEC_PER_TICK = 2, COST_PER_TICK = 0.0035;
// Remaining ticks of work spread over the workers, with an average length for tasks not started yet.
const eta = (cells: FanCell[], workers: number) =>
  (cells.reduce((a, c) => a + (c.s === "r" ? c.dur - c.p : c.s === "q" || c.s === "t" ? 5.5 : 0), 0) / workers) * SEC_PER_TICK;

// One tick: running tasks advance, finished ones pass or fail, and free workers pick up retries first, then queued work.
function tick(cells: FanCell[], workers: number): FanCell[] {
  const next = cells.map((c) => {
    if (c.s !== "r") return c;
    c = { ...c, cost: (c.cost ?? 0) + COST_PER_TICK, secs: (c.secs ?? 0) + SEC_PER_TICK };
    if (c.p + 1 < c.dur) return { ...c, p: c.p + 1 };
    if (Math.random() > 0.14) return { ...c, s: "d" as const, w: undefined };
    return { ...c, s: c.att >= 3 ? "f" as const : "t" as const, w: undefined };
  });
  const busy = new Set(next.filter((c) => c.s === "r").map((c) => c.w));
  const free = Array.from({ length: workers }, (_, i) => i).filter((i) => !busy.has(i));
  const order = [...next.keys()].filter((i) => next[i].s === "t").concat([...next.keys()].filter((i) => next[i].s === "q"));
  for (const i of order) {
    const w = free.shift();
    if (w === undefined) break;
    next[i] = { ...next[i], s: "r", p: 0, dur: 3 + Math.floor(Math.random() * 6), att: next[i].att + 1, w };
  }
  return next;
}

export function Demo() {
  const reduced = useReducedMotion();
  const [cells, setCells] = useState(fresh);
  const [workers, setWorkers] = useState(8);
  const [paused, setPaused] = useState(false);
  const finished = cells.every((c) => c.s === "d" || c.s === "f");

  useEffect(() => {
    if (paused || finished) return;
    // Without motion the job still runs, in calmer steps.
    const id = setInterval(() => setCells((cs) => tick(cs, workers)), reduced ? 1200 : 340);
    return () => clearInterval(id);
  }, [paused, finished, workers, reduced]);

  // Start the job over a few seconds after it ends, so the preview keeps moving.
  useEffect(() => {
    if (!finished || reduced) return;
    const t = setTimeout(() => setCells(fresh()), 5000);
    return () => clearTimeout(t);
  }, [finished, reduced]);

  return (
    <div style={{ width: 540, maxWidth: "100%", padding: 8 }}>
      <FanOutGrid job="Regenerate product images for the spring catalogue" cells={cells} workers={workers} onWorkers={setWorkers}
        paused={paused} onPause={setPaused} etaSec={eta(cells, workers)} onRetryFailed={() => setCells((cs) => cs.map((c) => (c.s === "f" ? { ...c, s: "t", att: 0 } : c)))} />
    </div>
  );
}
