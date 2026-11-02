// KPI Chart, template 1: affectUI's KPI Chart (clean style), ported one to one.
// A KPI card with a multi-series line chart: hover, tap or arrow keys move a marker and a tooltip that lists
// every series at that point, sorted by value.
import { useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";

export type KpiSeries = { label: string; color: string; values: (number | null)[] };

export type KpiChartProps = {
  title: string;
  value: ReactNode;
  delta?: number;
  labels: string[];
  tooltipLabels?: string[];
  series: KpiSeries[];
  format?: (n: number) => string;
  footer?: ReactNode;
  defaultIndex?: number;
  className?: string;
};

const isNum = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n);

const compact = (n: number) => {
  const abs = Math.abs(n);
  return abs >= 1e9
    ? `${+(n / 1e9).toFixed(abs >= 1e10 ? 0 : 1)}B`
    : abs >= 1e6
      ? `${+(n / 1e6).toFixed(abs >= 1e7 ? 0 : 1)}M`
      : abs >= 1e3
        ? `${+(n / 1e3).toFixed(abs >= 1e4 ? 0 : 1)}k`
        : abs > 0 && abs < 1
          ? `${+n.toPrecision(2)}`
          : `${Math.round(n)}`;
};

/** Rounds the axis top up to a friendly number, split in two halves. */
function niceMax(max: number) {
  if (!isNum(max) || max < 0) max = 0;
  const half = max / 2 || 1;
  const pow = 10 ** Math.floor(Math.log10(half));
  return ([1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].find((s) => s * pow >= half) ?? 10) * pow * 2;
}

