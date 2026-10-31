// Autonomy dial: how much an agent may do on its own – a three-stop dial, its real actions gliding between "Runs on its own" and "Asks you first",
// a lock on the actions that always ask whatever the level, and a live feed of what it did.
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useCss, useReducedMotion, cx } from "../_shared";

const CSS = `
.yr-autonomy-dial { width: 100%; max-width: 640px; font-family: var(--font); color: var(--ink); background: var(--surface);
  border: 1px solid var(--line); border-radius: 18px; overflow: hidden; box-shadow: 0 24px 48px -32px rgba(0,0,0,.45); }
.yr-autonomy-dial__top { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 20px; padding: 16px 18px 12px; border-bottom: 1px solid var(--line); }
.yr-autonomy-dial__svg { width: 200px; height: 118px; flex: none; touch-action: none; cursor: grab; }
.yr-autonomy-dial__svg:active { cursor: grabbing; }
.yr-autonomy-dial__track { fill: none; stroke: var(--track); stroke-width: 14; stroke-linecap: round; }
.yr-autonomy-dial__fill { fill: none; stroke: var(--accent); stroke-width: 14; stroke-linecap: round; transition: stroke-dashoffset 620ms cubic-bezier(.34,1.56,.64,1); }
.yr-autonomy-dial__pip { fill: var(--surface); stroke: var(--line-strong); stroke-width: 2; transition: fill 300ms, stroke 300ms; }
.yr-autonomy-dial__pip[data-on] { fill: var(--accent); stroke: var(--accent); }
.yr-autonomy-dial__needle { transition: transform 620ms cubic-bezier(.34,1.56,.64,1); transform-origin: 100px 100px; }
.yr-autonomy-dial__knob { fill: var(--surface); stroke: var(--accent); stroke-width: 3; }
.yr-autonomy-dial__hub { fill: var(--ink); }
.yr-autonomy-dial__slider { outline: none; }
.yr-autonomy-dial__slider:focus-visible .yr-autonomy-dial__knob { stroke-width: 5; filter: drop-shadow(0 0 4px var(--accent)); }
.yr-autonomy-dial__info { flex: 1; min-width: 200px; }
.yr-autonomy-dial__stops { display: flex; gap: 4px; margin-bottom: 8px; }
.yr-autonomy-dial__stop { font: inherit; font-size: 12px; padding: 4px 10px; border-radius: 99px; border: 1px solid var(--line); background: transparent;
  color: var(--ink-dim); cursor: pointer; transition: background 200ms, color 200ms, border-color 200ms; }
.yr-autonomy-dial__stop:hover { color: var(--ink); }
.yr-autonomy-dial__stop[aria-pressed="true"] { background: var(--accent); border-color: var(--accent); color: var(--on-accent, #fff); }
.yr-autonomy-dial__stop:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.yr-autonomy-dial__name { font-size: 18px; font-weight: 650; letter-spacing: -.01em; }
.yr-autonomy-dial__desc { font-size: 13px; color: var(--ink-dim); margin-top: 3px; line-height: 1.45; }
.yr-autonomy-dial__cols { display: grid; grid-template-columns: 1fr 1fr; }
@media (max-width: 480px) { .yr-autonomy-dial__cols { grid-template-columns: 1fr; } }
.yr-autonomy-dial__col { padding: 12px 14px 14px; display: flex; flex-direction: column; gap: 6px; min-height: 150px; }
.yr-autonomy-dial__col + .yr-autonomy-dial__col { border-left: 1px solid var(--line); background: color-mix(in srgb, var(--warn) 4%, transparent); }
.yr-autonomy-dial__h { font-size: 11px; text-transform: uppercase; letter-spacing: .06em; color: var(--ink-faint); display: flex; justify-content: space-between; margin-bottom: 2px; }
.yr-autonomy-dial__act { position: relative; display: flex; align-items: center; gap: 8px; font-size: 12.5px; padding: 7px 10px; border-radius: 9px;
  border: 1px solid var(--line); background: var(--surface); }
.yr-autonomy-dial__act::before { content: ""; width: 7px; height: 7px; border-radius: 50%; flex: none; background: var(--ok); }
.yr-autonomy-dial__col + .yr-autonomy-dial__col .yr-autonomy-dial__act::before { background: var(--warn); }
.yr-autonomy-dial__act[data-lock] { border-style: dashed; background: color-mix(in srgb, var(--warn) 6%, var(--surface)); }
.yr-autonomy-dial__act[data-lock]::before { display: none; }
.yr-autonomy-dial__lock { flex: none; color: var(--warn); }
.yr-autonomy-dial__act[data-ping][data-lock] .yr-autonomy-dial__lock { animation: yr-autonomy-dial-shake 520ms cubic-bezier(.34,1.56,.64,1); }
@keyframes yr-autonomy-dial-shake { 25% { transform: rotate(-14deg); } 60% { transform: rotate(10deg); } }
.yr-autonomy-dial__act small { margin-left: auto; font-size: 10.5px; color: var(--ink-faint); white-space: nowrap; }
.yr-autonomy-dial__act[data-ping] { animation: yr-autonomy-dial-ping 900ms cubic-bezier(.22,1,.36,1); }
@keyframes yr-autonomy-dial-ping { 0% { box-shadow: 0 0 0 0 color-mix(in srgb, var(--accent) 50%, transparent); border-color: var(--accent); }
  100% { box-shadow: 0 0 0 8px transparent; } }
.yr-autonomy-dial__feed { border-top: 1px solid var(--line); padding: 10px 16px 12px; display: grid; gap: 4px; min-height: 66px; }
.yr-autonomy-dial__ev { font-size: 12px; color: var(--ink-dim); display: flex; gap: 8px; animation: yr-autonomy-dial-in 420ms cubic-bezier(.22,1,.36,1); }
.yr-autonomy-dial__ev b { font-weight: 600; color: var(--ink); }
.yr-autonomy-dial__ev span:first-child { width: 58px; flex: none; font-weight: 600; }
.yr-autonomy-dial__ev[data-k="ran"] span:first-child { color: var(--ok); }
.yr-autonomy-dial__ev[data-k="asked"] span:first-child { color: var(--warn); }
@keyframes yr-autonomy-dial-in { from { opacity: 0; transform: translateY(-6px); } }
.yr-autonomy-dial.is-reduced *, .yr-autonomy-dial.is-reduced *::before { transition: none !important; animation: none !important; }
`;

