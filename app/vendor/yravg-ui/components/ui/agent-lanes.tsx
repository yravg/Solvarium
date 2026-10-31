// Agent lanes: where every agent is right now – a live timeline with a lane per agent, tasks growing into "now", hand-offs drawn between lanes, each agent's current state beside its name and approvals right on the waiting block.
import { useEffect, useState } from "react";
import { useCss, useReducedMotion, cx } from "../_shared";

const CSS = `
.yr-agent-lanes { width: 100%; max-width: 720px; font-family: var(--font); color: var(--ink); background: var(--surface);
  border: 1px solid var(--line); border-radius: 18px; overflow: hidden; box-shadow: 0 24px 48px -32px rgba(0,0,0,.45); }
.yr-agent-lanes__head { display: flex; align-items: center; gap: 10px; padding: 12px 16px; border-bottom: 1px solid var(--line); }
.yr-agent-lanes__title { font-size: 14px; font-weight: 600; flex: 1; }
.yr-agent-lanes__live { display: inline-flex; align-items: center; gap: 6px; font-size: 12px; color: var(--ink-dim); }
.yr-agent-lanes__live::before { content: ""; width: 7px; height: 7px; border-radius: 50%; background: var(--ok); animation: yr-agent-lanes-beat 1.4s ease-in-out infinite; }
.yr-agent-lanes__live[data-paused]::before { background: var(--ink-faint); animation: none; }
@keyframes yr-agent-lanes-beat { 50% { opacity: .35; } }
.yr-agent-lanes__btn { font: inherit; font-size: 12px; padding: 5px 10px; border-radius: 8px; border: 1px solid var(--line); background: transparent;
  color: var(--ink); cursor: pointer; transition: background 160ms, transform 160ms cubic-bezier(.34,1.56,.64,1); white-space: nowrap; }
.yr-agent-lanes__btn:hover { background: color-mix(in srgb, var(--ink) 6%, transparent); }
.yr-agent-lanes__btn:active { transform: scale(.95); }
.yr-agent-lanes__btn:focus-visible, .yr-agent-lanes__pick:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.yr-agent-lanes__btn--warn { border-color: var(--warn); background: var(--surface); font-size: 11px; font-weight: 600; padding: 3px 8px;
  animation: yr-agent-lanes-pop 420ms cubic-bezier(.34,1.56,.64,1); }
@keyframes yr-agent-lanes-pop { from { opacity: 0; transform: scale(.7); } }
.yr-agent-lanes__body { display: grid; grid-template-columns: minmax(84px, 24%) 1fr; padding: 8px 0 0; }
.yr-agent-lanes__name { height: 52px; display: flex; align-items: center; gap: 8px; padding: 0 8px 0 14px; font-size: 13px; font-weight: 600; min-width: 0; }
.yr-agent-lanes__name > span:last-child { min-width: 0; display: grid; }
.yr-agent-lanes__now-is { font-size: 11px; font-weight: 400; color: var(--ink-faint); white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
  animation: yr-agent-lanes-swap 360ms cubic-bezier(.22,1,.36,1); }
.yr-agent-lanes__now-is[data-kind="wait"] { color: var(--warn); font-weight: 600; }
@keyframes yr-agent-lanes-swap { from { opacity: 0; transform: translateY(4px); } }
.yr-agent-lanes__av { position: relative; flex: none; width: 24px; height: 24px; border-radius: 7px; display: grid; place-items: center; font-size: 11px; font-weight: 700;
  background: color-mix(in srgb, var(--accent) 16%, var(--surface)); }
.yr-agent-lanes__av::after { content: ""; position: absolute; right: -3px; bottom: -3px; width: 8px; height: 8px; border-radius: 50%; border: 2px solid var(--surface); background: var(--ink-faint); }
.yr-agent-lanes__av[data-kind="work"]::after { background: var(--ok); }
.yr-agent-lanes__av[data-kind="wait"]::after { background: var(--warn); }
.yr-agent-lanes__track { position: relative; overflow: hidden; border-left: 1px solid var(--line); }
.yr-agent-lanes__lane { position: relative; height: 52px; border-bottom: 1px dashed color-mix(in srgb, var(--line) 80%, transparent); }
.yr-agent-lanes__block { position: absolute; top: 10px; height: 32px; border-radius: 8px; overflow: hidden;
  background: color-mix(in srgb, var(--accent) 20%, var(--surface)); box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--accent) 45%, transparent);
  transition: left 200ms linear, width 200ms linear, background 200ms; animation: yr-agent-lanes-grow 400ms cubic-bezier(.22,1,.36,1); transform-origin: left; }
@keyframes yr-agent-lanes-grow { from { transform: scaleX(.2); opacity: 0; } }
.yr-agent-lanes__block[data-open] { background: color-mix(in srgb, var(--accent) 34%, var(--surface)); }
.yr-agent-lanes__block[data-open]::after { content: ""; position: absolute; right: 0; top: 0; bottom: 0; width: 3px; background: var(--accent); }
.yr-agent-lanes__block[data-kind="wait"] { box-shadow: inset 0 0 0 1px var(--warn);
  background: repeating-linear-gradient(-45deg, color-mix(in srgb, var(--warn) 22%, var(--surface)) 0 6px, color-mix(in srgb, var(--warn) 8%, var(--surface)) 6px 12px); }
.yr-agent-lanes__block[data-kind="wait"][data-open]::after { background: var(--warn); }
.yr-agent-lanes__block[data-kind="wait"][data-open] { z-index: 2; min-width: 112px; }
.yr-agent-lanes__block:has([aria-pressed="true"]) { box-shadow: inset 0 0 0 2px var(--ink); }
.yr-agent-lanes__pick { position: absolute; inset: 0; width: 100%; border: 0; border-radius: inherit; padding: 0 8px; background: transparent; font: inherit; font-size: 11.5px;
  text-align: left; color: var(--ink); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; cursor: pointer; outline-offset: -2px; }
.yr-agent-lanes__block[data-kind="wait"][data-open] .yr-agent-lanes__pick { padding-right: 72px; }
.yr-agent-lanes__ask { position: absolute; right: 5px; top: 4px; z-index: 1; }
.yr-agent-lanes__wires { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; overflow: visible; }
.yr-agent-lanes__wire { fill: none; stroke: var(--ink-dim); stroke-width: 1.5; stroke-dasharray: 3 3; vector-effect: non-scaling-stroke; transition: d 200ms linear; }
.yr-agent-lanes__dot { position: absolute; width: 8px; height: 8px; margin: -4px 0 0 -4px; border-radius: 50%; background: var(--ink-dim);
  border: 2px solid var(--surface); transition: left 200ms linear; z-index: 1; }
.yr-agent-lanes__now { position: absolute; top: 0; bottom: 0; width: 0; border-left: 1.5px solid var(--accent); z-index: 1; }
.yr-agent-lanes__now span { position: absolute; top: -2px; left: 4px; font: 10px var(--mono); color: var(--accent); }
.yr-agent-lanes__axis { position: relative; height: 22px; border-top: 1px solid var(--line); }
.yr-agent-lanes__tick { position: absolute; top: 4px; transform: translateX(-50%); font: 10px var(--mono); color: var(--ink-faint); transition: left 200ms linear; }
.yr-agent-lanes__info { border-top: 1px solid var(--line); padding: 10px 16px; font-size: 12.5px; color: var(--ink-dim); min-height: 20px; }
.yr-agent-lanes__info b { color: var(--ink); }
.yr-agent-lanes.is-reduced *, .yr-agent-lanes.is-reduced *::before { transition: none !important; animation: none !important; }
`;

