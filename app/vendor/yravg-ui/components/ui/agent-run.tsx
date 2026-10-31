// Agent run: one autonomous run with its plan ticking through, the tool calls it makes, an approval it waits on and the draft it wrote.
import { useEffect, useRef, useState } from "react";
import { useCss, useReducedMotion } from "../_shared";
import { AppShell } from "./app-shell";

const CSS = `
.yr-agent-run { container-type: inline-size; color: var(--ink); font-family: var(--font); font-size: 14px; display: flex; flex-direction: column; height: 100%; min-height: 0; }
.yr-agent-run :is(button, textarea):focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.yr-agent-run__head { display: flex; align-items: center; gap: 12px; padding: 16px 20px; border-bottom: 1px solid var(--line); flex-wrap: wrap; }
.yr-agent-run__head h2 { margin: 0; font-size: 16px; font-weight: 600; }
.yr-agent-run__head p { margin: 2px 0 0; font-size: 12px; color: var(--ink-dim); }
.yr-agent-run__status { display: inline-flex; align-items: center; gap: 7px; font-size: 12px; font-weight: 500; padding: 4px 10px; border-radius: 99px; background: color-mix(in srgb, var(--tone) 14%, transparent); color: var(--tone); }
.yr-agent-run__status::before { content: ""; width: 7px; height: 7px; border-radius: 50%; background: currentColor; }
.yr-agent-run__status[data-live]::before { animation: yr-agent-run-pulse 1.2s ease-in-out infinite; }
@keyframes yr-agent-run-pulse { 50% { opacity: .3; transform: scale(.7); } }
.yr-agent-run__timer { font-family: var(--mono); font-size: 12px; color: var(--ink-dim); font-variant-numeric: tabular-nums; }
.yr-agent-run__spacer { flex: 1; }
.yr-agent-run__btn { font: inherit; font-size: 13px; font-weight: 500; border-radius: 9px; padding: 7px 12px; cursor: pointer; border: 1px solid var(--line); background: var(--surface); color: var(--ink); transition: transform 160ms cubic-bezier(.34,1.56,.64,1), background 160ms; }
.yr-agent-run__btn:hover { background: color-mix(in srgb, var(--ink) 5%, var(--surface)); }
.yr-agent-run__btn:active { transform: scale(.96); }
.yr-agent-run__btn:disabled { opacity: .45; cursor: default; transform: none; }
.yr-agent-run__btn--primary { background: var(--accent); border-color: var(--accent); color: white; }
.yr-agent-run__btn--primary:hover { background: color-mix(in srgb, var(--accent) 88%, black); }
.yr-agent-run__btn--danger { color: var(--danger); }
.yr-agent-run__body { flex: 1; min-height: 0; display: grid; grid-template-columns: 250px minmax(0,1fr) minmax(0,1fr); }
.yr-agent-run__col { min-height: 0; overflow-y: auto; padding: 16px 18px; border-right: 1px solid var(--line); }
.yr-agent-run__col:last-child { border-right: 0; }
.yr-agent-run__h { margin: 0 0 12px; font-size: 12px; font-weight: 600; color: var(--ink-dim); text-transform: uppercase; letter-spacing: .06em; display: flex; justify-content: space-between; }
.yr-agent-run__plan { list-style: none; margin: 0; padding: 0; display: grid; gap: 2px; position: relative; }
.yr-agent-run__step { display: grid; grid-template-columns: 22px 1fr; gap: 10px; padding: 8px 6px; border-radius: 10px; font-size: 13px; color: var(--ink-dim); transition: background 300ms, color 300ms; position: relative; }
.yr-agent-run__step:not(:last-child)::after { content: ""; position: absolute; left: 16px; top: 30px; bottom: -8px; width: 2px; background: var(--line); }
.yr-agent-run__step[data-s="done"]::after { background: var(--ok); }
.yr-agent-run__step[data-s="active"], .yr-agent-run__step[data-s="wait"] { background: color-mix(in srgb, var(--ink) 5%, transparent); color: var(--ink); font-weight: 500; }
.yr-agent-run__step[data-s="done"] { color: var(--ink); }
.yr-agent-run__icon { width: 22px; height: 22px; border-radius: 50%; display: grid; place-items: center; border: 2px solid var(--line-strong); box-sizing: border-box; background: var(--canvas); z-index: 1; }
.yr-agent-run__step[data-s="done"] .yr-agent-run__icon { border-color: var(--ok); background: var(--ok); color: white; animation: yr-agent-run-pop 400ms cubic-bezier(.34,1.56,.64,1); }
.yr-agent-run__step[data-s="active"] .yr-agent-run__icon { border-color: color-mix(in srgb, var(--accent) 25%, transparent); border-top-color: var(--accent); animation: yr-agent-run-spin .8s linear infinite; }
.yr-agent-run__step[data-s="paused"] .yr-agent-run__icon { border-color: var(--accent); }
.yr-agent-run__step[data-s="wait"] .yr-agent-run__icon { border-color: var(--warn); color: var(--warn); }
.yr-agent-run__step[data-s="stop"] .yr-agent-run__icon { border-color: var(--danger); color: var(--danger); }
@keyframes yr-agent-run-spin { to { transform: rotate(360deg); } }
@keyframes yr-agent-run-pop { from { transform: scale(.4); } }
.yr-agent-run__sub { display: block; font-size: 11px; color: var(--ink-faint); font-weight: 400; margin-top: 2px; }
.yr-agent-run__calls { display: grid; gap: 8px; }
.yr-agent-run__call { border: 1px solid var(--line); border-radius: 12px; background: var(--surface); overflow: hidden; animation: yr-agent-run-in 420ms cubic-bezier(.22,1,.36,1) both; }
@keyframes yr-agent-run-in { from { opacity: 0; transform: translateY(8px) scale(.98); } }
.yr-agent-run__call > button { font: inherit; width: 100%; display: grid; grid-template-columns: 18px minmax(0,1fr) auto; gap: 8px; align-items: center; padding: 9px 12px; background: none; border: 0; color: var(--ink); cursor: pointer; text-align: left; }
.yr-agent-run__call > button:hover { background: color-mix(in srgb, var(--ink) 3%, transparent); }
.yr-agent-run__tool { font-family: var(--mono); font-size: 12px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.yr-agent-run__ms { font-family: var(--mono); font-size: 11px; color: var(--ink-faint); }
.yr-agent-run__mini { width: 14px; height: 14px; border-radius: 50%; border: 2px solid color-mix(in srgb, var(--accent) 25%, transparent); border-top-color: var(--accent); animation: yr-agent-run-spin .8s linear infinite; box-sizing: border-box; }
.yr-agent-run__detail { display: grid; grid-template-rows: 0fr; transition: grid-template-rows 320ms cubic-bezier(.22,1,.36,1); }
.yr-agent-run__detail[data-open] { grid-template-rows: 1fr; }
.yr-agent-run__detail > div { overflow: hidden; }
.yr-agent-run__pre { margin: 0 12px 10px; padding: 8px 10px; border-radius: 8px; background: var(--track); font-family: var(--mono); font-size: 11.5px; line-height: 1.5; white-space: pre-wrap; color: var(--ink-dim); }
.yr-agent-run__result { margin: 0 12px 10px; font-size: 12.5px; color: var(--ink); }
.yr-agent-run__approve { border: 1px solid color-mix(in srgb, var(--warn) 45%, var(--line)); background: color-mix(in srgb, var(--warn) 8%, var(--surface)); border-radius: 14px; padding: 14px; margin-bottom: 14px; display: grid; gap: 10px; animation: yr-agent-run-in 480ms cubic-bezier(.34,1.56,.64,1) both; }
.yr-agent-run__approve h3 { margin: 0; font-size: 14px; }
.yr-agent-run__approve p { margin: 0; font-size: 13px; color: var(--ink-dim); line-height: 1.45; }
.yr-agent-run__row { display: flex; gap: 8px; flex-wrap: wrap; }
.yr-agent-run__note { font-size: 12px; color: var(--ink-dim); padding: 10px 12px; border-radius: 10px; background: var(--track); margin-bottom: 14px; }
.yr-agent-run__draft { border: 1px solid var(--line); border-radius: 14px; background: var(--surface); overflow: hidden; }
.yr-agent-run__meta { font-size: 12px; color: var(--ink-dim); padding: 10px 14px; border-bottom: 1px solid var(--line); display: grid; gap: 3px; }
.yr-agent-run__meta b { color: var(--ink); font-weight: 500; }
.yr-agent-run__text { font: inherit; font-size: 13px; line-height: 1.6; color: var(--ink); width: 100%; box-sizing: border-box; min-height: 260px; border: 0; padding: 12px 14px; background: none; resize: vertical; white-space: pre-wrap; }
.yr-agent-run__caret { display: inline-block; width: 7px; height: 14px; vertical-align: -2px; background: var(--accent); animation: yr-agent-run-blink 1s steps(2) infinite; }
@keyframes yr-agent-run-blink { 50% { opacity: 0; } }
.yr-agent-run__empty { font-size: 13px; color: var(--ink-faint); padding: 24px 4px; text-align: center; }
.yr-agent-run[data-reduced] *, .yr-agent-run[data-reduced] *::before { animation: none !important; transition: none !important; }
@container (max-width: 860px) {
  .yr-agent-run__body { grid-template-columns: 1fr; overflow-y: auto; }
  .yr-agent-run__col { border-right: 0; border-bottom: 1px solid var(--line); overflow: visible; }
}
`;

