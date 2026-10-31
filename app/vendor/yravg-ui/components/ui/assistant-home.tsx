// AI assistant start page: greeting, a prompt box with tools, connected apps and suggestions; sending streams a reply.
import { useEffect, useRef, useState } from "react";
import { useCss, useReducedMotion } from "../_shared";
import { AppShell, Avatar, Icon, Menu, Tabs, k, useShell, type IconName } from "./app-shell";

const CSS = `
.yr-assistant-home { max-width: 760px; margin: 0 auto; padding: 44px 24px 48px; display: grid; gap: 26px; }
@media (max-width: 760px) { .yr-assistant-home { padding: 24px 14px 36px; } }
.yr-assistant-home__hello { display: grid; justify-items: center; gap: 6px; text-align: center; }
.yr-assistant-home__orb { position: relative; width: 52px; height: 52px; border-radius: 50%; margin-bottom: 8px; background: radial-gradient(circle at 35% 30%, color-mix(in srgb, var(--surface) 70%, transparent), transparent 45%), conic-gradient(from 0deg, var(--accent), color-mix(in srgb, var(--accent) 40%, var(--warn)), color-mix(in srgb, var(--ok) 60%, var(--accent)), var(--accent)); box-shadow: 0 10px 30px -10px color-mix(in srgb, var(--accent) 70%, transparent); animation: yr-assistant-home-spin 9s linear infinite; }
.yr-assistant-home__orb[data-busy] { animation-duration: 1.6s; }
@keyframes yr-assistant-home-spin { to { transform: rotate(360deg); } }
.yr-assistant-home h2 { margin: 0; font-size: 28px; letter-spacing: -.02em; }
.yr-assistant-home__hello p { margin: 0; color: var(--ink-dim); font-size: 15px; }
.yr-assistant-home__box { border: 1px solid var(--line); border-radius: 18px; background: var(--surface); box-shadow: 0 1px 2px color-mix(in srgb, var(--ink) 5%, transparent), 0 18px 40px -28px rgba(0,0,0,.35); transition: border-color 200ms, box-shadow 200ms; }
.yr-assistant-home__box:focus-within { border-color: color-mix(in srgb, var(--accent) 60%, var(--line)); box-shadow: 0 0 0 4px color-mix(in srgb, var(--accent) 14%, transparent), 0 18px 40px -28px rgba(0,0,0,.35); }
.yr-assistant-home__input { position: relative; padding: 14px 16px 4px; }
.yr-assistant-home__input textarea { display: block; width: 100%; min-height: 48px; max-height: 180px; resize: none; border: 0; outline: none; background: none; font-size: 15px; line-height: 1.5; color: var(--ink); }
.yr-assistant-home__ph { position: absolute; left: 16px; right: 16px; top: 14px; font-size: 15px; line-height: 1.5; color: var(--ink-faint); pointer-events: none; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; animation: yr-assistant-home-ph 520ms cubic-bezier(.22,1,.36,1); }
@keyframes yr-assistant-home-ph { from { opacity: 0; transform: translateY(8px); } }
.yr-assistant-home__files { display: flex; flex-wrap: wrap; gap: 6px; padding: 4px 14px 0; }
.yr-assistant-home__file { display: inline-flex; align-items: center; gap: 6px; height: 28px; padding: 0 4px 0 8px; border-radius: 8px; background: color-mix(in srgb, var(--ink) 5%, transparent); font-size: 12.5px; animation: yr-assistant-home-pop 360ms cubic-bezier(.34,1.56,.64,1); }
.yr-assistant-home__file button { display: grid; place-items: center; width: 20px; height: 20px; border: 0; border-radius: 6px; background: none; color: var(--ink-faint); cursor: pointer; }
.yr-assistant-home__file button:hover { color: var(--ink); background: color-mix(in srgb, var(--ink) 8%, transparent); }
@keyframes yr-assistant-home-pop { from { opacity: 0; transform: scale(.85); } }
.yr-assistant-home__tools { display: flex; align-items: center; flex-wrap: wrap; gap: 6px; padding: 8px 10px 10px; }
.yr-assistant-home__pill { display: inline-flex; align-items: center; gap: 6px; height: 30px; padding: 0 11px; border: 1px solid var(--line); border-radius: 99px; background: none; color: var(--ink-dim); font-size: 12.5px; cursor: pointer; transition: background 180ms, color 180ms, border-color 180ms; }
.yr-assistant-home__pill:hover { color: var(--ink); border-color: var(--line-strong); }
.yr-assistant-home__pill[aria-pressed=true] { color: var(--accent); border-color: color-mix(in srgb, var(--accent) 45%, transparent); background: color-mix(in srgb, var(--accent) 10%, transparent); }
.yr-assistant-home__model { height: 30px; border: 0; background: none; padding: 0 8px; border-radius: 8px; display: inline-flex; align-items: center; gap: 4px; font-size: 12.5px; color: var(--ink-dim); cursor: pointer; }
.yr-assistant-home__model:hover, .yr-assistant-home__model[aria-expanded=true] { background: color-mix(in srgb, var(--ink) 6%, transparent); color: var(--ink); }
.yr-assistant-home__grow { flex: 1; }
.yr-assistant-home__mic[aria-pressed=true] { color: var(--danger); background: color-mix(in srgb, var(--danger) 12%, transparent); animation: yr-assistant-home-pulse 1.4s ease-out infinite; }
@keyframes yr-assistant-home-pulse { 0% { box-shadow: 0 0 0 0 color-mix(in srgb, var(--danger) 40%, transparent); } 100% { box-shadow: 0 0 0 10px transparent; } }
.yr-assistant-home__send { display: grid; place-items: center; width: 34px; height: 34px; border: 0; border-radius: 50%; background: var(--accent); color: #fff; cursor: pointer; transition: transform 240ms cubic-bezier(.34,1.56,.64,1), opacity 200ms, background 160ms; }
.yr-assistant-home__send:hover:not(:disabled) { transform: scale(1.08); }
.yr-assistant-home__send:disabled { opacity: .35; cursor: default; }
.yr-assistant-home__send[data-stop] { background: var(--ink); color: var(--canvas); }
.yr-assistant-home__send[data-stop] i { width: 10px; height: 10px; border-radius: 2px; background: currentColor; }
.yr-assistant-home__answer { display: grid; gap: 12px; padding: 16px 18px; border: 1px solid var(--line); border-radius: 16px; animation: yr-app-shell-rise 520ms cubic-bezier(.22,1,.36,1); }
.yr-assistant-home__q { justify-self: end; max-width: 85%; padding: 8px 12px; border-radius: 14px 14px 4px 14px; background: color-mix(in srgb, var(--accent) 12%, var(--surface)); font-size: 14px; }
.yr-assistant-home__a { display: flex; gap: 10px; font-size: 14px; line-height: 1.6; color: var(--ink-dim); white-space: pre-wrap; }
.yr-assistant-home__a .yr-assistant-home__orb { flex: none; width: 24px; height: 24px; margin: 0; box-shadow: none; }
.yr-assistant-home__caret { display: inline-block; width: 7px; height: 15px; margin-left: 2px; vertical-align: -2px; border-radius: 2px; background: var(--accent); animation: yr-assistant-home-blink 1s steps(2) infinite; }
@keyframes yr-assistant-home-blink { 50% { opacity: 0; } }
.yr-assistant-home__used { display: flex; flex-wrap: wrap; gap: 6px; padding-left: 34px; font-size: 12px; color: var(--ink-faint); }
.yr-assistant-home__used span { display: inline-flex; align-items: center; gap: 4px; padding: 2px 8px; border-radius: 99px; background: color-mix(in srgb, var(--ink) 5%, transparent); }
.yr-assistant-home__sect { display: flex; align-items: center; justify-content: space-between; margin-bottom: 10px; }
.yr-assistant-home__sect h3 { margin: 0; font-size: 13px; font-weight: 600; color: var(--ink-dim); }
.yr-assistant-home__link { border: 0; background: none; padding: 4px 6px; border-radius: 6px; color: var(--accent); font-size: 12.5px; font-weight: 500; cursor: pointer; }
.yr-assistant-home__link:hover { background: color-mix(in srgb, var(--accent) 10%, transparent); }
.yr-assistant-home__apps { display: flex; flex-wrap: wrap; gap: 8px; }
.yr-assistant-home__app { display: inline-flex; align-items: center; gap: 8px; height: 36px; padding: 0 12px 0 6px; border: 1px solid var(--line); border-radius: 10px; background: var(--surface); font-size: 13px; cursor: pointer; transition: border-color 160ms, transform 200ms cubic-bezier(.22,1,.36,1), opacity 200ms; }
.yr-assistant-home__app:hover { border-color: var(--line-strong); transform: translateY(-1px); }
.yr-assistant-home__app[aria-pressed=false] { opacity: .65; }
.yr-assistant-home__dot { width: 7px; height: 7px; border-radius: 50%; background: var(--ink-off); transition: background 200ms; }
.yr-assistant-home__app[aria-pressed=true] .yr-assistant-home__dot { background: var(--ok); box-shadow: 0 0 0 3px color-mix(in srgb, var(--ok) 20%, transparent); }
.yr-assistant-home__app[data-busy] .yr-assistant-home__dot { background: var(--warn); animation: yr-assistant-home-blink .8s steps(2) infinite; }
.yr-assistant-home__ideas { display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 10px; margin-top: 12px; }
.yr-assistant-home__idea { display: flex; gap: 12px; padding: 14px; border: 1px solid var(--line); border-radius: 14px; background: var(--surface); text-align: left; cursor: pointer; transition: transform 260ms cubic-bezier(.22,1,.36,1), border-color 160ms, box-shadow 260ms; animation: yr-app-shell-rise 480ms cubic-bezier(.22,1,.36,1) both; }
.yr-assistant-home__idea:hover { transform: translateY(-2px); border-color: var(--line-strong); box-shadow: 0 14px 26px -18px rgba(0,0,0,.4); }
.yr-assistant-home__idea > span:first-child { flex: none; display: grid; place-items: center; width: 32px; height: 32px; border-radius: 10px; background: color-mix(in srgb, var(--accent) 12%, transparent); color: var(--accent); }
.yr-assistant-home__idea b { display: block; font-size: 13.5px; font-weight: 500; }
.yr-assistant-home__idea small { display: block; margin-top: 2px; font-size: 12.5px; color: var(--ink-faint); }
`;

