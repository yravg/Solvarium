// Onboarding: first-run flow of an AI workspace (set up, connect tools, invite the team, make a first agent) beside a getting-started checklist.
import { useEffect, useRef, useState } from "react";
import { useCss, useReducedMotion, cx } from "../_shared";
import { AppShell, useShell } from "./app-shell";

const CSS = `
.yr-onboarding { container-type: inline-size; color: var(--ink); font-family: var(--font); font-size: 14px; padding: 20px 24px 28px; display: grid; grid-template-columns: minmax(0,1fr) 300px; gap: 20px; align-items: start; }
.yr-onboarding :is(button, input, textarea, select):focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.yr-onboarding__flow { border: 1px solid var(--line); border-radius: 16px; background: var(--surface); overflow: hidden; }
.yr-onboarding__steps { display: grid; grid-template-columns: repeat(4, 1fr); border-bottom: 1px solid var(--line); list-style: none; margin: 0; padding: 0; }
.yr-onboarding__steps button { font: inherit; width: 100%; display: flex; align-items: center; gap: 8px; padding: 12px 14px; border: 0; background: none; color: var(--ink-dim); cursor: pointer; font-size: 13px; text-align: left; position: relative; }
.yr-onboarding__steps button:disabled { cursor: default; opacity: .6; }
.yr-onboarding__steps button[aria-current="step"] { color: var(--ink); font-weight: 600; }
.yr-onboarding__steps button[aria-current="step"]::after { content: ""; position: absolute; left: 10px; right: 10px; bottom: -1px; height: 2px; background: var(--accent); border-radius: 2px; animation: yr-onboarding-grow 360ms cubic-bezier(.22,1,.36,1); }
@keyframes yr-onboarding-grow { from { transform: scaleX(.2); opacity: 0; } }
.yr-onboarding__num { width: 22px; height: 22px; flex: none; border-radius: 50%; display: grid; place-items: center; font-size: 11px; font-weight: 600; background: var(--track); color: var(--ink-dim); transition: background 300ms, color 300ms; }
.yr-onboarding__steps button[data-done] .yr-onboarding__num { background: var(--ok); color: white; }
.yr-onboarding__steps button[aria-current="step"] .yr-onboarding__num { background: var(--accent); color: white; }
.yr-onboarding__body { padding: 22px 24px; min-height: 380px; display: grid; gap: 16px; align-content: start; animation: yr-onboarding-in 420ms cubic-bezier(.22,1,.36,1) both; }
@keyframes yr-onboarding-in { from { opacity: 0; transform: translateX(14px); } }
.yr-onboarding__body h2 { margin: 0; font-size: 20px; font-weight: 600; letter-spacing: -.01em; }
.yr-onboarding__body > p { margin: -8px 0 0; color: var(--ink-dim); font-size: 13.5px; }
.yr-onboarding__field { display: grid; gap: 6px; font-size: 13px; font-weight: 500; }
.yr-onboarding__input { font: inherit; font-size: 13.5px; font-weight: 400; color: var(--ink); background: var(--surface); border: 1px solid var(--line); border-radius: 10px; padding: 9px 11px; width: 100%; box-sizing: border-box; transition: border-color 160ms, box-shadow 160ms; }
.yr-onboarding__input:focus { border-color: var(--accent); box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 16%, transparent); outline: none; }
textarea.yr-onboarding__input { resize: vertical; min-height: 76px; line-height: 1.5; }
.yr-onboarding__chips { display: flex; flex-wrap: wrap; gap: 8px; }
.yr-onboarding__chip { font: inherit; font-size: 13px; padding: 7px 13px; border-radius: 99px; border: 1px solid var(--line); background: var(--surface); color: var(--ink-dim); cursor: pointer; transition: all 200ms cubic-bezier(.34,1.56,.64,1); }
.yr-onboarding__chip:hover { color: var(--ink); border-color: var(--line-strong); }
.yr-onboarding__chip[aria-pressed="true"], .yr-onboarding__chip[aria-checked="true"] { color: var(--accent); border-color: var(--accent); background: color-mix(in srgb, var(--accent) 10%, var(--surface)); }
.yr-onboarding__tools { display: grid; grid-template-columns: repeat(2, 1fr); gap: 10px; }
.yr-onboarding__tool { display: flex; align-items: center; gap: 12px; padding: 12px; border: 1px solid var(--line); border-radius: 12px; transition: border-color 300ms, background 300ms; }
.yr-onboarding__tool[data-on] { border-color: color-mix(in srgb, var(--ok) 50%, var(--line)); background: color-mix(in srgb, var(--ok) 6%, var(--surface)); }
.yr-onboarding__mark { width: 34px; height: 34px; border-radius: 9px; display: grid; place-items: center; font-weight: 700; font-size: 14px; flex: none; }
.yr-onboarding__tool div { flex: 1; min-width: 0; display: grid; }
.yr-onboarding__tool b { font-size: 13px; font-weight: 600; }
.yr-onboarding__tool span { font-size: 12px; color: var(--ink-dim); }
.yr-onboarding__btn { font: inherit; font-size: 13px; font-weight: 500; display: inline-flex; align-items: center; gap: 6px; border-radius: 9px; padding: 8px 14px; cursor: pointer; border: 1px solid var(--line); background: var(--surface); color: var(--ink); white-space: nowrap; transition: transform 160ms cubic-bezier(.34,1.56,.64,1), background 160ms, opacity 160ms; }
.yr-onboarding__btn:hover { background: color-mix(in srgb, var(--ink) 5%, var(--surface)); }
.yr-onboarding__btn:active { transform: scale(.96); }
.yr-onboarding__btn:disabled { opacity: .45; cursor: default; transform: none; }
.yr-onboarding__btn--primary { background: var(--accent); border-color: var(--accent); color: white; }
.yr-onboarding__btn--primary:hover { background: color-mix(in srgb, var(--accent) 88%, black); }
.yr-onboarding__btn--ghost { border-color: transparent; background: none; color: var(--ink-dim); }
.yr-onboarding__btn--ok { color: var(--ok); border-color: color-mix(in srgb, var(--ok) 40%, var(--line)); }
.yr-onboarding__spin { width: 12px; height: 12px; border-radius: 50%; border: 2px solid color-mix(in srgb, currentColor 25%, transparent); border-top-color: currentColor; animation: yr-onboarding-spin .7s linear infinite; }
@keyframes yr-onboarding-spin { to { transform: rotate(360deg); } }
.yr-onboarding__emails { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; padding: 6px; border: 1px solid var(--line); border-radius: 10px; min-height: 44px; box-sizing: border-box; cursor: text; }
.yr-onboarding__emails:focus-within { border-color: var(--accent); box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 16%, transparent); }
.yr-onboarding__emails input { font: inherit; font-size: 13.5px; border: 0; outline: 0; background: none; color: var(--ink); flex: 1; min-width: 160px; padding: 4px; }
.yr-onboarding__email { display: inline-flex; align-items: center; gap: 4px; font-size: 12.5px; padding: 4px 4px 4px 10px; border-radius: 99px; background: var(--track); animation: yr-onboarding-pop 300ms cubic-bezier(.34,1.56,.64,1); }
.yr-onboarding__email button { font: inherit; border: 0; background: none; color: var(--ink-dim); width: 20px; height: 20px; border-radius: 50%; cursor: pointer; }
.yr-onboarding__email button:hover { background: color-mix(in srgb, var(--ink) 10%, transparent); color: var(--ink); }
@keyframes yr-onboarding-pop { from { transform: scale(.6); opacity: 0; } }
.yr-onboarding__hint { font-size: 12px; color: var(--ink-dim); font-weight: 400; }
.yr-onboarding__hint[data-bad] { color: var(--danger); }
.yr-onboarding__templates { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; }
.yr-onboarding__tpl { font: inherit; text-align: left; padding: 12px; border-radius: 12px; border: 1px solid var(--line); background: var(--surface); color: var(--ink); cursor: pointer; display: grid; gap: 4px; transition: border-color 200ms, transform 240ms cubic-bezier(.34,1.56,.64,1); }
.yr-onboarding__tpl:hover { transform: translateY(-2px); }
.yr-onboarding__tpl[aria-checked="true"] { border-color: var(--accent); box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 14%, transparent); }
.yr-onboarding__tpl b { font-size: 13px; }
.yr-onboarding__tpl span { font-size: 12px; color: var(--ink-dim); }
.yr-onboarding__out { font-family: var(--mono); font-size: 12px; line-height: 1.6; padding: 10px 12px; border-radius: 10px; background: var(--track); color: var(--ink-dim); display: grid; gap: 2px; }
.yr-onboarding__out div { animation: yr-onboarding-in 300ms cubic-bezier(.22,1,.36,1) both; }
.yr-onboarding__foot { display: flex; align-items: center; gap: 8px; padding: 14px 24px; border-top: 1px solid var(--line); }
.yr-onboarding__spacer { flex: 1; }
.yr-onboarding__side { border: 1px solid var(--line); border-radius: 16px; background: var(--surface); padding: 18px; display: grid; gap: 14px; position: sticky; top: 0; }
.yr-onboarding__side h3 { margin: 0; font-size: 15px; }
.yr-onboarding__ringrow { display: flex; align-items: center; gap: 14px; }
.yr-onboarding__ringrow span { font-size: 13px; color: var(--ink-dim); }
.yr-onboarding__ring circle:last-child { transition: stroke-dashoffset 800ms cubic-bezier(.22,1,.36,1); }
.yr-onboarding__check { list-style: none; margin: 0; padding: 0; display: grid; gap: 2px; }
.yr-onboarding__check li button { position: relative; font: inherit; width: 100%; display: flex; gap: 10px; align-items: center; padding: 8px; border-radius: 10px; border: 0; background: none; color: var(--ink); cursor: pointer; text-align: left; font-size: 13px; }
.yr-onboarding__check li button:hover { background: color-mix(in srgb, var(--ink) 5%, transparent); }
.yr-onboarding__tick { width: 20px; height: 20px; flex: none; border-radius: 50%; border: 2px solid var(--line-strong); display: grid; place-items: center; box-sizing: border-box; transition: all 300ms cubic-bezier(.34,1.56,.64,1); color: white; }
.yr-onboarding__check li[data-done] .yr-onboarding__tick { background: var(--ok); border-color: var(--ok); }
.yr-onboarding__check li[data-done] .yr-onboarding__label { color: var(--ink-dim); text-decoration: line-through; text-decoration-color: var(--ink-faint); }
.yr-onboarding__done { text-align: center; justify-items: center; padding-top: 40px; }
.yr-onboarding__badge { width: 64px; height: 64px; border-radius: 20px; display: grid; place-items: center; color: white; background: linear-gradient(135deg, var(--ok), color-mix(in srgb, var(--ok) 50%, var(--accent))); animation: yr-onboarding-pop 600ms cubic-bezier(.34,1.56,.64,1); }
.yr-onboarding[data-reduced] *, .yr-onboarding[data-reduced] *::after { animation: none !important; transition: none !important; }
@container (max-width: 820px) {
  .yr-onboarding { grid-template-columns: 1fr; padding: 12px; }
  .yr-onboarding__side { position: static; }
  .yr-onboarding__steps { grid-template-columns: repeat(4, auto); overflow-x: auto; }
  .yr-onboarding__tools, .yr-onboarding__templates { grid-template-columns: 1fr; }
  .yr-onboarding__body { padding: 18px 16px; }
}
`;