export type LaneAgent = { name: string; tasks: string[] };
export type AgentLanesProps = { title: string; agents: LaneAgent[] };

type Block = { id: number; lane: number; title: string; kind: "work" | "wait"; start: number; end: number | null; plan: number; from?: number };
type Sim = { blocks: Block[]; idle: number[]; seq: number };

const NOW_AT = 82; // percent of the track where "now" sits; the rest is room for actions
const TICK = 200;
const WIN = 45; // seconds of history on screen
const rnd = (a: number, b: number) => a + Math.random() * (b - a);

function step(s: Sim, now: number, agents: LaneAgent[]): Sim {
  const blocks = s.blocks.filter((b) => b.end === null || b.end > now - WIN * 1000).map((b) => ({ ...b }));
  const idle = [...s.idle];
  let seq = s.seq;
  const open = (i: number) => blocks.find((b) => b.lane === i && b.end === null);
  const add = (lane: number, kind: Block["kind"], plan: number, from?: number) => {
    const pool = agents[lane].tasks;
    const b: Block = { id: ++seq, lane, kind, start: now, end: null, plan, from, title: kind === "wait" ? "Needs your approval" : pool[seq % pool.length] };
    blocks.push(b);
    return b;
  };
  agents.forEach((_, i) => {
    const b = open(i);
    if (!b) { if (now >= idle[i]) add(i, "work", now + rnd(4000, 11000)); return; }
    if (now < b.plan) return;
    b.end = now;
    if (b.kind === "wait") { add(i, "work", now + rnd(3000, 8000)); return; }
    const r = Math.random();
    const free = agents.map((_, j) => j).filter((j) => j !== i && !open(j));
    if (r < 0.4 && free.length) add(free[Math.floor(Math.random() * free.length)], "work", now + rnd(4000, 10000), b.id);
    else if (r < 0.55) { add(i, "wait", now + 9000); return; }
    idle[i] = now + rnd(800, 3500);
  });
  return { blocks, idle, seq };
}