export type DialAction = { id: string; label: string; /** 0 safe … 3 always asks */ risk: 0 | 1 | 2 | 3; /** What it did, past tense; not needed for risk 3 */ example?: string };
export type AutonomyDialProps = { agent: string; actions: DialAction[]; level: 0 | 1 | 2; onLevelChange: (level: 0 | 1 | 2) => void };

const STOPS = [
  { name: "Careful", desc: "Only reads and tidies. Anything that changes data or reaches people asks you first." },
  { name: "Balanced", desc: "Handles routine changes on its own. Messages to customers and money still ask you." },
  { name: "Hands-off", desc: "Runs nearly everything on its own. Payments over the limit and deletions always ask." },
] as const;
const RISK = ["read", "routine", "outward", "always asks"];
const ARC = Math.PI * 80; // half circle, radius 80

export function AutonomyDial({ agent, actions, level, onLevelChange }: AutonomyDialProps) {
  useCss("autonomy-dial", CSS);
  const reduced = useReducedMotion();
  const els = useRef(new Map<string, HTMLElement>());
  const root = useRef<HTMLDivElement>(null);
  const before = useRef(new Map<string, { x: number; y: number }>());
  const [ping, setPing] = useState<string | null>(null);
  const [feed, setFeed] = useState<{ id: number; kind: "ran" | "asked"; text: string }[]>([]);

  const set = (l: number) => {
    const next = Math.max(0, Math.min(2, l)) as 0 | 1 | 2;
    if (next !== level) onLevelChange(next);
  };

  // FLIP: each action glides from its old column slot to the new one, whoever changed the level.
  // Slots are kept relative to the card, so page scroll between changes does not matter.
  useLayoutEffect(() => {
    const o = root.current!.getBoundingClientRect();
    els.current.forEach((el, k) => {
      el.getAnimations().forEach((x) => x.cancel());
      const r = el.getBoundingClientRect(), b = { x: r.left - o.left, y: r.top - o.top };
      const a = before.current.get(k);
      before.current.set(k, b);
      if (!a || reduced) return;
      const dx = a.x - b.x, dy = a.y - b.y;
      if (dx || dy) el.animate([{ transform: `translate(${dx}px, ${dy}px)`, zIndex: 2 }, { transform: "none", zIndex: 2 }], { duration: 620, easing: "cubic-bezier(.22,1,.36,1)" });
    });
  }, [level]);

  // Live feed: the agent keeps working and either just does the action or asks.
  useEffect(() => {
    if (reduced) return;
    let n = 0;
    const t = setInterval(() => {
      const a = actions[Math.floor(Math.random() * actions.length)];
      const kind = a.risk <= level ? "ran" : "asked";
      setPing(a.id);
      const text = kind === "ran" ? a.example! : `${a.risk === 3 ? "always asks" : "is waiting for you"}: ${a.label}`;
      setFeed((f) => [{ id: ++n, kind, text }, ...f].slice(0, 3));
    }, 2300);
    return () => clearInterval(t);
  }, [level, reduced]);

  const drag = (e: React.PointerEvent<SVGSVGElement>) => {
    if (e.type === "pointerdown") e.currentTarget.setPointerCapture(e.pointerId);
    else if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
    const r = e.currentTarget.getBoundingClientRect();
    const ang = Math.atan2((r.top + (100 / 118) * r.height) - e.clientY, e.clientX - (r.left + r.width / 2)); // 0 right, PI left
    set(Math.round(2 - (Math.min(Math.max(ang, 0), Math.PI) / Math.PI) * 2));
  };
  const key = (e: React.KeyboardEvent) => {
    const d = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key];
    if (d) { e.preventDefault(); set(level + d); }
    if (e.key === "Home") set(0);
    if (e.key === "End") set(2);
  };

  const auto = actions.filter((a) => a.risk <= level);
  const asks = actions.filter((a) => a.risk > level);
  const chip = (a: DialAction) => (
    <div key={a.id} ref={(el) => { if (el) els.current.set(a.id, el); else els.current.delete(a.id); }} className="yr-autonomy-dial__act"
      data-ping={ping === a.id || undefined} data-lock={a.risk === 3 || undefined} onAnimationEnd={(e) => e.target === e.currentTarget && setPing(null)}>
      {a.risk === 3 && (
        <svg className="yr-autonomy-dial__lock" width="12" height="12" viewBox="0 0 12 12" role="img" aria-label="Locked, always asks">
          <rect x="2" y="5.5" width="8" height="5.5" rx="1.4" fill="currentColor" /><path d="M4 5.5V4a2 2 0 0 1 4 0v1.5" fill="none" stroke="currentColor" strokeWidth="1.4" />
        </svg>
      )}
      {a.label}<small>{RISK[a.risk]}</small>
    </div>
  );

  return (
    <div ref={root} className={cx("yr-autonomy-dial", reduced && "is-reduced")}>
      <div className="yr-autonomy-dial__top">
        <svg className="yr-autonomy-dial__svg" viewBox="0 0 200 118" onPointerDown={drag} onPointerMove={drag}>
          <path className="yr-autonomy-dial__track" d="M20 100 A80 80 0 0 1 180 100" />
          <path className="yr-autonomy-dial__fill" d="M20 100 A80 80 0 0 1 180 100" strokeDasharray={ARC} strokeDashoffset={ARC * (1 - level / 2)} />
          {[0, 1, 2].map((i) => {
            const a = Math.PI - (i * Math.PI) / 2;
            return <circle key={i} className="yr-autonomy-dial__pip" data-on={i <= level || undefined} cx={100 + 80 * Math.cos(a)} cy={100 - 80 * Math.sin(a)} r="5" />;
          })}
          <g className="yr-autonomy-dial__slider" tabIndex={0} role="slider" aria-label={`${agent}'s autonomy`} aria-valuemin={0} aria-valuemax={2}
            aria-valuenow={level} aria-valuetext={STOPS[level].name} onKeyDown={key}>
            <g className="yr-autonomy-dial__needle" style={{ transform: `rotate(${level * 90 - 90}deg)` }}>
              <line x1="100" y1="100" x2="100" y2="40" stroke="var(--ink)" strokeWidth="3" strokeLinecap="round" />
              <circle className="yr-autonomy-dial__knob" cx="100" cy="34" r="9" />
            </g>
            <circle className="yr-autonomy-dial__hub" cx="100" cy="100" r="6" />
          </g>
        </svg>
        <div className="yr-autonomy-dial__info">
          <div className="yr-autonomy-dial__stops">
            {STOPS.map((s, i) => (
              <button key={s.name} type="button" className="yr-autonomy-dial__stop" aria-pressed={level === i} onClick={() => set(i)}>{s.name}</button>
            ))}
          </div>
          <div className="yr-autonomy-dial__name" aria-live="polite">{STOPS[level].name}</div>
          <div className="yr-autonomy-dial__desc">{STOPS[level].desc}</div>
        </div>
      </div>
      <div className="yr-autonomy-dial__cols">
        <div className="yr-autonomy-dial__col" aria-label="Runs on its own">
          <div className="yr-autonomy-dial__h"><span>Runs on its own</span><span>{auto.length}</span></div>
          {auto.map(chip)}
        </div>
        <div className="yr-autonomy-dial__col" aria-label="Asks you first">
          <div className="yr-autonomy-dial__h"><span>Asks you first</span><span>{asks.length}</span></div>
          {asks.map(chip)}
        </div>
      </div>
      <div className="yr-autonomy-dial__feed" aria-label={`What ${agent} just did`}>
        {feed.map((f) => (
          <div key={f.id} className="yr-autonomy-dial__ev" data-k={f.kind}>
            <span>{f.kind === "ran" ? "Ran" : "Asked you"}</span><span><b>{agent}</b> {f.text}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function Demo() {
  const reduced = useReducedMotion();
  const [level, setLevel] = useState<0 | 1 | 2>(1);
  const [touched, setTouched] = useState(false);
  // Sweep the dial on its own (1, 2, 1, 0 …) until someone takes it over.
  useEffect(() => {
    if (reduced || touched) return;
    let i = 0;
    const t = setInterval(() => setLevel([2, 1, 0, 1][i++ % 4] as 0 | 1 | 2), 4200);
    return () => clearInterval(t);
  }, [reduced, touched]);
  return (
    <AutonomyDial
      agent="Atlas"
      level={level}
      onLevelChange={(l) => { setTouched(true); setLevel(l); }}
      actions={[
        { id: "read", label: "Read the shared inbox", risk: 0, example: "read 12 new emails in the shared inbox" },
        { id: "label", label: "Label and archive mail", risk: 0, example: "archived 4 newsletters" },
        { id: "cal", label: "Move internal meetings", risk: 1, example: "moved the design sync to 15:00" },
        { id: "crm", label: "Update CRM records", risk: 1, example: "updated the Contoso contact owner" },
        { id: "reply", label: "Reply to customers", risk: 2, example: "replied to Fabrikam about delivery dates" },
        { id: "pay", label: "Pay invoices under 500 EUR", risk: 2, example: "paid Tailspin invoice 8812, 240 EUR" },
        { id: "big", label: "Pay invoices over 500 EUR", risk: 3 },
        { id: "del", label: "Delete records", risk: 3 },
      ]}
    />
  );
}
