// Experiment card: an A/B test in two lines that unfolds on hover into a linked chart, a metric switch with rolling numbers and a winner you pick with a click.
import { useEffect, useId, useRef, useState } from "react";
import { useCss, useReducedMotion } from "../_shared";

const CSS = `
.yr-experiment-card { width: 100%; max-width: 400px; box-sizing: border-box; border-radius: 16px; border: 1px solid var(--line); background: var(--surface);
  color: var(--ink); font-family: var(--font); font-size: 13px; transition: box-shadow 300ms, border-color 300ms; }
.yr-experiment-card[data-open] { box-shadow: 0 22px 44px -26px rgba(0,0,0,.55); border-color: var(--line-strong); }
.yr-experiment-card__head { display: flex; align-items: center; gap: 8px; width: 100%; padding: 12px 14px 6px; border: 0; background: none; color: inherit; font: inherit;
  text-align: left; cursor: pointer; border-radius: 16px 16px 0 0; }
.yr-experiment-card__head:focus-visible, .yr-experiment-card__seg button:focus-visible, .yr-experiment-card__var:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; }
.yr-experiment-card__live { width: 7px; height: 7px; border-radius: 50%; background: var(--ok); box-shadow: 0 0 0 0 var(--ok); animation: yr-experiment-card-live 1.8s ease-out infinite; }
.yr-experiment-card__live[data-done] { background: var(--ink-faint); animation: none; }
.yr-experiment-card__name { font-weight: 600; flex: 1; }
.yr-experiment-card__day { font: 11px var(--mono); color: var(--ink-faint); }
.yr-experiment-card__chev { color: var(--ink-faint); transition: transform 400ms cubic-bezier(.34,1.56,.64,1); }
.yr-experiment-card[data-open] .yr-experiment-card__chev { transform: rotate(180deg); }
.yr-experiment-card__vars { padding: 0 8px 8px; display: grid; }
.yr-experiment-card__var { width: 100%; border: 0; background: none; color: inherit; font: inherit; text-align: left; cursor: pointer; display: grid; grid-template-columns: 20px 1fr auto 58px; align-items: center; gap: 8px; padding: 5px 6px; border-radius: 8px; transition: background 180ms, opacity 200ms, transform 160ms; }
.yr-experiment-card__var:active { transform: scale(.985); }
.yr-experiment-card__var[aria-pressed="true"] { background: color-mix(in srgb, var(--ok) 10%, transparent); }
.yr-experiment-card__var:hover, .yr-experiment-card__var[data-hot] { background: color-mix(in srgb, var(--ink) 6%, transparent); }
.yr-experiment-card__vars[data-hot] .yr-experiment-card__var:not([data-hot]) { opacity: .5; }
.yr-experiment-card__tag { width: 20px; height: 20px; border-radius: 6px; display: grid; place-items: center; font: 600 11px var(--font); }
.yr-experiment-card__val { font-variant-numeric: tabular-nums; font-weight: 600; }
.yr-experiment-card__lift { font: 11px var(--mono); text-align: right; font-variant-numeric: tabular-nums; }
.yr-experiment-card__win { font: 600 9.5px var(--font); text-transform: uppercase; letter-spacing: .05em; padding: 2px 6px; border-radius: 99px; margin-left: 6px;
  background: color-mix(in srgb, var(--ok) 18%, transparent); color: var(--ok); animation: yr-experiment-card-pop 500ms cubic-bezier(.34,1.56,.64,1); }
.yr-experiment-card__win[data-lead] { background: color-mix(in srgb, var(--accent) 14%, transparent); color: var(--ink-dim); }
.yr-experiment-card__fold { display: grid; grid-template-rows: 0fr; transition: grid-template-rows 480ms cubic-bezier(.22,1,.36,1); }
.yr-experiment-card[data-open] .yr-experiment-card__fold { grid-template-rows: 1fr; }
.yr-experiment-card__inner { overflow: hidden; min-height: 0; }
.yr-experiment-card__body { padding: 4px 14px 14px; display: grid; gap: 10px; opacity: 0; transform: translateY(-6px); transition: opacity 300ms, transform 400ms cubic-bezier(.22,1,.36,1); }
.yr-experiment-card[data-open] .yr-experiment-card__body { opacity: 1; transform: none; transition-delay: 80ms; }
.yr-experiment-card__seg { position: relative; display: grid; grid-auto-flow: column; grid-auto-columns: 1fr; padding: 3px; border-radius: 9px; background: var(--track); }
.yr-experiment-card__seg button { position: relative; z-index: 1; border: 0; background: none; font: 500 11.5px var(--font); color: var(--ink-dim); padding: 5px 4px; border-radius: 7px; cursor: pointer; }
.yr-experiment-card__seg button[aria-selected="true"] { color: var(--ink); }
.yr-experiment-card__thumb { position: absolute; top: 3px; bottom: 3px; left: 3px; border-radius: 7px; background: var(--surface); box-shadow: 0 1px 3px rgba(0,0,0,.2);
  transition: transform 420ms cubic-bezier(.34,1.56,.64,1); }
.yr-experiment-card__chart { width: 100%; height: auto; display: block; overflow: visible; }
.yr-experiment-card__line { fill: none; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; transition: d 600ms cubic-bezier(.22,1,.36,1), opacity 200ms, stroke-width 200ms; }
.yr-experiment-card__dot { transition: cx 600ms cubic-bezier(.22,1,.36,1), cy 600ms cubic-bezier(.22,1,.36,1); }
.yr-experiment-card__conf { display: grid; gap: 5px; font-size: 11.5px; color: var(--ink-dim); }
.yr-experiment-card__meter { height: 5px; border-radius: 3px; background: var(--track); overflow: hidden; }
.yr-experiment-card__meter span { display: block; height: 100%; border-radius: 3px; transition: width 700ms cubic-bezier(.22,1,.36,1), background 300ms; }
@keyframes yr-experiment-card-live { 70% { box-shadow: 0 0 0 6px transparent; } 100% { box-shadow: 0 0 0 0 transparent; } }
@keyframes yr-experiment-card-pop { from { opacity: 0; transform: scale(.6); } }
.yr-experiment-card[data-reduced] * { animation: none !important; transition: none !important; }
`;

