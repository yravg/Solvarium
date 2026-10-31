// Agent chat: talk to an orchestrating agent, watch the agents it dispatched at work, and fill in the brief beside the chat.
import { useEffect, useRef, useState } from "react";
import { useCss, useReducedMotion, cx } from "../_shared";
import { AppShell } from "./app-shell";

const CSS = `
.yr-agent-chat { container-type: inline-size; height: 100%; min-height: 0; color: var(--ink); font-family: var(--font); font-size: 14px; }
.yr-agent-chat__grid { display: grid; grid-template-columns: minmax(0,1fr) 320px; height: 100%; min-height: 0; }
.yr-agent-chat__main { display: flex; flex-direction: column; min-height: 0; border-right: 1px solid var(--line); }
.yr-agent-chat__head { display: flex; align-items: center; gap: 10px; padding: 14px 20px; border-bottom: 1px solid var(--line); }
.yr-agent-chat__head h2 { margin: 0; font-size: 15px; font-weight: 600; }
.yr-agent-chat__head p { margin: 0; font-size: 12px; color: var(--ink-dim); }
.yr-agent-chat__avatar { width: 30px; height: 30px; border-radius: 9px; display: grid; place-items: center; flex: none; font-weight: 700; font-size: 13px; color: white;
  background: linear-gradient(135deg, var(--accent), color-mix(in srgb, var(--accent) 45%, var(--ok))); }
.yr-agent-chat__avatar--me { background: color-mix(in srgb, var(--ink) 14%, transparent); color: var(--ink); }
.yr-agent-chat__pill { margin-left: auto; font-size: 12px; padding: 3px 10px; border-radius: 99px; border: 1px solid var(--line); color: var(--ink-dim); display: inline-flex; align-items: center; gap: 6px; }
.yr-agent-chat__dot { width: 7px; height: 7px; border-radius: 50%; background: var(--ink-faint); }
.yr-agent-chat__dot[data-on] { background: var(--ok); box-shadow: 0 0 0 0 color-mix(in srgb, var(--ok) 50%, transparent); animation: yr-agent-chat-ping 1.6s infinite; }
@keyframes yr-agent-chat-ping { 70% { box-shadow: 0 0 0 6px transparent; } 100% { box-shadow: 0 0 0 0 transparent; } }
.yr-agent-chat__log { flex: 1; min-height: 0; overflow-y: auto; padding: 18px 20px; display: flex; flex-direction: column; gap: 14px; }
.yr-agent-chat__msg { display: flex; gap: 10px; max-width: 640px; animation: yr-agent-chat-in 420ms cubic-bezier(.22,1,.36,1) both; }
.yr-agent-chat__msg--me { align-self: flex-end; flex-direction: row-reverse; }
.yr-agent-chat__bubble { padding: 10px 13px; border-radius: 14px; line-height: 1.5; background: var(--surface); border: 1px solid var(--line); white-space: pre-wrap; }
.yr-agent-chat__msg--me .yr-agent-chat__bubble { background: color-mix(in srgb, var(--accent) 14%, var(--surface)); border-color: color-mix(in srgb, var(--accent) 30%, var(--line)); }
.yr-agent-chat__caret { display: inline-block; width: 7px; height: 14px; margin-left: 2px; vertical-align: -2px; background: var(--accent); animation: yr-agent-chat-blink 1s steps(2) infinite; }
@keyframes yr-agent-chat-blink { 50% { opacity: 0; } }
@keyframes yr-agent-chat-in { from { opacity: 0; transform: translateY(8px); } }
.yr-agent-chat__crew { border: 1px solid var(--line); border-radius: 14px; background: var(--surface); padding: 6px; display: grid; gap: 2px; max-width: 640px; animation: yr-agent-chat-in 420ms cubic-bezier(.22,1,.36,1) both; }
.yr-agent-chat__crew-title { display: flex; justify-content: space-between; font-size: 12px; color: var(--ink-dim); padding: 6px 8px 4px; }
.yr-agent-chat__agent { display: grid; grid-template-columns: 26px minmax(0,1fr) auto; align-items: center; gap: 10px; padding: 8px; border-radius: 10px; }
.yr-agent-chat__agent:hover { background: color-mix(in srgb, var(--ink) 4%, transparent); }
.yr-agent-chat__agent-mark { width: 26px; height: 26px; border-radius: 8px; display: grid; place-items: center; font-size: 11px; font-weight: 700; color: var(--ink); background: color-mix(in srgb, var(--ink) 9%, transparent); }
.yr-agent-chat__agent-name { font-weight: 600; font-size: 13px; }
.yr-agent-chat__agent-act { font-size: 12px; color: var(--ink-dim); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.yr-agent-chat__bar { height: 4px; border-radius: 4px; background: var(--track); margin-top: 6px; overflow: hidden; }
.yr-agent-chat__bar i { display: block; height: 100%; border-radius: inherit; background: var(--accent); transition: width 900ms cubic-bezier(.22,1,.36,1); }
.yr-agent-chat__agent[data-state="done"] .yr-agent-chat__bar i { background: var(--ok); }
.yr-agent-chat__state { font-size: 11px; font-family: var(--mono); color: var(--ink-dim); min-width: 52px; text-align: right; }
.yr-agent-chat__agent[data-state="done"] .yr-agent-chat__state { color: var(--ok); }
.yr-agent-chat__chips { display: flex; flex-wrap: wrap; gap: 6px; padding: 0 20px 10px; }
.yr-agent-chat__chip { font: inherit; font-size: 12px; padding: 5px 10px; border-radius: 99px; border: 1px solid var(--line); background: transparent; color: var(--ink-dim); cursor: pointer; transition: background 160ms, color 160ms, transform 160ms cubic-bezier(.34,1.56,.64,1); }
.yr-agent-chat__chip:hover { color: var(--ink); background: color-mix(in srgb, var(--ink) 5%, transparent); }
.yr-agent-chat__chip:active { transform: scale(.96); }
.yr-agent-chat__composer { margin: 0 20px 18px; display: flex; gap: 8px; align-items: flex-end; padding: 8px; border: 1px solid var(--line-strong); border-radius: 14px; background: var(--surface); transition: border-color 160ms, box-shadow 160ms; }
.yr-agent-chat__composer:focus-within { border-color: var(--accent); box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 18%, transparent); }
.yr-agent-chat__composer textarea { flex: 1; resize: none; border: 0; outline: 0; background: transparent; color: var(--ink); font: inherit; padding: 6px; min-height: 22px; max-height: 120px; }
.yr-agent-chat__btn { font: inherit; font-size: 13px; font-weight: 600; border-radius: 10px; padding: 8px 14px; cursor: pointer; border: 1px solid var(--line); background: var(--surface); color: var(--ink); transition: transform 160ms cubic-bezier(.34,1.56,.64,1), background 160ms, opacity 160ms; }
.yr-agent-chat__btn:hover { background: color-mix(in srgb, var(--ink) 5%, var(--surface)); }
.yr-agent-chat__btn:active { transform: scale(.96); }
.yr-agent-chat__btn--primary { background: var(--accent); border-color: var(--accent); color: white; }
.yr-agent-chat__btn--primary:hover { background: color-mix(in srgb, var(--accent) 88%, black); }
.yr-agent-chat__btn:disabled { opacity: .5; cursor: default; transform: none; }
.yr-agent-chat :is(button, input, textarea, select):focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.yr-agent-chat__brief { overflow-y: auto; padding: 16px 18px; display: grid; gap: 14px; align-content: start; background: color-mix(in srgb, var(--ink) 2%, var(--canvas)); }
.yr-agent-chat__brief h3 { margin: 0; font-size: 14px; font-weight: 600; display: flex; justify-content: space-between; align-items: center; }
.yr-agent-chat__meter { font-size: 12px; font-weight: 500; color: var(--ink-dim); }
.yr-agent-chat__field { display: grid; gap: 6px; font-size: 12px; color: var(--ink-dim); }
.yr-agent-chat__field > span { font-weight: 500; }
.yr-agent-chat__input { font: inherit; font-size: 13px; color: var(--ink); background: var(--surface); border: 1px solid var(--line); border-radius: 10px; padding: 8px 10px; width: 100%; box-sizing: border-box; transition: border-color 160ms; }
.yr-agent-chat__input:hover { border-color: var(--line-strong); }
textarea.yr-agent-chat__input { resize: vertical; min-height: 64px; line-height: 1.45; }
.yr-agent-chat__seg { display: grid; grid-template-columns: repeat(3,1fr); padding: 3px; gap: 3px; border-radius: 10px; background: var(--track); }
.yr-agent-chat__seg button { font: inherit; font-size: 12px; border: 0; border-radius: 8px; padding: 6px; cursor: pointer; background: transparent; color: var(--ink-dim); transition: background 200ms, color 200ms; }
.yr-agent-chat__seg button[aria-pressed="true"] { background: var(--surface); color: var(--ink); box-shadow: 0 1px 2px rgba(0,0,0,.15); }
.yr-agent-chat__check { display: flex; align-items: center; gap: 8px; font-size: 13px; color: var(--ink); cursor: pointer; }
.yr-agent-chat__check input { accent-color: var(--accent); width: 15px; height: 15px; }
.yr-agent-chat__progress { height: 4px; border-radius: 4px; background: var(--track); overflow: hidden; }
.yr-agent-chat__progress i { display: block; height: 100%; background: var(--accent); transition: width 500ms cubic-bezier(.22,1,.36,1); }
.yr-agent-chat[data-reduced] *, .yr-agent-chat[data-reduced] *::before { animation: none !important; transition: none !important; }
@container (max-width: 760px) {
  .yr-agent-chat__grid { grid-template-columns: 1fr; height: auto; }
  .yr-agent-chat__main { border-right: 0; border-bottom: 1px solid var(--line); min-height: 520px; }
}
`;

