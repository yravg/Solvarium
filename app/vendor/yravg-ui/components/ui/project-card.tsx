// Project card: a two-line summary that unfolds on hover into a segmented progress ring, a people filter and a status picker,
// all linked by hover: point at a person to light their segments, at a segment to light its owner, at a status to preview it.
import { useEffect, useId, useRef, useState } from "react";
import { useCss, useReducedMotion, cx } from "../_shared";

const CSS = `
.yr-project-card { width: 100%; max-width: 440px; box-sizing: border-box; border-radius: 16px; border: 1px solid var(--line); background: var(--surface);
  color: var(--ink); font-family: var(--font); transition: box-shadow 400ms cubic-bezier(.22,1,.36,1), border-color 300ms, transform 400ms cubic-bezier(.22,1,.36,1); }
.yr-project-card[data-open] { border-color: var(--line-strong); box-shadow: 0 18px 40px -22px rgba(0,0,0,.45); transform: translateY(-1px); }
.yr-project-card__head { display: grid; grid-template-columns: auto 1fr auto; gap: 4px 12px; align-items: center; padding: 14px 16px; }
.yr-project-card__mark { grid-row: span 2; width: 36px; height: 36px; border-radius: 10px; display: grid; place-items: center; color: white; font-weight: 700; font-size: 15px; }
.yr-project-card__name { font-size: 14px; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.yr-project-card__meta { font-size: 12px; color: var(--ink-dim); display: flex; align-items: center; gap: 6px; }
.yr-project-card__mini { width: 64px; height: 4px; border-radius: 4px; background: var(--track); overflow: hidden; }
.yr-project-card__mini span { display: block; height: 100%; background: var(--accent); border-radius: inherit; transition: width 600ms cubic-bezier(.22,1,.36,1); }
.yr-project-card__toggle { grid-row: span 2; width: 28px; height: 28px; border-radius: 8px; border: 0; background: transparent; color: var(--ink-faint); cursor: pointer; display: grid; place-items: center;
  transition: background 160ms, color 160ms; }
.yr-project-card__toggle:hover { background: var(--track); color: var(--ink); }
.yr-project-card__toggle svg { width: 14px; height: 14px; fill: none; stroke: currentColor; stroke-width: 1.8; transition: transform 400ms cubic-bezier(.34,1.56,.64,1); }
.yr-project-card[data-open] .yr-project-card__toggle svg { transform: rotate(180deg); }
.yr-project-card__pill { display: inline-flex; align-items: center; gap: 5px; font-size: 11px; font-weight: 600; padding: 2px 8px; border-radius: 99px;
  color: var(--c); background: color-mix(in srgb, var(--c) 14%, transparent); transition: color 300ms, background 300ms; white-space: nowrap; }
.yr-project-card__pill::before { content: ""; width: 6px; height: 6px; border-radius: 50%; background: currentColor; }
.yr-project-card__fold { display: grid; grid-template-rows: 0fr; transition: grid-template-rows 520ms cubic-bezier(.22,1,.36,1); }
.yr-project-card[data-open] .yr-project-card__fold { grid-template-rows: 1fr; }
.yr-project-card__fold > div { min-height: 0; overflow: hidden; }
.yr-project-card__body { display: grid; grid-template-columns: auto 1fr; gap: 16px; padding: 4px 16px 16px; opacity: 0; transform: translateY(-6px);
  transition: opacity 300ms, transform 500ms cubic-bezier(.22,1,.36,1); }
.yr-project-card[data-open] .yr-project-card__body { opacity: 1; transform: none; transition-delay: 80ms; }
.yr-project-card__ring { position: relative; width: 112px; height: 112px; }
.yr-project-card__ring svg { width: 100%; height: 100%; transform: rotate(-90deg); }
.yr-project-card__arc { fill: none; stroke-width: 9; stroke-linecap: butt; cursor: pointer; transition: opacity 250ms, stroke-dashoffset 700ms cubic-bezier(.22,1,.36,1), stroke-width 250ms cubic-bezier(.34,1.56,.64,1);
  transition-delay: 0s, calc(var(--i) * 35ms), 0s; }
.yr-project-card:not([data-open]) .yr-project-card__arc { stroke-dashoffset: var(--len); }
.yr-project-card__arc[data-dim] { opacity: .18; }
.yr-project-card__arc:hover, .yr-project-card__arc[data-hot] { stroke-width: 12; }
.yr-project-card__arc[data-state="done"] { stroke: var(--ok); }
.yr-project-card__arc[data-state="doing"] { stroke: var(--accent); }
.yr-project-card__arc[data-state="todo"] { stroke: var(--track); }
.yr-project-card__center { position: absolute; inset: 18px; display: grid; place-content: center; text-align: center; pointer-events: none; }
.yr-project-card__center b { font-size: 20px; font-weight: 650; font-variant-numeric: tabular-nums; }
.yr-project-card__center span { font-size: 10px; color: var(--ink-dim); line-height: 1.25; max-width: 72px; }
.yr-project-card__side { display: grid; gap: 12px; align-content: start; min-width: 0; }
.yr-project-card__label { font-size: 11px; color: var(--ink-faint); margin-bottom: 6px; }
.yr-project-card__people { display: flex; gap: 6px; flex-wrap: wrap; }
.yr-project-card__person { width: 30px; height: 30px; border-radius: 50%; border: 2px solid transparent; padding: 0; color: white; font: inherit; font-size: 12px; font-weight: 600;
  cursor: pointer; transition: transform 300ms cubic-bezier(.34,1.56,.64,1), border-color 200ms, opacity 200ms; }
.yr-project-card__person:hover { transform: translateY(-2px); }
.yr-project-card__person[aria-pressed="true"], .yr-project-card__person[data-hot] { border-color: var(--ink); }
.yr-project-card__person[data-hot] { transform: translateY(-3px) scale(1.08); }
.yr-project-card__people[data-filtered] .yr-project-card__person:not([aria-pressed="true"]):not([data-hot]) { opacity: .45; }
.yr-project-card__pill[data-peek] { outline: 1.5px dashed var(--c); outline-offset: 1px; }
.yr-project-card__all { font: inherit; font-size: 11px; padding: 0 10px; height: 30px; border-radius: 99px; border: 1px solid var(--line); background: transparent; color: var(--ink-dim); cursor: pointer; }
.yr-project-card__all[aria-pressed="true"] { color: var(--ink); border-color: var(--line-strong); }
.yr-project-card__picker { position: relative; }
.yr-project-card__select { display: inline-flex; align-items: center; gap: 8px; font: inherit; padding: 5px 8px 5px 5px; border-radius: 10px; border: 1px solid var(--line); background: transparent; cursor: pointer; }
.yr-project-card__select svg { width: 10px; height: 10px; fill: none; stroke: var(--ink-faint); stroke-width: 1.8; }
.yr-project-card__menu { position: absolute; z-index: 5; top: calc(100% + 6px); left: 0; min-width: 160px; margin: 0; padding: 4px; list-style: none; border-radius: 12px;
  border: 1px solid var(--line-strong); background: var(--surface); box-shadow: 0 16px 36px -14px rgba(0,0,0,.45); transform-origin: top left;
  animation: yr-project-card-pop 220ms cubic-bezier(.34,1.56,.64,1); outline: none; }
.yr-project-card__menu li { display: flex; align-items: center; padding: 7px 8px; border-radius: 8px; font-size: 12px; cursor: pointer; }
.yr-project-card__menu li[data-active] { background: var(--track); }
.yr-project-card__menu li[aria-selected="true"]::after { content: ""; margin-left: auto; width: 8px; height: 4px; border: solid var(--ink); border-width: 0 0 1.6px 1.6px; transform: rotate(-45deg) translateY(-2px); }
.yr-project-card button:focus-visible, .yr-project-card__menu:focus-visible li[data-active] { outline: 2px solid var(--accent); outline-offset: 2px; }
.yr-project-card[data-reduced], .yr-project-card[data-reduced] * { transition: none; animation: none; }
@keyframes yr-project-card-pop { from { opacity: 0; transform: scale(.92) translateY(-4px); } }
`;

