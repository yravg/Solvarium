// Fallback chain: one request tries each model in its fallback order – a light runs down the branch being tried,
// failed branches snap and turn red, and the model that answers carries the light on to the response.
import { useEffect, useRef, useState } from "react";
import { useCss, useReducedMotion, cx } from "../_shared";

const CSS = `
.yr-fallback-chain { width: 100%; max-width: 640px; font-family: var(--font); color: var(--ink); background: var(--surface);
  border: 1px solid var(--line); border-radius: 18px; overflow: hidden; box-shadow: 0 24px 48px -32px rgba(0,0,0,.45); }
.yr-fallback-chain__head { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 10px; padding: 12px 16px; border-bottom: 1px solid var(--line); }
.yr-fallback-chain__title { font-size: 14px; font-weight: 600; }
.yr-fallback-chain__req { flex: 1; min-width: 0; font: 12px var(--mono); color: var(--ink-dim); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.yr-fallback-chain__btn { font: inherit; font-size: 12px; padding: 5px 10px; border-radius: 8px; border: 1px solid var(--line); background: transparent;
  color: var(--ink); cursor: pointer; transition: background 160ms, transform 160ms cubic-bezier(.34,1.56,.64,1); }
.yr-fallback-chain__btn:hover { background: color-mix(in srgb, var(--ink) 6%, transparent); }
.yr-fallback-chain__btn:active { transform: scale(.96); }
.yr-fallback-chain__btn:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.yr-fallback-chain svg { display: block; width: 100%; height: auto; padding: 6px 4px 0; box-sizing: border-box; }
.yr-fallback-chain__branch { fill: none; stroke: color-mix(in srgb, var(--ink) 22%, transparent); stroke-width: 2; stroke-linecap: round;
  stroke-dasharray: 50 0 100; transition: stroke 300ms, opacity 400ms, stroke-dasharray 520ms cubic-bezier(.34,1.56,.64,1); }
.yr-fallback-chain__branch[data-state="trying"], .yr-fallback-chain__branch[data-state="answered"] { stroke: var(--accent); stroke-width: 2.5; }
.yr-fallback-chain__branch[data-state="failed"] { stroke: var(--danger); stroke-dasharray: 41 18 100; }
.yr-fallback-chain__branch[data-state="skipped"] { opacity: .35; }
.yr-fallback-chain__out { fill: none; stroke: color-mix(in srgb, var(--ink) 16%, transparent); stroke-width: 1.5; stroke-dasharray: 3 5; }
.yr-fallback-chain__run { fill: none; stroke: var(--accent); stroke-width: 2.5; stroke-linecap: round; stroke-dasharray: 100; stroke-dashoffset: 100;
  transition: stroke-dashoffset 650ms cubic-bezier(.45,0,.25,1); }
.yr-fallback-chain__run[data-on] { stroke-dashoffset: 0; }
.yr-fallback-chain__snap { stroke: var(--danger); stroke-width: 2; stroke-linecap: round; fill: none; opacity: 0; transform: scale(.2);
  transform-box: fill-box; transform-origin: center; transition: opacity 200ms, transform 420ms cubic-bezier(.34,1.56,.64,1); }
.yr-fallback-chain__snap[data-on] { opacity: 1; transform: scale(1); }
.yr-fallback-chain__light { fill: var(--accent); filter: drop-shadow(0 0 5px var(--accent)); }
.yr-fallback-chain__shape { fill: var(--surface); stroke: var(--line-strong); stroke-width: 1.5; transition: stroke 300ms, fill 400ms, opacity 400ms; }
.yr-fallback-chain__node { transition: opacity 400ms; }
.yr-fallback-chain__node[data-state="skipped"] { opacity: .45; }
.yr-fallback-chain__node[data-state="trying"] .yr-fallback-chain__shape { stroke: var(--accent); }
.yr-fallback-chain__node[data-state="failed"] .yr-fallback-chain__shape { stroke: var(--danger); fill: color-mix(in srgb, var(--danger) 7%, var(--surface)); }
.yr-fallback-chain__node[data-state="failed"] { animation: yr-fallback-chain-shake 420ms cubic-bezier(.22,1,.36,1); }
.yr-fallback-chain__node[data-state="answered"] .yr-fallback-chain__shape { stroke: var(--accent); fill: color-mix(in srgb, var(--accent) 10%, var(--surface)); }
@keyframes yr-fallback-chain-shake { 20% { transform: translateX(4px); } 45% { transform: translateX(-3px); } 70% { transform: translateX(1.5px); } }
.yr-fallback-chain__ring { fill: none; stroke: var(--accent); opacity: 0; transform-box: fill-box; transform-origin: center; }
.yr-fallback-chain__node[data-wait] .yr-fallback-chain__ring { animation: yr-fallback-chain-ring 1.2s cubic-bezier(.22,1,.36,1) infinite; }
@keyframes yr-fallback-chain-ring { from { opacity: .7; transform: scale(1); } to { opacity: 0; transform: scale(1.18, 1.5); } }
.yr-fallback-chain__badge { fill: color-mix(in srgb, var(--ink) 8%, var(--surface)); transition: fill 300ms; }
.yr-fallback-chain__node[data-state="trying"] .yr-fallback-chain__badge { fill: color-mix(in srgb, var(--accent) 22%, var(--surface)); }
.yr-fallback-chain__node[data-state="failed"] .yr-fallback-chain__badge { fill: var(--danger); }
.yr-fallback-chain__node[data-state="answered"] .yr-fallback-chain__badge { fill: var(--accent); }
.yr-fallback-chain__mark { fill: none; stroke: var(--on-accent, #fff); stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
.yr-fallback-chain__node[data-state="failed"] .yr-fallback-chain__mark { stroke: var(--surface); }
.yr-fallback-chain__num { fill: var(--ink-dim); font: 700 10px var(--mono); }
.yr-fallback-chain__label { fill: var(--ink); font: 600 13px var(--font); }
.yr-fallback-chain__sub { fill: var(--ink-faint); font: 11px var(--mono); }
.yr-fallback-chain__node[data-state="failed"] .yr-fallback-chain__sub { fill: var(--danger); }
.yr-fallback-chain__node[data-state="trying"] .yr-fallback-chain__sub, .yr-fallback-chain__node[data-state="answered"] .yr-fallback-chain__sub { fill: var(--ink-dim); }
.yr-fallback-chain__resp[data-state="done"] .yr-fallback-chain__shape { fill: var(--accent); stroke: var(--accent); }
.yr-fallback-chain__resp[data-state="done"] { animation: yr-fallback-chain-pop 520ms cubic-bezier(.34,1.56,.64,1); transform-box: fill-box; transform-origin: center; }
.yr-fallback-chain__resp[data-state="done"] text { fill: var(--on-accent, #fff); }
.yr-fallback-chain__resp[data-state="failed"] .yr-fallback-chain__shape { stroke: var(--danger); }
.yr-fallback-chain__resp[data-state="failed"] .yr-fallback-chain__sub { fill: var(--danger); }
@keyframes yr-fallback-chain-pop { from { transform: scale(.92); } }
.yr-fallback-chain__status { margin: 0; padding: 8px 16px 0; font-size: 13px; color: var(--ink-dim); min-height: 20px; }
.yr-fallback-chain__log { list-style: none; margin: 0; padding: 6px 16px 12px; display: grid; gap: 4px; min-height: 86px; align-content: start; }
.yr-fallback-chain__row { font: 12px var(--mono); color: var(--ink-dim); display: flex; align-items: center; gap: 8px; white-space: nowrap; overflow: hidden;
  animation: yr-fallback-chain-in 420ms cubic-bezier(.22,1,.36,1); }
.yr-fallback-chain__row b { color: var(--ink); font-weight: 600; }
.yr-fallback-chain__row span:last-child { margin-left: auto; color: var(--ink-faint); }
.yr-fallback-chain__dot { width: 7px; height: 7px; border-radius: 50%; flex: none; background: var(--danger); }
.yr-fallback-chain__dot--ok { background: var(--ok); }
@keyframes yr-fallback-chain-in { from { opacity: 0; transform: translateY(-6px); } }
.yr-fallback-chain.is-reduced *, .yr-fallback-chain.is-reduced { transition: none !important; animation: none !important; }
`;

