// Delegate board: drag work onto agents and each one previews its new "busy until" time, or switch to Auto so new tasks go to whoever frees up first
// (Auto shows the same preview on the chosen agent for a moment before the task lands).
import { useEffect, useRef, useState } from "react";
import { useCss, useReducedMotion } from "../_shared";

const CSS = `
.yr-delegate-board { position: relative; width: 100%; max-width: 700px; box-sizing: border-box; padding: 16px; border-radius: 18px; border: 1px solid var(--line);
  background: var(--surface); color: var(--ink); font-family: var(--font); font-size: 13px; display: flex; flex-wrap: wrap; gap: 14px; }
.yr-delegate-board__col { display: grid; align-content: start; gap: 8px; }
.yr-delegate-board__backlog { flex: 1 1 200px; }
.yr-delegate-board__agents { flex: 2 1 320px; }
.yr-delegate-board__h { display: flex; align-items: center; justify-content: space-between; gap: 8px; min-height: 26px; font-size: 12px; color: var(--ink-dim); font-weight: 500; }
.yr-delegate-board__count { font: 11px var(--mono); color: var(--ink-faint); }
.yr-delegate-board__switch { display: inline-flex; align-items: center; gap: 7px; border: 0; background: none; color: var(--ink); font: 500 12px var(--font); cursor: pointer; padding: 3px; border-radius: 8px; }
.yr-delegate-board__switch:focus-visible, .yr-delegate-board__task:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.yr-delegate-board__track { width: 30px; height: 18px; border-radius: 9px; background: var(--track); position: relative; transition: background 250ms; }
.yr-delegate-board__track::after { content: ""; position: absolute; top: 2px; left: 2px; width: 14px; height: 14px; border-radius: 50%; background: var(--surface);
  box-shadow: 0 1px 3px rgba(0,0,0,.3); transition: transform 300ms cubic-bezier(.34,1.56,.64,1); }
.yr-delegate-board__switch[aria-checked="true"] .yr-delegate-board__track { background: var(--accent); }
.yr-delegate-board__switch[aria-checked="true"] .yr-delegate-board__track::after { transform: translateX(12px); }
.yr-delegate-board__task { display: grid; grid-template-columns: 12px 1fr auto; align-items: center; gap: 8px; padding: 9px 10px; border-radius: 10px;
  border: 1px solid var(--line); background: var(--surface); cursor: grab; user-select: none; touch-action: none;
  animation: yr-delegate-board-in 450ms cubic-bezier(.34,1.56,.64,1) both; transition: opacity 200ms, transform 200ms cubic-bezier(.34,1.56,.64,1), box-shadow 200ms; }
.yr-delegate-board__task:hover { box-shadow: 0 6px 16px -10px rgba(0,0,0,.5); transform: translateY(-1px); }
.yr-delegate-board__task[data-held] { opacity: .35; transform: scale(.97); }
.yr-delegate-board__task[data-kb] { opacity: 1; border-color: var(--accent); box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 20%, transparent); }
.yr-delegate-board__grip { color: var(--ink-faint); }
.yr-delegate-board__mins { font: 11px var(--mono); color: var(--ink-dim); }
.yr-delegate-board__empty { padding: 18px 10px; border-radius: 10px; border: 1px dashed var(--line); color: var(--ink-faint); font-size: 12px; text-align: center; }
.yr-delegate-board__ghost { position: absolute; z-index: 5; pointer-events: none; width: 190px; transform: rotate(-2.5deg) scale(1.03); cursor: grabbing;
  box-shadow: 0 18px 30px -12px rgba(0,0,0,.45); animation: none; border-color: var(--accent); }
.yr-delegate-board__agent { position: relative; padding: 10px 12px; border-radius: 12px; border: 1px solid var(--line); display: grid; gap: 8px;
  transition: border-color 200ms, background 200ms, transform 300ms cubic-bezier(.34,1.56,.64,1); }
.yr-delegate-board__agent[data-over] { border-color: var(--accent); background: color-mix(in srgb, var(--accent) 7%, var(--surface)); transform: scale(1.015); }
.yr-delegate-board__row { display: grid; grid-template-columns: 28px 1fr auto; align-items: center; gap: 10px; }
.yr-delegate-board__mark { width: 28px; height: 28px; border-radius: 8px; display: grid; place-items: center; color: var(--surface); font-weight: 600; }
.yr-delegate-board__name { font-weight: 600; }
.yr-delegate-board__doing { font-size: 11.5px; color: var(--ink-dim); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.yr-delegate-board__until { text-align: right; font: 12px var(--mono); font-variant-numeric: tabular-nums; color: var(--ink-dim); white-space: nowrap; }
.yr-delegate-board__until b { color: var(--ink); font-weight: 600; }
.yr-delegate-board__new { color: var(--accent); font-weight: 600; animation: yr-delegate-board-fade 250ms ease; }
.yr-delegate-board__bar { position: relative; display: flex; gap: 2px; height: 8px; border-radius: 4px; background: var(--track); overflow: hidden; }
.yr-delegate-board__seg { flex: none; height: 100%; border-radius: 3px; transition: width 900ms linear; animation: yr-delegate-board-grow 500ms cubic-bezier(.22,1,.36,1) both; transform-origin: left; }
.yr-delegate-board__seg[data-preview] { background: repeating-linear-gradient(135deg, var(--accent) 0 4px, color-mix(in srgb, var(--accent) 35%, transparent) 4px 8px); transition: none; }
.yr-delegate-board__bump { position: absolute; inset: -1px; border-radius: 12px; pointer-events: none; animation: yr-delegate-board-bump 700ms cubic-bezier(.22,1,.36,1) both; }
.yr-delegate-board__hint { width: 100%; font-size: 11px; color: var(--ink-faint); }
.yr-delegate-board__sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
@keyframes yr-delegate-board-in { from { opacity: 0; transform: translateY(-8px) scale(.96); } }
@keyframes yr-delegate-board-grow { from { transform: scaleX(0); } }
@keyframes yr-delegate-board-fade { from { opacity: 0; } }
@keyframes yr-delegate-board-bump { from { box-shadow: 0 0 0 0 color-mix(in srgb, var(--accent) 55%, transparent); } to { box-shadow: 0 0 0 10px transparent; } }
.yr-delegate-board[data-reduced] * { animation: none !important; transition: none !important; }
`;

