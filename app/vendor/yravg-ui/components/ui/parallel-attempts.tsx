// Parallel attempts: an agent tries one task several ways at once; each attempt races as a row, gets a rolling score,
// the best one is marked and picked, and you can switch to another.
import { useEffect, useRef, useState } from "react";
import { useCss, useReducedMotion } from "../_shared";

const CSS = `
.yr-parallel-attempts { width: 100%; max-width: 620px; box-sizing: border-box; padding: 16px; border-radius: 18px; border: 1px solid var(--line);
  background: var(--surface); color: var(--ink); font-family: var(--font); font-size: 13px; display: grid; gap: 12px; }
.yr-parallel-attempts__top { display: flex; justify-content: space-between; align-items: center; gap: 10px; }
.yr-parallel-attempts__task { font-weight: 600; font-size: 14px; }
.yr-parallel-attempts__sub { font-size: 12px; color: var(--ink-dim); margin-top: 2px; }
.yr-parallel-attempts__rows { position: relative; }
.yr-parallel-attempts__row { position: absolute; left: 0; right: 0; height: 58px; box-sizing: border-box; display: grid; grid-template-columns: minmax(0, 1fr) 70px 64px;
  align-items: center; gap: 10px; padding: 0 10px; border-radius: 12px; border: 1px solid transparent; background: none; color: inherit; font: inherit; text-align: left;
  cursor: pointer; transition: transform 700ms cubic-bezier(.34,1.3,.64,1), opacity 300ms, border-color 300ms, background 300ms; }
.yr-parallel-attempts__row:hover { background: color-mix(in srgb, var(--ink) 4%, transparent); }
.yr-parallel-attempts__row:focus-visible, .yr-parallel-attempts__btn:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
.yr-parallel-attempts__row[aria-pressed="true"] { border-color: var(--line-strong); }
.yr-parallel-attempts__row[data-win] { border-color: color-mix(in srgb, var(--ok) 60%, var(--line)); background: color-mix(in srgb, var(--ok) 8%, var(--surface)); }
.yr-parallel-attempts__row[data-lose] { opacity: .55; }
.yr-parallel-attempts__meta { display: grid; gap: 6px; min-width: 0; }
.yr-parallel-attempts__line { display: flex; gap: 8px; align-items: baseline; min-width: 0; }
.yr-parallel-attempts__model { font: 11px var(--mono); color: var(--ink-dim); flex: none; padding: 1px 6px; border-radius: 5px; background: var(--track); }
.yr-parallel-attempts__approach { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; font-weight: 500; }
.yr-parallel-attempts__badge { flex: none; font: 600 9.5px var(--font); letter-spacing: .05em; text-transform: uppercase; padding: 2px 6px; border-radius: 99px;
  background: var(--ok); color: var(--surface); animation: yr-parallel-attempts-pop 500ms cubic-bezier(.34,1.56,.64,1); }
.yr-parallel-attempts__bar { position: relative; height: 6px; border-radius: 3px; background: var(--track); overflow: hidden; }
.yr-parallel-attempts__fill { position: absolute; inset: 0 auto 0 0; border-radius: 3px; background: var(--accent); transition: width 220ms linear, background 300ms; }
.yr-parallel-attempts__fill[data-run]::after { content: ""; position: absolute; inset: 0; background: linear-gradient(90deg, transparent, color-mix(in srgb, white 45%, transparent), transparent);
  animation: yr-parallel-attempts-shine 1.2s linear infinite; }
.yr-parallel-attempts__time { font: 12px var(--mono); color: var(--ink-dim); text-align: right; font-variant-numeric: tabular-nums; }
.yr-parallel-attempts__score { text-align: right; font-weight: 600; font-variant-numeric: tabular-nums; }
.yr-parallel-attempts__score small { display: block; font: 10px var(--font); color: var(--ink-faint); font-weight: 400; }
.yr-parallel-attempts__panel { padding: 10px 12px; border-radius: 12px; background: color-mix(in srgb, var(--ink) 4%, transparent); display: flex; gap: 10px;
  align-items: center; justify-content: space-between; flex-wrap: wrap; font-size: 12px; color: var(--ink-dim); min-height: 34px; animation: yr-parallel-attempts-in 300ms ease; }
.yr-parallel-attempts__panel strong { color: var(--ink); font-weight: 600; }
.yr-parallel-attempts__btn { border: 1px solid var(--line); background: var(--surface); color: var(--ink); font: 500 12px var(--font); padding: 6px 10px; border-radius: 8px; cursor: pointer;
  transition: transform 160ms cubic-bezier(.34,1.56,.64,1), background 160ms; white-space: nowrap; }
.yr-parallel-attempts__btn:hover:not(:disabled) { background: color-mix(in srgb, var(--ink) 6%, transparent); }
.yr-parallel-attempts__btn:active:not(:disabled) { transform: scale(.95); }
.yr-parallel-attempts__btn:disabled { opacity: .45; cursor: default; }
.yr-parallel-attempts__badge[data-alt] { background: none; color: var(--ok); box-shadow: inset 0 0 0 1px var(--ok); }
@keyframes yr-parallel-attempts-shine { from { transform: translateX(-100%); } to { transform: translateX(100%); } }
@keyframes yr-parallel-attempts-pop { from { opacity: 0; transform: scale(.5); } }
@keyframes yr-parallel-attempts-in { from { opacity: 0; transform: translateY(4px); } }
.yr-parallel-attempts[data-reduced] * { animation: none !important; transition: none !important; }
`;

