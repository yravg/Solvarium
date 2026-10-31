// Usage meter: plan usage and AI credits, with a stacked meter by category, a daily sparkline, limits and a button that speaks up near the limit.
import { useEffect, useRef, useState } from "react";
import { useCss, useReducedMotion, cx } from "../_shared";

const CSS = `
.yr-usage-meter { width: 100%; max-width: 460px; box-sizing: border-box; padding: 20px; border: 1px solid var(--line); border-radius: 18px; background: var(--surface); color: var(--ink);
  font-family: var(--font); box-shadow: 0 24px 50px -32px rgba(0,0,0,.5); display: grid; gap: 18px; }
.yr-usage-meter__top { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; }
.yr-usage-meter__eyebrow { font-size: 12px; color: var(--ink-faint); text-transform: uppercase; letter-spacing: .06em; font-weight: 600; }
.yr-usage-meter__big { margin-top: 4px; font-size: 28px; font-weight: 700; font-variant-numeric: tabular-nums; letter-spacing: -.01em; }
.yr-usage-meter__big small { font-size: 14px; font-weight: 500; color: var(--ink-dim); }
.yr-usage-meter__btn { position: relative; flex: none; padding: 8px 14px; border-radius: 10px; border: 1px solid var(--line-strong); background: transparent; color: var(--ink); font: inherit;
  font-size: 13px; font-weight: 600; cursor: pointer; transition: background 300ms ease, border-color 300ms ease, color 300ms ease, transform 160ms ease; }
.yr-usage-meter__btn:active { transform: scale(.96); }
.yr-usage-meter__btn:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.yr-usage-meter__btn[data-level="near"] { border-color: var(--warn); background: color-mix(in srgb, var(--warn) 16%, transparent); }
.yr-usage-meter__btn[data-level="over"] { border-color: var(--danger); background: var(--danger); color: #fff; }
.yr-usage-meter__btn[data-level="over"]::after { content: ""; position: absolute; inset: -1px; border-radius: inherit; box-shadow: 0 0 0 0 color-mix(in srgb, var(--danger) 55%, transparent);
  animation: yr-usage-meter-ping 1.8s cubic-bezier(.22,1,.36,1) infinite; }
.yr-usage-meter__btn span { display: inline-block; animation: yr-usage-meter-swap 360ms cubic-bezier(.22,1,.36,1); }
.yr-usage-meter__stack { display: flex; height: 12px; gap: 2px; border-radius: 99px; background: var(--track); overflow: hidden; }
.yr-usage-meter__seg { height: 100%; transition: flex-basis 700ms cubic-bezier(.22,1,.36,1); flex: 0 0 auto; transform-origin: left; animation: yr-usage-meter-grow 900ms cubic-bezier(.22,1,.36,1) both;
  animation-delay: calc(var(--i) * 90ms); }
.yr-usage-meter__legend { display: grid; grid-template-columns: repeat(2, 1fr); gap: 6px 16px; margin: 10px 0 0; padding: 0; list-style: none; font-size: 13px; }
.yr-usage-meter__legend li { display: flex; align-items: center; gap: 8px; color: var(--ink-dim); }
.yr-usage-meter__legend b { margin-left: auto; color: var(--ink); font-weight: 600; font-variant-numeric: tabular-nums; }
.yr-usage-meter__sw { width: 9px; height: 9px; border-radius: 3px; flex: none; }
.yr-usage-meter__spark { position: relative; }
.yr-usage-meter__spark-head { display: flex; justify-content: space-between; font-size: 13px; color: var(--ink-dim); margin-bottom: 6px; }
.yr-usage-meter__spark svg { display: block; width: 100%; height: auto; overflow: visible; }
.yr-usage-meter__line { fill: none; stroke: var(--accent); stroke-width: 2; stroke-linejoin: round; stroke-linecap: round; stroke-dasharray: 1; stroke-dashoffset: 1;
  animation: yr-usage-meter-draw 1200ms cubic-bezier(.22,1,.36,1) forwards; }
.yr-usage-meter__area { fill: color-mix(in srgb, var(--accent) 14%, transparent); animation: yr-usage-meter-fade 900ms 400ms ease both; }
.yr-usage-meter__tip { position: absolute; top: 18px; transform: translateX(-50%); padding: 4px 8px; border-radius: 7px; background: var(--ink); color: var(--canvas); font-size: 11px;
  white-space: nowrap; pointer-events: none; font-variant-numeric: tabular-nums; }
.yr-usage-meter__limits { display: grid; gap: 12px; border-top: 1px solid var(--line); padding-top: 16px; }
.yr-usage-meter__limit { display: grid; gap: 6px; font-size: 13px; }
.yr-usage-meter__limit div:first-child { display: flex; justify-content: space-between; color: var(--ink-dim); }
.yr-usage-meter__limit b { color: var(--ink); font-weight: 600; font-variant-numeric: tabular-nums; }
.yr-usage-meter__bar { height: 6px; border-radius: 99px; background: var(--track); overflow: hidden; }
.yr-usage-meter__bar > div { height: 100%; border-radius: inherit; background: var(--ink-dim); transform-origin: left; transition: transform 700ms cubic-bezier(.22,1,.36,1), background 300ms ease;
  animation: yr-usage-meter-grow 900ms 200ms cubic-bezier(.22,1,.36,1) both; }
.yr-usage-meter__bar[data-level="near"] > div { background: var(--warn); }
.yr-usage-meter__bar[data-level="over"] > div { background: var(--danger); }
.yr-usage-meter--reduced * { animation: none !important; transition: none !important; }
.yr-usage-meter--reduced .yr-usage-meter__line { stroke-dashoffset: 0; }
@keyframes yr-usage-meter-grow { from { transform: scaleX(0); } }
@keyframes yr-usage-meter-draw { to { stroke-dashoffset: 0; } }
@keyframes yr-usage-meter-fade { from { opacity: 0; } }
@keyframes yr-usage-meter-swap { from { opacity: 0; transform: translateY(6px); } }
@keyframes yr-usage-meter-ping { 70%, 100% { box-shadow: 0 0 0 8px transparent; } }
`;

