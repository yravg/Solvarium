// Agent steering: steer an agent mid-run – queue a note and watch it glide from the tray into the plan when the agent picks it up, or interrupt it right away.
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useCss, useReducedMotion, cx } from "../_shared";

const CSS = `
.yr-agent-steering { width: 100%; max-width: 600px; font-family: var(--font); color: var(--ink); background: var(--surface);
  border: 1px solid var(--line); border-radius: 18px; overflow: hidden; box-shadow: 0 24px 48px -32px rgba(0,0,0,.45); }
.yr-agent-steering__head { display: flex; align-items: center; gap: 10px; padding: 12px 16px; border-bottom: 1px solid var(--line); }
.yr-agent-steering__av { width: 30px; height: 30px; border-radius: 9px; display: grid; place-items: center; font-size: 12px; font-weight: 700;
  background: color-mix(in srgb, var(--accent) 18%, var(--surface)); position: relative; }
.yr-agent-steering__av[data-live]::after { content: ""; position: absolute; inset: -3px; border-radius: 11px; border: 1.5px solid var(--accent);
  animation: yr-agent-steering-ring 1.6s ease-out infinite; }
@keyframes yr-agent-steering-ring { from { opacity: .8; transform: scale(.92); } to { opacity: 0; transform: scale(1.18); } }
.yr-agent-steering__goal { flex: 1; min-width: 0; }
.yr-agent-steering__goal b { display: block; font-size: 14px; }
.yr-agent-steering__goal span { font-size: 12px; color: var(--ink-faint); }
.yr-agent-steering__time { font: 12px var(--mono); color: var(--ink-dim); font-variant-numeric: tabular-nums; }
.yr-agent-steering__plan { list-style: none; margin: 0; padding: 12px 16px 6px; display: grid; gap: 2px; }
.yr-agent-steering__step { display: grid; grid-template-columns: 22px 1fr; gap: 10px; padding: 7px 8px; border-radius: 10px; font-size: 13.5px;
  color: var(--ink-faint); transition: background 300ms, color 300ms; }
.yr-agent-steering__step[data-s="running"] { color: var(--ink); background: color-mix(in srgb, var(--accent) 7%, transparent); }
.yr-agent-steering__step[data-s="done"] { color: var(--ink-dim); }
.yr-agent-steering__step[data-s="stopped"] { color: var(--ink-faint); text-decoration: line-through; }
.yr-agent-steering__step[data-note] { animation: yr-agent-steering-glide 700ms cubic-bezier(.22,1,.36,1); }
@keyframes yr-agent-steering-glide { from { background: color-mix(in srgb, var(--accent) 24%, transparent); } }
.yr-agent-steering__icon { width: 20px; height: 20px; border-radius: 50%; display: grid; place-items: center; margin-top: 1px; border: 1.5px solid var(--line-strong); }
.yr-agent-steering__step[data-s="done"] .yr-agent-steering__icon { border-color: var(--ok); background: var(--ok); color: var(--surface); }
.yr-agent-steering__step[data-s="stopped"] .yr-agent-steering__icon { border-color: var(--danger); color: var(--danger); }
.yr-agent-steering__step[data-s="running"] .yr-agent-steering__icon { border-color: color-mix(in srgb, var(--accent) 30%, transparent); border-top-color: var(--accent);
  animation: yr-agent-steering-spin .8s linear infinite; }
@keyframes yr-agent-steering-spin { to { transform: rotate(360deg); } }
.yr-agent-steering__tag { font-size: 10.5px; font-weight: 600; margin-left: 6px; padding: 1px 6px; border-radius: 99px; color: var(--ink);
  background: color-mix(in srgb, var(--accent) 20%, transparent); text-decoration: none; display: inline-block; }
.yr-agent-steering__detail { display: block; margin-top: 3px; font: 12px var(--mono); color: var(--ink-dim); }
.yr-agent-steering__bar { display: block; height: 3px; border-radius: 3px; margin-top: 6px; background: var(--track); overflow: hidden; }
.yr-agent-steering__bar i { display: block; height: 100%; background: var(--accent); transition: width 120ms linear; }
.yr-agent-steering__tray { padding: 0 16px; display: grid; gap: 6px; }
.yr-agent-steering__queued { display: flex; align-items: center; gap: 8px; font-size: 12.5px; padding: 7px 8px 7px 10px; border-radius: 10px;
  border: 1px dashed color-mix(in srgb, var(--accent) 55%, transparent); background: color-mix(in srgb, var(--accent) 6%, transparent);
  animation: yr-agent-steering-pop 420ms cubic-bezier(.34,1.56,.64,1); }
.yr-agent-steering__queued span { flex: 1; min-width: 0; }
.yr-agent-steering__queued small { color: var(--ink-faint); white-space: nowrap; }
@keyframes yr-agent-steering-pop { from { opacity: 0; transform: translateY(8px) scale(.96); } }
.yr-agent-steering__x { font: inherit; width: 24px; height: 24px; border-radius: 6px; border: 0; background: transparent; color: var(--ink-dim); cursor: pointer; }
.yr-agent-steering__x:hover { background: color-mix(in srgb, var(--ink) 8%, transparent); color: var(--ink); }
.yr-agent-steering__form { margin: 10px 16px 14px; border: 1px solid var(--line); border-radius: 12px; transition: border-color 200ms, box-shadow 200ms; }
.yr-agent-steering__form:focus-within { border-color: var(--accent); box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 18%, transparent); }
.yr-agent-steering__input { display: block; width: 100%; box-sizing: border-box; border: 0; outline: 0; resize: none; background: transparent; color: var(--ink);
  font: inherit; font-size: 13.5px; padding: 10px 12px 4px; }
.yr-agent-steering__input::placeholder { color: var(--ink-faint); }
.yr-agent-steering__row { display: flex; align-items: center; gap: 8px; padding: 6px 8px 8px 12px; }
.yr-agent-steering__hint { flex: 1; font-size: 11px; color: var(--ink-faint); }
.yr-agent-steering__btn { font: inherit; font-size: 12px; padding: 6px 11px; border-radius: 8px; border: 1px solid var(--line); background: transparent;
  color: var(--ink); cursor: pointer; transition: background 160ms, transform 160ms cubic-bezier(.34,1.56,.64,1); white-space: nowrap; }
.yr-agent-steering__btn:hover:not(:disabled) { background: color-mix(in srgb, var(--ink) 6%, transparent); }
.yr-agent-steering__btn:active:not(:disabled) { transform: scale(.95); }
.yr-agent-steering__btn:disabled { opacity: .45; cursor: not-allowed; }
.yr-agent-steering__btn--go { background: var(--accent); border-color: var(--accent); color: var(--on-accent, #fff); }
.yr-agent-steering__btn--go:hover:not(:disabled) { background: color-mix(in srgb, var(--accent) 85%, var(--ink)); }
.yr-agent-steering__btn--stop { border-color: color-mix(in srgb, var(--danger) 60%, var(--line)); }
.yr-agent-steering__btn--stop:hover:not(:disabled) { background: color-mix(in srgb, var(--danger) 10%, transparent); }
.yr-agent-steering__btn:focus-visible, .yr-agent-steering__x:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.yr-agent-steering kbd { font: 10px var(--mono); padding: 0 4px; border: 1px solid var(--line); border-radius: 4px; }
.yr-agent-steering.is-reduced *, .yr-agent-steering.is-reduced *::after { transition: none !important; animation: none !important; }
`;

