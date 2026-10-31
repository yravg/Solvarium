// Analytics: revenue dashboard with key figures, revenue by channel, a breakdown, top products and weekly trends. Charts are plain SVG.
import { useEffect, useMemo, useRef, useState } from "react";
import { useCss, useReducedMotion, cx } from "../_shared";
import { AppShell } from "./app-shell";

const CSS = `
.yr-analytics { container-type: inline-size; color: var(--ink); font-family: var(--font); font-size: 14px; padding: 18px 20px 22px; display: grid; gap: 14px; }
.yr-analytics :is(button, select):focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.yr-analytics__top { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; }
.yr-analytics__top p { margin: 0; font-size: 12px; color: var(--ink-dim); }
.yr-analytics__seg { margin-left: auto; display: inline-flex; padding: 3px; border-radius: 10px; background: var(--track); gap: 2px; }
.yr-analytics__seg button { font: inherit; font-size: 12px; border: 0; border-radius: 8px; padding: 6px 12px; background: none; color: var(--ink-dim); cursor: pointer; transition: background 200ms, color 200ms; }
.yr-analytics__seg button[aria-pressed="true"] { background: var(--surface); color: var(--ink); box-shadow: 0 1px 2px rgba(0,0,0,.15); }
.yr-analytics__btn { font: inherit; font-size: 13px; border-radius: 9px; padding: 6px 12px; border: 1px solid var(--line); background: var(--surface); color: var(--ink); cursor: pointer; transition: transform 160ms cubic-bezier(.34,1.56,.64,1); }
.yr-analytics__btn:active { transform: scale(.96); }
.yr-analytics__kpis { display: grid; grid-template-columns: repeat(4, minmax(0,1fr)); gap: 12px; }
.yr-analytics__card { border: 1px solid var(--line); border-radius: 14px; background: var(--surface); padding: 14px 16px; min-width: 0; animation: yr-analytics-in 500ms cubic-bezier(.22,1,.36,1) both; }
@keyframes yr-analytics-in { from { opacity: 0; transform: translateY(8px); } }
.yr-analytics__label { font-size: 12px; color: var(--ink-dim); display: flex; justify-content: space-between; align-items: center; gap: 8px; }
.yr-analytics__big { font-size: 24px; font-weight: 600; letter-spacing: -.02em; font-variant-numeric: tabular-nums; margin: 6px 0 2px; }
.yr-analytics__delta { font-size: 12px; font-weight: 500; font-variant-numeric: tabular-nums; }
.yr-analytics__delta[data-up] { color: var(--ok); }
.yr-analytics__delta:not([data-up]) { color: var(--danger); }
.yr-analytics__row { display: grid; grid-template-columns: minmax(0,2fr) minmax(0,1fr); gap: 12px; }
.yr-analytics__h { margin: 0 0 10px; font-size: 14px; font-weight: 600; display: flex; justify-content: space-between; align-items: center; gap: 8px; flex-wrap: wrap; }
.yr-analytics__legend { display: flex; gap: 6px; flex-wrap: wrap; }
.yr-analytics__key { font: inherit; font-size: 12px; display: inline-flex; align-items: center; gap: 6px; border: 1px solid var(--line); border-radius: 99px; padding: 3px 9px; background: none; color: var(--ink); cursor: pointer; transition: opacity 160ms; }
.yr-analytics__key[aria-pressed="false"] { opacity: .45; }
.yr-analytics__key i { width: 8px; height: 8px; border-radius: 3px; }
.yr-analytics__chart { position: relative; }
.yr-analytics__chart svg { display: block; width: 100%; height: auto; overflow: visible; }
.yr-analytics__grid line { stroke: var(--line); }
.yr-analytics__axis { fill: var(--ink-faint); font-size: 10px; font-family: var(--font); }
.yr-analytics__area { transition: opacity 300ms; }
.yr-analytics__draw { stroke-dasharray: 1; stroke-dashoffset: 1; animation: yr-analytics-draw 1100ms cubic-bezier(.22,1,.36,1) forwards; }
@keyframes yr-analytics-draw { to { stroke-dashoffset: 0; } }
.yr-analytics__tip { position: absolute; pointer-events: none; z-index: 2; min-width: 150px; padding: 8px 10px; border-radius: 10px; font-size: 12px; background: var(--surface); border: 1px solid var(--line-strong); box-shadow: 0 10px 30px -12px rgba(0,0,0,.4); transform: translate(-50%, calc(-100% - 10px)); transition: left 120ms ease-out, top 120ms ease-out; }
.yr-analytics__tip b { display: block; margin-bottom: 4px; font-weight: 600; }
.yr-analytics__tip div { display: flex; justify-content: space-between; gap: 12px; font-variant-numeric: tabular-nums; }
.yr-analytics__donut { display: grid; grid-template-columns: 120px minmax(0,1fr); gap: 14px; align-items: center; }
.yr-analytics__seg-path { transition: transform 260ms cubic-bezier(.34,1.56,.64,1), opacity 200ms; transform-origin: 60px 60px; cursor: pointer; outline: none; }
.yr-analytics__list { list-style: none; margin: 0; padding: 0; display: grid; gap: 2px; }
.yr-analytics__list li { white-space: nowrap; display: grid; grid-template-columns: 10px 1fr auto; gap: 8px; align-items: center; font-size: 13px; padding: 5px 6px; border-radius: 8px; transition: background 160ms; }
.yr-analytics__list li[data-on] { background: color-mix(in srgb, var(--ink) 6%, transparent); }
.yr-analytics__list i { width: 10px; height: 10px; border-radius: 3px; }
.yr-analytics__num { font-variant-numeric: tabular-nums; color: var(--ink-dim); }
.yr-analytics__table { width: 100%; border-collapse: collapse; font-size: 13px; }
.yr-analytics__table th { text-align: left; font-weight: 500; font-size: 12px; color: var(--ink-dim); padding: 0 0 6px; }
.yr-analytics__table th button { font: inherit; border: 0; background: none; color: inherit; cursor: pointer; padding: 0; }
.yr-analytics__table th button:hover { color: var(--ink); }
.yr-analytics__table td { padding: 7px 0; border-top: 1px solid var(--line); font-variant-numeric: tabular-nums; }
.yr-analytics__table tr { transition: transform 300ms cubic-bezier(.22,1,.36,1); }
.yr-analytics__pbar { height: 6px; border-radius: 6px; background: var(--track); overflow: hidden; width: 100%; max-width: 160px; }
.yr-analytics__pbar i { display: block; height: 100%; background: var(--accent); border-radius: inherit; transition: width 700ms cubic-bezier(.22,1,.36,1); }
.yr-analytics__bar { transition: y 600ms cubic-bezier(.22,1,.36,1), height 600ms cubic-bezier(.22,1,.36,1), opacity 160ms; }
.yr-analytics[data-reduced] *, .yr-analytics[data-reduced] *::before { animation: none !important; transition: none !important; stroke-dashoffset: 0 !important; }
@container (max-width: 900px) { .yr-analytics__kpis { grid-template-columns: repeat(2, minmax(0,1fr)); } .yr-analytics__row { grid-template-columns: 1fr; } }
@container (max-width: 420px) { .yr-analytics { padding: 14px 12px; } .yr-analytics__donut { grid-template-columns: 1fr; justify-items: center; } .yr-analytics__seg { margin-left: 0; } }
`;

