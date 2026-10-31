// Breakdown chart: a stacked bar chart with measure, slice and segment pickers, a breakdown tooltip on hover and a table linked to the bars.
import { useRef, useState } from "react";
import { useCss, useReducedMotion, cx } from "../_shared";

const CSS = `
.yr-breakdown-chart { width: 680px; max-width: 100%; box-sizing: border-box; padding: 18px; border-radius: 18px; border: 1px solid var(--line);
  background: var(--surface); color: var(--ink); font-family: var(--font); display: grid; gap: 14px; }
.yr-breakdown-chart__pickers { display: flex; flex-wrap: wrap; gap: 10px 16px; align-items: center; }
.yr-breakdown-chart__picker { display: flex; align-items: center; gap: 8px; font-size: 12px; color: var(--ink-faint); }
.yr-breakdown-chart__seg { display: flex; padding: 3px; border-radius: 10px; background: var(--track); }
.yr-breakdown-chart__seg button { font: inherit; font-size: 12px; padding: 5px 10px; border: 0; border-radius: 7px; background: transparent; color: var(--ink-dim);
  cursor: pointer; transition: background 220ms, color 220ms, box-shadow 220ms; }
.yr-breakdown-chart__seg button[aria-checked="true"] { background: var(--surface); color: var(--ink); box-shadow: 0 1px 3px rgba(0,0,0,.16); }
.yr-breakdown-chart button:focus-visible, .yr-breakdown-chart__plot:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.yr-breakdown-chart__legend { display: flex; gap: 14px; flex-wrap: wrap; font-size: 12px; color: var(--ink-dim); }
.yr-breakdown-chart__legend span { display: inline-flex; align-items: center; gap: 6px; cursor: default; transition: opacity 200ms; }
.yr-breakdown-chart__legend i, .yr-breakdown-chart__tip i, .yr-breakdown-chart__table i { width: 8px; height: 8px; border-radius: 2px; background: var(--c); display: inline-block; }
.yr-breakdown-chart__plot { position: relative; border-radius: 8px; touch-action: none; }
.yr-breakdown-chart__plot svg { display: block; width: 100%; height: auto; overflow: visible; }
.yr-breakdown-chart__grid { stroke: var(--line); stroke-dasharray: 2 4; }
.yr-breakdown-chart__tick { font-size: 10px; fill: var(--ink-faint); font-family: var(--mono); }
.yr-breakdown-chart__xl { font-size: 11px; fill: var(--ink-dim); transition: fill 200ms; }
.yr-breakdown-chart__xl[data-on] { fill: var(--ink); font-weight: 600; }
.yr-breakdown-chart__rect { fill: var(--c); transition: y 600ms cubic-bezier(.22,1,.36,1), height 600ms cubic-bezier(.22,1,.36,1), x 600ms cubic-bezier(.22,1,.36,1),
  width 600ms cubic-bezier(.22,1,.36,1), opacity 200ms; transform-box: fill-box; transform-origin: 50% 100%;
  animation: yr-breakdown-chart-grow 700ms cubic-bezier(.34,1.3,.64,1) both; animation-delay: calc(var(--i) * 45ms); }
.yr-breakdown-chart__bar[data-dim] .yr-breakdown-chart__rect, .yr-breakdown-chart__rect[data-dim] { opacity: .3; }
.yr-breakdown-chart__tip { position: absolute; top: 0; left: 0; width: 190px; pointer-events: none; padding: 9px 11px; border-radius: 10px; display: grid; gap: 5px;
  background: var(--surface); border: 1px solid var(--line-strong); box-shadow: 0 12px 30px -12px rgba(0,0,0,.4); font-size: 12px;
  transition: transform 140ms cubic-bezier(.22,1,.36,1), opacity 150ms; }
.yr-breakdown-chart__tip[hidden] { display: grid; opacity: 0; }
.yr-breakdown-chart__tip b { font-size: 11px; color: var(--ink-dim); font-weight: 600; }
.yr-breakdown-chart__tip div { display: flex; align-items: center; gap: 7px; }
.yr-breakdown-chart__tip em { font-style: normal; color: var(--ink-faint); font-size: 11px; width: 32px; text-align: right; }
.yr-breakdown-chart__tip span { margin-left: auto; font-family: var(--mono); }
.yr-breakdown-chart__tip div:last-child { border-top: 1px solid var(--line); padding-top: 5px; font-weight: 600; }
.yr-breakdown-chart__table { width: 100%; border-collapse: collapse; font-size: 12px; font-variant-numeric: tabular-nums; }
.yr-breakdown-chart__table th { text-align: right; font-weight: 500; color: var(--ink-faint); padding: 6px 8px; border-bottom: 1px solid var(--line); white-space: nowrap; }
.yr-breakdown-chart__table th:first-child, .yr-breakdown-chart__table td:first-child { text-align: left; }
.yr-breakdown-chart__table td { text-align: right; padding: 6px 8px; border-bottom: 1px solid var(--line); font-family: var(--mono); transition: background 160ms; }
.yr-breakdown-chart__table td:first-child { font-family: var(--font); }
.yr-breakdown-chart__table td:last-child { font-weight: 600; }
.yr-breakdown-chart__table tr[data-on] td { background: color-mix(in srgb, var(--accent) 9%, transparent); }
.yr-breakdown-chart__table tbody tr { cursor: default; }
.yr-breakdown-chart[data-reduced] * { transition: none; animation: none; }
@keyframes yr-breakdown-chart-grow { from { transform: scaleY(0); } }
`;