export function AgentLanes({ title, agents }: AgentLanesProps) {
  useCss("agent-lanes", CSS);
  const reduced = useReducedMotion();
  const [paused, setPaused] = useState(false);
  const [now, setNow] = useState(WIN * 700);
  const [sim, setSim] = useState<Sim>(() => {
    // Warm up so the first frame already shows history.
    let s: Sim = { blocks: [], idle: agents.map((_, i) => i * 1500), seq: 0 };
    for (let t = 0; t <= WIN * 700; t += TICK) s = step(s, t, agents);
    return s;
  });
  const [sel, setSel] = useState<number | null>(null);

  useEffect(() => {
    if (paused || reduced) return;
    const t = setInterval(() => setNow((n) => n + TICK), TICK);
    return () => clearInterval(t);
  }, [paused, reduced]);
  useEffect(() => setSim((s) => step(s, now, agents)), [now]);

  const x = (t: number) => NOW_AT - ((now - t) / (WIN * 1000)) * NOW_AT;
  const y = (lane: number) => ((lane + 0.5) / agents.length) * 100;
  const byId = (id?: number) => sim.blocks.find((b) => b.id === id);
  const picked = byId(sel ?? undefined);
  // step right away so the approval lands even while the clock is paused
  const approve = (b: Block) => setSim((s) => step({ ...s, blocks: s.blocks.map((x) => (x.id === b.id ? { ...x, plan: now } : x)) }, now, agents));
  const current = (i: number) => sim.blocks.find((b) => b.lane === i && b.end === null);
  const ticks = Array.from({ length: Math.ceil(WIN / 10) + 1 }, (_, i) => Math.floor(now / 10000) * 10000 - i * 10000).filter((t) => x(t) > 2);
  const secs = (b: Block) => Math.round(((b.end ?? now) - b.start) / 1000);

  return (
    <div className={cx("yr-agent-lanes", reduced && "is-reduced")}>
      <div className="yr-agent-lanes__head">
        <span className="yr-agent-lanes__title">{title}</span>
        <span className="yr-agent-lanes__live" data-paused={paused || undefined}>{paused ? "Paused" : "Live"}</span>
        <button type="button" className="yr-agent-lanes__btn" aria-pressed={paused} onClick={() => setPaused((p) => !p)}>{paused ? "Resume" : "Pause"}</button>
      </div>
      <div className="yr-agent-lanes__body">
        <div>
          {agents.map((a, i) => {
            const c = current(i);
            const doing = c ? (c.kind === "wait" ? "Waiting for you" : c.title) : "Idle";
            return (
              <div key={a.name} className="yr-agent-lanes__name">
                <span className="yr-agent-lanes__av" data-kind={c?.kind} aria-hidden="true">{a.name[0]}</span>
                <span>{a.name}<span key={doing} className="yr-agent-lanes__now-is" data-kind={c?.kind} title={doing}>{doing}</span></span>
              </div>
            );
          })}
        </div>
        <div className="yr-agent-lanes__track">
          {agents.map((a, i) => {
            return (
              <div key={a.name} className="yr-agent-lanes__lane" role="group" aria-label={`${a.name} timeline`}>
                {sim.blocks.filter((b) => b.lane === i).map((b) => {
                  const l = x(b.start);
                  const asking = b.kind === "wait" && b.end === null;
                  // a waiting block hangs back from "now" so its Approve button always fits on it
                  const place = asking ? { right: `${100 - NOW_AT}%`, width: `${NOW_AT - l}%` } : { left: `${l}%`, width: `max(4px, ${x(b.end ?? now) - l}%)` };
                  return (
                    <div key={b.id} className="yr-agent-lanes__block" data-kind={b.kind} data-open={b.end === null || undefined} style={place}>
                      <button type="button" className="yr-agent-lanes__pick" aria-pressed={sel === b.id}
                        onClick={() => setSel(sel === b.id ? null : b.id)} onKeyDown={(e) => e.key === "Escape" && setSel(null)}>{b.title}</button>
                      {asking && (
                        <button type="button" className="yr-agent-lanes__btn yr-agent-lanes__btn--warn yr-agent-lanes__ask"
                          onClick={() => approve(b)} aria-label={`Approve ${a.name}'s next step`}>Approve</button>
                      )}
                    </div>
                  );
                })}
              </div>
            );
          })}
          <svg className="yr-agent-lanes__wires" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
            {sim.blocks.filter((b) => b.from !== undefined).map((b) => {
              const f = byId(b.from);
              if (!f) return null;
              const x1 = x(f.end ?? now), y1 = y(f.lane), x2 = x(b.start), y2 = y(b.lane);
              return <path key={b.id} className="yr-agent-lanes__wire" d={`M${x1} ${y1} C${x1 + 3} ${y1} ${x2 - 3} ${y2} ${x2} ${y2}`} />;
            })}
          </svg>
          {sim.blocks.filter((b) => b.from !== undefined).map((b) => (
            <span key={b.id} className="yr-agent-lanes__dot" style={{ left: `${x(b.start)}%`, top: `${y(b.lane)}%` }} aria-hidden="true" />
          ))}
          <div className="yr-agent-lanes__now" style={{ left: `${NOW_AT}%` }} aria-hidden="true"><span>now</span></div>
        </div>
        <div />
        <div className="yr-agent-lanes__axis" aria-hidden="true">
          {ticks.map((t) => <span key={t} className="yr-agent-lanes__tick" style={{ left: `${x(t)}%` }}>-{Math.round((now - t) / 1000)}s</span>)}
        </div>
      </div>
      <div className="yr-agent-lanes__info" aria-live="polite">
        {picked ? (
          <><b>{agents[picked.lane].name}</b> · {picked.title} · {secs(picked)}s{picked.end === null ? " so far" : ""}
            {byId(picked.from) && <> · handed over by <b>{agents[byId(picked.from)!.lane].name}</b></>}</>
        ) : "Select a task to see who did it, for how long and who handed it over."}
      </div>
    </div>
  );
}

export function Demo() {
  return (
    <AgentLanes
      title="Tailspin release, agent activity"
      agents={[
        { name: "Atlas", tasks: ["Plan the release", "Review pull request 482", "Write the changelog", "Split the epic"] },
        { name: "Scout", tasks: ["Search past incidents", "Read the API docs", "Collect user feedback"] },
        { name: "Forge", tasks: ["Build the installer", "Run the test suite", "Fix flaky test", "Bump versions"] },
        { name: "Relay", tasks: ["Draft release email", "Update the status page", "Notify Litware"] },
      ]}
    />
  );
}