export type Subtask = { id: string; title: string; owner: string; state: "done" | "doing" | "todo" };
export type Person = { id: string; name: string; color: string };
export const STATUSES = [
  { id: "on", label: "On track", color: "var(--ok)" },
  { id: "risk", label: "At risk", color: "var(--warn)" },
  { id: "off", label: "Off track", color: "var(--danger)" },
  { id: "done", label: "Shipped", color: "var(--accent)" },
] as const;
export type StatusId = (typeof STATUSES)[number]["id"];

export type ProjectCardProps = {
  name: string;
  due: string;
  mark: { letter: string; color: string };
  subtasks: Subtask[];
  people: Person[];
  status: StatusId;
  onStatusChange: (s: StatusId) => void;
  defaultOpen?: boolean;
  /** Walk through the hover links on its own until someone points at or focuses the card */
  autoplay?: boolean;
  className?: string;
};

const R = 46, C = 2 * Math.PI * R;
const Chevron = () => <svg viewBox="0 0 10 10" aria-hidden="true"><path d="M2 4l3 3 3-3" /></svg>;

function StatusPicker({ value, onChange, onOpenChange, onPeek }: { value: StatusId; onChange: (s: StatusId) => void; onOpenChange: (o: boolean) => void; onPeek: (s: StatusId | null) => void }) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  // While the menu is open, the option under the pointer or keyboard previews on the card's header pill.
  useEffect(() => onPeek(open ? STATUSES[active].id : null), [open, active]);
  const btn = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const cur = STATUSES.find((s) => s.id === value)!;
  const show = (o: boolean) => { setOpen(o); onOpenChange(o); if (o) setActive(STATUSES.indexOf(cur)); else btn.current?.focus(); };
  useEffect(() => { if (open) list.current?.focus(); }, [open]);
  const pick = (i: number) => { onChange(STATUSES[i].id); show(false); };
  return (
    <div className="yr-project-card__picker">
      <button ref={btn} type="button" className="yr-project-card__select" aria-haspopup="listbox" aria-expanded={open} onClick={() => show(!open)}
        onKeyDown={(e) => { if (e.key === "ArrowDown") { e.preventDefault(); show(true); } }}>
        <span className="yr-project-card__pill" style={{ "--c": cur.color } as React.CSSProperties}>{cur.label}</span><Chevron />
      </button>
      {open && (
        <ul ref={list} className="yr-project-card__menu" role="listbox" tabIndex={-1} aria-label="Project status" aria-activedescendant={`yr-project-card-${STATUSES[active].id}`}
          onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node) && e.relatedTarget !== btn.current) { setOpen(false); onOpenChange(false); } }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); setActive((a) => (a + (e.key === "ArrowDown" ? 1 : -1) + STATUSES.length) % STATUSES.length); }
            else if (e.key === "Enter" || e.key === " ") { e.preventDefault(); pick(active); }
            else if (e.key === "Escape" || e.key === "Tab") { e.preventDefault(); show(false); }
          }}>
          {STATUSES.map((s, i) => (
            <li key={s.id} id={`yr-project-card-${s.id}`} role="option" aria-selected={s.id === value} data-active={i === active ? "" : undefined}
              onPointerEnter={() => setActive(i)} onPointerDown={(e) => e.preventDefault()} onClick={() => pick(i)}>
              <span className="yr-project-card__pill" style={{ "--c": s.color } as React.CSSProperties}>{s.label}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function ProjectCard({ name, due, mark, subtasks, people, status, onStatusChange, defaultOpen = false, autoplay, className }: ProjectCardProps) {
  useCss("project-card", CSS);
  const reduced = useReducedMotion();
  const [hover, setHover] = useState(false);
  const [within, setWithin] = useState(false);
  const [pinned, setPinned] = useState(defaultOpen);
  const [menu, setMenu] = useState(false);
  const [who, setWho] = useState<string | null>(null);
  const [hot, setHot] = useState<number | null>(null);
  const [peek, setPeek] = useState<string | null>(null);
  const [peekStatus, setPeekStatus] = useState<StatusId | null>(null);
  const [step, setStep] = useState(0);
  const [touched, setTouched] = useState(false);
  const open = hover || within || pinned || menu;
  const uid = useId();
  const view = peek ?? who;

  // The walk-through: each person in turn, then one segment, then rest.
  useEffect(() => {
    if (!autoplay || touched || reduced || !open) return;
    const seq: [string | null, number | null][] = [...people.map((p) => [p.id, null] as [string, null]), [null, null], [null, 3 % subtasks.length], [null, null]];
    const [p, h] = seq[step % seq.length];
    setPeek(p); setHot(h);
    const t = setTimeout(() => setStep(step + 1), 1500);
    return () => clearTimeout(t);
  }, [autoplay, touched, reduced, open, step]);
  const takeOver = () => { if (autoplay && !touched) { setTouched(true); setPeek(null); setHot(null); } };

  const done = subtasks.filter((s) => s.state === "done").length;
  const mine = view ? subtasks.filter((s) => s.owner === view) : subtasks;
  const mineDone = mine.filter((s) => s.state === "done").length;
  const pct = mine.length ? Math.round((mineDone / mine.length) * 100) : 0;
  const seg = C / subtasks.length, gap = subtasks.length > 1 ? 3 : 0;
  const cur = STATUSES.find((s) => s.id === (peekStatus ?? status))!;
  const hotTask = hot !== null ? subtasks[hot] : null;

  return (
    <div className={cx("yr-project-card", className)} data-open={open ? "" : undefined} data-reduced={reduced ? "" : undefined}
      onPointerEnter={(e) => { if (e.pointerType === "mouse") { setHover(true); takeOver(); } }} onPointerLeave={() => { setHover(false); setHot(null); setPeek(null); }}
      onPointerDown={takeOver} onFocus={(e) => { takeOver(); setWithin(e.target.matches(":focus-visible")); }} onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setWithin(false); }}>
      <div className="yr-project-card__head">
        <span className="yr-project-card__mark" style={{ background: mark.color }} aria-hidden="true">{mark.letter}</span>
        <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
          <span className="yr-project-card__name">{name}</span>
          <span className="yr-project-card__pill" data-peek={peekStatus && peekStatus !== status ? "" : undefined} style={{ "--c": cur.color } as React.CSSProperties}>{cur.label}</span>
        </div>
        <button type="button" className="yr-project-card__toggle" aria-expanded={open} aria-label={pinned ? "Fold details" : "Keep details open"} onClick={() => setPinned(!pinned)}><Chevron /></button>
        <div className="yr-project-card__meta">
          <span>Due {due}</span><span aria-hidden="true">·</span><span>{done} of {subtasks.length} done</span>
          <span className="yr-project-card__mini" aria-hidden="true"><span style={{ width: `${(done / subtasks.length) * 100}%` }} /></span>
        </div>
      </div>
      <div className="yr-project-card__fold">
        <div>
          <div className="yr-project-card__body" inert={!open}>
            <div className="yr-project-card__ring">
              <svg viewBox="0 0 112 112" role="img" aria-label={`${pct} percent of ${view ? people.find((p) => p.id === view)?.name + "'s" : "all"} subtasks done`}>
                {subtasks.map((s, i) => (
                  <circle key={s.id} className="yr-project-card__arc" cx={56} cy={56} r={R} data-state={s.state}
                    data-dim={view && s.owner !== view ? "" : undefined} data-hot={hot === i ? "" : undefined}
                    strokeDasharray={`${seg - gap} ${C}`} transform={`rotate(${(i / subtasks.length) * 360} 56 56)`}
                    style={{ "--i": i, "--len": seg - gap } as React.CSSProperties}
                    onPointerEnter={() => setHot(i)} onPointerLeave={() => setHot(null)}>
                    <title>{s.title}</title>
                  </circle>
                ))}
              </svg>
              <div className="yr-project-card__center" aria-hidden="true">
                {hotTask ? (
                  <span>{hotTask.title}<br /><em style={{ fontStyle: "normal", color: "var(--ink-faint)" }}>{hotTask.state === "doing" ? "In progress" : hotTask.state === "done" ? "Done" : "To do"}</em></span>
                ) : (
                  <><b>{pct}%</b><span>{mineDone} of {mine.length}</span></>
                )}
              </div>
            </div>
            <div className="yr-project-card__side">
              <div>
                <div className="yr-project-card__label" id={`${uid}-people`}>Filter by person</div>
                <div className="yr-project-card__people" role="group" aria-labelledby={`${uid}-people`} data-filtered={view || hotTask ? "" : undefined}
                  onPointerLeave={() => setPeek(null)}>
                  <button type="button" className="yr-project-card__all" aria-pressed={!who} onClick={() => setWho(null)}>All</button>
                  {people.map((p) => (
                    <button key={p.id} type="button" className="yr-project-card__person" style={{ background: p.color }} aria-pressed={who === p.id}
                      data-hot={peek === p.id || hotTask?.owner === p.id ? "" : undefined} onPointerEnter={() => setPeek(p.id)} onFocus={() => setPeek(p.id)} onBlur={() => setPeek(null)}
                      aria-label={p.name} title={p.name} onClick={() => { setPeek(null); setWho(who === p.id ? null : p.id); }}>{p.name[0]}</button>
                  ))}
                </div>
              </div>
              <div>
                <div className="yr-project-card__label">Status</div>
                <StatusPicker value={status} onChange={onStatusChange} onOpenChange={setMenu} onPeek={setPeekStatus} />
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

const PEOPLE: Person[] = [
  { id: "m", name: "Mara Lind", color: "#6b5cff" },
  { id: "r", name: "Ravi Iyer", color: "#e0679b" },
  { id: "k", name: "Kenji Sato", color: "#1fa98a" },
];
const task = (id: string, title: string, owner: string, state: Subtask["state"]): Subtask => ({ id, title, owner, state });
const PROJECTS = [
  { name: "Checkout redesign", due: "Nov 14", mark: { letter: "C", color: "#e38a2d" }, status: "on" as StatusId, subtasks: [
    task("1", "Audit current flow", "m", "done"), task("2", "Wireframes", "m", "done"), task("3", "Payment sheet", "r", "done"), task("4", "Address autofill", "k", "doing"),
    task("5", "Error states", "r", "doing"), task("6", "Copy review", "m", "todo"), task("7", "Usability test", "k", "todo"), task("8", "Rollout plan", "r", "todo"),
    task("9", "Analytics events", "k", "done"), task("10", "Dark theme pass", "m", "done") ] },
  { name: "Fabrikam onboarding", due: "Dec 2", mark: { letter: "F", color: "#5b8def" }, status: "risk" as StatusId, subtasks: [
    task("1", "Kickoff call", "r", "done"), task("2", "Data import", "k", "doing"), task("3", "SSO setup", "k", "todo"), task("4", "Admin training", "m", "todo"),
    task("5", "Success plan", "r", "doing"), task("6", "First review", "m", "todo") ] },
];

export function Demo() {
  const [status, setStatus] = useState(PROJECTS.map((p) => p.status));
  return (
    <div style={{ display: "grid", gap: 10, width: 440, maxWidth: "100%" }}>
      {PROJECTS.map((p, i) => (
        <ProjectCard key={p.name} {...p} people={PEOPLE} defaultOpen={i === 0} autoplay={i === 0} status={status[i]}
          onStatusChange={(s) => setStatus((all) => all.map((x, j) => (j === i ? s : x)))} />
      ))}
    </div>
  );
}
