// Sales overview: KPI cards pick the metric, one chart switches between a dotted line and bars, with top products and channels beside it.
import { useRef, useState } from "react";
import { useCss, useReducedMotion } from "../_shared";

const CSS = `
.yr-metrics-dashboard { font-family: var(--font); color: var(--ink); background: var(--canvas); border: 1px solid var(--line); border-radius: 20px; max-width: 1180px; padding: 24px; display: grid; gap: 18px; }
.yr-metrics-dashboard button:focus-visible, .yr-metrics-dashboard svg:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.yr-metrics-dashboard__head { display: flex; justify-content: space-between; align-items: flex-end; gap: 12px; flex-wrap: wrap; }
.yr-metrics-dashboard__title { margin: 0; font-size: 20px; font-weight: 650; }
.yr-metrics-dashboard__sub { font-size: 13px; color: var(--ink-dim); margin-top: 2px; }
.yr-metrics-dashboard__kpis { display: grid; grid-template-columns: repeat(4, minmax(0,1fr)); gap: 12px; }
.yr-metrics-dashboard__kpi { all: unset; box-sizing: border-box; cursor: pointer; background: var(--surface); border: 1px solid var(--line); border-radius: 14px; padding: 14px 16px; position: relative; overflow: hidden;
  transition: border-color 200ms ease, transform 200ms cubic-bezier(.34,1.56,.64,1), box-shadow 200ms ease; animation: yr-metrics-dashboard-in 520ms cubic-bezier(.22,1,.36,1) both; }
.yr-metrics-dashboard__kpi:hover { transform: translateY(-2px); box-shadow: 0 12px 24px -16px rgba(0,0,0,.4); }
.yr-metrics-dashboard__kpi:active { transform: scale(.98); }
.yr-metrics-dashboard__kpi[aria-selected="true"] { border-color: var(--accent); box-shadow: 0 0 0 1px var(--accent) inset; }
.yr-metrics-dashboard__kpi[aria-selected="true"]::after { content: ""; position: absolute; left: 0; right: 0; bottom: 0; height: 3px; background: var(--accent); animation: yr-metrics-dashboard-grow 420ms cubic-bezier(.22,1,.36,1); transform-origin: left; }
.yr-metrics-dashboard__kpi-label { font-size: 12px; color: var(--ink-dim); }
.yr-metrics-dashboard__kpi-value { font-size: 22px; font-weight: 650; margin-top: 6px; font-variant-numeric: tabular-nums; }
.yr-metrics-dashboard__kpi-delta { font-size: 12px; margin-top: 2px; }
.yr-metrics-dashboard__grid { display: grid; grid-template-columns: minmax(0, 1fr) 300px; gap: 12px; }
.yr-metrics-dashboard__card { background: var(--surface); border: 1px solid var(--line); border-radius: 16px; padding: 16px 18px; min-width: 0; }
.yr-metrics-dashboard__card-head { display: flex; justify-content: space-between; align-items: center; gap: 10px; margin-bottom: 12px; flex-wrap: wrap; }
.yr-metrics-dashboard__card-title { font-size: 14px; font-weight: 600; }
.yr-metrics-dashboard__seg { display: inline-flex; padding: 3px; border-radius: 10px; background: var(--track); gap: 2px; }
.yr-metrics-dashboard__seg button { all: unset; cursor: pointer; font-size: 12px; padding: 5px 10px; border-radius: 7px; color: var(--ink-dim); display: inline-flex; gap: 6px; align-items: center; transition: background 200ms ease, color 200ms ease; }
.yr-metrics-dashboard__seg button[aria-pressed="true"] { background: var(--surface); color: var(--ink); box-shadow: 0 1px 2px rgba(0,0,0,.15); }
.yr-metrics-dashboard__chart { position: relative; }
.yr-metrics-dashboard__chart svg { display: block; width: 100%; height: auto; overflow: visible; }
.yr-metrics-dashboard__bar { transform-box: fill-box; transform-origin: bottom; animation: yr-metrics-dashboard-rise 640ms cubic-bezier(.34,1.3,.64,1) both; transition: opacity 160ms ease; }
.yr-metrics-dashboard__reveal { transform-box: fill-box; transform-origin: left; animation: yr-metrics-dashboard-grow 1100ms cubic-bezier(.22,1,.36,1) both; }
.yr-metrics-dashboard__pt { transform-box: fill-box; transform-origin: center; animation: yr-metrics-dashboard-pop 400ms cubic-bezier(.34,1.56,.64,1) both; }
.yr-metrics-dashboard__tip { position: absolute; top: 0; pointer-events: none; background: var(--ink); color: var(--canvas); font-size: 12px; padding: 6px 9px; border-radius: 8px; white-space: nowrap;
  transform: translate(-50%, -110%); transition: left 160ms cubic-bezier(.22,1,.36,1), top 160ms cubic-bezier(.22,1,.36,1); font-variant-numeric: tabular-nums; }
.yr-metrics-dashboard__rows { display: grid; gap: 12px; }
.yr-metrics-dashboard__row { display: grid; gap: 6px; font-size: 13px; animation: yr-metrics-dashboard-in 500ms cubic-bezier(.22,1,.36,1) both; }
.yr-metrics-dashboard__row-top { display: flex; justify-content: space-between; gap: 8px; }
.yr-metrics-dashboard__row-top span:last-child { font-variant-numeric: tabular-nums; color: var(--ink-dim); }
.yr-metrics-dashboard__track { height: 6px; border-radius: 99px; background: var(--track); overflow: hidden; }
.yr-metrics-dashboard__track i { display: block; height: 100%; border-radius: inherit; background: var(--accent); transform-origin: left; animation: yr-metrics-dashboard-grow 800ms cubic-bezier(.22,1,.36,1) both; }
.yr-metrics-dashboard__stack { display: flex; height: 10px; border-radius: 99px; overflow: hidden; gap: 2px; margin-bottom: 14px; }
.yr-metrics-dashboard__stack i { transform-origin: left; animation: yr-metrics-dashboard-grow 800ms cubic-bezier(.22,1,.36,1) both; }
.yr-metrics-dashboard__legend { display: grid; gap: 8px; font-size: 13px; }
.yr-metrics-dashboard__legend div { display: flex; align-items: center; gap: 8px; }
.yr-metrics-dashboard__legend b { margin-left: auto; font-weight: 500; font-variant-numeric: tabular-nums; color: var(--ink-dim); }
.yr-metrics-dashboard__sw { width: 10px; height: 10px; border-radius: 3px; }
@keyframes yr-metrics-dashboard-in { from { opacity: 0; transform: translateY(8px); } }
@keyframes yr-metrics-dashboard-grow { from { transform: scaleX(0); } }
@keyframes yr-metrics-dashboard-rise { from { transform: scaleY(0); } }
@keyframes yr-metrics-dashboard-pop { from { transform: scale(0); } }
.yr-metrics-dashboard[data-reduced] * { animation: none !important; transition: none !important; }
@media (max-width: 900px) { .yr-metrics-dashboard__kpis { grid-template-columns: repeat(2, minmax(0,1fr)); } .yr-metrics-dashboard__grid { grid-template-columns: 1fr; } }
@media (max-width: 420px) { .yr-metrics-dashboard { padding: 14px; } .yr-metrics-dashboard__kpi-value { font-size: 18px; } }
`;