type Ev = { step: number; kind: "call"; tool: string; args: string; result: string; ms: number } | { step: number; kind: "draft" } | { step: number; kind: "approval" };
const PLAN = [
  { title: "Read the account", sub: "CRM record and contacts" },
  { title: "Check open tickets", sub: "Support queue" },
  { title: "Pull seat usage", sub: "Last 90 days" },
  { title: "Draft the renewal email", sub: "Plain tone, under 150 words" },
  { title: "Get approval to send", sub: "Sending email needs a person" },
  { title: "Send and log", sub: "Mail and CRM timeline" },
];
const EVENTS: Ev[] = [
  { step: 0, kind: "call", tool: "crm.get_account", args: '{ "account": "contoso" }', result: "Business plan, 240 seats, renews Nov 30.", ms: 312 },
  { step: 0, kind: "call", tool: "crm.list_contacts", args: '{ "account": "contoso", "roles": ["buyer", "admin"] }', result: "3 contacts: Priya Shah (buyer), Tom Wu (admin), Ana Ruiz (champion).", ms: 188 },
  { step: 1, kind: "call", tool: "support.search", args: '{ "account": "contoso", "status": "open" }', result: "2 open tickets, both low priority, none older than 5 days.", ms: 421 },
  { step: 2, kind: "call", tool: "analytics.query", args: '{ "metric": "seats_active", "range": "90d" }', result: "212 of 240 seats active, up 18 percent since August.", ms: 954 },
  { step: 3, kind: "draft" },
  { step: 4, kind: "approval" },
  { step: 5, kind: "call", tool: "mail.send", args: '{ "to": 3, "subject": "Your Contoso renewal" }', result: "Sent to 3 recipients.", ms: 640 },
  { step: 5, kind: "call", tool: "crm.log_activity", args: '{ "account": "contoso", "type": "email" }', result: "Logged on the Contoso timeline.", ms: 152 },
];
const DRAFT = `Hi Priya,

Your Contoso workspace renews on November 30. Over the last 90 days your team grew to 212 active seats, 18 percent more than in August, so the current 240 seats still leave room to grow.

Two small support tickets are open and Tom already has answers on both.

If the plan still fits, there is nothing you need to do. If you would like to add seats or move to annual billing, reply here and I will set it up before the renewal date.

Best,
Dana Reyes
Northwind Customer Success`;

