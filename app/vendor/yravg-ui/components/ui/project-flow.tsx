// Project flow: a client task branches into subtasks and a note, roles get assigned, the work ticks off, then the scene replays.
import { useEffect, useState } from "react";
import { useCss, useReducedMotion, cx } from "../_shared";

const CSS = `
.yr-project-flow { position: relative; width: 100%; max-width: 480px; aspect-ratio: 4 / 3; overflow: hidden; border-radius: 22px;
  border: 1px solid var(--line); font-family: var(--font); color: var(--ink);
  background: radial-gradient(circle at 1px 1px, color-mix(in srgb, var(--ink) 12%, transparent) 1px, transparent 0) 0 0 / 18px 18px, var(--canvas); }
.yr-project-flow__lines { position: absolute; inset: 0; width: 100%; height: 100%; overflow: visible; }
.yr-project-flow__line { fill: none; stroke: color-mix(in srgb, var(--accent) 55%, var(--line-strong)); stroke-width: 1.6; stroke-linecap: round;
  stroke-dasharray: 1; stroke-dashoffset: 1; transition: stroke-dashoffset 700ms cubic-bezier(.22,1,.36,1); }
.yr-project-flow__line[data-on] { stroke-dashoffset: 0; }
.yr-project-flow__node { fill: var(--surface); stroke: var(--accent); stroke-width: 2; }

.yr-project-flow__card { position: absolute; box-sizing: border-box; border-radius: 14px; border: 1px solid var(--line); background: var(--surface);
  box-shadow: 0 1px 0 color-mix(in srgb, var(--ink) 5%, transparent), 0 14px 30px -20px rgba(0,0,0,.45);
  opacity: 0; transform: translateX(-10px) scale(.96);
  transition: opacity 420ms ease, transform 620ms cubic-bezier(.34,1.56,.64,1), border-color 300ms; }
.yr-project-flow__card[data-on] { opacity: 1; transform: none; }
.yr-project-flow__task { left: 3.5%; top: 37%; width: 34%; padding: 12px; display: grid; gap: 8px; }
.yr-project-flow__client { display: flex; align-items: center; gap: 8px; font-size: 11px; color: var(--ink-dim); }
.yr-project-flow__mark { width: 22px; height: 22px; border-radius: 7px; display: grid; place-items: center; font: 700 11px var(--font); color: white;
  background: linear-gradient(135deg, var(--accent), color-mix(in srgb, var(--accent) 40%, #7c5cff)); }
.yr-project-flow__title { font-weight: 600; font-size: 14px; letter-spacing: -.01em; }
.yr-project-flow__meter { display: flex; align-items: center; gap: 8px; font: 11px var(--mono); color: var(--ink-dim); }
.yr-project-flow__track { flex: 1; height: 5px; border-radius: 9px; background: var(--track); overflow: hidden; }
.yr-project-flow__fill { display: block; height: 100%; border-radius: inherit; background: var(--ok); transition: width 600ms cubic-bezier(.22,1,.36,1); }

.yr-project-flow__sub { left: 54.5%; width: 41.5%; height: 13%; padding: 0 10px; display: flex; align-items: center; gap: 9px; }
.yr-project-flow__sub[data-done] { border-color: color-mix(in srgb, var(--ok) 45%, var(--line)); }
.yr-project-flow__check { flex: none; width: 16px; height: 16px; border-radius: 50%; border: 1.5px solid var(--line-strong); display: grid; place-items: center;
  transition: background 300ms, border-color 300ms; color: white; }
.yr-project-flow__check svg { transform: scale(0); transition: transform 380ms cubic-bezier(.34,1.56,.64,1); }
[data-done] > .yr-project-flow__check { background: var(--ok); border-color: var(--ok); }
[data-done] > .yr-project-flow__check svg { transform: scale(1); }
.yr-project-flow__text { flex: 1; min-width: 0; display: grid; }
.yr-project-flow__text b { font-weight: 550; font-size: 12.5px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.yr-project-flow__text span { font-size: 10.5px; color: var(--ink-faint); transition: color 300ms; }
[data-role] .yr-project-flow__text span { color: var(--ink-dim); }
.yr-project-flow__avatar { flex: none; width: 24px; height: 24px; border-radius: 50%; display: grid; place-items: center; font: 600 9.5px var(--font); color: white;
  box-shadow: 0 0 0 2px var(--surface); transform: scale(0); transition: transform 500ms cubic-bezier(.34,1.56,.64,1); }
[data-role] > .yr-project-flow__avatar { transform: scale(1); }

.yr-project-flow__note { left: 54.5%; top: 73%; width: 41.5%; padding: 9px 11px; font-size: 11.5px; line-height: 1.35; color: var(--ink);
  background: color-mix(in srgb, var(--warn) 16%, var(--surface)); border-color: color-mix(in srgb, var(--warn) 40%, var(--line)); rotate: -1.5deg; }
.yr-project-flow__note small { display: block; font: 600 10px var(--mono); letter-spacing: .04em; text-transform: uppercase; color: color-mix(in srgb, var(--warn) 70%, var(--ink)); margin-bottom: 3px; }
.yr-project-flow[data-still] * { transition: none !important; }
`;