export type DelegateTask = { id: string; title: string; mins: number };
export type DelegateAgent = {
  id: string; name: string; role: string; color: string; queue: (DelegateTask & { left: number })[];
  /** Text colour on the agent's mark, e.g. var(--on-accent, #fff) when color is var(--accent) */
  on?: string;
};
export type DelegateBoardProps = {
  agents: DelegateAgent[];
  backlog: DelegateTask[];
  /** Current time in minutes after midnight */
  now: number;
  auto: boolean;
  onAutoChange: (auto: boolean) => void;
  onAssign: (taskId: string, agentId: string) => void;
  /** Show the busy-until preview for a task about to land on an agent, e.g. while Auto hands it over */
  pending?: { taskId: string; agentId: string } | null;
};

const SPAN = 240; // minutes shown on each agent's bar
const clock = (m: number) => `${String(Math.floor(m / 60) % 24).padStart(2, "0")}:${String(Math.round(m % 60)).padStart(2, "0")}`;
const load = (a: DelegateAgent) => a.queue.reduce((s, t) => s + t.left, 0);
type Drag = { id: string; over: string | null; kb: boolean; x?: number; y?: number; dx?: number; dy?: number; live?: boolean };

export function DelegateBoard({ agents, backlog, now, auto, onAutoChange, onAssign, pending }: DelegateBoardProps) {
  useCss("delegate-board", CSS);
  const reduced = useReducedMotion();
  const root = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const [say, setSay] = useState("");
  const [bump, setBump] = useState<Record<string, number>>({});
  const task = backlog.find((t) => t.id === drag?.id);
  // Whatever is about to land where: a held card, or the task Auto is handing over.
  const pv = drag && (drag.live || drag.kb) ? (task && drag.over ? { task, agent: drag.over } : null)
    : pending ? { task: backlog.find((t) => t.id === pending.taskId), agent: pending.agentId } : null;

  useEffect(() => { if (drag && !task) setDrag(null); }, [drag, task]);

  const drop = (d: Drag) => {
    setDrag(null);
    if (!d.over) return setSay("Cancelled");
    const t = backlog.find((x) => x.id === d.id), a = agents.find((x) => x.id === d.over);
    if (!t || !a) return;
    onAssign(t.id, a.id);
    setBump((b) => ({ ...b, [a.id]: (b[a.id] ?? 0) + 1 }));
    // The dropped card is gone, so keyboard users land on the next task (or the Auto switch).
    if (d.kb) requestAnimationFrame(() => (root.current?.querySelector<HTMLElement>("[aria-roledescription]") ?? root.current?.querySelector<HTMLElement>("[role=switch]"))?.focus());
    setSay(`Handed ${t.title} to ${a.name}, busy until ${clock(now + load(a) + t.mins)}`);
  };

  // Pointer coordinates in the board's own space, so a scaled preview still lines up.
  const local = (e: React.PointerEvent) => {
    const r = root.current!.getBoundingClientRect();
    const s = r.width / root.current!.offsetWidth || 1;
    return { x: (e.clientX - r.left) / s, y: (e.clientY - r.top) / s };
  };
  const down = (e: React.PointerEvent, id: string) => {
    if (e.button !== 0) return;
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const s = r.width / (e.currentTarget as HTMLElement).offsetWidth || 1;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    const p = local(e);
    setDrag({ id, over: null, kb: false, ...p, dx: (e.clientX - r.left) / s, dy: (e.clientY - r.top) / s, live: false });
  };
  const move = (e: React.PointerEvent) => {
    if (!drag || drag.kb) return;
    const p = local(e);
    const live = drag.live || Math.hypot(p.x - drag.x!, p.y - drag.y!) > 4;
    const hit = live ? (document.elementFromPoint(e.clientX, e.clientY)?.closest("[data-agent]") as HTMLElement | null) : null;
    setDrag({ ...drag, ...p, live, over: hit?.dataset.agent ?? null });
  };
  const up = () => { if (drag && !drag.kb) drag.live ? drop(drag) : setDrag(null); };

  const keys = (e: React.KeyboardEvent, id: string) => {
    const t = backlog.find((x) => x.id === id)!;
    if (!drag?.kb) {
      if (e.key !== " " && e.key !== "Enter") return;
      e.preventDefault();
      setDrag({ id, over: agents[0].id, kb: true });
      return setSay(`Picked up ${t.title}. Arrow keys choose an agent, Enter hands it over, Escape cancels. Over ${agents[0].name}.`);
    }
    const i = agents.findIndex((a) => a.id === drag.over);
    const d = e.key === "ArrowDown" || e.key === "ArrowRight" ? 1 : e.key === "ArrowUp" || e.key === "ArrowLeft" ? -1 : 0;
    if (d) {
      e.preventDefault();
      const a = agents[(i + d + agents.length) % agents.length];
      setDrag({ ...drag, over: a.id });
      setSay(`Over ${a.name}, busy until ${clock(now + load(a) + t.mins)}`);
    } else if (e.key === " " || e.key === "Enter") { e.preventDefault(); drop(drag); }
    else if (e.key === "Escape" || e.key === "Tab") { setDrag(null); setSay("Cancelled"); }
  };

  return (
    <div ref={root} className="yr-delegate-board" data-reduced={reduced ? "" : undefined} onPointerMove={move} onPointerUp={up} onPointerCancel={() => setDrag(null)}>
      <div className="yr-delegate-board__col yr-delegate-board__backlog">
        <div className="yr-delegate-board__h">
          <span>Unassigned <span className="yr-delegate-board__count">{backlog.length}</span></span>
          <button className="yr-delegate-board__switch" role="switch" aria-checked={auto} onClick={() => onAutoChange(!auto)}>
            <span className="yr-delegate-board__track" aria-hidden="true" />Auto
          </button>
        </div>
        {backlog.length === 0 && <div className="yr-delegate-board__empty">{auto ? "New tasks go straight to the agent that frees up first" : "Nothing waiting"}</div>}
        <div style={{ display: "grid", gap: 8 }} role="list" aria-label="Unassigned tasks">
          {backlog.map((t) => (
            <div key={t.id} role="listitem">
              <div className="yr-delegate-board__task" tabIndex={0} role="button" aria-roledescription="draggable task" aria-describedby="yr-delegate-board-help"
                aria-pressed={drag?.kb && drag.id === t.id ? true : undefined}
                data-held={drag?.id === t.id && (drag.live || drag.kb) ? "" : undefined} data-kb={(drag?.kb && drag.id === t.id) || (!drag && pending?.taskId === t.id) ? "" : undefined}
                onPointerDown={(e) => down(e, t.id)} onKeyDown={(e) => keys(e, t.id)} onBlur={() => drag?.kb && setDrag(null)}>
                <svg className="yr-delegate-board__grip" width="12" height="14" viewBox="0 0 12 14" aria-hidden="true">
                  {[3, 7, 11].map((y) => [4, 8].map((x) => <circle key={`${x}${y}`} cx={x} cy={y} r="1.2" fill="currentColor" />))}
                </svg>
                <span>{t.title}</span>
                <span className="yr-delegate-board__mins">{t.mins} min</span>
              </div>
            </div>
          ))}
        </div>
      </div>
      <div className="yr-delegate-board__col yr-delegate-board__agents">
        <div className="yr-delegate-board__h"><span>Agents</span><span className="yr-delegate-board__count">now {clock(now)}</span></div>
        {agents.map((a) => {
          const l = load(a);
          const over = pv?.task && pv.agent === a.id ? pv.task : null;
          return (
            <div key={a.id} role="group" className="yr-delegate-board__agent" data-agent={a.id} data-over={over ? "" : undefined}
              aria-label={`${a.name}, ${a.queue.length} tasks, busy until ${clock(now + l)}`}>
              {bump[a.id] && <span key={bump[a.id]} className="yr-delegate-board__bump" aria-hidden="true" />}
              <div className="yr-delegate-board__row">
                <span className="yr-delegate-board__mark" style={{ background: a.color, color: a.on }} aria-hidden="true">{a.name[0]}</span>
                <div style={{ minWidth: 0 }}>
                  <div className="yr-delegate-board__name">{a.name} <span style={{ fontWeight: 400, color: "var(--ink-faint)", fontSize: 12 }}>{a.role}</span></div>
                  <div className="yr-delegate-board__doing">{a.queue[0] ? `${a.queue[0].title} · ${Math.ceil(a.queue[0].left)} min left` : "Idle"}</div>
                </div>
                <div className="yr-delegate-board__until">
                  {l ? "busy until " : "free "}
                  {over ? <span className="yr-delegate-board__new">{clock(now + l + over.mins)}</span> : <b>{l ? clock(now + l) : "now"}</b>}
                </div>
              </div>
              <div className="yr-delegate-board__bar" aria-hidden="true">
                {a.queue.map((t, i) => (
                  <span key={t.id} className="yr-delegate-board__seg"
                    style={{ width: `${(Math.min(t.left, SPAN) / SPAN) * 100}%`, background: `color-mix(in srgb, ${a.color} ${i ? 55 : 100}%, transparent)` }} />
                ))}
                {over && <span className="yr-delegate-board__seg" data-preview="" style={{ width: `${(over.mins / SPAN) * 100}%` }} />}
              </div>
            </div>
          );
        })}
      </div>
      {drag?.live && task && (
        <div className="yr-delegate-board__task yr-delegate-board__ghost" aria-hidden="true" style={{ left: drag.x! - drag.dx!, top: drag.y! - drag.dy! }}>
          <span /><span>{task.title}</span><span className="yr-delegate-board__mins">{task.mins} min</span>
        </div>
      )}
      <div className="yr-delegate-board__hint" id="yr-delegate-board-help">Drag a task onto an agent, or focus it and press Space, then arrow keys and Enter.</div>
      <div className="yr-delegate-board__sr" aria-live="assertive">{say}</div>
    </div>
  );
}

