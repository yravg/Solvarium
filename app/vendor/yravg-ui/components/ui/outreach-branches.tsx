// Outreach branches: one campaign fans out into three channels, coloured pulses run down each line and land with a flash.
import { useEffect, useState } from "react";
import { useCss, useReducedMotion, cx } from "../_shared";

const CSS = `
.yr-outreach-branches { position: relative; width: 100%; max-width: 480px; aspect-ratio: 4 / 3; overflow: hidden; border-radius: 22px;
  border: 1px solid var(--line); font-family: var(--font); color: var(--ink);
  background: radial-gradient(90% 60% at 50% 0%, color-mix(in srgb, var(--accent) 12%, transparent), transparent 70%), var(--canvas); }
.yr-outreach-branches__svg { position: absolute; inset: 0; width: 100%; height: 100%; }
.yr-outreach-branches__track { fill: none; stroke: var(--line-strong); stroke-width: 1.5; }
.yr-outreach-branches__flow { fill: none; stroke-width: 1.8; stroke-linecap: round; stroke-dasharray: 2 10; opacity: .7;
  animation: yr-outreach-branches-flow 1.2s linear infinite; }
@keyframes yr-outreach-branches-flow { to { stroke-dashoffset: -24; } }
.yr-outreach-branches__source { position: absolute; left: 50%; top: 8%; translate: -50% 0; width: 46%; box-sizing: border-box; padding: 10px 12px;
  display: flex; align-items: center; gap: 10px; border-radius: 14px; border: 1px solid var(--line); background: var(--surface);
  box-shadow: 0 16px 32px -22px rgba(0,0,0,.55); }
.yr-outreach-branches__avatar { flex: none; width: 30px; height: 30px; border-radius: 10px; display: grid; place-items: center; color: white; font: 700 13px var(--font);
  background: linear-gradient(135deg, var(--accent), color-mix(in srgb, var(--accent) 40%, #7c5cff)); }
.yr-outreach-branches__source div > b { display: block; font-size: 13px; font-weight: 600; }
.yr-outreach-branches__source div > span { display: flex; align-items: center; gap: 5px; font-size: 11px; color: var(--ink-dim); }
.yr-outreach-branches__live { width: 6px; height: 6px; border-radius: 50%; background: var(--ok); animation: yr-outreach-branches-blink 1.6s ease-in-out infinite; }
@keyframes yr-outreach-branches-blink { 50% { opacity: .3; } }
.yr-outreach-branches__node { position: absolute; top: 68.3%; translate: -50% 0; display: grid; justify-items: center; gap: 6px; text-align: center; }
.yr-outreach-branches__tile { position: relative; width: 52px; height: 52px; border-radius: 15px; display: grid; place-items: center; color: white;
  font: 700 21px var(--font); box-shadow: inset 0 1px 0 rgba(255,255,255,.35), 0 12px 24px -14px rgba(0,0,0,.6); }
.yr-outreach-branches__tile::after { content: ""; position: absolute; inset: -5px; border-radius: 19px; border: 2px solid var(--c); opacity: 0;
  animation: yr-outreach-branches-hit 2.4s cubic-bezier(.22,1,.36,1) infinite; animation-delay: var(--d); }
@keyframes yr-outreach-branches-hit { 0% { opacity: .9; transform: scale(.92); } 30%, 100% { opacity: 0; transform: scale(1.22); } }
.yr-outreach-branches__name { font-size: 12px; font-weight: 550; }
.yr-outreach-branches__count { font: 11px var(--mono); color: var(--ink-dim); font-variant-numeric: tabular-nums; }
.yr-outreach-branches__count b { display: inline-block; font-weight: 500; color: var(--ink); animation: yr-outreach-branches-roll 420ms cubic-bezier(.34,1.56,.64,1); }
@keyframes yr-outreach-branches-roll { from { transform: translateY(-6px); opacity: 0; } }
.yr-outreach-branches[data-still] *, .yr-outreach-branches[data-still] *::after { animation: none !important; }
`;

export type OutreachChannel = { name: string; letter: string; color: string; sent: number };