export type SteerStep = { id: number; text: string; detail: string; note?: boolean; state: "pending" | "running" | "done" | "stopped" };
type Run = { steps: SteerStep[]; queued: { id: number; text: string }[]; start: number; began: number; seq: number; endedAt: number | null; demoNote: boolean; round: number };

export type AgentSteeringProps = {
  agent: string;
  goal: string;
  plan: { text: string; detail: string }[];
  /** Shown once per run as an example, queued on even runs and sent as an interrupt on odd runs */
  exampleNote?: string;
};

const DUR = 4800, NOTE_DUR = 3200;
const fresh = (plan: AgentSteeringProps["plan"], round = 0): Run => ({
  steps: plan.map((p, i) => ({ id: i, ...p, state: i === 0 ? "running" : "pending" })),
  queued: [], start: Date.now(), began: Date.now(), seq: plan.length, endedAt: null, demoNote: false, round,
});

/** Stop the running step and put the note straight after it. */
function interruptRun(r: Run, text: string, now: number): Run {
  const at = r.steps.findIndex((s) => s.state === "running");
  if (at < 0) return r;
  const steps = r.steps.map((s, i) => (i === at ? { ...s, state: "stopped" as const } : s));
  steps.splice(at + 1, 0, { id: r.seq + 1, text, detail: "Stopped and changing course", note: true, state: "running" });
  return { ...r, steps, seq: r.seq + 1, start: now };
}

