// KPI chart: a metric card with a rolling headline number, a multi-line SVG chart and a tooltip that follows the pointer.
import { useEffect, useId, useRef, useState } from "react";
import { useCss, useReducedMotion, cx } from "../_shared";

const CSS = `
.yr-kpi-chart { width: 600px; max-width: 100%; box-sizing: border-box; padding: 20px 20px 14px; border-radius: 18px; border: 1px solid var(--line);
  background: var(--surface); color: var(--ink); font-family: var(--font); display: grid; gap: 14px; }
.yr-kpi-chart__head { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; flex-wrap: wrap; }
.yr-kpi-chart__label { font-size: 13px; color: var(--ink-dim); }
.yr-kpi-chart__value { display: flex; align-items: baseline; gap: 10px; margin-top: 4px; }
.yr-kpi-chart__num { font-size: 32px; font-weight: 650; letter-spacing: -.02em; font-variant-numeric: tabular-nums; }
.yr-kpi-chart__delta { font-size: 12px; font-weight: 600; padding: 2px 8px; border-radius: 99px; font-variant-numeric: tabular-nums;
  color: var(--ok); background: color-mix(in srgb, var(--ok) 14%, transparent); }
.yr-kpi-chart__delta[data-down] { color: var(--danger); background: color-mix(in srgb, var(--danger) 14%, transparent); }
.yr-kpi-chart__seg { display: flex; padding: 3px; border-radius: 10px; background: var(--track); }
.yr-kpi-chart__seg button { font: inherit; font-size: 12px; padding: 5px 10px; border: 0; border-radius: 7px; background: transparent; color: var(--ink-dim); cursor: pointer;
  transition: background 220ms, color 220ms, box-shadow 220ms; }
.yr-kpi-chart__seg button[aria-checked="true"] { background: var(--surface); color: var(--ink); box-shadow: 0 1px 3px rgba(0,0,0,.16); }
.yr-kpi-chart__legend { display: flex; gap: 6px; flex-wrap: wrap; }
.yr-kpi-chart__key { display: inline-flex; align-items: center; gap: 7px; font: inherit; font-size: 12px; padding: 4px 10px; border-radius: 99px;
  border: 1px solid var(--line); background: transparent; color: var(--ink); cursor: pointer; transition: opacity 200ms, transform 300ms cubic-bezier(.34,1.56,.64,1); }
.yr-kpi-chart__key:active { transform: scale(.95); }
.yr-kpi-chart__key[aria-pressed="false"] { opacity: .45; }
.yr-kpi-chart__key i { width: 8px; height: 8px; border-radius: 50%; background: var(--c); }
.yr-kpi-chart button:focus-visible, .yr-kpi-chart__plot:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.yr-kpi-chart__plot { position: relative; border-radius: 8px; touch-action: none; }
.yr-kpi-chart__plot svg { display: block; width: 100%; height: auto; overflow: visible; }
.yr-kpi-chart__grid { stroke: var(--line); stroke-dasharray: 2 4; }
.yr-kpi-chart__tick { font-size: 10px; fill: var(--ink-faint); font-family: var(--mono); }
.yr-kpi-chart__line { fill: none; stroke: var(--c); stroke-width: 2; stroke-linejoin: round; stroke-linecap: round; stroke-dasharray: 1; stroke-dashoffset: 0;
  transition: d 650ms cubic-bezier(.22,1,.36,1), opacity 300ms; animation: yr-kpi-chart-draw 1200ms cubic-bezier(.22,1,.36,1) both; }
.yr-kpi-chart__area { transition: d 650ms cubic-bezier(.22,1,.36,1), opacity 300ms; animation: yr-kpi-chart-fade 1200ms 300ms ease both; }
.yr-kpi-chart__line[data-off], .yr-kpi-chart__area[data-off], .yr-kpi-chart__dot[data-off] { opacity: 0; }
.yr-kpi-chart__cross { stroke: var(--line-strong); transition: opacity 150ms; }
.yr-kpi-chart__dot { fill: var(--surface); stroke: var(--c); stroke-width: 2; transition: cy 120ms ease-out, opacity 150ms; }
.yr-kpi-chart__tip { position: absolute; top: 0; left: 0; pointer-events: none; min-width: 150px; padding: 9px 11px; border-radius: 10px;
  background: var(--surface); border: 1px solid var(--line-strong); box-shadow: 0 12px 30px -12px rgba(0,0,0,.4); font-size: 12px;
  transition: transform 140ms cubic-bezier(.22,1,.36,1), opacity 150ms; display: grid; gap: 5px; }
.yr-kpi-chart__tip[hidden] { display: grid; opacity: 0; }
.yr-kpi-chart__tip b { font-weight: 600; color: var(--ink-dim); font-size: 11px; }
.yr-kpi-chart__tip div { display: flex; align-items: center; gap: 7px; }
.yr-kpi-chart__tip div span { margin-left: auto; font-family: var(--mono); font-variant-numeric: tabular-nums; }
.yr-kpi-chart__tip i { width: 7px; height: 7px; border-radius: 50%; background: var(--c); }
.yr-kpi-chart[data-reduced] * { transition: none; animation: none; }
@keyframes yr-kpi-chart-draw { from { stroke-dashoffset: 1; } }
@keyframes yr-kpi-chart-fade { from { opacity: 0; } }
`;