const CHANNELS = [
  { id: "direct", label: "Direct", color: "var(--accent)" },
  { id: "search", label: "Search", color: "var(--ok)" },
  { id: "partners", label: "Partners", color: "var(--warn)" },
  { id: "email", label: "Email", color: "var(--ink-dim)" },
];
const REGIONS = [
  { label: "North America", share: 0.41, color: "var(--accent)" },
  { label: "Europe", share: 0.29, color: "var(--ok)" },
  { label: "Asia Pacific", share: 0.19, color: "var(--warn)" },
  { label: "Latin America", share: 0.11, color: "var(--ink-dim)" },
];
const PRODUCTS = ["Team plan", "Enterprise seats", "Data export add-on", "Priority support", "Starter plan", "Storage pack"];
const RANGES = { "7d": 7, "30d": 30, "90d": 90 } as const;
type Range = keyof typeof RANGES;

// Seeded random so a range always shows the same numbers.
function rng(seed: number) { return () => ((seed = (seed * 16807) % 2147483647) / 2147483647); }
function makeData(range: Range) {
  const days = RANGES[range], r = rng(days * 97 + 3);
  const series = CHANNELS.map((_, c) => Array.from({ length: days }, (_, d) => Math.round((5200 - c * 1100) * (1 + d / days * 0.35) * (0.8 + r() * 0.4) * (d % 7 >= 5 ? 0.7 : 1))));
  const total = series.flat().reduce((a, b) => a + b, 0);
  const prev = total * (0.84 + r() * 0.1);
  const orders = Math.round(total / (118 + r() * 12));
  const products = PRODUCTS.map((name, i) => ({ name, revenue: Math.round(total * [0.31, 0.24, 0.16, 0.12, 0.1, 0.07][i] * (0.9 + r() * 0.2)), units: Math.round(orders * [0.3, 0.08, 0.2, 0.15, 0.4, 0.22][i]) }));
  const weeks = Array.from({ length: 7 }, (_, d) => series.reduce((t, s) => t + s.filter((_, i) => i % 7 === d).reduce((a, b) => a + b, 0), 0) / Math.ceil(days / 7));
  const spark = (k: number) => Array.from({ length: 12 }, (_, i) => 40 + i * 3 * k + r() * 18);
  return { days, series, total, prev, orders, products, weeks,
    kpis: [
      { label: "Revenue", value: total, fmt: "money", delta: total / prev - 1, spark: spark(1) },
      { label: "Orders", value: orders, fmt: "int", delta: 0.06 + r() * 0.05, spark: spark(1) },
      { label: "Average order", value: total / orders, fmt: "money", delta: 0.02 + r() * 0.04, spark: spark(1) },
      { label: "Conversion", value: 3.1 + r() * 0.6, fmt: "pct", delta: -0.012 - r() * 0.02, spark: spark(-1) },
    ] };
}
const fmt = (v: number, f: string) => f === "money" ? "$" + Math.round(v).toLocaleString("en-US") : f === "pct" ? v.toFixed(2) + "%" : Math.round(v).toLocaleString("en-US");
const short = (v: number) => v >= 1e6 ? `$${(v / 1e6).toFixed(1)}M` : `$${Math.round(v / 1000)}k`;
const dayLabel = (days: number, i: number) => new Date(Date.UTC(2026, 9, 27) - (days - 1 - i) * 864e5).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });

/** Rolls a number from its previous value to the new one. */
function useRoll(value: number, reduced: boolean) {
  const [v, setV] = useState(reduced ? value : 0);
  const from = useRef(v);
  useEffect(() => {
    if (reduced) { setV(value); from.current = value; return; }
    const start = performance.now(), a = from.current;
    let raf = 0;
    const step = (t: number) => {
      const k = Math.min(1, (t - start) / 800), e = 1 - Math.pow(1 - k, 3);
      setV(a + (value - a) * e);
      from.current = a + (value - a) * e;
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [value, reduced]);
  return v;
}

function Kpi({ k, reduced, i }: { k: { label: string; value: number; fmt: string; delta: number; spark: number[] }; reduced: boolean; i: number }) {
  const spark = k.spark;
  const v = useRoll(k.value, reduced);
  const up = k.delta >= 0;
  const max = Math.max(...spark), min = Math.min(...spark);
  const pts = spark.map((y, x) => `${(x / (spark.length - 1)) * 80},${22 - ((y - min) / (max - min || 1)) * 20}`).join(" ");
  return (
    <div className="yr-analytics__card" style={{ animationDelay: `${i * 60}ms` }}>
      <div className="yr-analytics__label"><span>{k.label}</span>
        <svg width="80" height="24" viewBox="0 0 80 24" aria-hidden="true"><polyline points={pts} fill="none" stroke={up ? "var(--ok)" : "var(--danger)"} strokeWidth="1.6" strokeLinejoin="round" /></svg>
      </div>
      <div className="yr-analytics__big">{fmt(v, k.fmt)}</div>
      <span className="yr-analytics__delta" data-up={up ? "" : undefined}>{up ? "▲" : "▼"} {Math.abs(k.delta * 100).toFixed(1)}% vs previous</span>
    </div>
  );
}

function ChannelChart({ series, days, reduced }: { series: number[][]; days: number; reduced: boolean }) {
  const [on, setOn] = useState(CHANNELS.map(() => true));
  const [hover, setHover] = useState<number | null>(null);
  const W = 640, H = 220, P = { l: 40, r: 8, t: 8, b: 22 };
  // Stack the visible channels so the top line is total revenue.
  const stacks = useMemo(() => {
    let base = Array(days).fill(0);
    return series.map((s, c) => { const lo = base; const hi = base.map((b, i) => b + (on[c] ? s[i] : 0)); base = hi; return { lo, hi }; });
  }, [series, days, on]);
  const max = Math.max(1, ...stacks[stacks.length - 1].hi) * 1.1;
  const x = (i: number) => P.l + (i / (days - 1)) * (W - P.l - P.r);
  const y = (v: number) => H - P.b - (v / max) * (H - P.t - P.b);
  const area = (lo: number[], hi: number[]) => `M${hi.map((v, i) => `${x(i)},${y(v)}`).join("L")}L${lo.map((v, i) => `${x(i)},${y(v)}`).reverse().join("L")}Z`;
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((k) => max / 1.1 * k);
  const move = (e: React.PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - r.left) / r.width) * W;
    setHover(Math.max(0, Math.min(days - 1, Math.round(((px - P.l) / (W - P.l - P.r)) * (days - 1)))));
  };
  const key = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowRight") setHover((h) => Math.min(days - 1, (h ?? -1) + 1));
    if (e.key === "ArrowLeft") setHover((h) => Math.max(0, (h ?? days) - 1));
    if (e.key === "Escape") setHover(null);
  };
  return (
    <div className="yr-analytics__card" style={{ animationDelay: "240ms" }}>
      <h3 className="yr-analytics__h">Revenue by channel
        <span className="yr-analytics__legend">{CHANNELS.map((c, i) => (
          <button key={c.id} type="button" className="yr-analytics__key" aria-pressed={on[i]} onClick={() => setOn((o) => o.map((v, j) => (j === i ? !v : v)))}><i style={{ background: c.color }} />{c.label}</button>
        ))}</span>
      </h3>
      <div className="yr-analytics__chart">
        <svg viewBox={`0 0 ${W} ${H}`} role="img" tabIndex={0} aria-label="Stacked revenue by channel per day. Use the arrow keys to read each day."
          onPointerMove={move} onPointerLeave={() => setHover(null)} onKeyDown={key} onBlur={() => setHover(null)}>
          <g className="yr-analytics__grid">{ticks.map((t) => <g key={t}><line x1={P.l} x2={W - P.r} y1={y(t)} y2={y(t)} /><text className="yr-analytics__axis" x={P.l - 6} y={y(t) + 3} textAnchor="end">{short(t)}</text></g>)}</g>
          {[0, Math.floor((days - 1) / 2), days - 1].map((i) => <text key={i} className="yr-analytics__axis" x={x(i)} y={H - 6} textAnchor={i === 0 ? "start" : i === days - 1 ? "end" : "middle"}>{dayLabel(days, i)}</text>)}
          {stacks.map((s, c) => on[c] && (
            <g key={CHANNELS[c].id + days}>
              <path className="yr-analytics__area" d={area(s.lo, s.hi)} fill={CHANNELS[c].color} opacity={0.16} />
              <path className={cx(!reduced && "yr-analytics__draw")} pathLength={1} d={`M${s.hi.map((v, i) => `${x(i)},${y(v)}`).join("L")}`} fill="none" stroke={CHANNELS[c].color} strokeWidth="1.8" strokeLinejoin="round" />
            </g>
          ))}
          {hover !== null && <g>
            <line x1={x(hover)} x2={x(hover)} y1={P.t} y2={H - P.b} stroke="var(--line-strong)" strokeDasharray="3 3" />
            {stacks.map((s, c) => on[c] && <circle key={c} cx={x(hover)} cy={y(s.hi[hover])} r="3.5" fill="var(--surface)" stroke={CHANNELS[c].color} strokeWidth="2" />)}
          </g>}
        </svg>
        {hover !== null && (
          <div className="yr-analytics__tip" role="status" style={{ left: `${Math.min(82, Math.max(18, (x(hover) / W) * 100))}%`, top: `${(y(stacks[stacks.length - 1].hi[hover]) / H) * 100}%` }}>
            <b>{dayLabel(days, hover)}</b>
            {CHANNELS.map((c, i) => on[i] && <div key={c.id}><span style={{ color: "var(--ink-dim)" }}>{c.label}</span><span>{fmt(series[i][hover], "money")}</span></div>)}
            <div style={{ borderTop: "1px solid var(--line)", marginTop: 4, paddingTop: 4 }}><span>Total</span><span>{fmt(stacks[stacks.length - 1].hi[hover], "money")}</span></div>
          </div>
        )}
      </div>
    </div>
  );
}