export type ExperimentMetric = { id: string; label: string; unit: "%" | "$"; higherIsBetter: boolean; a: number[]; b: number[] };
export type ExperimentCardProps = {
  name: string;
  variants: [string, string];
  metrics: ExperimentMetric[];
  /** Days of data collected so far */
  day: number;
  /** Chance that B really differs from A, 0 to 100 */
  confidence: number;
  /** The variant you picked; leave out to let the card keep it */
  winner?: "a" | "b" | null;
  onPick?: (winner: "a" | "b" | null) => void;
};

function useRoll(target: number, reduced: boolean, ms = 700) {
  const [v, setV] = useState(target);
  const cur = useRef(target);
  useEffect(() => {
    if (reduced) { cur.current = target; setV(target); return; }
    const a = cur.current, t0 = performance.now();
    let raf = 0;
    const step = (t: number) => {
      const k = Math.min(1, (t - t0) / ms);
      cur.current = a + (target - a) * (1 - Math.pow(1 - k, 3));
      setV(cur.current);
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [target, reduced, ms]);
  return v;
}

const fmt = (v: number, unit: "%" | "$") => (unit === "%" ? `${v.toFixed(2)}%` : `$${v.toFixed(2)}`);
function Value({ v, unit, reduced }: { v: number; unit: "%" | "$"; reduced: boolean }) {
  return <>{fmt(useRoll(v, reduced), unit)}</>;
}

export function ExperimentCard({ name, variants, metrics, day, confidence, winner: chosen, onPick }: ExperimentCardProps) {
  useCss("experiment-card", CSS);
  const reduced = useReducedMotion();
  const id = useId();
  const [hover, setHover] = useState(false);
  const [pinned, setPinned] = useState(false);
  const [m, setM] = useState(0);
  const [hot, setHot] = useState<"a" | "b" | null>(null);
  const open = hover || pinned;
  const metric = metrics[m];
  const sa = metric.a.slice(0, day), sb = metric.b.slice(0, day);
  const va = sa[sa.length - 1], vb = sb[sb.length - 1];
  const lift = ((vb - va) / va) * 100;
  const good = metric.higherIsBetter ? lift > 0 : lift < 0;
  const done = confidence >= 95;
  const leader = good ? "b" : "a";
  const [own, setOwn] = useState<"a" | "b" | null>(null);
  const winner = chosen !== undefined ? chosen : own;
  const pick = (k: "a" | "b") => { const v = winner === k ? null : k; setOwn(v); onPick?.(v); };

  const all = [...metric.a, ...metric.b];
  const lo = Math.min(...all), hi = Math.max(...all);
  const n = metric.a.length;
  const pt = (v: number, i: number) => [6 + (i / (n - 1)) * 408, 76 - ((v - lo) / (hi - lo || 1)) * 68] as const;
  const path = (s: number[]) => s.map((v, i) => `${i ? "L" : "M"}${pt(v, i).join(" ")}`).join(" ");

  const segKeys = (e: React.KeyboardEvent) => {
    const d = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!d) return;
    const next = (m + d + metrics.length) % metrics.length;
    setM(next);
    (e.currentTarget.parentElement?.querySelectorAll("button")[next] as HTMLButtonElement | undefined)?.focus();
  };

  const row = (key: "a" | "b", label: string, v: number) => (
    <button type="button" className="yr-experiment-card__var" data-hot={hot === key ? "" : undefined} aria-pressed={winner === key}
      onPointerEnter={() => setHot(key)} onPointerLeave={() => setHot(null)} onFocus={() => setHot(key)} onBlur={() => setHot(null)} onClick={() => pick(key)}
      aria-label={`Pick variant ${key.toUpperCase()}, ${label}, ${fmt(v, metric.unit)} as winner`}>
      <span className="yr-experiment-card__tag" style={key === "a" ? { background: "var(--ink-faint)", color: "var(--surface)" } : { background: "var(--accent)", color: "var(--on-accent, #fff)" }}>{key.toUpperCase()}</span>
      <span style={{ minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
        {label}{winner === key ? <span className="yr-experiment-card__win">Winner</span>
          : !winner && done && leader === key && <span className="yr-experiment-card__win" data-lead="">Leading</span>}
      </span>
      <span className="yr-experiment-card__val"><Value v={v} unit={metric.unit} reduced={reduced} /></span>
      <span className="yr-experiment-card__lift" style={{ color: key === "a" ? "var(--ink-faint)" : good ? "var(--ok)" : "var(--danger)" }}>
        {key === "a" ? "control" : `${lift > 0 ? "+" : ""}${lift.toFixed(1)}%`}
      </span>
    </button>
  );

  return (
    <article className="yr-experiment-card" data-open={open ? "" : undefined} data-reduced={reduced ? "" : undefined}
      onPointerEnter={(e) => e.pointerType === "mouse" && setHover(true)} onPointerLeave={() => setHover(false)}
      onKeyDown={(e) => e.key === "Escape" && setPinned(false)}>
      <button className="yr-experiment-card__head" aria-expanded={open} aria-controls={id} onClick={() => setPinned(!pinned)}>
        <span className="yr-experiment-card__live" data-done={done ? "" : undefined} aria-hidden="true" />
        <span className="yr-experiment-card__name">{name}</span>
        <span className="yr-experiment-card__day">{done ? "decided" : "running"} · day {day}</span>
        <svg className="yr-experiment-card__chev" width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M3 4.5 6 7.5 9 4.5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg>
      </button>
      <div className="yr-experiment-card__vars" data-hot={hot ? "" : undefined}>
        {row("a", variants[0], va)}
        {row("b", variants[1], vb)}
      </div>
      <div className="yr-experiment-card__fold" id={id}>
        <div className="yr-experiment-card__inner">
          <div className="yr-experiment-card__body">
            <div className="yr-experiment-card__seg" role="tablist" aria-label="Metric">
              <span className="yr-experiment-card__thumb" aria-hidden="true" style={{ width: `calc((100% - 6px) / ${metrics.length})`, transform: `translateX(${m * 100}%)` }} />
              {metrics.map((x, i) => (
                <button key={x.id} role="tab" aria-selected={i === m} tabIndex={open ? (i === m ? 0 : -1) : -1} onClick={() => setM(i)} onKeyDown={segKeys}>{x.label}</button>
              ))}
            </div>
            <svg className="yr-experiment-card__chart" viewBox="0 0 420 84" role="img"
              aria-label={`${metric.label} by day: A ${fmt(va, metric.unit)}, B ${fmt(vb, metric.unit)}`}>
              {[12, 42, 72].map((y) => <line key={y} x1="0" x2="420" y1={y} y2={y} stroke="var(--line)" strokeDasharray="2 4" />)}
              <path className="yr-experiment-card__line" d={path(sa)} stroke="var(--ink-faint)" strokeDasharray="4 3" vectorEffect="non-scaling-stroke"
                style={{ opacity: hot === "b" ? 0.3 : 1, strokeWidth: hot === "a" ? 3 : 2 }} />
              <path className="yr-experiment-card__line" d={path(sb)} stroke="var(--accent)" vectorEffect="non-scaling-stroke"
                style={{ opacity: hot === "a" ? 0.3 : 1, strokeWidth: hot === "b" ? 3 : 2 }} />
              {(["a", "b"] as const).map((k) => {
                const s = k === "a" ? sa : sb;
                const [x, y] = pt(s[s.length - 1], s.length - 1);
                return <circle key={k} className="yr-experiment-card__dot" cx={x} cy={y} r="3.5" fill={k === "a" ? "var(--ink-faint)" : "var(--accent)"} stroke="var(--surface)" strokeWidth="1.5" />;
              })}
            </svg>
            <div className="yr-experiment-card__conf" aria-live="polite">
              <span>{winner ? `You picked variant ${winner.toUpperCase()}, click it again to undo`
                : done ? `Variant ${leader.toUpperCase()} leads on ${metric.label.toLowerCase()} with ${confidence}% confidence, click a variant to pick it`
                : `${confidence}% confidence so far, needs 95%`}</span>
              <span className="yr-experiment-card__meter"><span style={{ width: `${confidence}%`, background: done || winner ? "var(--ok)" : "var(--accent)" }} /></span>
            </div>
          </div>
        </div>
      </div>
    </article>
  );
}

// Cumulative daily averages with a little noise, so the lines wobble and then settle.
function series(base: number, lift: number, seed: number) {
  let s = seed, sum = 0;
  return Array.from({ length: 14 }, (_, i) => {
    s = (s * 9301 + 49297) % 233280;
    sum += base * (1 + lift) * (1 + ((s / 233280) - 0.5) * 0.5);
    return +(sum / (i + 1)).toFixed(3);
  });
}
const METRICS: ExperimentMetric[] = [
  { id: "conv", label: "Conversion", unit: "%", higherIsBetter: true, a: series(3.1, 0, 7), b: series(3.1, 0.14, 21) },
  { id: "rev", label: "Revenue / visitor", unit: "$", higherIsBetter: true, a: series(2.4, 0, 3), b: series(2.4, 0.09, 11) },
  { id: "bounce", label: "Bounce", unit: "%", higherIsBetter: false, a: series(41, 0, 5), b: series(41, -0.06, 17) },
];

export function Demo() {
  const reduced = useReducedMotion();
  const [day, setDay] = useState(reduced ? 14 : 3);
  const [winner, setWinner] = useState<"a" | "b" | null>(null);
  const [touched, setTouched] = useState(false);
  useEffect(() => {
    if (reduced) return setDay(14);
    if (touched) return; // once you pick, the loop stops and the card is yours
    // On the decided day the demo picks the leader itself, then the test starts over.
    const t = setTimeout(() => {
      if (day >= 14 && !winner) return setWinner("b");
      setWinner(null);
      setDay((d) => (d >= 14 ? 3 : d + 1));
    }, day >= 14 ? 2600 : 1800);
    return () => clearTimeout(t);
  }, [day, reduced, winner, touched]);
  const confidence = Math.min(98, Math.round(48 + day * 3.6));
  return (
    <div style={{ width: 400, maxWidth: "100%", padding: 8 }}>
      <ExperimentCard name="One-page checkout" variants={["Current checkout", "One-page checkout"]} metrics={METRICS} day={day} confidence={confidence}
        winner={winner} onPick={(w) => { setTouched(true); setWinner(w); }} />
    </div>
  );
}