export type Metric = { key: string; label: string; values: number[]; format: (n: number) => string };
export type Share = { name: string; value: number };
export type MetricsDashboardProps = { metrics: Metric[]; labels: string[]; products: Share[]; channels: Share[]; title?: string; period?: string };

const CH_COLORS = ["var(--accent)", "color-mix(in srgb, var(--accent) 60%, var(--ok))", "var(--ok)", "var(--warn)", "var(--ink-faint)"];
const W = 640, H = 240, P = { l: 44, r: 12, t: 16, b: 28 };

function Chart({ metric, labels, mode }: { metric: Metric; labels: string[]; mode: "line" | "bars" }) {
  const [hover, setHover] = useState<number | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const v = metric.values;
  const max = Math.max(...v) * 1.12;
  const step = (W - P.l - P.r) / v.length;
  const x = (i: number) => P.l + step * (i + 0.5);
  const y = (n: number) => P.t + (H - P.t - P.b) * (1 - n / max);
  const path = v.map((n, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(n).toFixed(1)}`).join(" ");
  const pick = (e: React.PointerEvent) => {
    const r = svgRef.current!.getBoundingClientRect();
    const sx = ((e.clientX - r.left) / r.width) * W;
    setHover(Math.max(0, Math.min(v.length - 1, Math.floor((sx - P.l) / step))));
  };
  const onKey = (e: React.KeyboardEvent) => {
    const d = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (e.key === "Escape") return setHover(null);
    if (!d) return;
    e.preventDefault();
    setHover((h) => Math.max(0, Math.min(v.length - 1, (h ?? (d > 0 ? -1 : v.length)) + d)));
  };
  const clip = `yr-md-clip-${metric.key}`;
  const k = `${metric.key}-${mode}`;

  return (
    <div className="yr-metrics-dashboard__chart">
      <svg ref={svgRef} viewBox={`0 0 ${W} ${H}`} role="img" tabIndex={0} aria-label={`${metric.label} by month. Use the arrow keys to read each month.`}
        onPointerMove={pick} onPointerLeave={() => setHover(null)} onKeyDown={onKey} onBlur={() => setHover(null)}>
        {[0, 0.25, 0.5, 0.75, 1].map((t) => (
          <g key={t}>
            <line x1={P.l} x2={W - P.r} y1={y(max * t)} y2={y(max * t)} stroke="var(--line)" strokeDasharray={t ? "3 4" : undefined} />
            <text x={P.l - 8} y={y(max * t) + 4} textAnchor="end" fontSize="10" fill="var(--ink-faint)">{metric.format(max * t).replace(/\.\d+/, "")}</text>
          </g>
        ))}
        {labels.map((l, i) => <text key={l} x={x(i)} y={H - 8} textAnchor="middle" fontSize="10" fill={hover === i ? "var(--ink)" : "var(--ink-faint)"}>{l}</text>)}
        {hover !== null && <rect x={x(hover) - step / 2} y={P.t} width={step} height={H - P.t - P.b} fill="color-mix(in srgb, var(--ink) 5%, transparent)" rx="6" />}

        {mode === "bars" ? (
          <g key={k}>
            {v.map((n, i) => (
              <rect key={i} className="yr-metrics-dashboard__bar" x={x(i) - step * 0.3} y={y(n)} width={step * 0.6} height={H - P.b - y(n)} rx="5"
                fill={hover === null || hover === i ? "var(--accent)" : "color-mix(in srgb, var(--accent) 35%, transparent)"} style={{ animationDelay: `${i * 35}ms` }} />
            ))}
          </g>
        ) : (
          <g key={k}>
            <defs>
              <clipPath id={clip}><rect className="yr-metrics-dashboard__reveal" x="0" y="0" width={W} height={H} /></clipPath>
              <linearGradient id={`${clip}-fill`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stopColor="var(--accent)" stopOpacity=".22" /><stop offset="1" stopColor="var(--accent)" stopOpacity="0" />
              </linearGradient>
            </defs>
            <g clipPath={`url(#${clip})`}>
              <path d={`${path} L${x(v.length - 1)},${H - P.b} L${x(0)},${H - P.b} Z`} fill={`url(#${clip}-fill)`} />
              <path d={path} fill="none" stroke="var(--accent)" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" strokeDasharray="0.1 7" />
            </g>
            {v.map((n, i) => (
              <circle key={i} className="yr-metrics-dashboard__pt" cx={x(i)} cy={y(n)} r={hover === i ? 6 : 3.5} fill="var(--surface)" stroke="var(--accent)" strokeWidth="2"
                style={{ animationDelay: `${200 + i * 60}ms`, transition: "r 160ms ease" }} />
            ))}
          </g>
        )}
      </svg>
      {hover !== null && (
        <div className="yr-metrics-dashboard__tip" role="status" style={{ left: `${(x(hover) / W) * 100}%`, top: `${(y(v[hover]) / H) * 100}%` }}>
          {labels[hover]}: <b>{metric.format(v[hover])}</b>
          {hover > 0 && <span style={{ opacity: .7 }}> ({v[hover] >= v[hover - 1] ? "+" : ""}{Math.round(((v[hover] - v[hover - 1]) / v[hover - 1]) * 100)}%)</span>}
        </div>
      )}
    </div>
  );
}