type Msg = { id: number; who: "me" | "atlas"; text: string };
type Agent = { id: string; name: string; mark: string; wait: string; steps: string[] };
export type Brief = { goal: string; audience: string; tone: "Plain" | "Warm" | "Formal"; due: string; deliver: string[] };

const AGENTS: Agent[] = [
  { id: "res", name: "Researcher", mark: "R", wait: "Queued", steps: ["Reading 14 Northwind support threads", "Comparing Contoso and Fabrikam pricing pages", "Collecting quotes from the Q3 interviews", "Sources checked"] },
  { id: "ana", name: "Analyst", mark: "A", wait: "Waiting for sources", steps: ["Reading the Researcher notes", "Grouping churn reasons into themes", "Sizing each theme by revenue at risk", "Table ready"] },
  { id: "wri", name: "Writer", mark: "W", wait: "Waiting for the table", steps: ["Outlining the memo", "Drafting the summary and three actions", "Checking figures against the table", "Draft ready"] },
];
const DELIVERABLES = ["One-page memo", "Slide outline", "Data table", "Email to the team"];
const REPLIES = [
  "On it. I split the work into three parts: the Researcher gathers sources, the Analyst sizes the themes, the Writer turns it into the memo. You can keep editing the brief while they work.",
  "Noted. I passed that to the Writer and asked the Analyst to double-check the revenue figures before the draft goes out.",
];
const SUMMARY = "Done. Churn at Northwind clusters around onboarding delays (41 percent of revenue at risk) and missing exports (27 percent). The memo, with three proposed actions, is attached to this thread.";