export type KpiSeries = { name: string; color: string; values: number[] };
export type KpiChartProps = {
  label: string;
  /** One date label per point */
  dates: string[];
  /** The first series drives the headline number */
  series: KpiSeries[];
  format?: (n: number) => string;
  className?: string;
  /** Rendered at the right of the header, for example a range picker */
  actions?: React.ReactNode;
};

const W = 560, H = 200, PAD = { l: 34, r: 8, t: 10, b: 22 };

/** Tween a number toward its target so changes roll instead of jumping. */
function useRoll(target: number, reduced: boolean) {
  const [v, setV] = useState(target);
  const from = useRef(target);
  useEffect(() => {
    if (reduced) { from.current = target; setV(target); return; }
    const start = performance.now(), a = from.current;
    let raf = 0;
    const tick = (t: number) => {
      const k = Math.min(1, (t - start) / 700), e = 1 - Math.pow(1 - k, 3);
      from.current = a + (target - a) * e;
      setV(from.current);
      if (k < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, reduced]);
  return v;
}

const linePath = (pts: [number, number][]) => pts.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`).join(" ");
// The attribute draws everywhere; the CSS copy lets browsers that support it morph the shape between ranges.
const shape = (d: string) => ({ d, style: { d: `path("${d}")` } as React.CSSProperties });

export function KpiChart({ label, dates, series, format = (n) => Math.round(n).toLocaleString("en-US"), className, actions }: KpiChartProps) {
  useCss("kpi-chart", CSS);
  const reduced = useReducedMotion();
  const plot = useRef<HTMLDivElement>(null);
  const fillId = useId().replace(/:/g, "");
  const [off, setOff] = useState<Set<string>>(new Set());
  const [hover, setHover] = useState<{ i: number; x: number; y: number } | null>(null);

  const n = dates.length;
  const visible = series.filter((s) => !off.has(s.name));
  const max = Math.max(1, ...visible.flatMap((s) => s.values)) * 1.1;
  const sx = (i: number) => PAD.l + (i / (n - 1)) * (W - PAD.l - PAD.r);
  const sy = (v: number) => H - PAD.b - (v / max) * (H - PAD.t - PAD.b);
  const head = series[0].values;
  const shown = useRoll(head[n - 1], reduced);
  const delta = ((head[n - 1] - head[0]) / head[0]) * 100;

  // Pointer position inside the plot, in px for the tooltip and in data index for the crosshair.
  const locate = (clientX: number, clientY: number) => {
    const r = plot.current!.getBoundingClientRect();
    const vx = ((clientX - r.left) / r.width) * W;
    const i = Math.max(0, Math.min(n - 1, Math.round(((vx - PAD.l) / (W - PAD.l - PAD.r)) * (n - 1))));
    setHover({ i, x: clientX - r.left, y: clientY - r.top });
  };
  const key = (e: React.KeyboardEvent) => {
    const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (e.key === "Escape") return setHover(null);
    if (!step) return;
    e.preventDefault();
    const r = plot.current!.getBoundingClientRect();
    const i = Math.max(0, Math.min(n - 1, (hover?.i ?? n - 1) + (hover ? step : 0)));
    setHover({ i, x: (sx(i) / W) * r.width, y: r.height * 0.3 });
  };

  const tipW = 170, plotW = plot.current?.clientWidth ?? W;
  const tipX = hover ? (hover.x + 16 + tipW > plotW ? hover.x - tipW - 16 : hover.x + 16) : 0;
  const ticks = [0.25, 0.5, 0.75, 1].map((k) => (max / 1.1) * k);

  return (
    <div className={cx("yr-kpi-chart", className)} data-reduced={reduced ? "" : undefined}>
      <div className="yr-kpi-chart__head">
        <div>
          <div className="yr-kpi-chart__label">{label}</div>
          <div className="yr-kpi-chart__value">
            <span className="yr-kpi-chart__num">{format(shown)}</span>
            <span className="yr-kpi-chart__delta" data-down={delta < 0 ? "" : undefined}>{delta >= 0 ? "+" : ""}{delta.toFixed(1)}%</span>
          </div>
        </div>
        {actions}
      </div>
      <div className="yr-kpi-chart__legend">
        {series.map((s) => (
          <button key={s.name} type="button" className="yr-kpi-chart__key" aria-pressed={!off.has(s.name)} style={{ "--c": s.color } as React.CSSProperties}
            onClick={() => setOff((o) => {
              const next = new Set(o);
              if (next.has(s.name)) next.delete(s.name);
              else if (series.length - next.size > 1) next.add(s.name); // keep at least one line visible
              return next;
            })}>
            <i />{s.name}
          </button>
        ))}
      </div>
      <div ref={plot} className="yr-kpi-chart__plot" tabIndex={0} role="img" aria-label={`${label} chart. Use the arrow keys to read values.`}
        onPointerMove={(e) => locate(e.clientX, e.clientY)} onPointerDown={(e) => locate(e.clientX, e.clientY)}
        onPointerLeave={() => setHover(null)} onKeyDown={key} onBlur={() => setHover(null)}>
        <svg viewBox={`0 0 ${W} ${H}`} aria-hidden="true">
          <defs>
            <linearGradient id={fillId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor={series[0].color} stopOpacity=".22" />
              <stop offset="1" stopColor={series[0].color} stopOpacity="0" />
            </linearGradient>
          </defs>
          {ticks.map((t) => (
            <g key={t}>
              <line className="yr-kpi-chart__grid" x1={PAD.l} x2={W - PAD.r} y1={sy(t)} y2={sy(t)} />
              <text className="yr-kpi-chart__tick" x={PAD.l - 6} y={sy(t) + 3} textAnchor="end">{t >= 1000 ? `${(t / 1000).toFixed(1)}k` : Math.round(t)}</text>
            </g>
          ))}
          {[0, Math.floor((n - 1) / 2), n - 1].map((i) => (
            <text key={i} className="yr-kpi-chart__tick" x={sx(i)} y={H - 6} textAnchor={i === 0 ? "start" : i === n - 1 ? "end" : "middle"}>{dates[i]}</text>
          ))}
          <path className="yr-kpi-chart__area" fill={`url(#${fillId})`} data-off={off.has(series[0].name) ? "" : undefined}
            {...shape(`${linePath(head.map((v, i) => [sx(i), sy(v)]))} L${sx(n - 1)} ${H - PAD.b} L${sx(0)} ${H - PAD.b} Z`)} />
          {series.map((s) => (
            <g key={s.name} style={{ "--c": s.color } as React.CSSProperties}>
              <path className="yr-kpi-chart__line" pathLength={1} data-off={off.has(s.name) ? "" : undefined} {...shape(linePath(s.values.map((v, i) => [sx(i), sy(v)])))} />
            </g>
          ))}
          <line className="yr-kpi-chart__cross" x1={sx(hover?.i ?? 0)} x2={sx(hover?.i ?? 0)} y1={PAD.t} y2={H - PAD.b} opacity={hover ? 1 : 0} />
          {hover && series.map((s) => (
            <circle key={s.name} className="yr-kpi-chart__dot" r={4} cx={sx(hover.i)} cy={sy(s.values[hover.i])} data-off={off.has(s.name) ? "" : undefined}
              style={{ "--c": s.color } as React.CSSProperties} />
          ))}
        </svg>
        <div className="yr-kpi-chart__tip" role="status" hidden={!hover} style={{ width: tipW, transform: `translate(${tipX}px, ${Math.max(0, (hover?.y ?? 0) - 40)}px)` }}>
          {hover && (
            <>
              <b>{dates[hover.i]}</b>
              {visible.map((s) => (
                <div key={s.name} style={{ "--c": s.color } as React.CSSProperties}><i />{s.name}<span>{format(s.values[hover.i])}</span></div>
              ))}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

// Deterministic sample data: a gentle trend plus wobble, different per series and range.
function wave(seed: number, n: number, base: number, growth: number) {
  return Array.from({ length: n }, (_, i) => {
    const t = i / (n - 1);
    return Math.round(base * (1 + growth * t) * (1 + 0.06 * Math.sin(i * 1.7 + seed) + 0.04 * Math.sin(i * 0.6 + seed * 2)));
  });
}
const RANGES = [{ id: "7D", days: 7 }, { id: "30D", days: 30 }, { id: "90D", days: 90 }];
const POINTS = 24;
function sample(days: number, k: number) {
  const end = new Date(2026, 9, 27);
  const dates = Array.from({ length: POINTS }, (_, i) => {
    const d = new Date(end.getTime() - ((POINTS - 1 - i) / (POINTS - 1)) * (days - 1) * 864e5);
    return d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
  });
  return {
    dates,
    series: [
      { name: "Active", color: "var(--accent)", values: wave(1 + k, POINTS, 8200, 0.18 + k * 0.08) },
      { name: "New", color: "#5b8def", values: wave(4 + k, POINTS, 3100, 0.32 - k * 0.05) },
      { name: "Churned", color: "var(--warn)", values: wave(7 + k, POINTS, 900, -0.12 + k * 0.04) },
    ],
  };
}

export function Demo() {
  const [r, setR] = useState(1);
  const data = sample(RANGES[r].days, r);
  return (
    <KpiChart label="Workspaces, Northwind" dates={data.dates} series={data.series}
      actions={
        <div className="yr-kpi-chart__seg" role="radiogroup" aria-label="Range" onKeyDown={(e) => {
          const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
          if (!step) return;
          const n = (r + step + RANGES.length) % RANGES.length;
          setR(n);
          (e.currentTarget.children[n] as HTMLElement).focus();
        }}>
          {RANGES.map((x, i) => (
            <button key={x.id} type="button" role="radio" aria-checked={i === r} tabIndex={i === r ? 0 : -1} onClick={() => setR(i)}>{x.id}</button>
          ))}
        </div>
      } />
  );
}
