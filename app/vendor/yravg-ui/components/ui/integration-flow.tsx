// Integration flow: app pills ride a dashed arc, each beaming packets of data down into a central analysis hub.
import { useEffect, useState } from "react";
import { useCss, useReducedMotion, cx } from "../_shared";

const CSS = `
.yr-integration-flow { position: relative; width: 100%; max-width: 480px; aspect-ratio: 4 / 3; overflow: hidden; border-radius: 22px;
  border: 1px solid var(--line); font-family: var(--font); color: var(--ink);
  background: radial-gradient(120% 80% at 50% 100%, color-mix(in srgb, var(--accent) 16%, transparent), transparent 60%), var(--canvas); }
.yr-integration-flow__svg { position: absolute; inset: 0; width: 100%; height: 100%; }
.yr-integration-flow__arc { fill: none; stroke: var(--line-strong); stroke-width: 1.4; stroke-dasharray: 3 7; stroke-linecap: round; }
.yr-integration-flow__pill { position: absolute; translate: -50% -50%; display: flex; align-items: center; gap: 7px; padding: 5px 11px 5px 5px;
  border-radius: 99px; border: 1px solid var(--line); background: var(--surface); white-space: nowrap; font-size: 11.5px; font-weight: 550;
  box-shadow: 0 10px 24px -16px rgba(0,0,0,.5); will-change: left, top, opacity; }
.yr-integration-flow__tile { width: 22px; height: 22px; border-radius: 7px; display: grid; place-items: center; color: white; font: 700 11px var(--font); }
.yr-integration-flow__hub { position: absolute; left: 50%; top: 72.8%; width: 104px; height: 104px; translate: -50% -50%; border-radius: 50%;
  display: grid; place-items: center; text-align: center; background: var(--surface); border: 1px solid color-mix(in srgb, var(--accent) 40%, var(--line));
  box-shadow: 0 0 0 8px color-mix(in srgb, var(--accent) 8%, transparent), 0 0 48px color-mix(in srgb, var(--accent) 40%, transparent); }
.yr-integration-flow__hub::before, .yr-integration-flow__hub::after { content: ""; position: absolute; inset: -1px; border-radius: 50%;
  border: 1.5px solid color-mix(in srgb, var(--accent) 60%, transparent); animation: yr-integration-flow-ring 2.6s cubic-bezier(.22,1,.36,1) infinite; }
.yr-integration-flow__hub::after { animation-delay: 1.3s; }
@keyframes yr-integration-flow-ring { from { transform: scale(1); opacity: .9; } to { transform: scale(1.7); opacity: 0; } }
.yr-integration-flow[data-still] .yr-integration-flow__hub::before, .yr-integration-flow[data-still] .yr-integration-flow__hub::after { animation: none; opacity: 0; }
.yr-integration-flow__core { width: 30px; height: 30px; margin: 0 auto 4px; border-radius: 10px; display: grid; place-items: center; color: white;
  background: linear-gradient(135deg, var(--accent), color-mix(in srgb, var(--accent) 40%, #7c5cff)); }
.yr-integration-flow__count { font: 600 14px var(--mono); font-variant-numeric: tabular-nums; letter-spacing: -.02em; }
.yr-integration-flow__label { font-size: 10px; color: var(--ink-dim); }
`;

export type IntegrationApp = { name: string; letter: string; color: string };

const APPS: IntegrationApp[] = [
  { name: "Northwind CRM", letter: "N", color: "#f08a5d" },
  { name: "Contoso Mail", letter: "C", color: "#5b8def" },
  { name: "Fabrikam Pay", letter: "F", color: "#2fb5a3" },
  { name: "Tailspin Ads", letter: "T", color: "#e0598b" },
  { name: "Litware Docs", letter: "L", color: "#8b6cff" },
  { name: "Adatum Desk", letter: "A", color: "#d9a13b" },
];

// Geometry in a 480 x 360 box: the hub sits at the centre of an elliptical arc.
const CX = 240, CY = 262, RX = 196, RY = 190;
const at = (u: number) => ({ x: CX - RX * Math.cos(Math.PI * u), y: CY - RY * Math.sin(Math.PI * u) });

export type IntegrationFlowProps = {
  apps?: IntegrationApp[];
  /** Arc laps per minute */
  speed?: number;
  label?: string;
  className?: string;
};

export function IntegrationFlow({ apps = APPS, speed = 3, label = "events analysed", className }: IntegrationFlowProps) {
  useCss("integration-flow", CSS);
  const reduced = useReducedMotion();
  const [t, setT] = useState(4);

  useEffect(() => {
    if (reduced) return;
    let raf = 0;
    const start = performance.now() - 4000;
    const loop = (now: number) => { setT((now - start) / 1000); raf = requestAnimationFrame(loop); };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [reduced]);

  const pills = apps.map((app, i) => {
    // Pills run a little past both ends of the arc so they can fade in and out.
    const f = (t * speed / 60 + i / apps.length) % 1;
    const u = -0.1 + f * 1.2;
    const vis = Math.max(0, Math.min(1, Math.min(u, 1 - u) / 0.12));
    return { app, i, vis, ...at(u) };
  });

  return (
    <div className={cx("yr-integration-flow", className)} data-still={reduced ? "" : undefined} role="img"
      aria-label={`${apps.map((a) => a.name).join(", ")} sending data into an analysis hub`}>
      <svg className="yr-integration-flow__svg" viewBox="0 0 480 360" aria-hidden="true">
        <path className="yr-integration-flow__arc" d={`M${CX - RX} ${CY} A${RX} ${RY} 0 0 1 ${CX + RX} ${CY}`} />
        {pills.map(({ app, i, vis, x, y }) => {
          if (vis <= 0) return null;
          const lerp = (p: number) => ({ cx: x + (CX - x) * p, cy: y + (CY - y) * p });
          return (
            <g key={app.name} opacity={vis}>
              <line x1={x} y1={y} x2={CX} y2={CY} stroke={app.color} strokeOpacity=".35" strokeWidth="1.2" strokeDasharray="2 5" strokeDashoffset={-t * 18} />
              {!reduced && [0, 0.5].map((o) => {
                const p = (t * 0.7 + i * 0.17 + o) % 1;
                return <circle key={o} {...lerp(p)} r={2.6 + p} fill={app.color} opacity={Math.min(1, (1 - p) * 4)} />;
              })}
            </g>
          );
        })}
      </svg>

      {pills.map(({ app, vis, x, y }) => (
        <div key={app.name} className="yr-integration-flow__pill" aria-hidden="true"
          style={{ left: `${(x / 480) * 100}%`, top: `${(y / 360) * 100}%`, opacity: vis, scale: `${0.86 + vis * 0.14}` }}>
          <span className="yr-integration-flow__tile" style={{ background: app.color }}>{app.letter}</span>{app.name}
        </div>
      ))}

      <div className="yr-integration-flow__hub">
        <div>
          <div className="yr-integration-flow__core" aria-hidden="true">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><path d="M4 19V11M10 19V5M16 19v-6M22 19H2" /></svg>
          </div>
          <div className="yr-integration-flow__count">{Math.floor(12840 + t * 23).toLocaleString("en-US")}</div>
          <div className="yr-integration-flow__label">{label}</div>
        </div>
      </div>
    </div>
  );
}

export function Demo() {
  return <IntegrationFlow />;
}