let nextId = 1;
const FIRST = "Why are Northwind accounts churning, and what should we do about it this quarter?";

/** Streams text into the last orchestrator message, a few characters per frame. */
function useStream(reduced: boolean) {
  const [log, setLog] = useState<Msg[]>([{ id: 1, who: "atlas", text: "Hi Dana. Fill in the brief on the right, or just tell me what you need, and I will put a team of agents on it." }]);
  const [streaming, setStreaming] = useState(false);
  const queue = useRef<string[]>([]);
  useEffect(() => {
    if (!streaming) return;
    const t = setInterval(() => {
      setLog((l) => {
        const last = l[l.length - 1];
        const full = queue.current[0] ?? "";
        if (last.text.length >= full.length) { queue.current.shift(); setStreaming(false); return l; }
        return [...l.slice(0, -1), { ...last, text: full.slice(0, last.text.length + 4) }];
      });
    }, 24);
    return () => clearInterval(t);
  }, [streaming]);
  const say = (who: Msg["who"], text: string) => {
    const id = ++nextId;
    if (who === "atlas" && !reduced) {
      queue.current.push(text);
      setLog((l) => [...l, { id, who, text: "" }]);
      setStreaming(true);
    } else setLog((l) => [...l, { id, who, text }]);
    return id;
  };
  const reset = () => setLog((l) => l.slice(0, 1));
  return { log, streaming, say, reset };
}