const POOL: [string, number][] = [
  ["Summarise churn interviews", 35], ["Fix flaky login test", 20], ["Draft release notes", 25], ["Profile slow search query", 45],
  ["Translate onboarding emails", 30], ["Review dependency bump", 15], ["Write billing API docs", 40], ["Triage new bug reports", 20],
];
const AGENTS: DelegateAgent[] = [
  { id: "atlas", name: "Atlas", role: "research", color: "var(--accent)", on: "var(--on-accent, #fff)", queue: [{ id: "q1", title: "Compare three CRMs", mins: 50, left: 32 }] },
  { id: "birch", name: "Birch", role: "code", color: "var(--ok)", queue: [{ id: "q2", title: "Refactor cart store", mins: 60, left: 44 }, { id: "q3", title: "Add retry to webhooks", mins: 25, left: 25 }] },
  { id: "cove", name: "Cove", role: "writing", color: "var(--ink-dim)", queue: [] },
];

export function Demo() {
  const reduced = useReducedMotion();
  const [agents, setAgents] = useState(AGENTS);
  const [backlog, setBacklog] = useState<DelegateTask[]>(POOL.slice(0, 3).map(([title, mins], i) => ({ id: `t${i}`, title, mins })));
  const [auto, setAuto] = useState(false);
  const [now, setNow] = useState(9 * 60 + 40);
  const [held, setHeld] = useState(false);
  const [pending, setPending] = useState<{ taskId: string; agentId: string } | null>(null);
  const n = useRef(3);
  const latest = useRef(agents);
  latest.current = agents;

  const assign = (taskId: string, agentId: string) => {
    const t = backlog.find((x) => x.id === taskId);
    if (!t) return;
    setBacklog((b) => b.filter((x) => x.id !== taskId));
    setAgents((as) => as.map((a) => (a.id === agentId ? { ...a, queue: [...a.queue, { ...t, left: t.mins }] } : a)));
  };

  // Left alone, the preview flips Auto on so the work keeps flowing.
  useEffect(() => {
    if (held || auto || reduced) return;
    const t = setTimeout(() => setAuto(true), 9000);
    return () => clearTimeout(t);
  }, [held, auto, reduced]);

  // The clock runs fast: a minute of work every second.
  useEffect(() => {
    if (reduced) return;
    const id = setInterval(() => {
      setNow((m) => m + 1);
      setAgents((as) => as.map((a) => {
        if (!a.queue.length) return a;
        const [head, ...rest] = a.queue;
        return { ...a, queue: head.left > 1 ? [{ ...head, left: head.left - 1 }, ...rest] : rest };
      }));
    }, 1000);
    return () => clearInterval(id);
  }, [reduced]);

  // New work keeps arriving.
  useEffect(() => {
    if (reduced) return;
    const id = setInterval(() => {
      setBacklog((b) => {
        if (b.length >= 5) return b;
        const [title, mins] = POOL[n.current % POOL.length];
        return [...b, { id: `t${n.current++}`, title, mins }];
      });
    }, 3600);
    return () => clearInterval(id);
  }, [reduced]);

  // Auto: the oldest waiting task goes to whoever frees up first, after a moment of showing its new busy-until time.
  useEffect(() => {
    if (!auto || !backlog.length) return;
    const first = [...latest.current].sort((a, b) => load(a) - load(b))[0];
    const next = { taskId: backlog[0].id, agentId: first.id };
    if (reduced) return assign(next.taskId, next.agentId);
    setPending(next);
    const t = setTimeout(() => { setPending(null); assign(next.taskId, next.agentId); }, 1200);
    return () => { clearTimeout(t); setPending(null); };
  }, [auto, backlog, reduced]);

  return (
    <div style={{ width: 680, maxWidth: "100%", padding: 8 }} onPointerDown={() => setHeld(true)} onKeyDown={() => setHeld(true)}>
      <DelegateBoard agents={agents} backlog={backlog} now={now} auto={auto} onAutoChange={setAuto} onAssign={assign} pending={pending} />
    </div>
  );
}