function Breakdown({ total }: { total: number }) {
  const [hot, setHot] = useState<number | null>(null);
  let a0 = -Math.PI / 2;
  const arcs = REGIONS.map((r) => {
    const a1 = a0 + r.share * Math.PI * 2;
    const p = (a: number, rad: number) => `${60 + rad * Math.cos(a)},${60 + rad * Math.sin(a)}`;
    const large = a1 - a0 > Math.PI ? 1 : 0;
    const d = `M${p(a0 + 0.02, 54)}A54,54 0 ${large} 1 ${p(a1 - 0.02, 54)}L${p(a1 - 0.03, 36)}A36,36 0 ${large} 0 ${p(a0 + 0.03, 36)}Z`;
    const mid = (a0 + a1) / 2;
    a0 = a1;
    return { d, mid };
  });
  const shown = hot === null ? { label: "All regions", v: total } : { label: REGIONS[hot].label, v: total * REGIONS[hot].share };
  return (
    <div className="yr-analytics__card" style={{ animationDelay: "300ms" }}>
      <h3 className="yr-analytics__h">Breakdown by region</h3>
      <div className="yr-analytics__donut">
        <svg viewBox="0 0 120 120" width="120" height="120" role="group" aria-label="Revenue share by region">
          {arcs.map((a, i) => (
            <path key={i} className="yr-analytics__seg-path" d={a.d} fill={REGIONS[i].color} tabIndex={0} role="img"
              aria-label={`${REGIONS[i].label} ${Math.round(REGIONS[i].share * 100)} percent`}
              opacity={hot === null || hot === i ? 1 : 0.35}
              style={{ transform: hot === i ? `translate(${Math.cos(a.mid) * 4}px, ${Math.sin(a.mid) * 4}px)` : undefined }}
              onPointerEnter={() => setHot(i)} onPointerLeave={() => setHot(null)} onFocus={() => setHot(i)} onBlur={() => setHot(null)} />
          ))}
          <text x="60" y="57" textAnchor="middle" style={{ fill: "var(--ink-dim)", fontSize: 8 }}>{shown.label}</text>
          <text x="60" y="70" textAnchor="middle" style={{ fill: "var(--ink)", fontSize: 12, fontWeight: 600 }}>{short(shown.v)}</text>
        </svg>
        <ul className="yr-analytics__list">
          {REGIONS.map((r, i) => (
            <li key={r.label} data-on={hot === i ? "" : undefined} onPointerEnter={() => setHot(i)} onPointerLeave={() => setHot(null)}>
              <i style={{ background: r.color }} /><span>{r.label}</span><span className="yr-analytics__num">{Math.round(r.share * 100)}%</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

function Products({ products }: { products: { name: string; revenue: number; units: number }[] }) {
  const [by, setBy] = useState<"revenue" | "units">("revenue");
  const list = [...products].sort((a, b) => b[by] - a[by]);
  const max = Math.max(...list.map((p) => p[by]));
  return (
    <div className="yr-analytics__card" style={{ animationDelay: "360ms" }}>
      <h3 className="yr-analytics__h">Top products</h3>
      <table className="yr-analytics__table">
        <thead><tr>
          <th>Product</th>
          {(["revenue", "units"] as const).map((k) => (
            <th key={k} aria-sort={by === k ? "descending" : "none"} style={{ textAlign: "right" }}><button type="button" onClick={() => setBy(k)}>{k === "revenue" ? "Revenue" : "Units"}{by === k ? " ↓" : ""}</button></th>
          ))}
          <th style={{ width: "34%" }} aria-label="Share" />
        </tr></thead>
        <tbody>{list.map((p) => (
          <tr key={p.name}>
            <td>{p.name}</td>
            <td style={{ textAlign: "right" }}>{fmt(p.revenue, "money")}</td>
            <td style={{ textAlign: "right" }}>{p.units.toLocaleString("en-US")}</td>
            <td style={{ paddingLeft: 14 }}><div className="yr-analytics__pbar" aria-hidden="true"><i style={{ width: `${(p[by] / max) * 100}%` }} /></div></td>
          </tr>
        ))}</tbody>
      </table>
    </div>
  );
}

function Weekly({ weeks }: { weeks: number[] }) {
  const [hot, setHot] = useState<number | null>(null);
  const names = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
  const max = Math.max(...weeks) * 1.1, W = 280, H = 160;
  const bw = W / 7;
  return (
    <div className="yr-analytics__card" style={{ animationDelay: "420ms" }}>
      <h3 className="yr-analytics__h">Weekly trend <span className="yr-analytics__num" style={{ fontSize: 12, fontWeight: 500 }} aria-live="polite">{hot === null ? "Average per weekday" : `${names[hot]}: ${fmt(weeks[hot], "money")}`}</span></h3>
      <svg viewBox={`0 0 ${W} ${H + 18}`} style={{ width: "100%", height: "auto", display: "block" }} role="group" aria-label="Average revenue per weekday">
        {weeks.map((v, i) => {
          const h = (v / max) * H;
          return (
            <g key={i}>
              <rect className="yr-analytics__bar" x={i * bw + 6} y={H - h} width={bw - 12} height={h} rx="5" tabIndex={0} role="img" aria-label={`${names[i]} ${fmt(v, "money")}`}
                fill={i >= 5 ? "color-mix(in srgb, var(--accent) 45%, var(--track))" : "var(--accent)"} opacity={hot === null || hot === i ? 1 : 0.4}
                onPointerEnter={() => setHot(i)} onPointerLeave={() => setHot(null)} onFocus={() => setHot(i)} onBlur={() => setHot(null)} />
              <text className="yr-analytics__axis" x={i * bw + bw / 2} y={H + 14} textAnchor="middle">{names[i]}</text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

export function Analytics({ initialRange = "30d" }: { initialRange?: Range }) {
  useCss("analytics", CSS);
  const reduced = useReducedMotion();
  const [range, setRange] = useState<Range>(initialRange);
  const data = useMemo(() => makeData(range), [range]);
  const [exported, setExported] = useState(false);
  const exportCsv = () => {
    const csv = ["Product,Revenue,Units", ...data.products.map((p) => `${p.name},${p.revenue},${p.units}`)].join("\n");
    navigator.clipboard?.writeText(csv).catch(() => {});
    setExported(true);
  };
  useEffect(() => { if (!exported) return; const t = setTimeout(() => setExported(false), 2000); return () => clearTimeout(t); }, [exported]);
  return (
    <div className="yr-analytics" data-reduced={reduced ? "" : undefined}>
      <div className="yr-analytics__top">
        <p>Northwind store · last {data.days} days to Oct 27</p>
        <div className="yr-analytics__seg" role="group" aria-label="Date range">
          {(Object.keys(RANGES) as Range[]).map((r) => <button key={r} type="button" aria-pressed={range === r} onClick={() => setRange(r)}>{r === "7d" ? "7 days" : r === "30d" ? "30 days" : "90 days"}</button>)}
        </div>
        <button type="button" className="yr-analytics__btn" onClick={exportCsv} aria-live="polite">{exported ? "Copied as CSV" : "Export CSV"}</button>
      </div>
      <div className="yr-analytics__kpis">{data.kpis.map((k, i) => <Kpi key={k.label} k={k} i={i} reduced={reduced} />)}</div>
      <div className="yr-analytics__row">
        <ChannelChart series={data.series} days={data.days} reduced={reduced} />
        <Breakdown total={data.total} />
      </div>
      <div className="yr-analytics__row">
        <Products products={data.products} />
        <Weekly weeks={data.weeks} />
      </div>
    </div>
  );
}

export function Demo() {
  return <AppShell active="analytics" title="Revenue"><Analytics /></AppShell>;
}
