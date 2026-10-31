// KPI board: three trend cards, an overview chart that compares this period with the last, and a focus card; hovering any day updates all of them,
// and every number rolls when the range changes.
import { useEffect, useRef, useState } from "react";
import { useCss, useReducedMotion } from "../_shared";

const CSS = `
.yr-kpi-board { font-family: var(--font); color: var(--ink); background: var(--canvas); border: 1px solid var(--line); border-radius: 20px; max-width: 1180px; padding: 24px; display: grid; gap: 16px;
  grid-template-columns: repeat(3, minmax(0,1fr)) 280px; grid-template-areas: "a b c f" "o o o f"; }
.yr-kpi-board button:focus-visible, .yr-kpi-board svg:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.yr-kpi-board__card { all: unset; box-sizing: border-box; cursor: pointer; background: var(--surface); border: 1px solid var(--line); border-radius: 16px; padding: 16px; display: grid; gap: 4px; min-width: 0;
  animation: yr-kpi-board-in 560ms cubic-bezier(.22,1,.36,1) both; transition: border-color 200ms ease, transform 200ms cubic-bezier(.34,1.56,.64,1), box-shadow 200ms ease; }
.yr-kpi-board__card:hover { transform: translateY(-2px); box-shadow: 0 14px 28px -20px rgba(0,0,0,.45); }
.yr-kpi-board__card[aria-pressed="true"] { border-color: var(--accent); box-shadow: 0 0 0 1px var(--accent) inset; }
.yr-kpi-board__label { font-size: 12px; color: var(--ink-dim); display: flex; justify-content: space-between; gap: 8px; }
.yr-kpi-board__value { font-size: 26px; font-weight: 650; letter-spacing: -.02em; font-variant-numeric: tabular-nums; }
.yr-kpi-board__delta { font-size: 12px; font-weight: 550; font-variant-numeric: tabular-nums; display: inline-flex; gap: 4px; align-items: center; }
.yr-kpi-board__spark { width: 100%; height: 40px; margin-top: 6px; display: block; overflow: visible; }
.yr-kpi-board__draw { stroke-dasharray: 1; stroke-dashoffset: 1; animation: yr-kpi-board-draw 1200ms cubic-bezier(.22,1,.36,1) forwards; }
.yr-kpi-board__panel { background: var(--surface); border: 1px solid var(--line); border-radius: 16px; padding: 18px; min-width: 0; animation: yr-kpi-board-in 600ms 120ms cubic-bezier(.22,1,.36,1) both; }
.yr-kpi-board__head { display: flex; justify-content: space-between; align-items: center; gap: 12px; flex-wrap: wrap; margin-bottom: 10px; }
.yr-kpi-board__title { font-size: 14px; font-weight: 600; }
.yr-kpi-board__range { position: relative; display: grid; grid-auto-flow: column; grid-auto-columns: 1fr; padding: 3px; border-radius: 10px; background: var(--track); }
.yr-kpi-board__range::before { content: ""; position: absolute; top: 3px; bottom: 3px; left: 3px; width: calc((100% - 6px) / var(--n)); border-radius: 8px; background: var(--surface);
  box-shadow: 0 1px 3px rgba(0,0,0,.18); transform: translateX(calc(var(--i) * 100%)); transition: transform 420ms cubic-bezier(.34,1.3,.64,1); }
.yr-kpi-board__range button { all: unset; position: relative; z-index: 1; cursor: pointer; text-align: center; font-size: 12px; font-weight: 550; padding: 4px 12px; border-radius: 8px; color: var(--ink-dim); transition: color 200ms; }
.yr-kpi-board__range button[aria-checked="true"] { color: var(--ink); }
.yr-kpi-board__legend { display: flex; gap: 14px; font-size: 12px; color: var(--ink-dim); }
.yr-kpi-board__legend span { display: inline-flex; align-items: center; gap: 6px; }
.yr-kpi-board__chart { position: relative; }
.yr-kpi-board__chart svg { display: block; width: 100%; height: auto; overflow: visible; touch-action: pan-y; }
.yr-kpi-board__area { animation: yr-kpi-board-fade 900ms 300ms ease both; }
.yr-kpi-board__tip { position: absolute; top: 4px; pointer-events: none; background: var(--surface); border: 1px solid var(--line-strong); border-radius: 10px; padding: 8px 10px; font-size: 12px; display: grid; gap: 3px; min-width: 140px;
  box-shadow: 0 12px 24px -12px rgba(0,0,0,.4); transition: left 140ms cubic-bezier(.22,1,.36,1); font-variant-numeric: tabular-nums; }
.yr-kpi-board__tip div { display: flex; justify-content: space-between; gap: 12px; }
.yr-kpi-board__focus { display: grid; gap: 14px; align-content: start; }
.yr-kpi-board__ring { position: relative; width: 150px; height: 150px; margin: 4px auto 0; }
.yr-kpi-board__ring svg { transform: rotate(-90deg); display: block; }
.yr-kpi-board__ring circle:last-child { transition: stroke-dashoffset 700ms cubic-bezier(.22,1,.36,1); }
.yr-kpi-board__ring-text { position: absolute; inset: 0; display: grid; place-content: center; text-align: center; }
.yr-kpi-board__ring-text b { font-size: 28px; font-weight: 650; font-variant-numeric: tabular-nums; }
.yr-kpi-board__ring-text span { font-size: 11px; color: var(--ink-faint); }
.yr-kpi-board__facts { display: grid; gap: 8px; font-size: 13px; }
.yr-kpi-board__facts div { display: flex; justify-content: space-between; color: var(--ink-dim); font-variant-numeric: tabular-nums; }
.yr-kpi-board__facts b { color: var(--ink); font-weight: 600; }
.yr-kpi-board__pill { font-size: 12px; font-weight: 550; padding: 4px 10px; border-radius: 99px; justify-self: start; }
@keyframes yr-kpi-board-in { from { opacity: 0; transform: translateY(10px); } }
@keyframes yr-kpi-board-fade { from { opacity: 0; } }
@keyframes yr-kpi-board-draw { to { stroke-dashoffset: 0; } }
.yr-kpi-board[data-reduced] * { animation: none !important; transition: none !important; }
.yr-kpi-board[data-reduced] .yr-kpi-board__draw { stroke-dashoffset: 0; }
@media (max-width: 980px) { .yr-kpi-board { grid-template-columns: repeat(3, minmax(0,1fr)); grid-template-areas: "a b c" "o o o" "f f f"; } }
@media (max-width: 640px) { .yr-kpi-board { grid-template-columns: 1fr; grid-template-areas: "a" "b" "c" "o" "f"; padding: 14px; } }
`;