function advance(r: Run, now: number, plan: AgentSteeringProps["plan"], loop: boolean): Run {
  if (r.endedAt) return loop && now - r.endedAt > 5000 ? fresh(plan, r.round + 1) : r;
  const i = r.steps.findIndex((s) => s.state === "running");
  const cur = r.steps[i];
  if (now - r.start < (cur.note ? NOTE_DUR : DUR)) return r;
  const steps = r.steps.map((s) => (s === cur ? { ...s, state: "done" as const } : s));
  let seq = r.seq;
  // The agent picks queued notes up between steps, so they land right after the step it just finished.
  // a note keeps its id so its tray card can glide into the plan
  const notes = r.queued.map((q) => ({ id: q.id, text: q.text, detail: "Adjusting the next steps to your note", note: true, state: "pending" as const }));
  steps.splice(i + 1, 0, ...notes);
  const next = steps.findIndex((s) => s.state === "pending");
  if (next < 0) return { ...r, steps, queued: [], seq, endedAt: now };
  steps[next] = { ...steps[next], state: "running" };
  return { ...r, steps, queued: [], seq, start: now };
}

const Check = () => <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true"><path d="M2 5.5 4.2 7.5 8 3" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>;

export function AgentSteering({ agent, goal, plan, exampleNote }: AgentSteeringProps) {
  useCss("agent-steering", CSS);
  const reduced = useReducedMotion();
  const [run, setRun] = useState(() => fresh(plan));
  const [now, setNow] = useState(() => Date.now());
  const [text, setText] = useState("");
  const typed = useRef(false);
  // glide: where each note card was last seen (tray or input), and the plan rows it may land as
  const from = useRef(new Map<number, DOMRect>());
  const trayEls = useRef(new Map<number, HTMLElement>());
  const stepEls = useRef(new Map<number, HTMLElement>());
  const form = useRef<HTMLDivElement>(null);
  const fromForm = (id: number) => { if (form.current) from.current.set(id, form.current.getBoundingClientRect()); };

  useLayoutEffect(() => {
    stepEls.current.forEach((el, id) => {
      const f = from.current.get(id);
      if (!f) return;
      from.current.delete(id);
      if (reduced) return;
      const t = el.getBoundingClientRect();
      el.animate([{ transform: `translate(${f.left - t.left}px, ${f.top - t.top}px) scale(.98)`, opacity: .6 }, { transform: "none", opacity: 1 }],
        { duration: 720, easing: "cubic-bezier(.22,1,.36,1)" });
    });
    from.current = new Map([...trayEls.current].map(([id, el]) => [id, el.getBoundingClientRect()] as const));
  });

  useEffect(() => {
    const t = setInterval(() => {
      const n = Date.now();
      setNow(n);
      setRun((r) => {
        // Show the feature once per run if nobody has typed yet: queue on even runs, interrupt on odd ones.
        if (exampleNote && !reduced && !typed.current && !r.demoNote && !r.endedAt && n - r.began > (r.round % 2 ? 6500 : 2500)) {
          if (r.round % 2) { fromForm(r.seq + 1); return { ...interruptRun(r, exampleNote, n), demoNote: true }; }
          r = { ...r, demoNote: true, queued: [...r.queued, { id: r.seq + 1, text: exampleNote }], seq: r.seq + 1 };
        }
        return advance(r, n, plan, !reduced);
      });
    }, 120);
    return () => clearInterval(t);
  }, [reduced]);

  const running = run.steps.find((s) => s.state === "running");
  const queue = () => {
    if (!text.trim() || run.endedAt) return;
    setRun((r) => ({ ...r, queued: [...r.queued, { id: r.seq + 1, text: text.trim() }], seq: r.seq + 1 }));
    setText("");
  };
  const interrupt = () => {
    if (!text.trim() || !running) return;
    fromForm(run.seq + 1);
    const note = text.trim();
    setRun((r) => interruptRun(r, note, Date.now()));
    setText("");
  };
  const key = (e: React.KeyboardEvent) => {
    if (e.key !== "Enter" || e.shiftKey) return;
    e.preventDefault();
    if (e.metaKey || e.ctrlKey) interrupt(); else queue();
  };

  const doneCount = run.steps.filter((s) => s.state === "done").length;
  const elapsed = Math.floor(((run.endedAt ?? now) - run.began) / 1000);
  const p = running ? Math.min(1, (now - run.start) / (running.note ? NOTE_DUR : DUR)) : 1;

  return (
    <div className={cx("yr-agent-steering", reduced && "is-reduced")}>
      <div className="yr-agent-steering__head">
        <span className="yr-agent-steering__av" data-live={running ? "" : undefined} aria-hidden="true">{agent[0]}</span>
        <div className="yr-agent-steering__goal">
          <b>{goal}</b>
          <span aria-live="polite">{run.endedAt ? `${agent} finished, starting over shortly` : `${agent} · step ${doneCount + 1} of ${run.steps.filter((s) => s.state !== "stopped").length}`}</span>
        </div>
        <span className="yr-agent-steering__time">{Math.floor(elapsed / 60)}:{String(elapsed % 60).padStart(2, "0")}</span>
      </div>
      <ol className="yr-agent-steering__plan" aria-label="Plan">
        {run.steps.map((s) => (
          <li key={s.id} ref={(el) => { if (el) stepEls.current.set(s.id, el); else stepEls.current.delete(s.id); }} className="yr-agent-steering__step" data-s={s.state} data-note={s.note || undefined}>
            <span className="yr-agent-steering__icon" aria-hidden="true">{s.state === "done" ? <Check /> : s.state === "stopped" ? "×" : null}</span>
            <span>
              {s.text}{s.note && <span className="yr-agent-steering__tag">Your note</span>}
              {s.state === "stopped" && <span className="yr-agent-steering__tag">Stopped by you</span>}
              {s.state === "running" && (
                <>
                  <span className="yr-agent-steering__detail">{reduced ? s.detail : s.detail.slice(0, Math.ceil(p * 2.5 * s.detail.length))}</span>
                  <span className="yr-agent-steering__bar" role="progressbar" aria-label={`${s.text} progress`} aria-valuenow={Math.round(p * 100)}><i style={{ width: `${p * 100}%` }} /></span>
                </>
              )}
            </span>
          </li>
        ))}
      </ol>
      <div className="yr-agent-steering__tray" aria-live="polite">
        {run.queued.map((q) => (
          <div key={q.id} ref={(el) => { if (el) trayEls.current.set(q.id, el); else trayEls.current.delete(q.id); }} className="yr-agent-steering__queued">
            <span>{q.text}</span><small>after this step</small>
            <button type="button" className="yr-agent-steering__x" aria-label={`Remove note: ${q.text}`}
              onClick={() => setRun((r) => ({ ...r, queued: r.queued.filter((x) => x.id !== q.id) }))}>×</button>
          </div>
        ))}
      </div>
      <div ref={form} className="yr-agent-steering__form">
        <textarea className="yr-agent-steering__input" rows={2} value={text} aria-label={`Note for ${agent}`}
          placeholder={`Tell ${agent} what to change…`} onChange={(e) => { typed.current = true; setText(e.target.value); }} onKeyDown={key} />
        <div className="yr-agent-steering__row">
          <span className="yr-agent-steering__hint"><kbd>Enter</kbd> queue · <kbd>Ctrl</kbd>+<kbd>Enter</kbd> interrupt</span>
          <button type="button" className="yr-agent-steering__btn yr-agent-steering__btn--stop" disabled={!text.trim() || !running} onClick={interrupt}>Interrupt now</button>
          <button type="button" className="yr-agent-steering__btn yr-agent-steering__btn--go" disabled={!text.trim() || !running} onClick={queue}>Queue for next step</button>
        </div>
      </div>
    </div>
  );
}

export function Demo() {
  return (
    <AgentSteering
      agent="Atlas"
      goal="Prepare the Q4 board pack"
      exampleNote="Use the October numbers, not September"
      plan={[
        { text: "Collect revenue by region", detail: "Reading 4 finance sheets from the shared drive" },
        { text: "Compare with the Q3 forecast", detail: "Variance is under 3 percent in every region" },
        { text: "Draft the summary slide", detail: "Writing three headline points and one chart" },
        { text: "Check figures with Finance", detail: "Sending the totals to the Adatum finance channel" },
      ]}
    />
  );
}