const HINTS = ["Summarize this week's customer calls", "Draft the agenda for Q4 planning", "Compare the two pricing models", "Find files Lena shared this month"];
const MODELS = [{ id: "fast", label: "Atlas Fast", hint: "quick" }, { id: "pro", label: "Atlas Pro", hint: "balanced" }, { id: "deep", label: "Atlas Reasoning", hint: "thorough" }];
const APPS = ["Northwind Drive", "Calendar", "Mail", "Tracker", "Team chat", "CRM"];
const IDEAS: { cat: string; icon: IconName; title: string; text: string }[] = [
  { cat: "write", icon: "file", title: "Write a launch update", text: "A short note for the team on the Atlas launch status" },
  { cat: "analyze", icon: "chart", title: "Explain the revenue dip", text: "Look at last month's numbers by channel" },
  { cat: "plan", icon: "clock", title: "Plan next week", text: "Turn open tasks and meetings into a schedule" },
  { cat: "write", icon: "inbox", title: "Reply to open threads", text: "Draft answers to the five oldest emails" },
  { cat: "analyze", icon: "users", title: "Who needs follow-up", text: "Accounts with no contact in 30 days" },
  { cat: "plan", icon: "folder", title: "Tidy the Marketing folder", text: "Suggest names, owners and what to archive" },
];