export type Series = { key: string; label: string; current: number[]; previous: number[]; format: (n: number) => string };
export type KpiBoardProps = {
  /** current and previous hold one value per entry of days; a range shows the last N of them */
  series: Series[];
  days: string[];
  /** Target for the whole of days; scaled down for shorter ranges */
  goal: { series: string; target: number; label: string };
  ranges?: { label: string; days: number }[];
  /** Demo: step through the ranges every few seconds until someone interacts */
  autoplay?: boolean;
};
const RANGES = [{ label: "7 days", days: 7 }, { label: "30 days", days: 30 }, { label: "90 days", days: 90 }];

const W = 640, H = 220, P = { l: 8, r: 8, t: 12, b: 24 };
const sum = (a: number[], n = a.length) => a.slice(0, n).reduce((s, v) => s + v, 0);

function useRoll(target: number, reduced: boolean) {
  const [v, setV] = useState(reduced ? target : 0);
  const cur = useRef(reduced ? target : 0);
  useEffect(() => {
    if (reduced) { cur.current = target; setV(target); return; }
    const a = cur.current, t0 = performance.now();
    let raf = 0;
    const step = (t: number) => {
      const k = Math.min(1, (t - t0) / 650), n = a + (target - a) * (1 - Math.pow(1 - k, 3));
      cur.current = n; setV(n);
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [target, reduced]);
  return v;
}

const Roll = ({ v, f, reduced }: { v: number; f: (n: number) => string; reduced: boolean }) => <>{f(useRoll(v, reduced))}</>;

function line(v: number[], w: number, h: number, max: number, pad = 0) {
  return v.map((n, i) => `${i ? "L" : "M"}${(pad + (i / (v.length - 1)) * (w - pad * 2)).toFixed(1)},${(h - (n / max) * h).toFixed(1)}`).join(" ");
}

function TrendCard({ s, day, area, active, onPick, reduced, i }: { s: Series; day: number | null; area: string; active: boolean; onPick: () => void; reduced: boolean; i: number }) {
  // No hovered day: show period totals. A hovered day: show that day against the same day last period.
  const now = day === null ? sum(s.current) : s.current[day];
  const was = day === null ? sum(s.previous) : s.previous[day];
  const shown = useRoll(now, reduced);
  const d = ((now - was) / was) * 100;
  const dShown = useRoll(d, reduced);
  const max = Math.max(...s.current, ...s.previous);
  return (
    <button className="yr-kpi-board__card" style={{ gridArea: area, animationDelay: `${i * 80}ms` }} aria-pressed={active} onClick={onPick}>
      <span className="yr-kpi-board__label"><span>{s.label}</span><span>{day === null ? "This period" : "Selected day"}</span></span>
      <span className="yr-kpi-board__value">{s.format(shown)}</span>
      <span className="yr-kpi-board__delta" style={{ color: d >= 0 ? "var(--ok)" : "var(--danger)" }}>
        <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true" style={{ transform: d >= 0 ? undefined : "rotate(180deg)" }}><path d="M5 1 9 7H1z" fill="currentColor" /></svg>
        {Math.abs(dShown).toFixed(1)}% vs last period
      </span>
      <svg className="yr-kpi-board__spark" viewBox="0 0 200 40" preserveAspectRatio="none" aria-hidden="true">
        <path key={s.current.length} d={line(s.current, 200, 36, max)} transform="translate(0 2)" fill="none" stroke={d >= 0 ? "var(--ok)" : "var(--danger)"} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round"
          pathLength={1} className="yr-kpi-board__draw" style={{ animationDelay: `${200 + i * 100}ms` }} />
        {day !== null && <circle cx={(day / (s.current.length - 1)) * 200} cy={2 + 36 - (s.current[day] / max) * 36} r="3" fill="var(--surface)" stroke="var(--ink)" strokeWidth="1.5" />}
      </svg>
    </button>
  );
}

export function KpiBoard({ series: all, days: allDays, goal, ranges = RANGES, autoplay }: KpiBoardProps) {
  useCss("kpi-board", CSS);
  const reduced = useReducedMotion();
  const [day, setDay] = useState<number | null>(null);
  const [ri, setRi] = useState(Math.min(1, ranges.length - 1));
  const [auto, setAuto] = useState(!!autoplay);
  const k = Math.min(ranges[ri].days, allDays.length);
  const series = all.map((x) => ({ ...x, current: x.current.slice(-k), previous: x.previous.slice(-k) }));
  const days = allDays.slice(-k);
  const target = (goal.target * k) / allDays.length;
  const choose = (i: number) => { setRi((i + ranges.length) % ranges.length); setDay(null); };
  useEffect(() => {
    if (!auto || reduced) return;
    const t = setTimeout(() => choose(ri + 1), 4200);
    return () => clearTimeout(t);
  }, [auto, reduced, ri]);
  const rangeKeys = (e: React.KeyboardEvent) => {
    const d = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
    if (!d) return;
    e.preventDefault();
    choose(ri + d);
    (e.currentTarget.children[(ri + d + ranges.length) % ranges.length] as HTMLElement).focus();
  };
  const [pick, setPick] = useState(series[0].key);
  const svg = useRef<SVGSVGElement>(null);
  const s = series.find((x) => x.key === pick) ?? series[0];
  const n = s.current.length;
  const max = Math.max(...s.current, ...s.previous) * 1.1;
  const x = (i: number) => P.l + (i / (n - 1)) * (W - P.l - P.r);
  const y = (v: number) => P.t + (H - P.t - P.b) * (1 - v / max);
  const path = (v: number[]) => v.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(p).toFixed(1)}`).join(" ");

  const g = series.find((x) => x.key === goal.series) ?? series[0];
  const upTo = day === null ? n : day + 1;
  const reached = sum(g.current, upTo);
  const pct = Math.min(1, reached / target);
  const expected = upTo / n;
  const ringPct = useRoll(pct * 100, reduced);
  const R = 62, C = 2 * Math.PI * R;

  const pickDay = (e: React.PointerEvent) => {
    const r = svg.current!.getBoundingClientRect();
    const sx = ((e.clientX - r.left) / r.width) * W;
    setDay(Math.max(0, Math.min(n - 1, Math.round(((sx - P.l) / (W - P.l - P.r)) * (n - 1)))));
  };
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") return setDay(null);
    const d = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : e.key === "End" ? n : e.key === "Home" ? -n : 0;
    if (!d) return;
    e.preventDefault();
    setDay((v) => Math.max(0, Math.min(n - 1, (v ?? (d > 0 ? -1 : n)) + d)));
  };

  return (
    <section className="yr-kpi-board" data-reduced={reduced ? "" : undefined} aria-label="Key numbers" onPointerDown={() => setAuto(false)} onKeyDown={() => setAuto(false)}>
      {series.slice(0, 3).map((x, i) => (
        <TrendCard key={x.key} s={x} i={i} day={day} area={"abc"[i]} reduced={reduced} active={x.key === pick} onPick={() => setPick(x.key)} />
      ))}

      <div className="yr-kpi-board__panel" style={{ gridArea: "o" }}>
        <div className="yr-kpi-board__head">
          <div className="yr-kpi-board__title">{s.label}, this period against the last</div>
          <div className="yr-kpi-board__range" role="radiogroup" aria-label="Range" onKeyDown={rangeKeys} style={{ "--i": ri, "--n": ranges.length } as React.CSSProperties}>
            {ranges.map((x, i) => (
              <button key={x.label} type="button" role="radio" aria-checked={i === ri} tabIndex={i === ri ? 0 : -1} onClick={() => choose(i)}>{x.label}</button>
            ))}
          </div>
          <div className="yr-kpi-board__legend" aria-hidden="true">
            <span><svg width="18" height="4"><path d="M0 2h18" stroke="var(--accent)" strokeWidth="3" strokeLinecap="round" /></svg>This period</span>
            <span><svg width="18" height="4"><path d="M0 2h18" stroke="var(--ink-faint)" strokeWidth="2" strokeDasharray="3 3" /></svg>Last period</span>
          </div>
        </div>
        <div className="yr-kpi-board__chart">
          <svg ref={svg} viewBox={`0 0 ${W} ${H}`} role="img" tabIndex={0} aria-label={`${s.label} by day. Use the arrow keys to read any day, Escape to clear.`}
            onPointerMove={pickDay} onPointerDown={pickDay} onPointerLeave={() => setDay(null)} onKeyDown={onKey} onBlur={() => setDay(null)}>
            <defs>
              <linearGradient id="yr-kpi-board-fill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stopColor="var(--accent)" stopOpacity=".25" /><stop offset="1" stopColor="var(--accent)" stopOpacity="0" />
              </linearGradient>
            </defs>
            {[0.25, 0.5, 0.75, 1].map((t) => <line key={t} x1={P.l} x2={W - P.r} y1={y(max * t)} y2={y(max * t)} stroke="var(--line)" strokeDasharray="2 5" />)}
            <line x1={P.l} x2={W - P.r} y1={H - P.b} y2={H - P.b} stroke="var(--line-strong)" />
            {days.map((d, i) => ((i % Math.ceil(n / 6) === 0 && n - 1 - i >= Math.ceil(n / 12)) || i === n - 1) && <text key={i} x={x(i)} y={H - 6} fontSize="10" textAnchor={i === 0 ? "start" : i === n - 1 ? "end" : "middle"} fill="var(--ink-faint)">{d}</text>)}
            <g key={`${s.key}${n}`}>
              <path className="yr-kpi-board__area" d={`${path(s.current)} L${x(n - 1)},${H - P.b} L${x(0)},${H - P.b} Z`} fill="url(#yr-kpi-board-fill)" />
              <path d={path(s.previous)} fill="none" stroke="var(--ink-faint)" strokeWidth="1.6" strokeDasharray="4 4" strokeLinejoin="round" />
              <path d={path(s.current)} fill="none" stroke="var(--accent)" strokeWidth="2.6" strokeLinejoin="round" strokeLinecap="round" pathLength={1} className="yr-kpi-board__draw" />
            </g>
            {day !== null && (
              <g>
                <line x1={x(day)} x2={x(day)} y1={P.t} y2={H - P.b} stroke="var(--ink-dim)" strokeDasharray="3 3" />
                <circle cx={x(day)} cy={y(s.previous[day])} r="4" fill="var(--surface)" stroke="var(--ink-faint)" strokeWidth="2" />
                <circle cx={x(day)} cy={y(s.current[day])} r="5" fill="var(--surface)" stroke="var(--accent)" strokeWidth="2.5" />
              </g>
            )}
          </svg>
          {day !== null && (
            <div className="yr-kpi-board__tip" role="status" style={{ left: `clamp(0px, calc(${(x(day) / W) * 100}% - 70px), calc(100% - 150px))` }}>
              <b>{days[day]}</b>
              <div><span style={{ color: "var(--accent)" }}>This period</span><span>{s.format(s.current[day])}</span></div>
              <div><span style={{ color: "var(--ink-faint)" }}>Last period</span><span>{s.format(s.previous[day])}</span></div>
            </div>
          )}
        </div>
      </div>

      <div className="yr-kpi-board__panel yr-kpi-board__focus" style={{ gridArea: "f" }}>
        <div className="yr-kpi-board__title">Focus: {goal.label}</div>
        <div className="yr-kpi-board__ring">
          <svg width="150" height="150" viewBox="0 0 150 150" aria-hidden="true">
            <circle cx="75" cy="75" r={R} fill="none" stroke="var(--track)" strokeWidth="12" />
            <circle cx="75" cy="75" r={R} fill="none" stroke="var(--accent)" strokeWidth="12" strokeLinecap="round" strokeDasharray={C} strokeDashoffset={C * (1 - ringPct / 100)} />
          </svg>
          <div className="yr-kpi-board__ring-text"><b>{Math.round(ringPct)}%</b><span>{day === null ? "of target" : `by ${days[day]}`}</span></div>
        </div>
        <span className="yr-kpi-board__pill" style={{ color: pct >= expected ? "var(--ok)" : "var(--warn)", background: `color-mix(in srgb, ${pct >= expected ? "var(--ok)" : "var(--warn)"} 14%, transparent)` }}>
          {pct >= expected ? "On track" : "Behind pace"}
        </span>
        <div className="yr-kpi-board__facts">
          <div>Reached<b><Roll v={reached} f={g.format} reduced={reduced} /></b></div>
          <div>Target<b><Roll v={target} f={g.format} reduced={reduced} /></b></div>
          <div>Expected by now<b><Roll v={expected * 100} f={(v) => `${Math.round(v)}%`} reduced={reduced} /></b></div>
        </div>
      </div>
    </section>
  );
}

// Smooth, repeatable sample data so the demo looks the same on every load.
const wave = (base: number, amp: number, seed: number, trend: number) => Array.from({ length: 90 }, (_, i) => Math.round(base + trend * (i - 60) + amp * Math.sin(i / 2.3 + seed) + (amp / 2) * Math.sin(i * 1.7 + seed * 2)));
const DAYS = Array.from({ length: 90 }, (_, i) => new Date(2026, 6, 3 + i).toLocaleDateString("en-US", { month: "short", day: "numeric" }));
const SERIES: Series[] = [
  { key: "visits", label: "Visitors", current: wave(4200, 520, 1, 22), previous: wave(3900, 480, 2.4, 10), format: (n) => Math.round(n).toLocaleString("en-US") },
  { key: "signups", label: "Sign-ups", current: wave(132, 22, 0.4, 1.4), previous: wave(128, 20, 1.8, 0.4), format: (n) => Math.round(n).toLocaleString("en-US") },
  { key: "revenue", label: "Revenue", current: wave(8600, 900, 2.2, 30), previous: wave(9100, 950, 0.7, 4), format: (n) => `$${Math.round(n).toLocaleString("en-US")}` },
];

export function Demo() {
  return <KpiBoard series={SERIES} days={DAYS} goal={{ series: "signups", target: 13200, label: "sign-ups" }} autoplay />;
}