export function MetricsDashboard({ metrics, labels, products, channels, title = "Sales overview", period = "Last 12 months" }: MetricsDashboardProps) {
  useCss("metrics-dashboard", CSS);
  const reduced = useReducedMotion();
  const [active, setActive] = useState(metrics[0].key);
  const [mode, setMode] = useState<"line" | "bars">("line");
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  const metric = metrics.find((m) => m.key === active) ?? metrics[0];
  const topMax = Math.max(...products.map((p) => p.value));
  const chTotal = channels.reduce((s, c) => s + c.value, 0);

  const onKey = (e: React.KeyboardEvent, i: number) => {
    const d = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!d) return;
    const n = (i + d + metrics.length) % metrics.length;
    setActive(metrics[n].key); tabs.current[n]?.focus();
  };

  return (
    <section className="yr-metrics-dashboard" data-reduced={reduced ? "" : undefined} aria-label={title}>
      <div className="yr-metrics-dashboard__head">
        <div><h2 className="yr-metrics-dashboard__title">{title}</h2><div className="yr-metrics-dashboard__sub">{period}, all regions</div></div>
      </div>

      <div className="yr-metrics-dashboard__kpis" role="tablist" aria-label="Metric">
        {metrics.map((m, i) => {
          const last = m.values[m.values.length - 1], prev = m.values[m.values.length - 2];
          const d = ((last - prev) / prev) * 100;
          return (
            <button key={m.key} ref={(el) => { tabs.current[i] = el; }} role="tab" aria-selected={m.key === active} tabIndex={m.key === active ? 0 : -1}
              className="yr-metrics-dashboard__kpi" style={{ animationDelay: `${i * 60}ms` }} onClick={() => setActive(m.key)} onKeyDown={(e) => onKey(e, i)}>
              <div className="yr-metrics-dashboard__kpi-label">{m.label}</div>
              <div className="yr-metrics-dashboard__kpi-value">{m.format(last)}</div>
              <div className="yr-metrics-dashboard__kpi-delta" style={{ color: d >= 0 ? "var(--ok)" : "var(--danger)" }}>{d >= 0 ? "+" : ""}{d.toFixed(1)}% vs last month</div>
            </button>
          );
        })}
      </div>

      <div className="yr-metrics-dashboard__grid">
        <div className="yr-metrics-dashboard__card" role="tabpanel" aria-label={metric.label}>
          <div className="yr-metrics-dashboard__card-head">
            <div className="yr-metrics-dashboard__card-title">{metric.label} by month</div>
            <div className="yr-metrics-dashboard__seg" role="group" aria-label="Chart style">
              <button aria-pressed={mode === "line"} onClick={() => setMode("line")}>
                <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeDasharray="0.1 3.4" aria-hidden="true"><path d="M1 12 5 7l4 3 6-7" /></svg>Line
              </button>
              <button aria-pressed={mode === "bars"} onClick={() => setMode("bars")}>
                <svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><rect x="1" y="8" width="3" height="7" rx="1" /><rect x="6.5" y="4" width="3" height="11" rx="1" /><rect x="12" y="1" width="3" height="14" rx="1" /></svg>Bars
              </button>
            </div>
          </div>
          <Chart metric={metric} labels={labels} mode={mode} />
        </div>

        <div style={{ display: "grid", gap: 12, alignContent: "start" }}>
          <div className="yr-metrics-dashboard__card">
            <div className="yr-metrics-dashboard__card-title" style={{ marginBottom: 12 }}>Top products</div>
            <div className="yr-metrics-dashboard__rows">
              {products.map((p, i) => (
                <div key={p.name} className="yr-metrics-dashboard__row" style={{ animationDelay: `${i * 60}ms` }}>
                  <div className="yr-metrics-dashboard__row-top"><span>{p.name}</span><span>${p.value.toLocaleString("en-US")}</span></div>
                  <div className="yr-metrics-dashboard__track"><i style={{ width: `${(p.value / topMax) * 100}%`, animationDelay: `${150 + i * 80}ms` }} /></div>
                </div>
              ))}
            </div>
          </div>
          <div className="yr-metrics-dashboard__card">
            <div className="yr-metrics-dashboard__card-title" style={{ marginBottom: 12 }}>Channels</div>
            <div className="yr-metrics-dashboard__stack" aria-hidden="true">
              {channels.map((c, i) => <i key={c.name} style={{ width: `${(c.value / chTotal) * 100}%`, background: CH_COLORS[i % CH_COLORS.length], animationDelay: `${i * 90}ms` }} />)}
            </div>
            <div className="yr-metrics-dashboard__legend">
              {channels.map((c, i) => (
                <div key={c.name}><span className="yr-metrics-dashboard__sw" style={{ background: CH_COLORS[i % CH_COLORS.length] }} />{c.name}<b>{Math.round((c.value / chTotal) * 100)}%</b></div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

const money = (n: number) => (n >= 1000 ? `$${(n / 1000).toFixed(1)}k` : `$${Math.round(n)}`);
const LABELS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const METRICS: Metric[] = [
  { key: "rev", label: "Revenue", format: money, values: [42800, 45100, 43900, 48600, 51200, 49800, 54300, 57900, 56100, 61400, 64800, 68200] },
  { key: "ord", label: "Orders", format: (n) => Math.round(n).toLocaleString("en-US"), values: [512, 538, 521, 574, 602, 588, 631, 669, 650, 702, 731, 760] },
  { key: "aov", label: "Average order", format: (n) => `$${n.toFixed(2)}`, values: [83.6, 83.8, 84.3, 84.7, 85.0, 84.7, 86.1, 86.5, 86.3, 87.5, 88.6, 89.7] },
  { key: "cvr", label: "Conversion", format: (n) => `${n.toFixed(1)}%`, values: [2.4, 2.5, 2.3, 2.6, 2.8, 2.7, 2.9, 3.1, 3.0, 3.2, 3.3, 3.1] },
];

export function Demo() {
  return (
    <MetricsDashboard metrics={METRICS} labels={LABELS}
      products={[{ name: "Field notebook", value: 18400 }, { name: "Desk lamp", value: 14250 }, { name: "Canvas tote", value: 9800 }, { name: "Ceramic mug", value: 6120 }]}
      channels={[{ name: "Online store", value: 48 }, { name: "Marketplace", value: 22 }, { name: "Retail partners", value: 18 }, { name: "Direct sales", value: 12 }]} />
  );
}