export function AssistantHome() {
  useCss("assistant-home", CSS);
  const reduced = useReducedMotion();
  const { navigate, notify } = useShell();
  const box = useRef<HTMLTextAreaElement>(null);
  const upload = useRef<HTMLInputElement>(null);
  const [text, setText] = useState("");
  const [hint, setHint] = useState(0);
  const [files, setFiles] = useState<string[]>([]);
  const [web, setWeb] = useState(true);
  const [deep, setDeep] = useState(false);
  const [model, setModel] = useState("pro");
  const [mic, setMic] = useState(false);
  const [asked, setAsked] = useState<string | null>(null);
  const [reply, setReply] = useState("");
  const [streaming, setStreaming] = useState(false);
  const [apps, setApps] = useState<Record<string, "on" | "off" | "busy">>({ "Northwind Drive": "on", Calendar: "on", Mail: "on", Tracker: "off", "Team chat": "on", CRM: "off" });
  const [cat, setCat] = useState("all");
  const hour = new Date().getHours();

  useEffect(() => {
    if (reduced) return;
    const t = setInterval(() => setHint((h) => (h + 1) % HINTS.length), 3200);
    return () => clearInterval(t);
  }, [reduced]);
  useEffect(() => {
    const el = box.current!;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  }, [text]);
  // Dictation: words arrive one by one while the mic is on.
  useEffect(() => {
    if (!mic) return;
    const words = "Plan the onboarding emails for next week and list who should review them".split(" ");
    let i = 0;
    const t = setInterval(() => {
      const w = words[i];
      setText((s) => (s && !s.endsWith(" ") ? `${s} ${w}` : s + w));
      if (++i === words.length) setMic(false);
    }, 180);
    return () => clearInterval(t);
  }, [mic]);
  useEffect(() => {
    if (!streaming || !asked) return;
    const words = answerFor(asked, web, files.length).split(/(?<= )/);
    if (reduced) { setReply(words.join("")); setStreaming(false); return; }
    let i = 0;
    const t = setInterval(() => {
      const w = words[i];
      setReply((r) => r + w);
      if (++i === words.length) { clearInterval(t); setStreaming(false); }
    }, 40);
    return () => clearInterval(t);
  }, [streaming]); // eslint-disable-line react-hooks/exhaustive-deps

  const send = () => {
    if (streaming) return setStreaming(false);
    const q = text.trim();
    if (!q) return;
    setMic(false);
    setAsked(q);
    setReply("");
    setStreaming(true);
    setText("");
  };
  const toggleApp = (a: string) => {
    if (apps[a] === "busy") return;
    if (apps[a] === "on") { setApps((s) => ({ ...s, [a]: "off" })); return notify(`${a} disconnected`, () => setApps((s) => ({ ...s, [a]: "on" }))); }
    setApps((s) => ({ ...s, [a]: "busy" }));
    setTimeout(() => { setApps((s) => ({ ...s, [a]: "on" })); notify(`${a} connected`); }, 1100);
  };
  const ideas = IDEAS.filter((i) => cat === "all" || i.cat === cat);
  const connected = APPS.filter((a) => apps[a] === "on").length;

  return (
    <div className={`yr-assistant-home ${k("enter")}`}>
      <div className="yr-assistant-home__hello">
        <span className="yr-assistant-home__orb" data-busy={streaming || undefined} aria-hidden="true" />
        <h2>Good {hour < 12 ? "morning" : hour < 18 ? "afternoon" : "evening"}, Maya</h2>
        <p>What should Atlas work on?</p>
      </div>

      <form className="yr-assistant-home__box" onSubmit={(e) => { e.preventDefault(); send(); }}>
        <div className="yr-assistant-home__input">
          {!text && <span key={hint} className="yr-assistant-home__ph" aria-hidden="true">{HINTS[hint]}</span>}
          <textarea ref={box} rows={2} value={text} onChange={(e) => setText(e.target.value)} aria-label="Message Atlas"
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } }} />
        </div>
        {files.length > 0 && (
          <div className="yr-assistant-home__files">
            {files.map((f) => (
              <span key={f} className="yr-assistant-home__file"><Icon name="file" size={13} />{f}
                <button type="button" aria-label={`Remove ${f}`} onClick={() => setFiles((l) => l.filter((x) => x !== f))}><Icon name="x" size={12} /></button>
              </span>
            ))}
          </div>
        )}
        <div className="yr-assistant-home__tools">
          <Menu label="Attach" iconOnly triggerClass={k("iconbtn")} trigger={<Icon name="clip" />} side="bottom"
            items={[{ id: "upload", label: "Upload from computer", icon: "upload" }, { id: "files", label: "Launch plan from Files", icon: "folder" }, { id: "link", label: "Paste a link", icon: "link" }]}
            onSelect={(id) => {
              if (id === "upload") upload.current?.click();
              else { const name = id === "files" ? "Launch plan" : "northwind.test/launch"; setFiles((l) => (l.includes(name) ? l : [...l, name])); }
            }} />
          <input ref={upload} type="file" multiple hidden onChange={(e) => { const names = [...(e.target.files ?? [])].map((f) => f.name); setFiles((l) => [...new Set([...l, ...names])]); e.target.value = ""; }} />
          <button type="button" className="yr-assistant-home__pill" aria-pressed={web} onClick={() => setWeb(!web)}><Icon name="globe" size={14} />Web search</button>
          <button type="button" className="yr-assistant-home__pill" aria-pressed={deep} onClick={() => setDeep(!deep)}><Icon name="spark" size={14} />Deep research</button>
          <span className="yr-assistant-home__grow" />
          <Menu label="Model" items={MODELS} value={model} onSelect={setModel} align="end" triggerClass="yr-assistant-home__model"
            trigger={<>{MODELS.find((m) => m.id === model)!.label}<Icon name="chevron" size={13} /></>} />
          <button type="button" className={`${k("iconbtn")} yr-assistant-home__mic`} aria-pressed={mic} aria-label={mic ? "Stop dictation" : "Dictate"} onClick={() => setMic(!mic)}><Icon name="mic" /></button>
          <button type="submit" className="yr-assistant-home__send" data-stop={streaming || undefined} disabled={!streaming && !text.trim()} aria-label={streaming ? "Stop answer" : "Send"}>
            {streaming ? <i /> : <Icon name="up" />}
          </button>
        </div>
      </form>

      {asked && (
        <section key={asked} className="yr-assistant-home__answer" aria-label="Answer" aria-busy={streaming}>
          <div className="yr-assistant-home__q">{asked}</div>
          <div className="yr-assistant-home__a">
            <span className="yr-assistant-home__orb" data-busy={streaming || undefined} aria-hidden="true" />
            <div aria-live="polite">{reply}{streaming && <span className="yr-assistant-home__caret" />}</div>
          </div>
          {!streaming && (
            <div className="yr-assistant-home__used">
              <span><Icon name="spark" size={12} />{MODELS.find((m) => m.id === model)!.label}</span>
              {web && <span><Icon name="globe" size={12} />3 web pages</span>}
              <span><Icon name="folder" size={12} />{connected} apps</span>
              <button type="button" className="yr-assistant-home__link" onClick={() => { setAsked(null); box.current?.focus(); }}>New chat</button>
            </div>
          )}
        </section>
      )}

      <section aria-label="Connected apps">
        <div className="yr-assistant-home__sect">
          <h3>Connected apps · {connected} of {APPS.length}</h3>
          <button type="button" className="yr-assistant-home__link" onClick={() => navigate("integrations")}>Manage</button>
        </div>
        <div className="yr-assistant-home__apps">
          {APPS.map((a) => (
            <button key={a} type="button" className="yr-assistant-home__app" aria-pressed={apps[a] === "on"} data-busy={apps[a] === "busy" || undefined}
              title={apps[a] === "on" ? `Disconnect ${a}` : `Connect ${a}`} onClick={() => toggleApp(a)}>
              <Avatar name={a} square size={24} letter={a[0]} />{a}<span className="yr-assistant-home__dot" />
              <span className={k("sr")}>{apps[a] === "busy" ? "connecting" : apps[a] === "on" ? "connected" : "not connected"}</span>
            </button>
          ))}
        </div>
      </section>

      <section aria-label="Suggestions">
        <Tabs label="Suggestion type" value={cat} onChange={setCat}
          tabs={[{ id: "all", label: "For you" }, { id: "write", label: "Write" }, { id: "analyze", label: "Analyze" }, { id: "plan", label: "Plan" }]} />
        <div key={cat} className="yr-assistant-home__ideas">
          {ideas.map((i, n) => (
            <button key={i.title} type="button" className="yr-assistant-home__idea" style={{ animationDelay: `${n * 50}ms` }}
              onClick={() => { setText(`${i.title}: ${i.text[0].toLowerCase()}${i.text.slice(1)}`); box.current?.focus(); }}>
              <span><Icon name={i.icon} /></span>
              <span><b>{i.title}</b><small>{i.text}</small></span>
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}

function answerFor(q: string, web: boolean, files: number) {
  return `Here is a first pass at “${q}”.\n\n• I read ${files ? `the ${files} attached file${files > 1 ? "s" : ""} and ` : ""}the latest notes in Northwind Drive${web ? ", plus three recent web pages" : ""}.\n• The main open question is timing: two owners have not confirmed their dates.\n• Next step: I can turn this into a checklist and share it with Lena and Omar.`;
}

export function Demo() {
  return (
    <AppShell active="assistant" title="Assistant">
      <AssistantHome />
    </AppShell>
  );
}