export type FallbackModel = {
  name: string;
  /** Time the attempt took, in milliseconds */
  ms: number;
  /** Why the attempt failed; leave out for the model that answers. Models after it are not tried. */
  error?: string;
};
export type FallbackChainProps = {
  title?: string;
  /** Short form of the request, shown in the header */
  request: string;
  /** Models in fallback order, each with the outcome of its attempt */
  models: FallbackModel[];
  /** Called with false when a run starts and true when it settles */
  onSettle?: (settled: boolean) => void;
  className?: string;
};

type Phase = "go" | "wait" | "fail" | "ok" | "done";
type Step = { i: number; phase: Phase };

const W = 480, ROW = 58, TRAVEL = 650, SNAP = 700;
const RX = 92, MX0 = 170, MX1 = 310, SX = 388;
const fmt = (ms: number) => (ms >= 1000 ? `${(ms / 1000).toFixed(1)} s` : `${ms} ms`);
const waitFor = (m: FallbackModel) => Math.min(1500, 450 + m.ms / 8);
const rank = (j: number) => (j === 0 ? "primary" : `fallback ${j}`);

export function FallbackChain({ title = "Fallback chain", request, models, onSettle, className }: FallbackChainProps) {
  useCss("fallback-chain", CSS);
  const reduced = useReducedMotion();
  const n = models.length;
  const winner = models.findIndex((m) => !m.error);
  const last = winner < 0 ? n - 1 : winner;
  const [run, setRun] = useState(0);
  const [st, setSt] = useState<Step>({ i: 0, phase: "go" });
  const [elapsed, setElapsed] = useState(0);
  const settle = useRef(onSettle);
  settle.current = onSettle;

  useEffect(() => {
    settle.current?.(false);
    if (reduced) {
      setSt({ i: last, phase: "done" });
      settle.current?.(true);
      return;
    }
    const timers: ReturnType<typeof setTimeout>[] = [];
    let t = 0;
    const at = (fn: () => void) => timers.push(setTimeout(fn, t));
    for (let j = 0; j <= last; j++) {
      const m = models[j];
      at(() => setSt({ i: j, phase: "go" }));
      t += TRAVEL;
      at(() => setSt({ i: j, phase: "wait" }));
      t += waitFor(m);
      at(() => setSt({ i: j, phase: m.error ? "fail" : "ok" }));
      t += m.error ? SNAP : TRAVEL;
    }
    at(() => { setSt({ i: last, phase: "done" }); settle.current?.(true); });
    return () => timers.forEach(clearTimeout);
  }, [models, run, reduced, last]);

  // Live latency counter while a model is thinking, scaled to that attempt's real duration.
  useEffect(() => {
    setElapsed(0);
    if (st.phase !== "wait" || reduced) return;
    const m = models[st.i], t0 = performance.now(), dur = waitFor(m);
    const id = setInterval(() => setElapsed(Math.min(m.ms, Math.round(((performance.now() - t0) / dur) * m.ms))), 50);
    return () => clearInterval(id);
  }, [st, models, reduced]);

  const H = ROW * n + 10, cy = H / 2;
  const my = (j: number) => 34 + ROW * j;
  const branch = (j: number) => `M${RX} ${cy} C${(RX + MX0) / 2} ${cy} ${(RX + MX0) / 2} ${my(j)} ${MX0} ${my(j)}`;
  const out = (j: number) => `M${MX1} ${my(j)} C${(MX1 + SX) / 2} ${my(j)} ${(MX1 + SX) / 2} ${cy} ${SX} ${cy}`;

  const finished = st.phase === "done";
  const state = (j: number) => {
    if (j < st.i) return "failed";
    if (j > st.i) return finished && winner >= 0 ? "skipped" : "idle";
    if (st.phase === "go" || st.phase === "wait") return "trying";
    return models[j].error ? "failed" : "answered";
  };
  const sub = (j: number) => {
    const s = state(j), m = models[j];
    if (s === "failed") return m.error;
    if (s === "answered") return `ok · ${fmt(m.ms)}`;
    if (s === "skipped") return "not needed";
    if (s === "trying") return st.phase === "go" ? "sending" : fmt(elapsed);
    return rank(j);
  };
  const tried = models.slice(0, st.i + (st.phase === "fail" || st.phase === "ok" || finished ? 1 : 0));
  const total = models.slice(0, last + 1).reduce((s, m) => s + m.ms, 0);
  const cur = models[st.i];
  const status =
    st.phase === "go" || st.phase === "wait" ? `Trying ${cur.name} (${rank(st.i)})`
    : st.phase === "fail" ? `${cur.name} failed: ${cur.error} after ${fmt(cur.ms)}.${st.i + 1 < n ? ` Falling back to ${models[st.i + 1].name}.` : ""}`
    : winner < 0 ? `No model answered. All ${n} attempts failed.`
    : `${cur.name} answered in ${fmt(cur.ms)}, ${st.i === 0 ? "on the first try" : `after ${st.i} fallback${st.i > 1 ? "s" : ""}`}. ${fmt(total)} in total.`;
  const respState = !finished ? "idle" : winner < 0 ? "failed" : "done";

  return (
    <div className={cx("yr-fallback-chain", reduced && "is-reduced", className)}>
      <div className="yr-fallback-chain__head">
        <span className="yr-fallback-chain__title">{title}</span>
        <span className="yr-fallback-chain__req" title={request}>{request}</span>
        <button type="button" className="yr-fallback-chain__btn" onClick={() => setRun((r) => r + 1)}>Replay</button>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Request routed through ${models.map((m) => m.name).join(", then ")}`}>
        {models.map((_, j) => <path key={`o${j}`} className="yr-fallback-chain__out" d={out(j)} />)}
        {models.map((_, j) => (
          <g key={`b${j}`}>
            <path className="yr-fallback-chain__branch" d={branch(j)} pathLength={100} data-state={state(j)} />
            <path className="yr-fallback-chain__snap" data-on={state(j) === "failed" || undefined}
              d={`M${(RX + MX0) / 2 - 5} ${(cy + my(j)) / 2 - 6} l4 5 -3 2 4 5 M${(RX + MX0) / 2 + 5} ${(cy + my(j)) / 2 - 6} l-4 5 3 2 -4 5`} />
          </g>
        ))}
        {winner >= 0 && <path className="yr-fallback-chain__run" d={out(winner)} pathLength={100}
          data-on={(st.i === winner && (st.phase === "ok" || finished)) || undefined} />}

        <g className="yr-fallback-chain__node">
          <rect className="yr-fallback-chain__shape" x={8} y={cy - 22} width={RX - 8} height={44} rx={12} />
          <text className="yr-fallback-chain__label" x={(8 + RX) / 2} y={cy - 2} textAnchor="middle">Request</text>
          <text className="yr-fallback-chain__sub" x={(8 + RX) / 2} y={cy + 13} textAnchor="middle">POST /chat</text>
        </g>

        {models.map((m, j) => {
          const s = state(j), y = my(j);
          return (
            <g key={m.name} className="yr-fallback-chain__node" data-state={s} data-wait={(s === "trying" && st.phase === "wait") || undefined}>
              <rect className="yr-fallback-chain__ring" x={MX0} y={y - 22} width={MX1 - MX0} height={44} rx={14} />
              <rect className="yr-fallback-chain__shape" x={MX0} y={y - 22} width={MX1 - MX0} height={44} rx={14} />
              <circle className="yr-fallback-chain__badge" cx={MX0 + 20} cy={y} r={10} />
              {s === "failed" ? <path className="yr-fallback-chain__mark" d={`M${MX0 + 16} ${y - 4} l8 8 M${MX0 + 24} ${y - 4} l-8 8`} />
                : s === "answered" ? <path className="yr-fallback-chain__mark" d={`M${MX0 + 15} ${y} l3.5 3.5 6.5 -7`} />
                : <text className="yr-fallback-chain__num" x={MX0 + 20} y={y + 3.5} textAnchor="middle">{j + 1}</text>}
              <text className="yr-fallback-chain__label" x={MX0 + 38} y={y - 2}>{m.name}</text>
              <text className="yr-fallback-chain__sub" x={MX0 + 38} y={y + 13}>{sub(j)}</text>
            </g>
          );
        })}

        <g className="yr-fallback-chain__node yr-fallback-chain__resp" data-state={respState}>
          <rect className="yr-fallback-chain__shape" x={SX} y={cy - 22} width={W - 8 - SX} height={44} rx={12} />
          <text className="yr-fallback-chain__label" x={(SX + W - 8) / 2} y={cy - 2} textAnchor="middle">Response</text>
          <text className="yr-fallback-chain__sub" x={(SX + W - 8) / 2} y={cy + 13} textAnchor="middle">
            {respState === "done" ? "200 OK" : respState === "failed" ? "503" : "waiting"}
          </text>
        </g>

        {!reduced && (st.phase === "go" || st.phase === "ok") && (
          <circle key={`${run}-${st.i}-${st.phase}`} r={5} className="yr-fallback-chain__light">
            <animateMotion ref={(el) => { el?.beginElement(); }} begin="indefinite" dur={`${TRAVEL}ms`} fill="freeze"
              keyPoints="0;1" keyTimes="0;1" calcMode="spline" keySplines=".45 0 .25 1" path={st.phase === "go" ? branch(st.i) : out(st.i)} />
          </circle>
        )}
      </svg>
      <p className="yr-fallback-chain__status" role="status" aria-live="polite">{status}</p>
      <ul className="yr-fallback-chain__log" aria-label="Attempts">
        {tried.map((m) => (
          <li key={`${run}-${m.name}`} className="yr-fallback-chain__row">
            <i className={cx("yr-fallback-chain__dot", !m.error && "yr-fallback-chain__dot--ok")} aria-hidden="true" />
            <b>{m.name}</b><span>{m.error ?? "answered"}</span><span>{fmt(m.ms)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

const SCENARIOS: { request: string; models: FallbackModel[] }[] = [
  { request: "Summarise the Q3 board report", models: [
    { name: "Atlas Large", ms: 8000, error: "timed out" },
    { name: "Atlas Fast", ms: 120, error: "429 rate limited" },
    { name: "Northwind 2", ms: 640 },
    { name: "Contoso Lite", ms: 0 },
  ] },
  { request: "Draft a reply to Fabrikam", models: [
    { name: "Northwind 2", ms: 310, error: "500 server error" },
    { name: "Contoso Lite", ms: 420 },
    { name: "Atlas Large", ms: 0 },
    { name: "Atlas Fast", ms: 0 },
  ] },
  { request: "Classify ticket 4127", models: [
    { name: "Atlas Fast", ms: 380 },
    { name: "Northwind 2", ms: 0 },
    { name: "Contoso Lite", ms: 0 },
    { name: "Atlas Large", ms: 0 },
  ] },
];

export function Demo() {
  const reduced = useReducedMotion();
  const [k, setK] = useState(0);
  const [settled, setSettled] = useState(false);
  useEffect(() => {
    if (!settled || reduced) return;
    const t = setTimeout(() => setK((x) => (x + 1) % SCENARIOS.length), 2600);
    return () => clearTimeout(t);
  }, [settled, reduced]);
  return <FallbackChain request={SCENARIOS[k].request} models={SCENARIOS[k].models} onSettle={setSettled} />;
}