const STEPS = ["Workspace", "Tools", "Team", "First agent"];
const USES = ["Sales", "Support", "Research", "Operations", "Marketing"];
const TOOLS = [
  { id: "mail", name: "Mail", note: "Read and draft email", tone: "var(--accent)" },
  { id: "cal", name: "Calendar", note: "Find time, prepare meetings", tone: "var(--ok)" },
  { id: "docs", name: "Docs", note: "Search shared files", tone: "var(--warn)" },
  { id: "chat", name: "Chat", note: "Post updates to channels", tone: "color-mix(in srgb, var(--accent) 50%, var(--danger))" },
  { id: "crm", name: "CRM", note: "Accounts and deals", tone: "var(--danger)" },
  { id: "tickets", name: "Tickets", note: "Support queue", tone: "var(--ink-dim)" },
];
const TEMPLATES = [
  { id: "triage", name: "Inbox triage", note: "Sorts mail and drafts replies", prompt: "Every morning, sort new mail into Urgent, Reply today and FYI. Draft replies for anything in Reply today, but never send without asking.", run: ["Reading 23 new emails", "3 urgent, 7 reply today, 13 FYI", "Drafted 7 replies, waiting for review"] },
  { id: "notes", name: "Meeting notes", note: "Summaries and follow-ups", prompt: "After each calendar meeting, write a five-line summary, list decisions and owners, and post it to the team channel.", run: ["Found 2 meetings today", "Summarised Fabrikam kickoff", "Posted notes with 4 follow-ups"] },
  { id: "renew", name: "Renewal outreach", note: "Watches renewals in the CRM", prompt: "Each Monday, list accounts renewing in the next 45 days, check their usage and open tickets, and draft a short renewal email per account.", run: ["Found 4 accounts renewing soon", "Checked usage for Contoso and Litware", "Drafted 4 emails, waiting for approval"] },
];
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function Onboarding({ company = "Northwind" }: { company?: string }) {
  useCss("onboarding", CSS);
  const reduced = useReducedMotion();
  const { notify } = useShell();
  const [step, setStep] = useState(0);
  const [reached, setReached] = useState(0);
  const [finished, setFinished] = useState(false);
  const [name, setName] = useState(company);
  const [uses, setUses] = useState<string[]>(["Sales"]);
  const [size, setSize] = useState("11-50");
  const [tools, setTools] = useState<Record<string, "off" | "busy" | "on">>({ mail: "on" });
  const [emails, setEmails] = useState<string[]>(["sam@northwind.test"]);
  const [draft, setDraft] = useState("");
  const [bad, setBad] = useState("");
  const [tpl, setTpl] = useState(TEMPLATES[0].id);
  const [agentName, setAgentName] = useState("Morning triage");
  const [prompt, setPrompt] = useState(TEMPLATES[0].prompt);
  const [run, setRun] = useState<string[] | null>(null);
  const [extra, setExtra] = useState<Record<string, boolean>>({});
  const timers = useRef<number[]>([]);
  useEffect(() => () => timers.current.forEach(clearTimeout), []);
  const later = (fn: () => void, ms: number) => { if (reduced) fn(); else timers.current.push(window.setTimeout(fn, ms)); };

  const template = TEMPLATES.find((t) => t.id === tpl)!;
  const connected = Object.values(tools).filter((v) => v === "on").length;
  const valid = [name.trim().length > 1 && uses.length > 0, connected > 0, emails.length > 0, agentName.trim().length > 0 && prompt.trim().length > 10];

  const go = (n: number) => { setStep(n); setReached((r) => Math.max(r, n)); };
  const connect = (id: string) => {
    if (tools[id] === "on") { setTools((t) => ({ ...t, [id]: "off" })); return; }
    setTools((t) => ({ ...t, [id]: "busy" }));
    later(() => setTools((t) => ({ ...t, [id]: "on" })), 900);
  };
  const addEmail = (raw: string) => {
    const list = raw.split(/[,\s]+/).map((s) => s.trim().toLowerCase()).filter(Boolean);
    const wrong = list.find((e) => !EMAIL.test(e));
    if (wrong) { setBad(`${wrong} is not a full email address`); setDraft(wrong); return; }
    setEmails((cur) => [...cur, ...list.filter((e) => !cur.includes(e))]);
    setDraft(""); setBad("");
  };
  const pickTpl = (id: string) => { const t = TEMPLATES.find((x) => x.id === id)!; setTpl(id); setPrompt(t.prompt); setAgentName(t.name); setRun(null); };
  const testRun = () => { setRun([]); template.run.forEach((line, i) => later(() => setRun((r) => [...(r ?? []), line]), 700 * (i + 1))); };
  const restart = () => { setFinished(false); setStep(0); setReached(0); setRun(null); setExtra({}); };

  const checklist = [
    { id: "ws", label: "Name your workspace", done: reached > 0, to: 0 },
    { id: "tools", label: "Connect a tool", done: connected > 0 && reached > 1, to: 1 },
    { id: "team", label: "Invite your team", done: reached > 2 && emails.length > 0, to: 2 },
    { id: "agent", label: "Create your first agent", done: finished, to: 3 },
    { id: "test", label: "Watch a test run", done: !!run && run.length === template.run.length, to: 3 },
    { id: "tour", label: "Take the two-minute tour", done: !!extra.tour, to: -1 },
  ];
  const doneCount = checklist.filter((c) => c.done).length;
  const R = 22, C = 2 * Math.PI * R;

  const body = finished ? (
    <div className="yr-onboarding__body yr-onboarding__done" key="done">
      <span className="yr-onboarding__badge" aria-hidden="true"><svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round"><path d="m5 12.5 4.5 4.5L19 7.5" /></svg></span>
      <h2>{name} is ready</h2>
      <p style={{ margin: 0, color: "var(--ink-dim)" }}>{connected} tools connected, {emails.length} invites sent, and {agentName} runs every morning.</p>
      <div style={{ display: "flex", gap: 8 }}>
        <button type="button" className="yr-onboarding__btn yr-onboarding__btn--primary" onClick={() => notify(`${agentName} is now on the Agents page`)}>Open {agentName}</button>
        <button type="button" className="yr-onboarding__btn" onClick={restart}>Start over</button>
      </div>
    </div>
  ) : (
    <div className="yr-onboarding__body" key={step}>
      {step === 0 && <>
        <h2>Set up your workspace</h2>
        <p>This is where your team and its agents work together.</p>
        <label className="yr-onboarding__field">Workspace name<input className="yr-onboarding__input" value={name} onChange={(e) => setName(e.target.value)} /></label>
        <div className="yr-onboarding__field"><span id="yr-ob-uses">What will you use it for?</span>
          <div className="yr-onboarding__chips" role="group" aria-labelledby="yr-ob-uses">
            {USES.map((u) => <button key={u} type="button" className="yr-onboarding__chip" aria-pressed={uses.includes(u)} onClick={() => setUses((l) => (l.includes(u) ? l.filter((x) => x !== u) : [...l, u]))}>{u}</button>)}
          </div></div>
        <div className="yr-onboarding__field"><span id="yr-ob-size">Team size</span>
          <div className="yr-onboarding__chips" role="radiogroup" aria-labelledby="yr-ob-size">
            {["1-10", "11-50", "51-200", "200+"].map((s) => <button key={s} type="button" role="radio" className="yr-onboarding__chip" aria-checked={size === s} onClick={() => setSize(s)}>{s}</button>)}
          </div></div>
      </>}
      {step === 1 && <>
        <h2>Connect your tools</h2>
        <p>Agents only see what you connect. You can change this any time.</p>
        <div className="yr-onboarding__tools">
          {TOOLS.map((t) => {
            const s = tools[t.id] ?? "off";
            return (
              <div key={t.id} className="yr-onboarding__tool" data-on={s === "on" ? "" : undefined}>
                <span className="yr-onboarding__mark" style={{ background: `color-mix(in srgb, ${t.tone} 18%, var(--surface))`, color: `color-mix(in srgb, ${t.tone} 75%, var(--ink))` }} aria-hidden="true">{t.name[0]}</span>
                <div><b>{t.name}</b><span>{t.note}</span></div>
                <button type="button" className={cx("yr-onboarding__btn", s === "on" && "yr-onboarding__btn--ok")} disabled={s === "busy"} aria-label={`${s === "on" ? "Disconnect" : "Connect"} ${t.name}`} onClick={() => connect(t.id)}>
                  {s === "busy" ? <><span className="yr-onboarding__spin" aria-hidden="true" />Connecting</> : s === "on" ? "Connected" : "Connect"}
                </button>
              </div>
            );
          })}
        </div>
      </>}
      {step === 2 && <>
        <h2>Invite your team</h2>
        <p>Teammates can share agents, briefs and approvals.</p>
        <label className="yr-onboarding__field">Email addresses
          <div className="yr-onboarding__emails">
            {emails.map((e) => <span key={e} className="yr-onboarding__email">{e}<button type="button" aria-label={`Remove ${e}`} onClick={() => setEmails((l) => l.filter((x) => x !== e))}>×</button></span>)}
            <input value={draft} placeholder={emails.length ? "Add another" : "name@company.com"} aria-invalid={!!bad}
              onChange={(e) => { setDraft(e.target.value); setBad(""); }}
              onKeyDown={(e) => {
                if ((e.key === "Enter" || e.key === "," || e.key === " ") && draft.trim()) { e.preventDefault(); addEmail(draft); }
                if (e.key === "Backspace" && !draft && emails.length) setEmails((l) => l.slice(0, -1));
              }}
              onBlur={() => draft.trim() && addEmail(draft)}
              onPaste={(e) => { e.preventDefault(); addEmail(draft + " " + e.clipboardData.getData("text")); }} />
          </div>
          <span className="yr-onboarding__hint" data-bad={bad ? "" : undefined} aria-live="polite">{bad || "Press Enter or comma after each address."}</span>
        </label>
        <div><button type="button" className="yr-onboarding__btn" onClick={() => { navigator.clipboard?.writeText(`https://app.northwind.test/join/${name.toLowerCase().replace(/\W+/g, "-")}`).catch(() => {}); notify("Invite link copied"); }}>Copy invite link</button></div>
      </>}
      {step === 3 && <>
        <h2>Create your first agent</h2>
        <p>Start from a template, then make the instructions your own.</p>
        <div className="yr-onboarding__templates" role="radiogroup" aria-label="Template">
          {TEMPLATES.map((t) => <button key={t.id} type="button" role="radio" aria-checked={tpl === t.id} className="yr-onboarding__tpl" onClick={() => pickTpl(t.id)}><b>{t.name}</b><span>{t.note}</span></button>)}
        </div>
        <label className="yr-onboarding__field">Agent name<input className="yr-onboarding__input" value={agentName} onChange={(e) => setAgentName(e.target.value)} /></label>
        <label className="yr-onboarding__field">Instructions<textarea className="yr-onboarding__input" value={prompt} onChange={(e) => setPrompt(e.target.value)} /></label>
        <div><button type="button" className="yr-onboarding__btn" onClick={testRun} disabled={!!run && run.length < template.run.length}>{run ? "Run test again" : "Test run"}</button></div>
        {run && <div className="yr-onboarding__out" role="log" aria-live="polite">{run.map((l) => <div key={l}>✓ {l}</div>)}{run.length < template.run.length && <div><span className="yr-onboarding__spin" style={{ display: "inline-block", verticalAlign: -2, marginRight: 6 }} />Working</div>}</div>}
      </>}
    </div>
  );

  return (
    <div className="yr-onboarding" data-reduced={reduced ? "" : undefined}>
      <section className="yr-onboarding__flow" aria-label="Setup">
        <ol className="yr-onboarding__steps">
          {STEPS.map((s, i) => (
            <li key={s}><button type="button" aria-current={!finished && step === i ? "step" : undefined} data-done={finished || i < reached ? "" : undefined}
              disabled={i > reached || finished} onClick={() => setStep(i)}>
              <span className="yr-onboarding__num">{finished || i < reached ? "✓" : i + 1}</span>{s}</button></li>
          ))}
        </ol>
        {body}
        {!finished && (
          <div className="yr-onboarding__foot">
            <span className="yr-onboarding__hint">Step {step + 1} of {STEPS.length}</span>
            <span className="yr-onboarding__spacer" />
            {step > 0 && <button type="button" className="yr-onboarding__btn yr-onboarding__btn--ghost" onClick={() => setStep(step - 1)}>Back</button>}
            {step > 0 && step < 3 && <button type="button" className="yr-onboarding__btn yr-onboarding__btn--ghost" onClick={() => go(step + 1)}>Skip</button>}
            {step < 3
              ? <button type="button" className="yr-onboarding__btn yr-onboarding__btn--primary" disabled={!valid[step]} onClick={() => go(step + 1)}>Continue</button>
              : <button type="button" className="yr-onboarding__btn yr-onboarding__btn--primary" disabled={!valid[3]} onClick={() => { setReached(4); setFinished(true); }}>Create agent</button>}
          </div>
        )}
      </section>

      <aside className="yr-onboarding__side" aria-label="Getting started">
        <h3>Getting started</h3>
        <div className="yr-onboarding__ringrow">
          <svg className="yr-onboarding__ring" width="56" height="56" viewBox="0 0 56 56" role="img" aria-label={`${doneCount} of ${checklist.length} done`}>
            <circle cx="28" cy="28" r={R} fill="none" stroke="var(--track)" strokeWidth="6" />
            <circle cx="28" cy="28" r={R} fill="none" stroke="var(--ok)" strokeWidth="6" strokeLinecap="round" strokeDasharray={C} strokeDashoffset={C * (1 - doneCount / checklist.length)} transform="rotate(-90 28 28)" />
            <text x="28" y="32" textAnchor="middle" style={{ fill: "var(--ink)", fontSize: 12, fontWeight: 600 }}>{doneCount}/{checklist.length}</text>
          </svg>
          <span>{doneCount === checklist.length ? "All done. Nice work." : `${checklist.length - doneCount} things left to try`}</span>
        </div>
        <ul className="yr-onboarding__check">
          {checklist.map((c) => (
            <li key={c.id} data-done={c.done ? "" : undefined}>
              <button type="button" onClick={() => { if (c.to >= 0 && c.to <= reached && !finished) setStep(c.to); else if (c.to < 0) { setExtra((x) => ({ ...x, tour: true })); notify("The tour opens over the workspace in the full app"); } }}>
                <span className="yr-onboarding__tick" aria-hidden="true">{c.done && <svg width="10" height="10" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="2.4"><path d="m2.5 6.2 2.3 2.3 4.7-5" /></svg>}</span>
                <span className="yr-onboarding__label">{c.label}<span style={{ position: "absolute", width: 1, height: 1, overflow: "hidden", clip: "rect(0 0 0 0)" }}>{c.done ? ", done" : ""}</span></span>
              </button>
            </li>
          ))}
        </ul>
      </aside>
    </div>
  );
}

export function Demo() {
  return <AppShell active="home" title="Welcome to Northwind"><Onboarding /></AppShell>;
}