export type Attempt = {
  id: string; model: string; approach: string;
  /** 0 to 1 */
  progress: number; seconds: number;
  /** Result once finished: lower is better; null when the attempt failed */
  result?: number | null;
  detail: string;
};
export type ParallelAttemptsProps = {
  task: string;
  attempts: Attempt[];
  /** Unit and meaning of the result, e.g. "ms p95" */
  unit: string;
  chosen?: string;
  onChoose?: (id: string) => void;
  onRerun?: () => void;
};

const ROW = 62;

// The score counts up from zero when an attempt finishes.
function Roll({ to, reduced }: { to: number; reduced: boolean }) {
  const [v, setV] = useState(reduced ? to : 0);
  useEffect(() => {
    if (reduced) return setV(to);
    const t0 = performance.now();
    let raf = 0;
    const step = (t: number) => {
      const k = Math.min(1, (t - t0) / 650);
      setV(Math.round(to * (1 - Math.pow(1 - k, 3))));
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [to, reduced]);
  return <>{v}</>;
}

export function ParallelAttempts({ task, attempts, unit, chosen, onChoose, onRerun }: ParallelAttemptsProps) {
  useCss("parallel-attempts", CSS);
  const reduced = useReducedMotion();
  const [sel, setSel] = useState<string | null>(null);
  const rows = useRef<HTMLDivElement>(null);
  const done = attempts.every((a) => a.result !== undefined);
  const ranked = [...attempts].sort((a, b) => (a.result ?? Infinity) - (b.result ?? Infinity));
  const best = done ? ranked[0]?.result != null ? ranked[0].id : null : null;
  const winner = chosen ?? best;
  const order = done && winner ? [winner, ...ranked.map((a) => a.id).filter((id) => id !== winner)] : (done ? ranked : attempts).map((a) => a.id);
  const pick = attempts.find((a) => a.id === sel);
  const running = attempts.filter((a) => a.result === undefined).length;

  const keys = (e: React.KeyboardEvent) => {
    const d = e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : 0;
    if (!d) return;
    e.preventDefault();
    const at = order.indexOf((e.target as HTMLElement).dataset.id!);
    rows.current?.querySelector<HTMLElement>(`[data-id="${order[Math.max(0, Math.min(order.length - 1, at + d))]}"]`)?.focus();
  };

  return (
    <section className="yr-parallel-attempts" data-reduced={reduced ? "" : undefined} aria-label="Parallel attempts">
      <div className="yr-parallel-attempts__top">
        <div>
          <div className="yr-parallel-attempts__task">{task}</div>
          <div className="yr-parallel-attempts__sub" aria-live="polite">
            {done ? (winner ? `${attempts.length} attempts finished, best result wins` : "No attempt passed") : `${running} of ${attempts.length} attempts still running`}
          </div>
        </div>
        {onRerun && <button className="yr-parallel-attempts__btn" onClick={() => { setSel(null); onRerun(); }} disabled={!done}>Run again</button>}
      </div>
      <div className="yr-parallel-attempts__rows" ref={rows} style={{ height: attempts.length * ROW }} onKeyDown={keys}>
        {attempts.map((a) => {
          const r = order.indexOf(a.id);
          const fin = a.result !== undefined;
          return (
            <button key={a.id} data-id={a.id} className="yr-parallel-attempts__row" style={{ transform: `translateY(${r * ROW}px)` }} aria-pressed={sel === a.id}
              data-win={done && winner === a.id ? "" : undefined} data-lose={done && winner !== a.id ? "" : undefined} onClick={() => setSel(sel === a.id ? null : a.id)}
              aria-label={`${a.model}, ${a.approach}, ${fin ? (a.result === null ? "failed" : `${a.result} ${unit}`) : `${Math.round(a.progress * 100)} percent`}${done && winner === a.id ? ", winner" : ""}`}>
              <span className="yr-parallel-attempts__meta">
                <span className="yr-parallel-attempts__line">
                  <span className="yr-parallel-attempts__model">{a.model}</span>
                  <span className="yr-parallel-attempts__approach">{a.approach}</span>
                  {done && winner === a.id && <span className="yr-parallel-attempts__badge">{chosen && chosen !== best ? "Chosen" : "Winner"}</span>}
                  {done && best === a.id && winner !== a.id && <span className="yr-parallel-attempts__badge" data-alt="">Best score</span>}
                </span>
                <span className="yr-parallel-attempts__bar">
                  <span className="yr-parallel-attempts__fill" data-run={!fin ? "" : undefined}
                    style={{ width: `${a.progress * 100}%`, background: a.result === null ? "var(--danger)" : fin ? (done && winner === a.id ? "var(--ok)" : "var(--ink-faint)") : "var(--accent)" }} />
                </span>
              </span>
              <span className="yr-parallel-attempts__time">{a.seconds.toFixed(1)}s</span>
              <span className="yr-parallel-attempts__score">
                {fin ? (a.result === null ? <span style={{ color: "var(--danger)" }}>failed</span> : <><Roll to={a.result} reduced={reduced} /><small>{unit}</small></>) : <small>{Math.round(a.progress * 100)}%</small>}
              </span>
            </button>
          );
        })}
      </div>
      {pick && (
        <div className="yr-parallel-attempts__panel" key={pick.id}>
          <span><strong>{pick.approach}</strong> · {pick.detail}</span>
          {onChoose && done && pick.result != null && pick.id !== winner && (
            <button className="yr-parallel-attempts__btn" onClick={() => onChoose(pick.id)}>Use this one</button>
          )}
        </div>
      )}
    </section>
  );
}

const PLAN: (Omit<Attempt, "progress" | "seconds" | "result"> & { speed: number; score: number | null })[] = [
  { id: "a", model: "large", approach: "Composite index on (shop, created_at)", detail: "+1 migration, 2 queries rewritten, 41 of 41 tests pass", speed: 0.05, score: 148 },
  { id: "b", model: "fast", approach: "Cache results for 60 seconds", detail: "+38 lines in 2 files, stale reads possible for a minute", speed: 0.09, score: 186 },
  { id: "c", model: "large", approach: "Rewrite as a single join", detail: "3 tests fail on empty shops", speed: 0.045, score: null },
  { id: "d", model: "medium", approach: "Paginate with a cursor", detail: "+64 −20 in 4 files, client change needed", speed: 0.065, score: 171 },
];
const start = (): Attempt[] => PLAN.map(({ speed, score, ...a }) => ({ ...a, progress: 0, seconds: 0 }));

export function Demo() {
  const reduced = useReducedMotion();
  const [attempts, setAttempts] = useState(start);
  const [chosen, setChosen] = useState<string>();
  const [run, setRun] = useState(0);
  const [held, setHeld] = useState(false);
  const done = attempts.every((a) => a.result !== undefined);

  useEffect(() => {
    if (done) return;
    if (reduced) {
      setAttempts(PLAN.map(({ speed, score, ...a }) => ({ ...a, progress: 1, seconds: +(1 / speed / 5).toFixed(1), result: score })));
      return;
    }
    const id = setInterval(() => setAttempts((as) => as.map((a, i) => {
      if (a.result !== undefined) return a;
      const { speed, score } = PLAN[i];
      // Jitter so the race looks real; the failing attempt stops short of the line.
      const p = Math.min(score === null ? 0.72 : 1, a.progress + speed * (0.6 + Math.random() * 0.8));
      const end = score === null ? p >= 0.72 : p >= 1;
      return { ...a, progress: p, seconds: a.seconds + 0.2, result: end ? score : undefined };
    })), 200);
    return () => clearInterval(id);
  }, [done, reduced, run]);

  const rerun = () => { setChosen(undefined); setAttempts(start()); setRun((r) => r + 1); };
  useEffect(() => {
    if (!done || reduced || held) return;
    // Left alone, the demo switches to the runner-up for a moment, then races again.
    const a = setTimeout(() => setChosen("d"), 2600);
    const t = setTimeout(rerun, 6500);
    return () => { clearTimeout(a); clearTimeout(t); };
  }, [done, reduced, held]);

  return (
    <div style={{ width: 600, maxWidth: "100%", padding: 8 }} onPointerDown={() => setHeld(true)} onKeyDown={() => setHeld(true)}>
      <ParallelAttempts task="Get search p95 under 200 ms" attempts={attempts} unit="ms p95" chosen={chosen} onChoose={setChosen} onRerun={rerun} />
    </div>
  );
}
