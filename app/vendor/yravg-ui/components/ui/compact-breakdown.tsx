// Compact breakdown: a total split into parts; numbers roll, the bar glides and ranked rows swap places on a period change.
import { useEffect, useRef, useState } from "react";
import { useCss, useReducedMotion } from "../_shared";

const CSS = `
.yr-compact-breakdown { width: 100%; max-width: 380px; box-sizing: border-box; padding: 18px; border-radius: 18px; border: 1px solid var(--line);
  background: var(--surface); color: var(--ink); font-family: var(--font); box-shadow: 0 18px 40px -28px rgba(0,0,0,.5); }
.yr-compact-breakdown__head { display: flex; justify-content: space-between; align-items: center; gap: 12px; }
.yr-compact-breakdown__label { font-size: 12px; color: var(--ink-dim); letter-spacing: .02em; }
.yr-compact-breakdown__tabs { position: relative; display: inline-flex; padding: 3px; border-radius: 10px; background: var(--track); }
.yr-compact-breakdown__pill { position: absolute; top: 3px; bottom: 3px; left: 3px; border-radius: 8px; background: var(--surface);
  box-shadow: 0 1px 3px rgba(0,0,0,.18); transition: transform 420ms cubic-bezier(.34,1.56,.64,1); }
.yr-compact-breakdown__tab { position: relative; z-index: 1; border: 0; background: none; font: 500 12px var(--font); color: var(--ink-dim);
  padding: 4px 0; border-radius: 8px; cursor: pointer; transition: color 200ms; }
.yr-compact-breakdown__tab[aria-selected="true"] { color: var(--ink); }
.yr-compact-breakdown__tab:focus-visible, .yr-compact-breakdown__row:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.yr-compact-breakdown__total { margin: 10px 0 2px; font: 600 32px var(--font); letter-spacing: -.02em; font-variant-numeric: tabular-nums; }
.yr-compact-breakdown__delta { font-size: 12px; font-variant-numeric: tabular-nums; transition: color 300ms; }
.yr-compact-breakdown__bar { display: flex; height: 10px; gap: 3px; margin: 14px 0 12px; }
.yr-compact-breakdown__seg { height: 100%; border-radius: 4px; min-width: 4px; transition: flex-grow 700ms cubic-bezier(.22,1,.36,1), opacity 200ms; }
.yr-compact-breakdown__rows { position: relative; }
.yr-compact-breakdown__row { position: absolute; left: 0; right: 0; height: 34px; display: grid; grid-template-columns: 16px 10px 1fr auto 46px;
  align-items: center; gap: 8px; padding: 0 6px; border-radius: 8px; font-size: 13px; cursor: default; box-sizing: border-box;
  transition: transform 650ms cubic-bezier(.34,1.3,.64,1), background 200ms; }
.yr-compact-breakdown__row:hover, .yr-compact-breakdown__row[data-hot] { background: color-mix(in srgb, var(--ink) 6%, transparent); }
.yr-compact-breakdown__rank { font: 11px var(--mono); color: var(--ink-faint); }
.yr-compact-breakdown__dot { width: 8px; height: 8px; border-radius: 3px; }
.yr-compact-breakdown__num { font-variant-numeric: tabular-nums; font-weight: 500; }
.yr-compact-breakdown__pct { font: 11px var(--mono); color: var(--ink-dim); text-align: right; font-variant-numeric: tabular-nums; }
.yr-compact-breakdown[data-reduced] * { transition: none !important; }
`;

export type BreakdownPart = { id: string; label: string; color: string };
export type CompactBreakdownProps = {
  title: string;
  parts: BreakdownPart[];
  /** Values per period, keyed by period label, in the same order as parts */
  periods: Record<string, number[]>;
  /** Total of the period before, per period label, for the change line */
  previous: Record<string, number>;
  period: string;
  onPeriodChange: (p: string) => void;
  format?: (n: number) => string;
};

const ROW = 36;