export function AgentChat({ initialBrief }: { initialBrief: Brief }) {
  useCss("agent-chat", CSS);
  const reduced = useReducedMotion();
  const { log, streaming, say, reset } = useStream(reduced);
  const [brief, setBrief] = useState(initialBrief);
  const [draft, setDraft] = useState("");
  const [tick, setTick] = useState(-1); // -1 before the first run, otherwise steps advanced since the run started
  const [crewAfter, setCrewAfter] = useState(0); // id of the message the crew card follows
  const runs = useRef(0);
  const logRef = useRef<HTMLDivElement>(null);
  // Agents start two steps apart, so the Writer finishes last.
  const total = (AGENTS.length - 1) * 2 + Math.max(...AGENTS.map((a) => a.steps.length - 1));

  const start = (text: string) => {
    say("me", text);
    setCrewAfter(say("atlas", REPLIES[runs.current++ % REPLIES.length]));
    setTick(reduced ? total : 0);
    if (reduced) say("atlas", SUMMARY);
  };

  // The crew moves on its own: each agent works its steps, then hands off; a finished run restarts after a pause.
  useEffect(() => {
    if (reduced || tick < 0) return;
    if (tick >= total) {
      say("atlas", SUMMARY);
      const t = setTimeout(() => { reset(); runs.current = 0; start(FIRST); }, 9000);
      return () => clearTimeout(t);
    }
    const t = setTimeout(() => setTick((n) => n + 1), 1300);
    return () => clearTimeout(t);
  }, [tick, reduced]);

  // Kick off a first run so the preview shows the agents working.
  useEffect(() => { const t = setTimeout(() => start(FIRST), reduced ? 0 : 600); return () => clearTimeout(t); }, []);

  useEffect(() => { const el = logRef.current; if (el) el.scrollTo({ top: el.scrollHeight, behavior: reduced ? "auto" : "smooth" }); }, [log, tick, reduced]);

  const agentState = (a: Agent, i: number) => {
    const t = tick - i * 2, n = a.steps.length - 1;
    if (t < 0) return { pct: 0, text: a.wait, state: "queued" };
    if (t >= n) return { pct: 100, text: a.steps[n], state: "done" };
    return { pct: ((t + 0.5) / n) * 100, text: a.steps[t], state: "working" };
  };
  const working = tick >= 0 && tick < total;

  const send = () => { const t = draft.trim(); if (!t || streaming) return; setDraft(""); start(t); };
  const filled = [brief.goal, brief.audience, brief.due, brief.deliver.length ? "x" : ""].filter(Boolean).length;
  const set = <K extends keyof Brief>(k: K, v: Brief[K]) => setBrief((b) => ({ ...b, [k]: v }));

  const crew = (
    <div className="yr-agent-chat__crew" role="group" aria-label="Agents at work" key="crew">
      <div className="yr-agent-chat__crew-title"><span>Agents at work</span><span>{Math.max(0, Math.min(tick, total))} of {total} steps</span></div>
      {AGENTS.map((a, i) => {
        const s = agentState(a, i);
        return (
          <div key={a.id} className="yr-agent-chat__agent" data-state={s.state}>
            <span className="yr-agent-chat__agent-mark" aria-hidden="true">{a.mark}</span>
            <div style={{ minWidth: 0 }}>
              <div className="yr-agent-chat__agent-name">{a.name}</div>
              <div className="yr-agent-chat__agent-act" >{s.text}</div>
              <div className="yr-agent-chat__bar" role="progressbar" aria-valuenow={Math.round(s.pct)} aria-valuemin={0} aria-valuemax={100} aria-label={`${a.name} progress`}><i style={{ width: `${s.pct}%` }} /></div>
            </div>
            <span className="yr-agent-chat__state">{s.state}</span>
          </div>
        );
      })}
    </div>
  );

  return (
    <div className="yr-agent-chat" data-reduced={reduced ? "" : undefined}>
      <div className="yr-agent-chat__grid">
        <section className="yr-agent-chat__main" aria-label="Chat with Atlas">
          <header className="yr-agent-chat__head">
            <span className="yr-agent-chat__avatar" aria-hidden="true">A</span>
            <div><h2>Atlas</h2><p>Orchestrator · Churn research</p></div>
            <span className="yr-agent-chat__pill"><span className="yr-agent-chat__dot" data-on={working ? "" : undefined} />{working ? "3 agents working" : "Idle"}</span>
          </header>
          <div className="yr-agent-chat__log" ref={logRef} role="log" aria-live="polite">
            {log.map((m, i) => [
              <div key={m.id} className={cx("yr-agent-chat__msg", m.who === "me" && "yr-agent-chat__msg--me")}>
                <span className={cx("yr-agent-chat__avatar", m.who === "me" && "yr-agent-chat__avatar--me")} aria-hidden="true">{m.who === "me" ? "D" : "A"}</span>
                <div className="yr-agent-chat__bubble">{m.text}{streaming && i === log.length - 1 && m.who === "atlas" && <span className="yr-agent-chat__caret" aria-hidden="true" />}</div>
              </div>,
              m.id === crewAfter ? crew : null,
            ])}
          </div>
          <div className="yr-agent-chat__chips">
            {["Add a slide outline", "Focus on enterprise accounts", "Make it shorter"].map((c) => (
              <button key={c} type="button" className="yr-agent-chat__chip" onClick={() => setDraft(c)}>{c}</button>
            ))}
          </div>
          <form className="yr-agent-chat__composer" onSubmit={(e) => { e.preventDefault(); send(); }}>
            <textarea rows={1} value={draft} aria-label="Message Atlas" placeholder="Message Atlas"
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } }} />
            <button className="yr-agent-chat__btn yr-agent-chat__btn--primary" disabled={!draft.trim() || streaming}>Send</button>
          </form>
        </section>

        <form className="yr-agent-chat__brief" aria-label="Brief" onSubmit={(e) => {
          e.preventDefault();
          start(`Brief: ${brief.goal} For ${brief.audience}, ${brief.tone.toLowerCase()} tone, due ${brief.due}. Deliver: ${brief.deliver.join(", ") || "anything useful"}.`);
        }}>
          <h3>Brief <span className="yr-agent-chat__meter">{filled} of 4 filled</span></h3>
          <div className="yr-agent-chat__progress" aria-hidden="true"><i style={{ width: `${(filled / 4) * 100}%` }} /></div>
          <label className="yr-agent-chat__field"><span>Goal</span>
            <textarea className="yr-agent-chat__input" value={brief.goal} onChange={(e) => set("goal", e.target.value)} placeholder="What should the agents find out or make?" /></label>
          <label className="yr-agent-chat__field"><span>Audience</span>
            <select className="yr-agent-chat__input" value={brief.audience} onChange={(e) => set("audience", e.target.value)}>
              <option value="">Choose…</option>{["Leadership team", "Customer success", "Product team", "Board"].map((o) => <option key={o}>{o}</option>)}
            </select></label>
          <div className="yr-agent-chat__field"><span id="yr-agent-chat-tone">Tone</span>
            <div className="yr-agent-chat__seg" role="group" aria-labelledby="yr-agent-chat-tone">
              {(["Plain", "Warm", "Formal"] as const).map((t) => <button key={t} type="button" aria-pressed={brief.tone === t} onClick={() => set("tone", t)}>{t}</button>)}
            </div></div>
          <label className="yr-agent-chat__field"><span>Due</span>
            <input className="yr-agent-chat__input" type="date" value={brief.due} onChange={(e) => set("due", e.target.value)} /></label>
          <fieldset className="yr-agent-chat__field" style={{ border: 0, padding: 0, margin: 0 }}><legend style={{ fontWeight: 500, marginBottom: 6 }}>Deliverables</legend>
            {DELIVERABLES.map((d) => (
              <label key={d} className="yr-agent-chat__check"><input type="checkbox" checked={brief.deliver.includes(d)}
                onChange={(e) => set("deliver", e.target.checked ? [...brief.deliver, d] : brief.deliver.filter((x) => x !== d))} />{d}</label>
            ))}</fieldset>
          <button className="yr-agent-chat__btn yr-agent-chat__btn--primary" disabled={!brief.goal.trim() || streaming}>Send brief to Atlas</button>
        </form>
      </div>
    </div>
  );
}

export function Demo() {
  return (
    <AppShell active="agents" title="Churn research">
      <AgentChat initialBrief={{ goal: "Find the top reasons Northwind accounts churned in Q3 and propose three fixes.", audience: "Leadership team", tone: "Plain", due: "2026-11-07", deliver: ["One-page memo"] }} />
    </AppShell>
  );
}