export type Category = { label: string; used: number; color: string };
export type Limit = { label: string; used: number; max: number; unit?: string };
export type UsageMeterProps = {
  plan: string;
  credits: number;
  categories: Category[];
  /** Credits used per day, oldest first */
  daily: number[];
  limits: Limit[];
  onUpgrade: () => void;
};

const level = (r: number) => (r >= 0.95 ? "over" : r >= 0.85 ? "near" : "ok");
const num = (n: number) => Math.round(n).toLocaleString("en-US");

/** Rolls a number toward its target instead of jumping. */
function useRolling(target: number, reduced: boolean) {
  const [v, setV] = useState(target);
  const from = useRef(target);
  useEffect(() => {
    if (reduced) { setV(target); from.current = target; return; }
    const start = performance.now(), a = from.current;
    let raf = 0;
    const tick = (t: number) => {
      const k = Math.min(1, (t - start) / 700);
      const val = a + (target - a) * (1 - Math.pow(1 - k, 3));
      from.current = val;
      setV(val);
      if (k < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, reduced]);
  return v;
}

export function UsageMeter({ plan, credits, categories, daily, limits, onUpgrade }: UsageMeterProps) {
  useCss("usage-meter", CSS);
  const reduced = useReducedMotion();
  const used = categories.reduce((s, c) => s + c.used, 0);
  const shown = useRolling(used, reduced);
  const lvl = level(used / credits);
  const [hover, setHover] = useState<number | null>(null);

  const W = 400, H = 64, max = Math.max(...daily) * 1.15;
  const pts = daily.map((d, i) => [(i / (daily.length - 1)) * W, H - (d / max) * H] as const);
  const line = pts.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`).join(" ");

  const label = lvl === "over" ? "Add credits now" : lvl === "near" ? "Running low · add credits" : "Upgrade plan";
  return (
    <section className={cx("yr-usage-meter", reduced && "yr-usage-meter--reduced")} aria-label="Plan usage">
      <div className="yr-usage-meter__top">
        <div>
          <div className="yr-usage-meter__eyebrow">{plan} · AI credits</div>
          <div className="yr-usage-meter__big">{num(shown)} <small>of {num(credits)}</small></div>
        </div>
        <button type="button" className="yr-usage-meter__btn" data-level={lvl} onClick={onUpgrade}><span key={lvl}>{label}</span></button>
      </div>

      <div>
        <div className="yr-usage-meter__stack" role="meter" aria-label="Credits used" aria-valuemin={0} aria-valuemax={credits} aria-valuenow={used}
          aria-valuetext={`${num(used)} of ${num(credits)} credits used`}>
          {categories.map((c, i) => (
            <div key={c.label} className="yr-usage-meter__seg" style={{ flexBasis: `${(c.used / credits) * 100}%`, background: c.color, ["--i" as string]: i }} />
          ))}
        </div>
        <ul className="yr-usage-meter__legend">
          {categories.map((c) => (
            <li key={c.label}><span className="yr-usage-meter__sw" style={{ background: c.color }} />{c.label}<b>{num(c.used)}</b></li>
          ))}
        </ul>
      </div>

      <div className="yr-usage-meter__spark">
        <div className="yr-usage-meter__spark-head"><span>Daily credits, last {daily.length} days</span><span>avg {num(daily.reduce((a, b) => a + b, 0) / daily.length)}</span></div>
        <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Daily credits, today ${num(daily[daily.length - 1])}`}
          onPointerMove={(e) => { const r = e.currentTarget.getBoundingClientRect(); setHover(Math.round(((e.clientX - r.left) / r.width) * (daily.length - 1))); }}
          onPointerLeave={() => setHover(null)}>
          <path className="yr-usage-meter__area" d={`${line} L${W} ${H} L0 ${H} Z`} />
          <path className="yr-usage-meter__line" d={line} pathLength={1} />
          {hover !== null && <line x1={pts[hover][0]} x2={pts[hover][0]} y1={0} y2={H} stroke="var(--line-strong)" strokeDasharray="3 3" vectorEffect="non-scaling-stroke" />}
          <circle cx={pts[hover ?? pts.length - 1][0]} cy={pts[hover ?? pts.length - 1][1]} r="4" fill="var(--surface)" stroke="var(--accent)" strokeWidth="2" vectorEffect="non-scaling-stroke"
            style={{ transition: "cx 120ms ease, cy 120ms ease" }} />
        </svg>
        {hover !== null && (
          <div className="yr-usage-meter__tip" style={{ left: `${(hover / (daily.length - 1)) * 100}%` }}>
            {hover === daily.length - 1 ? "Today" : `${daily.length - 1 - hover} days ago`} · {num(daily[hover])}
          </div>
        )}
      </div>

      <div className="yr-usage-meter__limits">
        {limits.map((l) => {
          const r = Math.min(1, l.used / l.max);
          return (
            <div key={l.label} className="yr-usage-meter__limit">
              <div><span>{l.label}</span><b>{num(l.used)} / {num(l.max)}{l.unit ? ` ${l.unit}` : ""}</b></div>
              <div className="yr-usage-meter__bar" data-level={level(r)} role="meter" aria-label={l.label} aria-valuemin={0} aria-valuemax={l.max} aria-valuenow={l.used}>
                <div style={{ transform: `scaleX(${r})` }} />
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}

const BASE = [{ label: "Chat", used: 3120, color: "#7c5cff" }, { label: "Agents", used: 2260, color: "#2f9e8f" }, { label: "Images", used: 1240, color: "#e0679a" }, { label: "Search", used: 780, color: "#d98a2b" }];
const DAILY = [180, 210, 160, 240, 290, 220, 140, 260, 310, 280, 330, 250, 190, 300, 360, 340, 290, 380, 410, 300, 260, 390, 430, 410, 370];

export function Demo() {
  const reduced = useReducedMotion();
  const [{ cats, daily }, setData] = useState({ cats: BASE, daily: DAILY });
  const [added, setAdded] = useState(0);

  // live: each tick is a new day of usage; wrap back once the meter is nearly full
  useEffect(() => {
    if (reduced) return;
    const t = setInterval(() => {
      const bump = 180 + Math.round(Math.random() * 220);
      setData(({ cats: cs, daily: d }) => cs.reduce((s, c) => s + c.used, 0) > 9800 + added ? { cats: BASE, daily: DAILY } : {
        cats: cs.map((c, i) => ({ ...c, used: c.used + Math.round(bump * [0.4, 0.3, 0.2, 0.1][i]) })),
        daily: [...d.slice(1), bump],
      });
    }, 2200);
    return () => clearInterval(t);
  }, [reduced, added]);

  return (
    <div style={{ width: 440, padding: 8 }}>
      <UsageMeter plan="Team plan" credits={10000 + added} categories={cats} daily={daily} onUpgrade={() => setAdded((a) => a + 5000)}
        limits={[{ label: "Seats", used: 8, max: 10 }, { label: "Storage", used: 46, max: 50, unit: "GB" }, { label: "Automations this month", used: 312, max: 1000 }]} />
    </div>
  );
}