function useRoll(target: number, reduced: boolean, ms = 800) {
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

function Num({ value, format, reduced }: { value: number; format: (n: number) => string; reduced: boolean }) {
  return <>{format(useRoll(value, reduced))}</>;
}

export function CompactBreakdown({ title, parts, periods, previous, period, onPeriodChange, format = (n) => Math.round(n).toLocaleString("en-US") }: CompactBreakdownProps) {
  useCss("compact-breakdown", CSS);
  const reduced = useReducedMotion();
  const [hot, setHot] = useState<string | null>(null);
  const keys = Object.keys(periods);
  const idx = keys.indexOf(period);
  const values = periods[period];
  const total = values.reduce((a, b) => a + b, 0);
  const prev = previous[period];
  const order = parts.map((p, i) => ({ ...p, value: values[i] })).sort((a, b) => b.value - a.value);
  const rank = new Map(order.map((p, i) => [p.id, i]));
  const tabW = 44;

  const keyNav = (e: React.KeyboardEvent) => {
    const d = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!d) return;
    e.preventDefault();
    const next = keys[(idx + d + keys.length) % keys.length];
    onPeriodChange(next);
    (e.currentTarget.parentElement?.querySelectorAll("button")[keys.indexOf(next)] as HTMLButtonElement | undefined)?.focus();
  };

  return (
    <section className="yr-compact-breakdown" data-reduced={reduced ? "" : undefined} aria-label={title}>
      <div className="yr-compact-breakdown__head">
        <span className="yr-compact-breakdown__label">{title}</span>
        <div className="yr-compact-breakdown__tabs" role="tablist" aria-label="Period">
          <span className="yr-compact-breakdown__pill" style={{ width: tabW, transform: `translateX(${idx * tabW}px)` }} aria-hidden="true" />
          {keys.map((k) => (
            <button key={k} role="tab" aria-selected={k === period} tabIndex={k === period ? 0 : -1} className="yr-compact-breakdown__tab"
              style={{ width: tabW }} onClick={() => onPeriodChange(k)} onKeyDown={keyNav}>{k}</button>
          ))}
        </div>
      </div>
      <div className="yr-compact-breakdown__total" aria-live="polite"><Num value={total} format={format} reduced={reduced} /></div>
      <div className="yr-compact-breakdown__delta" style={{ color: total >= prev ? "var(--ok)" : "var(--danger)" }}>
        {total >= prev ? "Up" : "Down"} {Math.abs(((total - prev) / prev) * 100).toFixed(1)}% on the previous {period}
      </div>
      <div className="yr-compact-breakdown__bar" aria-hidden="true">
        {parts.map((p, i) => (
          <span key={p.id} className="yr-compact-breakdown__seg"
            style={{ flexGrow: values[i], background: p.color, opacity: hot && hot !== p.id ? 0.3 : 1 }} />
        ))}
      </div>
      <ol className="yr-compact-breakdown__rows" style={{ height: parts.length * ROW, margin: 0, padding: 0, listStyle: "none" }}>
        {parts.map((p, i) => {
          const r = rank.get(p.id)!;
          return (
            <li key={p.id} tabIndex={0} className="yr-compact-breakdown__row" data-hot={hot === p.id ? "" : undefined}
              style={{ transform: `translateY(${r * ROW}px)` }} onPointerEnter={() => setHot(p.id)} onPointerLeave={() => setHot(null)}
              onFocus={() => setHot(p.id)} onBlur={() => setHot(null)} aria-label={`${r + 1}. ${p.label}, ${format(values[i])}`}>
              <span className="yr-compact-breakdown__rank">{r + 1}</span>
              <span className="yr-compact-breakdown__dot" style={{ background: p.color }} />
              <span>{p.label}</span>
              <span className="yr-compact-breakdown__num"><Num value={values[i]} format={format} reduced={reduced} /></span>
              <span className="yr-compact-breakdown__pct">{((values[i] / total) * 100).toFixed(0)}%</span>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

const PARTS: BreakdownPart[] = [
  { id: "search", label: "Search", color: "var(--accent)" },
  { id: "direct", label: "Direct", color: "var(--ok)" },
  { id: "referral", label: "Referral", color: "var(--warn)" },
  { id: "social", label: "Social", color: "color-mix(in srgb, var(--accent) 50%, var(--danger))" },
  { id: "email", label: "Email", color: "var(--ink-faint)" },
];
const PREVIOUS = { "7d": 11720, "30d": 49310, "90d": 158400 };
const PERIODS = {
  "7d": [4210, 3120, 1980, 2440, 860],
  "30d": [16840, 14920, 9310, 7650, 4020],
  "90d": [48200, 51900, 22400, 31800, 17100],
};

export function Demo() {
  const [period, setPeriod] = useState("7d");
  const [auto, setAuto] = useState(true);
  const reduced = useReducedMotion();
  useEffect(() => {
    if (!auto || reduced) return;
    const keys = Object.keys(PERIODS);
    const id = setInterval(() => setPeriod((p) => keys[(keys.indexOf(p) + 1) % keys.length]), 3200);
    return () => clearInterval(id);
  }, [auto, reduced]);
  return (
    <div style={{ padding: 8, width: 380, maxWidth: "100%" }} onPointerDown={() => setAuto(false)} onKeyDown={() => setAuto(false)}>
      <CompactBreakdown title="Visitors by source" parts={PARTS} periods={PERIODS} previous={PREVIOUS} period={period} onPeriodChange={setPeriod} />
    </div>
  );
}