export type BreakdownRow = { label: string; values: Record<string, number> };
export type BreakdownChartProps = {
  /** One row per bar, values keyed by segment */
  rows: BreakdownRow[];
  segments: { name: string; color: string }[];
  format?: (n: number) => string;
  /** Heading of the first table column */
  sliceLabel?: string;
  /** Rendered above the chart, for example the pickers */
  toolbar?: React.ReactNode;
  className?: string;
};

const W = 620, H = 220, PAD = { l: 44, r: 6, t: 8, b: 24 };

/** Round a maximum up to a tidy axis end (1, 2, 2.5 or 5 times a power of ten). */
function niceMax(v: number) {
  const p = Math.pow(10, Math.floor(Math.log10(v)));
  return ([1, 2, 2.5, 5, 10].find((m) => m * p >= v) ?? 10) * p;
}

export function BreakdownChart({ rows, segments, format = (n) => n.toLocaleString("en-US"), sliceLabel = "Slice", toolbar, className }: BreakdownChartProps) {
  useCss("breakdown-chart", CSS);
  const reduced = useReducedMotion();
  const plot = useRef<HTMLDivElement>(null);
  const [hot, setHot] = useState<number | null>(null);
  const [pt, setPt] = useState({ x: 0, y: 0 });
  const [hotSeg, setHotSeg] = useState<string | null>(null);

  const totals = rows.map((r) => segments.reduce((s, g) => s + (r.values[g.name] ?? 0), 0));
  const max = niceMax(Math.max(1, ...totals));
  const band = (W - PAD.l - PAD.r) / rows.length, bw = Math.min(56, band * 0.6);
  const sy = (v: number) => (v / max) * (H - PAD.t - PAD.b);

  const point = (e: React.PointerEvent, i: number) => {
    const r = plot.current!.getBoundingClientRect();
    setHot(i);
    setPt({ x: e.clientX - r.left, y: e.clientY - r.top });
  };
  const key = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") return setHot(null);
    const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const i = hot === null ? 0 : Math.max(0, Math.min(rows.length - 1, hot + step));
    const r = plot.current!.getBoundingClientRect();
    setHot(i);
    setPt({ x: ((PAD.l + band * (i + 0.5)) / W) * r.width, y: r.height * 0.3 });
  };
  const plotW = plot.current?.clientWidth ?? W;
  const tipX = pt.x + 16 + 190 > plotW ? pt.x - 206 : pt.x + 16;

  return (
    <div className={cx("yr-breakdown-chart", className)} data-reduced={reduced ? "" : undefined}>
      {toolbar}
      <div className="yr-breakdown-chart__legend">
        {segments.map((g) => (
          <span key={g.name} style={{ "--c": g.color, opacity: hotSeg && hotSeg !== g.name ? 0.45 : 1 } as React.CSSProperties}
            onPointerEnter={() => setHotSeg(g.name)} onPointerLeave={() => setHotSeg(null)}><i />{g.name}</span>
        ))}
      </div>
      <div ref={plot} className="yr-breakdown-chart__plot" tabIndex={0} role="img" aria-label="Stacked bar chart. Use the arrow keys to read each bar."
        onKeyDown={key} onBlur={() => setHot(null)} onPointerLeave={() => setHot(null)}>
        <svg viewBox={`0 0 ${W} ${H}`} aria-hidden="true">
          {[0.25, 0.5, 0.75, 1].map((k) => (
            <g key={k}>
              <line className="yr-breakdown-chart__grid" x1={PAD.l} x2={W - PAD.r} y1={H - PAD.b - sy(max * k)} y2={H - PAD.b - sy(max * k)} />
              <text className="yr-breakdown-chart__tick" x={PAD.l - 6} y={H - PAD.b - sy(max * k) + 3} textAnchor="end">{format(max * k)}</text>
            </g>
          ))}
          {rows.map((r, i) => {
            const x = PAD.l + band * i + (band - bw) / 2;
            let base = H - PAD.b;
            return (
              <g key={r.label} className="yr-breakdown-chart__bar" data-dim={hot !== null && hot !== i ? "" : undefined}
                onPointerMove={(e) => point(e, i)} onPointerDown={(e) => point(e, i)}>
                <rect x={PAD.l + band * i} y={PAD.t} width={band} height={H - PAD.t - PAD.b} fill="transparent" />
                {segments.map((g, s) => {
                  const h = sy(r.values[g.name] ?? 0);
                  base -= h;
                  // Geometry goes through style so the browser can tween it when the data changes.
                  return (
                    <rect key={g.name} className="yr-breakdown-chart__rect" rx={s === segments.length - 1 ? 3 : 0}
                      data-dim={hotSeg && hotSeg !== g.name ? "" : undefined}
                      style={{ "--c": g.color, "--i": i, x, y: base, width: bw, height: Math.max(0, h - 1) } as React.CSSProperties} />
                  );
                })}
                <text className="yr-breakdown-chart__xl" x={PAD.l + band * (i + 0.5)} y={H - 7} textAnchor="middle" data-on={hot === i ? "" : undefined}>{r.label}</text>
              </g>
            );
          })}
        </svg>
        <div className="yr-breakdown-chart__tip" role="status" hidden={hot === null} style={{ transform: `translate(${tipX}px, ${Math.max(0, pt.y - 50)}px)` }}>
          {hot !== null && (
            <>
              <b>{rows[hot].label}</b>
              {[...segments].reverse().map((g) => (
                <div key={g.name} style={{ "--c": g.color } as React.CSSProperties}>
                  <i />{g.name}<span>{format(rows[hot].values[g.name] ?? 0)}</span>
                  <em>{Math.round(((rows[hot].values[g.name] ?? 0) / totals[hot]) * 100)}%</em>
                </div>
              ))}
              <div>Total<span>{format(totals[hot])}</span><em /></div>
            </>
          )}
        </div>
      </div>
      <table className="yr-breakdown-chart__table">
        <thead>
          <tr><th scope="col">{sliceLabel}</th>{segments.map((g) => <th key={g.name} scope="col" style={{ "--c": g.color } as React.CSSProperties}><i /> {g.name}</th>)}<th scope="col">Total</th></tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={r.label} data-on={hot === i ? "" : undefined} onPointerEnter={() => { setHot(i); setPt({ x: ((PAD.l + band * (i + 0.5)) / W) * plotW, y: 40 }); }}
              onPointerLeave={() => setHot(null)}>
              <td>{r.label}</td>
              {segments.map((g) => <td key={g.name}>{format(r.values[g.name] ?? 0)}</td>)}
              <td>{format(totals[i])}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Segmented({ label, options, value, onChange }: { label: string; options: string[]; value: number; onChange: (i: number) => void }) {
  return (
    <div className="yr-breakdown-chart__picker">
      <span id={`yr-breakdown-chart-${label}`}>{label}</span>
      <div className="yr-breakdown-chart__seg" role="radiogroup" aria-labelledby={`yr-breakdown-chart-${label}`} onKeyDown={(e) => {
        const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
        if (!step) return;
        const n = (value + step + options.length) % options.length;
        onChange(n);
        (e.currentTarget.children[n] as HTMLElement).focus();
      }}>
        {options.map((o, i) => (
          <button key={o} type="button" role="radio" aria-checked={i === value} tabIndex={i === value ? 0 : -1} onClick={() => onChange(i)}>{o}</button>
        ))}
      </div>
    </div>
  );
}

// Sample data: a stable pseudo-random value for every measure, slice and segment combination.
const SLICES = { Month: ["May", "Jun", "Jul", "Aug", "Sep", "Oct"], Region: ["N. America", "EMEA", "APAC", "LATAM"] };
const SEGMENTS = {
  Plan: [{ name: "Starter", color: "#5b8def" }, { name: "Team", color: "var(--ok)" }, { name: "Enterprise", color: "var(--accent)" }],
  Channel: [{ name: "Self-serve", color: "#5b8def" }, { name: "Direct", color: "var(--accent)" }, { name: "Partner", color: "var(--ok)" }, { name: "Marketplace", color: "var(--warn)" }],
};
const MEASURES = [
  { name: "Revenue", scale: 42000, format: (n: number) => (n >= 1000 ? `$${(n / 1000).toFixed(n >= 10000 ? 0 : 1)}k` : `$${Math.round(n)}`) },
  { name: "Orders", scale: 380, format: (n: number) => Math.round(n).toLocaleString("en-US") },
];
const hash = (s: string) => { let h = 7; for (const c of s) h = (h * 31 + c.charCodeAt(0)) % 9973; return h / 9973; };

export function Demo() {
  const [m, setM] = useState(0), [sl, setSl] = useState(0), [sg, setSg] = useState(0);
  const sliceKey = (Object.keys(SLICES) as (keyof typeof SLICES)[])[sl];
  const segKey = (Object.keys(SEGMENTS) as (keyof typeof SEGMENTS)[])[sg];
  const measure = MEASURES[m];
  const rows = SLICES[sliceKey].map((label, i) => ({
    label,
    values: Object.fromEntries(SEGMENTS[segKey].map((g) => [g.name, Math.round(measure.scale * (0.35 + hash(label + g.name + measure.name)) * (1 + i * 0.06))])),
  }));
  return (
    <BreakdownChart rows={rows} segments={SEGMENTS[segKey]} format={measure.format} sliceLabel={sliceKey}
      toolbar={
        <div className="yr-breakdown-chart__pickers">
          <Segmented label="Measure" options={MEASURES.map((x) => x.name)} value={m} onChange={setM} />
          <Segmented label="Slice" options={Object.keys(SLICES)} value={sl} onChange={setSl} />
          <Segmented label="Segment" options={Object.keys(SEGMENTS)} value={sg} onChange={setSg} />
        </div>
      } />
  );
}