type Phase = "running" | "paused" | "waiting" | "done" | "denied";
const TONE: Record<Phase, string> = { running: "var(--accent)", paused: "var(--ink-dim)", waiting: "var(--warn)", done: "var(--ok)", denied: "var(--danger)" };
const LABEL: Record<Phase, string> = { running: "Running", paused: "Paused", waiting: "Waiting for approval", done: "Finished", denied: "Stopped" };

export function AgentRun({ autoplay = true }: { autoplay?: boolean }) {
  useCss("agent-run", CSS);
  const reduced = useReducedMotion();
  const live = autoplay && !reduced;
  const approvalAt = EVENTS.findIndex((e) => e.kind === "approval");
  const draftAt = EVENTS.findIndex((e) => e.kind === "draft");
  // Without motion the run is shown already at its approval step, with the draft written.
  const [cursor, setCursor] = useState(live ? 0 : approvalAt);
  const [draftLen, setDraftLen] = useState(live ? 0 : DRAFT.length);
  const [draft, setDraft] = useState(DRAFT);
  const [phase, setPhase] = useState<Phase>(live ? "running" : "waiting");
  const [open, setOpen] = useState<number | null>(null);
  const [secs, setSecs] = useState(0);
  const [approver, setApprover] = useState("");
  const textRef = useRef<HTMLTextAreaElement>(null);

  const restart = () => { setCursor(0); setDraftLen(0); setDraft(DRAFT); setPhase("running"); setSecs(0); setApprover(""); setOpen(null); };
  const approve = (who = "you") => { setApprover(who); setPhase("running"); setCursor(approvalAt + 1); if (reduced) { setCursor(EVENTS.length); setPhase("done"); } };

  // The run advances one event per tick; the draft streams before the cursor moves past it.
  useEffect(() => {
    if (phase !== "running" || reduced) return;
    if (cursor >= EVENTS.length) { setPhase("done"); return; }
    const ev = EVENTS[cursor];
    if (ev.kind === "approval") { setPhase("waiting"); return; }
    if (ev.kind === "draft" && draftLen < DRAFT.length) {
      const t = setTimeout(() => setDraftLen((n) => Math.min(DRAFT.length, n + 5)), 22);
      return () => clearTimeout(t);
    }
    const t = setTimeout(() => setCursor((c) => c + 1), ev.kind === "draft" ? 500 : 1300);
    return () => clearTimeout(t);
  }, [phase, cursor, draftLen, reduced]);

  // In the demo a teammate answers the approval after a while, and a finished run starts over.
  useEffect(() => {
    if (!live) return;
    if (phase === "waiting") { const t = setTimeout(() => approve("Sam Okafor"), 7000); return () => clearTimeout(t); }
    if (phase === "done" || phase === "denied") { const t = setTimeout(restart, 8000); return () => clearTimeout(t); }
  }, [phase, live]);

  useEffect(() => {
    if (phase !== "running" && phase !== "waiting") return;
    const t = setInterval(() => setSecs((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [phase]);

  const stepState = (i: number) => {
    const evs = EVENTS.map((e, k) => ({ e, k })).filter(({ e }) => e.step === i);
    const first = evs[0].k, last = evs[evs.length - 1].k;
    if (phase === "denied" && cursor >= first && cursor <= last) return "stop";
    if (cursor > last) return "done";
    if (cursor >= first) return phase === "waiting" ? "wait" : phase === "paused" ? "paused" : "active";
    return "todo";
  };
  const calls = EVENTS.map((e, k) => ({ e, k })).filter(({ e, k }) => e.kind === "call" && k <= cursor);
  const writing = cursor === draftAt && draftLen < DRAFT.length;
  const draftVisible = cursor >= draftAt;
  const doneSteps = PLAN.filter((_, i) => stepState(i) === "done").length;

  return (
    <div className="yr-agent-run" data-reduced={reduced ? "" : undefined}>
      <header className="yr-agent-run__head">
        <div><h2>Renewal outreach · Contoso</h2><p>Run 1,284 · started by Dana Reyes · Atlas agent</p></div>
        <span className="yr-agent-run__status" style={{ ["--tone" as string]: TONE[phase] }} data-live={phase === "running" || phase === "waiting" ? "" : undefined} role="status">{LABEL[phase]}</span>
        <span className="yr-agent-run__timer" aria-label="Elapsed time">{String(Math.floor(secs / 60)).padStart(2, "0")}:{String(secs % 60).padStart(2, "0")}</span>
        <span className="yr-agent-run__spacer" />
        {phase === "running" && <button type="button" className="yr-agent-run__btn" onClick={() => setPhase("paused")}>Pause</button>}
        {phase === "paused" && <button type="button" className="yr-agent-run__btn" onClick={() => setPhase("running")}>Resume</button>}
        {(phase === "running" || phase === "paused" || phase === "waiting") && <button type="button" className="yr-agent-run__btn yr-agent-run__btn--danger" onClick={() => setPhase("denied")}>Stop run</button>}
        {(phase === "done" || phase === "denied") && <button type="button" className="yr-agent-run__btn" onClick={() => { restart(); if (reduced) { setCursor(approvalAt); setDraftLen(DRAFT.length); setPhase("waiting"); } }}>Run again</button>}
      </header>

      <div className="yr-agent-run__body">
        <section className="yr-agent-run__col" aria-label="Plan">
          <h3 className="yr-agent-run__h"><span>Plan</span><span>{doneSteps}/{PLAN.length}</span></h3>
          <ol className="yr-agent-run__plan">
            {PLAN.map((p, i) => {
              const s = stepState(i);
              return (
                <li key={p.title} className="yr-agent-run__step" data-s={s} aria-current={s === "active" || s === "wait" ? "step" : undefined}>
                  <span className="yr-agent-run__icon" aria-hidden="true">
                    {s === "done" && <svg width="11" height="11" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="2.2"><path d="m2.5 6.2 2.3 2.3 4.7-5" /></svg>}
                    {s === "wait" && <svg width="10" height="10" viewBox="0 0 12 12" fill="currentColor"><rect x="3" y="2" width="2" height="8" rx="1" /><rect x="7" y="2" width="2" height="8" rx="1" /></svg>}
                    {s === "stop" && <svg width="10" height="10" viewBox="0 0 12 12" stroke="currentColor" strokeWidth="2"><path d="m3 3 6 6M9 3 3 9" /></svg>}
                  </span>
                  <span>{p.title}<span className="yr-agent-run__sub">{s === "wait" ? "Waiting on a person" : s === "paused" ? "Paused" : p.sub}</span></span>
                </li>
              );
            })}
          </ol>
        </section>

        <section className="yr-agent-run__col" aria-label="Tool calls">
          <h3 className="yr-agent-run__h"><span>Tool calls</span><span>{calls.length}</span></h3>
          <div className="yr-agent-run__calls" aria-live="polite">
            {!calls.length && <div className="yr-agent-run__empty">No calls yet</div>}
            {calls.map(({ e, k }) => {
              if (e.kind !== "call") return null;
              const pending = k === cursor, running = pending && phase !== "denied";
              return (
                <div key={k} className="yr-agent-run__call">
                  <button type="button" aria-expanded={open === k} onClick={() => setOpen(open === k ? null : k)}>
                    {running ? <span className="yr-agent-run__mini" aria-label="Running" /> : <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="var(--ok)" strokeWidth="2" aria-label="Done"><path d="m3.5 8.3 3 3 6-6.5" /></svg>}
                    <span className="yr-agent-run__tool">{e.tool}</span>
                    <span className="yr-agent-run__ms">{running ? "running" : pending ? "cancelled" : `${e.ms} ms`}</span>
                  </button>
                  {!pending && <div className="yr-agent-run__result">{e.result}</div>}
                  <div className="yr-agent-run__detail" data-open={open === k ? "" : undefined}><div><pre className="yr-agent-run__pre">{e.args}</pre></div></div>
                </div>
              );
            })}
          </div>
        </section>

        <section className="yr-agent-run__col" aria-label="Draft">
          <h3 className="yr-agent-run__h"><span>Draft</span><span>{draftVisible ? `${draft.trim().split(/\s+/).length} words` : ""}</span></h3>
          {phase === "waiting" && (
            <div className="yr-agent-run__approve" role="alertdialog" aria-labelledby="yr-agent-run-ask">
              <h3 id="yr-agent-run-ask">Send this email to 3 people at Contoso?</h3>
              <p>Atlas wants to email Priya Shah, Tom Wu and Ana Ruiz. Review or edit the draft below first.</p>
              <div className="yr-agent-run__row">
                <button type="button" className="yr-agent-run__btn yr-agent-run__btn--primary" onClick={() => approve()}>Approve and send</button>
                <button type="button" className="yr-agent-run__btn" onClick={() => textRef.current?.focus()}>Edit draft</button>
                <button type="button" className="yr-agent-run__btn yr-agent-run__btn--danger" onClick={() => setPhase("denied")}>Deny</button>
              </div>
            </div>
          )}
          {approver && <div className="yr-agent-run__note">Approved by {approver}{phase === "done" ? " · sent and logged" : ""}</div>}
          {phase === "denied" && <div className="yr-agent-run__note">Run stopped. Nothing was sent.</div>}
          {draftVisible ? (
            <div className="yr-agent-run__draft">
              <div className="yr-agent-run__meta"><span>To <b>Priya Shah, Tom Wu, Ana Ruiz</b></span><span>Subject <b>Your Contoso renewal</b></span></div>
              {writing
                ? <div className="yr-agent-run__text" aria-busy="true">{DRAFT.slice(0, draftLen)}<span className="yr-agent-run__caret" aria-hidden="true" /></div>
                : <textarea ref={textRef} className="yr-agent-run__text" aria-label="Email draft" value={draft} readOnly={phase === "done"} onChange={(e) => setDraft(e.target.value)} />}
            </div>
          ) : <div className="yr-agent-run__empty">The draft appears here once Atlas starts writing.</div>}
        </section>
      </div>
    </div>
  );
}

export function Demo() {
  return <AppShell active="agents" title="Agent runs"><AgentRun /></AppShell>;
}