export function KpiChart({ title, value, delta, labels, tooltipLabels, series, format = compact, footer, defaultIndex, className }: KpiChartProps) {
  const count = labels.length;
  const clampIndex = (n: number | null | undefined) => (n == null || !isNum(n) || count === 0 ? null : Math.min(count - 1, Math.max(0, Math.round(n))));
  const [hover, setHover] = useState<number | null>(null);
  const active = hover ?? clampIndex(defaultIndex);
  // Keeps the last position so the marker can fade out where it was.
  const [last, setLast] = useState(active ?? 0);
  if (active !== null && active !== last) setLast(active);
  const index = Math.min(last, Math.max(0, count - 1));

  const values = useMemo(() => series.map((s) => s.values.slice(0, count).map((v) => (isNum(v) ? v : null))), [series, count]);
  const all = values.flat().filter(isNum);
  const top = niceMax(Math.max(0, ...all));
  const min = Math.min(0, ...all);
  const bottom = min < 0 ? -niceMax(-min) : 0;
  const x = (i: number) => (count > 1 ? (i / (count - 1)) * 100 : 50);
  const y = (v: number) => ((top - v) / (top - bottom)) * 100;
  const paths = useMemo(
    () =>
      values.map((row) => {
        let d = "";
        row.forEach((v, i) => {
          if (v !== null) d += `${d && row[i - 1] !== null ? "L" : "M"}${x(i)},${y(v)}`;
        });
        return d;
      }),
    [values, top, bottom, count],
  );

  const indexAt = (e: PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const t = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
    return clampIndex(t * (count - 1));
  };
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (count === 0) return;
    const from = active ?? (e.key === "ArrowLeft" ? count : -1);
    if (e.key === "ArrowRight") setHover(Math.min(count - 1, from + 1));
    else if (e.key === "ArrowLeft") setHover(Math.max(0, from - 1));
    else if (e.key === "Escape") setHover(null);
    else return;
    e.preventDefault();
  };

  const rows = series.map((s, i) => ({ ...s, key: i, value: values[i][index] ?? null })).sort((a, b) => (b.value ?? -Infinity) - (a.value ?? -Infinity));
  const flip = x(index) > 50;

  const cardRef = useRef<HTMLElement>(null);
  const plotRef = useRef<HTMLDivElement>(null);
  const tipRef = useRef<HTMLDivElement>(null);
  const [nudge, setNudge] = useState(0);
  // Keeps the tooltip inside the card, 8px from either edge.
  useLayoutEffect(() => {
    const card = cardRef.current;
    const plot = plotRef.current;
    const tip = tipRef.current;
    if (!card || !plot || !tip) return;
    const c = card.getBoundingClientRect();
    const p = plot.getBoundingClientRect();
    const w = tip.offsetWidth;
    const at = p.left + (x(index) / 100) * p.width;
    const left = flip ? at - 14 - w : at + 14;
    const lo = c.left + 8;
    const hi = c.right - 8 - w;
    setNudge(Math.round(left < lo ? lo - left : left > hi ? Math.max(lo, hi) - left : 0));
  });

  const ticks = [0, Math.round(count / 2 - 0.5), count - 1].filter((v, i, a) => a.indexOf(v) === i);

  return (
    <>
      <style href="ui-kpi-chart-clean" precedence="default">{CSS}</style>
      <section className={["ui-kpic", className].filter(Boolean).join(" ")} ref={cardRef}>
        <div className="ui-kpic__body">
          <h3 className="ui-kpic__title" title={title} dir="auto">{title}</h3>
          <p className="ui-kpic__value">
            <span className="ui-kpic__amount">{value}</span>
            {isNum(delta) && delta !== 0 && (
              <span className="ui-kpic__delta" data-trend={delta > 0 ? "up" : "down"}>
                {delta > 0 ? "+" : "−"}
                {format(Math.abs(delta))}
              </span>
            )}
          </p>
          <div className="ui-kpic__chart">
            <div className="ui-kpic__yaxis" aria-hidden="true">
              <span>{format(top)}</span>
              <span>{format((top + bottom) / 2)}</span>
              <span>{format(bottom)}</span>
            </div>
            <div
              className="ui-kpic__plot"
              tabIndex={0}
              role="group"
              aria-label={`${title} chart – use the arrow keys to read the values per day`}
              ref={plotRef}
              onPointerMove={(e) => setHover(indexAt(e))}
              onPointerDown={(e) => setHover(indexAt(e))}
              onPointerLeave={() => setHover(null)}
              onBlur={() => setHover(null)}
              onKeyDown={onKeyDown}
            >
              <span className="ui-kpic__grid" style={{ top: "0%" }} />
              <span className="ui-kpic__grid" style={{ top: "50%" }} />
              <span className="ui-kpic__grid" style={{ top: "100%" }} />
              <svg className="ui-kpic__lines" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
                {series.map((s, i) => (
                  <path key={i} d={paths[i]} stroke={s.color} vectorEffect="non-scaling-stroke" />
                ))}
              </svg>
              <div className="ui-kpic__marker" data-open={active !== null || undefined} aria-hidden="true">
                <span className="ui-kpic__guide" style={{ left: `${x(index)}%` }} />
                {series.map((s, i) =>
                  values[i][index] === null ? null : (
                    <span key={i} className="ui-kpic__dot" style={{ left: `${x(index)}%`, top: `${y(values[i][index] ?? 0)}%`, background: s.color }} />
                  ),
                )}
              </div>
              <div
                className="ui-kpic__tooltip"
                data-open={active !== null || undefined}
                data-side={flip ? "left" : "right"}
                ref={tipRef}
                style={{ left: `${x(index)}%`, "--ui-kpic-nudge": `${nudge}px` } as CSSProperties}
                role="status"
                aria-live="polite"
              >
                <p className="ui-kpic__date">{(tooltipLabels ?? labels)[index]}</p>
                <ul>
                  {rows.map((r) => (
                    <li key={r.key}>
                      <span className="ui-kpic__swatch" style={{ background: r.color }} />
                      <span className="ui-kpic__label" dir="auto">{r.label}</span>
                      <span className="ui-kpic__num">{r.value === null ? "—" : format(r.value)}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
            <div className="ui-kpic__xaxis" aria-hidden="true">
              {ticks.map((i) => (
                <span key={i} style={{ left: `${x(i)}%` }} data-edge={i === 0 ? "start" : i === count - 1 ? "end" : undefined}>
                  {labels[i]}
                </span>
              ))}
            </div>
          </div>
        </div>
        {footer && <p className="ui-kpic__footer" dir="auto">{footer}</p>}
      </section>
    </>
  );
}

const CSS = `.ui-kpic{--ui-kpic-card: #ffffff;--ui-kpic-pop: #ffffff;--ui-kpic-ink: rgba(0, 0, 0, 0.88);--ui-kpic-strong: #000000;--ui-kpic-text: rgba(0, 0, 0, 0.61);--ui-kpic-muted: rgba(0, 0, 0, 0.45);--ui-kpic-line: rgba(0, 0, 0, 0.06);--ui-kpic-grid: rgba(0, 0, 0, 0.06);--ui-kpic-guide: rgba(0, 0, 0, 0.12);--ui-kpic-up: #1a9a52;--ui-kpic-up-bg: rgba(26, 154, 82, 0.08);--ui-kpic-down: #e5484d;--ui-kpic-down-bg: rgba(229, 72, 77, 0.08);--ui-kpic-focus: rgba(0, 96, 226, 0.35);--ui-kpic-shadow: 0 0 0 0.5px rgba(0, 0, 0, 0.06), 0 1px 1px -1px rgba(0, 0, 0, 0.1), 0 1px 2px 0 rgba(0, 0, 0, 0.05);--ui-kpic-shadow-pop: 0 0 0 0.5px rgba(0, 0, 0, 0.08), 0 12px 28px -10px rgba(0, 0, 0, 0.16), 0 1px 2px 0 rgba(0, 0, 0, 0.05);--ui-kpic-ease: cubic-bezier(0.22, 1, 0.36, 1);box-sizing: border-box;container-type: inline-size;width: 100%;max-width: 460px;border-radius: 10px;background: var(--ui-kpic-card);box-shadow: var(--ui-kpic-shadow);font-family: "Inter", "InterVariable", ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;font-size: 13px;line-height: 20px;font-weight: 400;color: var(--ui-kpic-ink);-webkit-font-smoothing: antialiased;font-variant-numeric: tabular-nums}.ui-kpic *, .ui-kpic *::before, .ui-kpic *::after{box-sizing: border-box}.ui-kpic__body{padding: 14px 16px 12px}.ui-kpic__title{margin: 0;overflow: hidden;font-size: 15px;font-weight: 500;line-height: 24px;color: var(--ui-kpic-strong);white-space: nowrap;text-overflow: ellipsis}.ui-kpic__value{display: flex;flex-wrap: wrap;align-items: center;gap: 8px;margin: 6px 0 0;font-size: 24px;font-weight: 500;line-height: 32px;letter-spacing: -0.02em;color: var(--ui-kpic-strong)}.ui-kpic__delta{flex: none;white-space: nowrap;display: inline-flex;align-items: center;height: 20px;padding: 0 6px;border-radius: 5px;font-size: 12px;font-weight: 500;line-height: 16px;letter-spacing: 0}.ui-kpic__amount{min-width: 0;overflow-wrap: anywhere}.ui-kpic__delta[data-trend="up"]{background: var(--ui-kpic-up-bg);color: var(--ui-kpic-up)}.ui-kpic__delta[data-trend="down"]{background: var(--ui-kpic-down-bg);color: var(--ui-kpic-down)}.ui-kpic__chart{display: grid;grid-template-columns: auto 1fr;grid-template-rows: 124px 16px;column-gap: 10px;row-gap: 8px;margin-top: 20px}.ui-kpic__yaxis{display: flex;flex-direction: column;justify-content: space-between;margin: -8px 0;font-size: 11px;line-height: 16px;text-align: right;color: var(--ui-kpic-muted)}.ui-kpic__plot{position: relative;touch-action: pan-y;outline: none;cursor: crosshair}.ui-kpic__plot:focus-visible{border-radius: 4px;outline: 2px solid var(--ui-kpic-focus);outline-offset: 4px}.ui-kpic__grid{position: absolute;left: 0;right: 0;height: 0;border-top: 0.5px solid var(--ui-kpic-grid)}.ui-kpic__lines{position: absolute;inset: 0;width: 100%;height: 100%;overflow: visible;animation: ui-kpic-draw 1100ms var(--ui-kpic-ease) both}.ui-kpic__lines path{fill: none;stroke-width: 1.5;stroke-linecap: round;stroke-linejoin: round}.ui-kpic__marker{position: absolute;inset: 0;pointer-events: none;opacity: 0;transition: opacity 140ms ease}.ui-kpic__marker[data-open]{opacity: 1}.ui-kpic__guide, .ui-kpic__dot{position: absolute;transition: left 90ms ease-out, top 90ms ease-out}.ui-kpic__guide{top: -4px;bottom: 0;width: 0;border-left: 1px solid var(--ui-kpic-guide);margin-left: -0.5px}.ui-kpic__dot{width: 8px;height: 8px;margin: -4px 0 0 -4px;border-radius: 50%;box-shadow: 0 0 0 2px var(--ui-kpic-card)}.ui-kpic__tooltip{position: absolute;top: -8px;z-index: 2;min-width: 160px;max-width: calc(100cqw - 16px);padding: 6px 10px 8px;border-radius: 10px;background: var(--ui-kpic-pop);box-shadow: var(--ui-kpic-shadow-pop);pointer-events: none;opacity: 0;transform: translateX(calc(var(--ui-kpic-shift) + var(--ui-kpic-nudge, 0px))) scale(0.98);transition: left 90ms ease-out, opacity 140ms ease, transform 180ms var(--ui-kpic-ease)}.ui-kpic__tooltip[data-side="right"]{--ui-kpic-shift: 14px;transform-origin: left top}.ui-kpic__tooltip[data-side="left"]{--ui-kpic-shift: calc(-100% - 14px);transform-origin: right top}.ui-kpic__tooltip[data-open]{opacity: 1;transform: translateX(calc(var(--ui-kpic-shift) + var(--ui-kpic-nudge, 0px)))}.ui-kpic__date{overflow: hidden;text-overflow: ellipsis;white-space: nowrap;margin: 0;font-size: 13px;line-height: 20px;font-weight: 500;color: var(--ui-kpic-strong)}.ui-kpic__tooltip ul{display: grid;grid-template-columns: minmax(0, 1fr);gap: 0;margin: 4px 0 0;padding: 4px 0 0;border-top: 0.5px solid var(--ui-kpic-line);list-style: none}.ui-kpic__tooltip li{display: flex;align-items: center;gap: 8px;font-size: 12px;line-height: 20px;color: var(--ui-kpic-text)}.ui-kpic__swatch{flex: none;width: 8px;height: 8px;border-radius: 2px}.ui-kpic__label{flex: 1;min-width: 0;overflow: hidden;text-overflow: ellipsis;white-space: nowrap}.ui-kpic__num{flex: none;padding-left: 16px;color: var(--ui-kpic-ink)}.ui-kpic__xaxis{position: relative;grid-column: 2;font-size: 11px;line-height: 16px;color: var(--ui-kpic-muted)}.ui-kpic__xaxis span{position: absolute;top: 0;max-width: 34%;overflow: hidden;text-overflow: ellipsis;white-space: nowrap;transform: translateX(-50%)}.ui-kpic__xaxis span[data-edge="start"]{transform: none}.ui-kpic__xaxis span[data-edge="end"]{transform: translateX(-100%)}.ui-kpic__footer{overflow-wrap: anywhere;margin: 0;padding: 10px 16px;border-top: 0.5px solid var(--ui-kpic-line);font-size: 12px;line-height: 16px;color: var(--ui-kpic-muted)}@keyframes ui-kpic-draw{from{clip-path: inset(-10% 100% -10% 0)}to{clip-path: inset(-10% -2% -10% 0)}}@container (max-width: 360px){.ui-kpic__body{padding: 12px 12px 10px}.ui-kpic__chart{grid-template-rows: 112px 16px;column-gap: 8px}.ui-kpic__footer{padding: 10px 12px}.ui-kpic__tooltip{min-width: 144px}.ui-kpic__num{padding-left: 12px}}@media (prefers-reduced-motion: reduce){.ui-kpic__lines{animation: none}.ui-kpic__marker, .ui-kpic__guide, .ui-kpic__dot, .ui-kpic__tooltip{transition: none}}:where([data-reduce="1"]) .ui-kpic__lines{animation: none}:where([data-reduce="1"]) .ui-kpic__marker, :where([data-reduce="1"]) .ui-kpic__guide, :where([data-reduce="1"]) .ui-kpic__dot, :where([data-reduce="1"]) .ui-kpic__tooltip{transition: none}:where(.dark, [data-theme="dark"]) .ui-kpic{--ui-kpic-card: #1c1c1e;--ui-kpic-pop: #252527;--ui-kpic-ink: rgba(255, 255, 255, 0.9);--ui-kpic-strong: #ffffff;--ui-kpic-text: rgba(255, 255, 255, 0.62);--ui-kpic-muted: rgba(255, 255, 255, 0.46);--ui-kpic-line: rgba(255, 255, 255, 0.08);--ui-kpic-grid: rgba(255, 255, 255, 0.08);--ui-kpic-guide: rgba(255, 255, 255, 0.2);--ui-kpic-up: #3ec27a;--ui-kpic-up-bg: rgba(62, 194, 122, 0.14);--ui-kpic-down: #ff6b70;--ui-kpic-down-bg: rgba(229, 72, 77, 0.14);--ui-kpic-focus: rgba(77, 141, 255, 0.5);--ui-kpic-shadow: 0 0 0 0.5px rgba(255, 255, 255, 0.1), 0 1px 2px 0 rgba(0, 0, 0, 0.4);--ui-kpic-shadow-pop: 0 0 0 0.5px rgba(255, 255, 255, 0.12), 0 12px 28px -10px rgba(0, 0, 0, 0.6)}`;

const LABELS = ["Mar 3", "Mar 4", "Mar 5", "Mar 6", "Mar 7", "Mar 8", "Mar 9"];
const TOOLTIP_LABELS = ["Mon, Mar 3", "Tue, Mar 4", "Wed, Mar 5", "Thu, Mar 6", "Fri, Mar 7", "Sat, Mar 8", "Sun, Mar 9"];
const COLORS = ["#2f6bff", "#ec4899", "#8b5cf6", "#14b8a6", "#a3a3a3"];
const CHANNELS = ["Organic", "Paid ads", "Referral", "Email", "Direct"];
const SERIES: KpiSeries[] = [
  [4200, 4700, 3900, 4600, 5400, 5100, 5900],
  [3600, 3300, 4400, 4800, 4000, 4500, 4200],
  [1800, 2300, 2000, 1500, 2400, 2200, 2700],
  [1200, 1100, 1700, 2100, 1600, 1300, 1500],
  [600, 900, 700, 800, 1000, 1400, 1100],
].map((values, i) => ({ label: CHANNELS[i], color: COLORS[i], values }));
// The demo page's own stylesheet, minus the rules for the site's preview cards and the classic style.
const DEMO_CSS = `.kpi-demo{grid-template-columns:minmax(0,1fr);place-items:center;width:100%;display:grid}.kpi-demo .ui-kpic{width:440px;max-width:100%}`;
const money = (n: number) => (n >= 1e3 ? `$${+(n / 1e3).toFixed(1)}k` : `$${Math.round(n)}`);

export function Demo() {
  return (
    <div className="kpi-demo">
      <style href="ui-kpi-chart-clean-demo" precedence="default">{DEMO_CSS}</style>
      <KpiChart title="Revenue" value="$96.4k" delta={7900} format={money} labels={LABELS} tooltipLabels={TOOLTIP_LABELS} series={SERIES} footer="Top 5 channels" />
    </div>
  );
}