const CHANNELS: OutreachChannel[] = [
  { name: "Mail", letter: "M", color: "#e8604f", sent: 128 },
  { name: "Chat", letter: "C", color: "#8b5cf6", sent: 64 },
  { name: "Docs", letter: "D", color: "#2fb5a3", sent: 37 },
];

// Lines in a 480 x 360 box: a shared trunk from the source, then a curve to each tile.
const XS = [92, 240, 388];
const line = (x: number) => `M240 80 V136 C240 182 ${x} 172 ${x} 214 V246`;
const PERIOD = 2.4, STAGGER = 0.8;

export type OutreachBranchesProps = {
  campaign?: string;
  channels?: OutreachChannel[];
  className?: string;
};

export function OutreachBranches({ campaign = "Q4 renewal outreach", channels = CHANNELS, className }: OutreachBranchesProps) {
  useCss("outreach-branches", CSS);
  const reduced = useReducedMotion();
  const items = channels.slice(0, 3);
  const [sent, setSent] = useState(() => items.map((c) => c.sent));

  // Pulses start mid-run (negative begin) so none waits at the origin; count each landing.
  useEffect(() => {
    if (reduced) return;
    const timers: number[] = [];
    items.forEach((_, i) => {
      timers.push(window.setTimeout(() => {
        const bump = () => setSent((s) => s.map((v, j) => (j === i ? v + 1 : v)));
        bump();
        timers.push(window.setInterval(bump, PERIOD * 1000));
      }, i * STAGGER * 1000));
    });
    return () => timers.forEach((t) => { clearTimeout(t); clearInterval(t); });
  }, [reduced, items.length]);

  return (
    <div className={cx("yr-outreach-branches", className)} data-still={reduced ? "" : undefined} role="img"
      aria-label={`${campaign} sending to ${items.map((c, i) => `${c.name}, ${sent[i]} sent`).join("; ")}`}>
      <svg className="yr-outreach-branches__svg" viewBox="0 0 480 360" aria-hidden="true">
        <defs>
          <filter id="yr-outreach-branches-glow" x="-2" y="-2" width="5" height="5"><feGaussianBlur stdDeviation="3" /></filter>
        </defs>
        {items.map((c, i) => <path key={`t${i}`} className="yr-outreach-branches__track" d={line(XS[i])} />)}
        {items.map((c, i) => (
          <path key={`f${i}`} className="yr-outreach-branches__flow" d={line(XS[i])} stroke={c.color} style={{ animationDelay: `${-i * 0.3}s` }} />
        ))}
        {!reduced && items.map((c, i) => (
          <g key={`p${i}`} fill={c.color}>
            {[0, 0.07, 0.14].map((lag, k) => (
              <g key={k} opacity={1 - k * 0.32}>
                {k === 0 && <circle r="7" filter="url(#yr-outreach-branches-glow)" opacity=".8" />}
                <circle r={4 - k} />
                <animateMotion dur={`${PERIOD}s`} begin={`${i * STAGGER + lag - PERIOD}s`} repeatCount="indefinite" path={line(XS[i])}
                  keyPoints="0;1" keyTimes="0;1" calcMode="spline" keySplines=".45 0 .55 1" />
              </g>
            ))}
          </g>
        ))}
      </svg>

      <div className="yr-outreach-branches__source">
        <span className="yr-outreach-branches__avatar" aria-hidden="true">A</span>
        <div><b>{campaign}</b><span><i className="yr-outreach-branches__live" aria-hidden="true" />Atlas is sending</span></div>
      </div>

      {items.map((c, i) => (
        <div key={c.name} className="yr-outreach-branches__node" style={{ left: `${(XS[i] / 480) * 100}%` }}>
          <span className="yr-outreach-branches__tile"
            style={{ background: `linear-gradient(145deg, color-mix(in srgb, ${c.color} 75%, white), ${c.color})`, ["--c" as string]: c.color, ["--d" as string]: `${i * STAGGER}s` }}>
            {c.letter}
          </span>
          <span className="yr-outreach-branches__name">{c.name}</span>
          <span className="yr-outreach-branches__count"><b key={sent[i]}>{sent[i]}</b> sent</span>
        </div>
      ))}
    </div>
  );
}

export function Demo() {
  return <OutreachBranches />;
}