export type FlowSubtask = { title: string; role: string; who: string; color: string };

export type ProjectFlowProps = {
  client?: string;
  task?: string;
  subtasks?: FlowSubtask[];
  note?: string;
  className?: string;
};

const SUBTASKS: FlowSubtask[] = [
  { title: "Wireframes", role: "Design", who: "MK", color: "#8b6cff" },
  { title: "Homepage copy", role: "Content", who: "JR", color: "#f08a5d" },
  { title: "Launch QA", role: "QA lead", who: "AL", color: "#2fb5a3" },
];

// Scene geometry in a 480 x 360 box; cards use the same numbers as percentages.
const ORIGIN = { x: 178, y: 182 };
const TOPS = [44, 112, 180];
const ENDS = [...TOPS.map((t) => t + 23), 288];
const path = (y: number) => `M${ORIGIN.x} ${ORIGIN.y} C${ORIGIN.x + 50} ${ORIGIN.y} ${262 - 50} ${y} 262 ${y}`;

const LAST = 15; // steps per loop, the final few hold the finished state

export function ProjectFlow({ client = "Contoso", task = "Website relaunch", subtasks = SUBTASKS, note = "Client wants the pricing page live first", className }: ProjectFlowProps) {
  useCss("project-flow", CSS);
  const reduced = useReducedMotion();
  const [step, setStep] = useState(0);

  useEffect(() => {
    if (reduced) { setStep(LAST); return; }
    setStep(0);
    const id = setInterval(() => setStep((s) => (s >= LAST ? 0 : s + 1)), 650);
    return () => clearInterval(id);
  }, [reduced]);

  // Step plan: 1 task, 2-4 subtasks, 5 note, 6-8 roles, 9-11 done ticks, 12+ hold.
  const on = (at: number) => step >= at ? "" : undefined;
  const done = Math.max(0, Math.min(3, step - 8));
  const items = subtasks.slice(0, 3);

  return (
    <div className={cx("yr-project-flow", className)} data-still={reduced ? "" : undefined} role="img"
      aria-label={`${client} task ${task} split into ${items.map((s) => `${s.title} for ${s.role}`).join(", ")}, with a note: ${note}`}>
      <svg className="yr-project-flow__lines" viewBox="0 0 480 360" preserveAspectRatio="none" aria-hidden="true">
        {ENDS.map((y, i) => <path key={i} className="yr-project-flow__line" d={path(y)} pathLength={1} data-on={on(i + 2)} />)}
        {step >= 2 && <circle className="yr-project-flow__node" cx={ORIGIN.x} cy={ORIGIN.y} r="4.5" />}
      </svg>

      <div className="yr-project-flow__card yr-project-flow__task" data-on={on(1)}>
        <div className="yr-project-flow__client"><span className="yr-project-flow__mark">{client[0]}</span>{client}</div>
        <div className="yr-project-flow__title">{task}</div>
        <div className="yr-project-flow__meter">
          <span className="yr-project-flow__track"><span className="yr-project-flow__fill" style={{ width: `${(done / 3) * 100}%` }} /></span>
          {done}/3
        </div>
      </div>

      {items.map((s, i) => (
        <div key={s.title} className="yr-project-flow__card yr-project-flow__sub" style={{ top: `${(TOPS[i] / 360) * 100}%`, transitionDelay: "120ms" }}
          data-on={on(i + 2)} data-role={on(i + 6)} data-done={on(i + 9)}>
          <span className="yr-project-flow__check">
            <svg width="9" height="9" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M2.5 6.2l2.3 2.3 4.7-5" /></svg>
          </span>
          <span className="yr-project-flow__text"><b>{s.title}</b><span>{step >= i + 6 ? s.role : "Unassigned"}</span></span>
          <span className="yr-project-flow__avatar" style={{ background: s.color }}>{s.who}</span>
        </div>
      ))}

      <div className="yr-project-flow__card yr-project-flow__note" style={{ transitionDelay: "120ms" }} data-on={on(5)}>
        <small>Note</small>{note}
      </div>
    </div>
  );
}

export function Demo() {
  return <ProjectFlow />;
}
