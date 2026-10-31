// Assistant workspace: sidebar with chats and projects, a welcome screen, streamed replies, all driven by its own chat composer.
import { useEffect, useRef, useState } from "react";
import { useCss, useReducedMotion } from "../_shared";

const CSS = `
.yr-ai-workspace { font-family: var(--font); color: var(--ink); background: var(--canvas); border: 1px solid var(--line); border-radius: 20px; max-width: 1180px; height: 720px;
  display: grid; grid-template-columns: 260px 1fr; overflow: hidden; position: relative; }
.yr-ai-workspace button:focus-visible, .yr-ai-workspace textarea:focus-visible, .yr-ai-workspace input:focus-visible, .yr-ai-workspace [role="option"]:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.yr-ai-workspace__side { background: var(--surface); border-right: 1px solid var(--line); display: grid; grid-template-rows: auto auto 1fr auto; gap: 6px; padding: 14px 10px; min-height: 0; }
.yr-ai-workspace__brand { display: flex; align-items: center; gap: 10px; padding: 4px 8px 10px; font-weight: 650; font-size: 15px; }
.yr-ai-workspace__logo { width: 28px; height: 28px; border-radius: 9px; display: grid; place-items: center; color: #fff; font-weight: 700; font-size: 14px;
  background: linear-gradient(135deg, var(--accent), color-mix(in srgb, var(--accent) 40%, #b14bd6)); }
.yr-ai-workspace__new { all: unset; box-sizing: border-box; cursor: pointer; display: flex; align-items: center; gap: 8px; padding: 9px 12px; border-radius: 11px; font-size: 13px; font-weight: 550; border: 1px solid var(--line);
  transition: background 160ms ease, transform 160ms cubic-bezier(.34,1.56,.64,1); }
.yr-ai-workspace__new:hover { background: color-mix(in srgb, var(--ink) 5%, transparent); }
.yr-ai-workspace__new:active { transform: scale(.97); }
.yr-ai-workspace__nav { overflow: auto; display: grid; align-content: start; gap: 2px; min-height: 0; }
.yr-ai-workspace__group { font-size: 11px; letter-spacing: .08em; text-transform: uppercase; color: var(--ink-faint); padding: 12px 10px 6px; }
.yr-ai-workspace__link { all: unset; box-sizing: border-box; cursor: pointer; display: flex; align-items: center; gap: 9px; padding: 8px 10px; border-radius: 9px; font-size: 13px; color: var(--ink-dim);
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis; transition: background 160ms ease, color 160ms ease; animation: yr-ai-workspace-in 360ms cubic-bezier(.22,1,.36,1) both; }
.yr-ai-workspace__link:hover { background: color-mix(in srgb, var(--ink) 5%, transparent); color: var(--ink); }
.yr-ai-workspace__link[aria-current="page"] { background: color-mix(in srgb, var(--accent) 13%, transparent); color: var(--ink); }
.yr-ai-workspace__dot { width: 8px; height: 8px; border-radius: 3px; flex: none; }
.yr-ai-workspace__me { display: flex; align-items: center; gap: 10px; padding: 10px; border-top: 1px solid var(--line); font-size: 13px; }
.yr-ai-workspace__avatar { width: 28px; height: 28px; border-radius: 50%; display: grid; place-items: center; font-size: 11px; font-weight: 650; color: #fff; background: #3a8fb7; flex: none; }
.yr-ai-workspace__main { display: grid; grid-template-rows: auto 1fr auto; min-height: 0; min-width: 0; }
.yr-ai-workspace__top { display: flex; align-items: center; gap: 10px; padding: 12px 20px; border-bottom: 1px solid var(--line); font-size: 14px; font-weight: 600; min-height: 28px; }
.yr-ai-workspace__menu { all: unset; cursor: pointer; display: none; width: 32px; height: 32px; border-radius: 9px; place-items: center; }
.yr-ai-workspace__scroll { overflow: auto; min-height: 0; padding: 24px 20px; }
.yr-ai-workspace__col { max-width: 720px; margin: 0 auto; display: grid; gap: 18px; }
.yr-ai-workspace__welcome { display: grid; gap: 22px; justify-items: center; text-align: center; padding-top: 48px; }
.yr-ai-workspace__orb { width: 64px; height: 64px; border-radius: 22px; background: conic-gradient(from 0deg, var(--accent), color-mix(in srgb, var(--accent) 30%, #b14bd6), color-mix(in srgb, var(--accent) 40%, var(--ok)), var(--accent));
  animation: yr-ai-workspace-spin 8s linear infinite; box-shadow: 0 20px 40px -20px var(--accent); }
.yr-ai-workspace__hello { font-size: 28px; font-weight: 650; letter-spacing: -.02em; margin: 0; }
.yr-ai-workspace__suggest { display: grid; grid-template-columns: repeat(2, minmax(0,1fr)); gap: 10px; width: 100%; }
.yr-ai-workspace__card { all: unset; box-sizing: border-box; cursor: pointer; text-align: left; padding: 14px 16px; border-radius: 14px; border: 1px solid var(--line); background: var(--surface); display: grid; gap: 4px;
  animation: yr-ai-workspace-in 520ms cubic-bezier(.22,1,.36,1) both; transition: transform 200ms cubic-bezier(.34,1.56,.64,1), border-color 200ms ease, box-shadow 200ms ease; }
.yr-ai-workspace__card:hover { transform: translateY(-2px); border-color: var(--line-strong); box-shadow: 0 14px 28px -20px rgba(0,0,0,.45); }
.yr-ai-workspace__card b { font-size: 13px; font-weight: 600; }
.yr-ai-workspace__card span { font-size: 12px; color: var(--ink-dim); }
.yr-ai-workspace__msg { display: flex; gap: 12px; animation: yr-ai-workspace-in 420ms cubic-bezier(.22,1,.36,1) both; }
.yr-ai-workspace__msg[data-role="user"] { justify-content: flex-end; }
.yr-ai-workspace__bubble { font-size: 14px; line-height: 1.6; white-space: pre-wrap; min-width: 0; }
.yr-ai-workspace__msg[data-role="user"] .yr-ai-workspace__bubble { background: color-mix(in srgb, var(--accent) 14%, var(--surface)); padding: 10px 14px; border-radius: 16px 16px 4px 16px; max-width: 80%; }
.yr-ai-workspace__files { display: flex; gap: 6px; flex-wrap: wrap; margin-bottom: 6px; }
.yr-ai-workspace__file { font-size: 12px; padding: 3px 8px; border-radius: 7px; background: var(--surface); border: 1px solid var(--line); color: var(--ink-dim); display: inline-flex; gap: 6px; align-items: center; }
.yr-ai-workspace__caret { display: inline-block; width: 7px; height: 1.05em; vertical-align: -2px; margin-left: 2px; border-radius: 2px; background: var(--accent); animation: yr-ai-workspace-blink 900ms steps(2) infinite; }
.yr-ai-workspace__thinking { display: inline-flex; gap: 4px; padding: 8px 0; }
.yr-ai-workspace__thinking i { width: 6px; height: 6px; border-radius: 50%; background: var(--ink-faint); animation: yr-ai-workspace-bounce 1s ease-in-out infinite; }
.yr-ai-workspace__thinking i:nth-child(2) { animation-delay: 150ms; } .yr-ai-workspace__thinking i:nth-child(3) { animation-delay: 300ms; }
.yr-ai-workspace__foot { padding: 0 20px 16px; }
.yr-ai-workspace__composer { max-width: 720px; margin: 0 auto; border: 1px solid var(--line-strong); border-radius: 18px; background: var(--surface); padding: 10px 10px 8px 14px; display: grid; gap: 6px;
  box-shadow: 0 16px 32px -24px rgba(0,0,0,.5); transition: border-color 200ms ease, box-shadow 200ms ease; }
.yr-ai-workspace__composer:focus-within { border-color: var(--accent); box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 20%, transparent), 0 16px 32px -24px rgba(0,0,0,.5); }
.yr-ai-workspace__ta { all: unset; font-size: 14px; line-height: 1.5; color: var(--ink); resize: none; min-height: 22px; max-height: 160px; overflow: auto; white-space: pre-wrap; padding: 4px 0; }
.yr-ai-workspace__ta::placeholder { color: var(--ink-faint); }
.yr-ai-workspace__row { display: flex; align-items: center; gap: 6px; }
.yr-ai-workspace__icon { all: unset; cursor: pointer; width: 32px; height: 32px; border-radius: 10px; display: grid; place-items: center; color: var(--ink-dim); transition: background 160ms ease, color 160ms ease, transform 160ms cubic-bezier(.34,1.56,.64,1); }
.yr-ai-workspace__icon:hover { background: color-mix(in srgb, var(--ink) 6%, transparent); color: var(--ink); }
.yr-ai-workspace__icon:active { transform: scale(.92); }
.yr-ai-workspace__send { background: var(--ink); color: var(--canvas); margin-left: auto; }
.yr-ai-workspace__send:hover { background: var(--ink); color: var(--canvas); transform: scale(1.05); }
.yr-ai-workspace__send[disabled] { opacity: .3; cursor: default; transform: none; }
.yr-ai-workspace__model { position: relative; }
.yr-ai-workspace__model > button { all: unset; cursor: pointer; font-size: 12px; color: var(--ink-dim); padding: 6px 9px; border-radius: 9px; display: inline-flex; gap: 6px; align-items: center; }
.yr-ai-workspace__model > button:hover { background: color-mix(in srgb, var(--ink) 6%, transparent); }
.yr-ai-workspace__list { position: absolute; bottom: calc(100% + 6px); left: 0; width: 230px; margin: 0; padding: 6px; list-style: none; background: var(--surface); border: 1px solid var(--line); border-radius: 12px; z-index: 5;
  box-shadow: 0 20px 40px -20px rgba(0,0,0,.5); transform-origin: bottom left; animation: yr-ai-workspace-pop 220ms cubic-bezier(.34,1.56,.64,1) both; }
.yr-ai-workspace__list li { padding: 8px 10px; border-radius: 8px; cursor: pointer; display: grid; gap: 2px; font-size: 13px; }
.yr-ai-workspace__list li span { font-size: 11px; color: var(--ink-faint); }
.yr-ai-workspace__list li:hover, .yr-ai-workspace__list li:focus { background: color-mix(in srgb, var(--ink) 6%, transparent); outline: none; }
.yr-ai-workspace__list li[aria-selected="true"] { color: var(--accent); }
.yr-ai-workspace__chips { display: flex; gap: 6px; flex-wrap: wrap; }
.yr-ai-workspace__chip { font-size: 12px; display: inline-flex; gap: 6px; align-items: center; padding: 4px 4px 4px 9px; border-radius: 8px; background: color-mix(in srgb, var(--ink) 6%, transparent); animation: yr-ai-workspace-pop 240ms cubic-bezier(.34,1.56,.64,1) both; }
.yr-ai-workspace__chip button { all: unset; cursor: pointer; width: 18px; height: 18px; border-radius: 5px; display: grid; place-items: center; color: var(--ink-dim); }
.yr-ai-workspace__hint { font-size: 11px; color: var(--ink-faint); text-align: center; margin-top: 8px; }
.yr-ai-workspace__grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 12px; }
.yr-ai-workspace__project { all: unset; box-sizing: border-box; cursor: pointer; padding: 16px; border-radius: 14px; border: 1px solid var(--line); background: var(--surface); display: grid; gap: 10px;
  animation: yr-ai-workspace-in 480ms cubic-bezier(.22,1,.36,1) both; transition: transform 200ms cubic-bezier(.34,1.56,.64,1), box-shadow 200ms ease; }
.yr-ai-workspace__project:hover { transform: translateY(-3px); box-shadow: 0 16px 30px -20px rgba(0,0,0,.5); }
.yr-ai-workspace__mark { width: 34px; height: 34px; border-radius: 10px; display: grid; place-items: center; color: #fff; font-weight: 700; }
.yr-ai-workspace__muted { font-size: 13px; color: var(--ink-dim); }
.yr-ai-workspace__input { font: inherit; font-size: 14px; color: var(--ink); background: var(--surface); border: 1px solid var(--accent); border-radius: 12px; padding: 12px 14px; }
@keyframes yr-ai-workspace-in { from { opacity: 0; transform: translateY(8px); } }
@keyframes yr-ai-workspace-pop { from { opacity: 0; transform: scale(.92); } }
@keyframes yr-ai-workspace-spin { to { transform: rotate(360deg); } }
@keyframes yr-ai-workspace-blink { 50% { opacity: 0; } }
@keyframes yr-ai-workspace-bounce { 50% { transform: translateY(-4px); opacity: .5; } }
.yr-ai-workspace[data-reduced] * { animation: none !important; transition: none !important; }
@media (max-width: 760px) {
  .yr-ai-workspace { grid-template-columns: 1fr; height: 700px; }
  .yr-ai-workspace__side { position: absolute; inset: 0 auto 0 0; width: 260px; z-index: 10; transform: translateX(-105%); transition: transform 360ms cubic-bezier(.22,1,.36,1); box-shadow: 20px 0 40px -20px rgba(0,0,0,.5); }
  .yr-ai-workspace[data-nav] .yr-ai-workspace__side { transform: none; }
  .yr-ai-workspace__menu { display: grid; }
  .yr-ai-workspace__suggest { grid-template-columns: 1fr; }
  .yr-ai-workspace__welcome { padding-top: 16px; }
}
`;

type Msg = { id: number; role: "user" | "assistant"; text: string; files?: string[] };
type Chat = { id: string; title: string; project?: string; messages: Msg[] };
type Project = { id: string; name: string; about: string; color: string };
type View = { kind: "chat"; id: string } | { kind: "projects" } | { kind: "project"; id: string };

const MODELS = [
  { key: "swift", name: "Atlas Swift", note: "Fast answers for everyday work" },
  { key: "deep", name: "Atlas Deep", note: "Careful reasoning for hard problems" },
  { key: "draft", name: "Atlas Draft", note: "Long-form writing and editing" },
];

const I = {
  plus: "M12 5v14M5 12h14", clip: "M8 12V7a4 4 0 0 1 8 0v8a6 6 0 0 1-12 0V9", up: "M12 19V5M6 11l6-6 6 6", stop: "M7 7h10v10H7z",
  chat: "M4 5h16v11H8l-4 4z", folder: "M3 6h6l2 2h10v11H3z", menu: "M4 7h16M4 12h16M4 17h16", x: "m6 6 12 12M18 6 6 18", down: "m6 9 6 6 6-6",
};
const Svg = ({ d, size = 16 }: { d: string; size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>
);

export type ChatComposerProps = { onSend: (text: string, files: string[]) => void; onStop: () => void; streaming: boolean; model: string; onModel: (key: string) => void; placeholder?: string };

/** The composer: auto-growing input, file chips, a model menu, and send that turns into stop while a reply streams. */
export function ChatComposer({ onSend, onStop, streaming, model, onModel, placeholder = "Ask Atlas anything" }: ChatComposerProps) {
  const [text, setText] = useState("");
  const [files, setFiles] = useState<string[]>([]);
  const [menu, setMenu] = useState(false);
  const ta = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const opts = useRef<(HTMLLIElement | null)[]>([]);
  const current = MODELS.find((m) => m.key === model) ?? MODELS[0];

  useEffect(() => { const el = ta.current; if (el) { el.style.height = "auto"; el.style.height = `${el.scrollHeight}px`; } }, [text]);
  useEffect(() => {
    if (!menu) return;
    opts.current[MODELS.findIndex((m) => m.key === model)]?.focus();
    const out = (e: PointerEvent) => { if (!menuRef.current?.contains(e.target as Node)) setMenu(false); };
    document.addEventListener("pointerdown", out);
    return () => document.removeEventListener("pointerdown", out);
  }, [menu]); // eslint-disable-line react-hooks/exhaustive-deps

  const send = () => {
    if (streaming || (!text.trim() && !files.length)) return;
    onSend(text.trim(), files);
    setText(""); setFiles([]);
    ta.current?.focus();
  };
  const choose = (k: string) => { onModel(k); setMenu(false); menuRef.current?.querySelector("button")?.focus(); };
  const onMenuKey = (e: React.KeyboardEvent, i: number) => {
    if (e.key === "Escape") { e.preventDefault(); setMenu(false); menuRef.current?.querySelector("button")?.focus(); }
    else if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); opts.current[(i + (e.key === "ArrowDown" ? 1 : -1) + MODELS.length) % MODELS.length]?.focus(); }
    else if (e.key === "Enter" || e.key === " ") { e.preventDefault(); choose(MODELS[i].key); }
  };

  return (
    <div className="yr-ai-workspace__composer">
      {!!files.length && (
        <div className="yr-ai-workspace__chips">
          {files.map((f) => (
            <span key={f} className="yr-ai-workspace__chip">{f}<button aria-label={`Remove ${f}`} onClick={() => setFiles((fs) => fs.filter((x) => x !== f))}><Svg d={I.x} size={12} /></button></span>
          ))}
        </div>
      )}
      <textarea ref={ta} className="yr-ai-workspace__ta" rows={1} value={text} placeholder={placeholder} aria-label="Message"
        onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(); } }} />
      <div className="yr-ai-workspace__row">
        <input ref={fileRef} type="file" multiple hidden onChange={(e) => { const n = Array.from(e.target.files ?? []).map((f) => f.name); setFiles((fs) => [...new Set([...fs, ...n])]); e.target.value = ""; }} />
        <button className="yr-ai-workspace__icon" aria-label="Attach files" onClick={() => fileRef.current?.click()}><Svg d={I.clip} /></button>
        <div className="yr-ai-workspace__model" ref={menuRef}>
          <button aria-haspopup="listbox" aria-expanded={menu} onClick={() => setMenu((m) => !m)} onKeyDown={(e) => { if (e.key === "ArrowUp" || e.key === "ArrowDown") { e.preventDefault(); setMenu(true); } }}>
            {current.name}<Svg d={I.down} size={12} />
          </button>
          {menu && (
            <ul className="yr-ai-workspace__list" role="listbox" aria-label="Model">
              {MODELS.map((m, i) => (
                <li key={m.key} ref={(el) => { opts.current[i] = el; }} role="option" tabIndex={-1} aria-selected={m.key === model} onClick={() => choose(m.key)} onKeyDown={(e) => onMenuKey(e, i)}>
                  {m.name}<span>{m.note}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
        {streaming ? (
          <button className="yr-ai-workspace__icon yr-ai-workspace__send" aria-label="Stop reply" onClick={onStop}><Svg d={I.stop} /></button>
        ) : (
          <button className="yr-ai-workspace__icon yr-ai-workspace__send" aria-label="Send message" disabled={!text.trim() && !files.length} onClick={send}><Svg d={I.up} /></button>
        )}
      </div>
    </div>
  );
}

const REPLIES = [
  "Here is a short plan to get this moving:\n\n1. Agree on the goal and one number that shows progress.\n2. List the three riskiest assumptions and test the biggest first.\n3. Share a draft by Thursday so feedback lands before the review.\n\nWant me to turn this into a checklist for the team?",
  "Good question. The quickest way to compare the options is a simple table: cost per month, setup time and who owns it. From what you described, the second option wins on setup time, while the first is cheaper after six months.",
  "Done. I tightened the wording, cut it from 240 to 150 words and moved the ask to the first line so readers see it straight away. The tone is friendly but direct.",
];

export type AiWorkspaceProps = { user: string; projects: Project[]; chats: Chat[]; autoplay?: string };

export function AiWorkspace({ user, projects: initialProjects, chats: initialChats, autoplay }: AiWorkspaceProps) {
  useCss("ai-workspace", CSS);
  const reduced = useReducedMotion();
  const [projects, setProjects] = useState(initialProjects);
  const [chats, setChats] = useState<Chat[]>([{ id: "new", title: "New chat", messages: [] }, ...initialChats]);
  const [view, setView] = useState<View>({ kind: "chat", id: "new" });
  const [model, setModel] = useState("swift");
  const [streamId, setStreamId] = useState<number | null>(null);
  const [nav, setNav] = useState(false);
  const [naming, setNaming] = useState(false);
  const timer = useRef<ReturnType<typeof setInterval>>(undefined);
  const wait = useRef<ReturnType<typeof setTimeout>>(undefined);
  const scroll = useRef<HTMLDivElement>(null);
  const turn = useRef(0);

  const chat = view.kind === "chat" ? chats.find((c) => c.id === view.id) : undefined;
  const go = (v: View) => { setView(v); setNav(false); };
  const patchChat = (id: string, fn: (c: Chat) => Chat) => setChats((cs) => cs.map((c) => (c.id === id ? fn(c) : c)));

  const stop = () => { clearTimeout(wait.current); clearInterval(timer.current); setStreamId(null); };
  useEffect(() => () => { clearTimeout(wait.current); clearInterval(timer.current); }, []);

  const send = (text: string, files: string[]) => {
    // Sending from a project page starts a new chat inside that project.
    const into: Chat = chat ?? { id: `p${Date.now()}`, title: "New chat", project: project?.id, messages: [] };
    if (!chat) setChats((cs) => [cs[0], into, ...cs.slice(1)]);
    const id = Date.now();
    const reply = REPLIES[turn.current++ % REPLIES.length];
    const words = reply.split(/(\s+)/);
    const title = into.messages.length ? into.title : text || files[0] || "New chat";
    // The first message turns the scratch chat into a saved one and opens a fresh scratch chat at the top.
    setChats((cs) => {
      const next = cs.map((c) => (c.id === into.id ? { ...c, title, messages: [...c.messages, { id, role: "user" as const, text, files }, { id: id + 1, role: "assistant" as const, text: "" }] } : c));
      return into.id === "new" ? [{ id: "new", title: "New chat", messages: [] }, ...next.map((c) => (c.id === "new" ? { ...c, id: `c${id}` } : c))] : next;
    });
    const cid = into.id === "new" ? `c${id}` : into.id;
    setView({ kind: "chat", id: cid });
    if (reduced) { patchChat(cid, (c) => ({ ...c, messages: c.messages.map((m) => (m.id === id + 1 ? { ...m, text: reply } : m)) })); return; }
    let i = 0;
    stop();
    setStreamId(id + 1);
    wait.current = setTimeout(() => {
      timer.current = setInterval(() => {
        i += 2;
        const part = words.slice(0, i).join("");
        patchChat(cid, (c) => ({ ...c, messages: c.messages.map((m) => (m.id === id + 1 ? { ...m, text: part } : m)) }));
        if (i >= words.length) stop();
      }, 45);
    }, 600);
  };

  // Demo: send one sample prompt shortly after mount so the preview shows a reply streaming in.
  useEffect(() => {
    if (!autoplay || reduced) return;
    const t = setTimeout(() => send(autoplay, []), 1400);
    return () => clearTimeout(t);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { const el = scroll.current; if (el) el.scrollTop = el.scrollHeight; }, [chats, view]);

  const newChat = (project?: string) => {
    if (project) {
      const id = `c${Date.now()}`;
      setChats((cs) => [cs[0], { id, title: "New chat", project, messages: [] }, ...cs.slice(1)]);
      go({ kind: "chat", id });
    } else go({ kind: "chat", id: "new" });
  };
  const addProject = (name: string) => {
    if (name.trim()) setProjects((p) => [...p, { id: `p${Date.now()}`, name: name.trim(), about: "New project", color: ["#4f6bed", "#16a37f", "#d9783b", "#b4489a"][p.length % 4] }]);
    setNaming(false);
  };

  const saved = chats.filter((c) => c.id !== "new" && (c.messages.length || c.project));
  const project = view.kind === "project" ? projects.find((p) => p.id === view.id) : undefined;
  const heading = view.kind === "projects" ? "Projects" : project ? project.name : chat?.messages.length ? chat.title : "New chat";
  const hour = new Date().getHours();
  const hello = `${hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening"}, ${user.split(" ")[0]}`;

  return (
    <section className="yr-ai-workspace" data-reduced={reduced ? "" : undefined} data-nav={nav ? "" : undefined} aria-label="Assistant workspace">
      <aside className="yr-ai-workspace__side" aria-label="Workspace navigation">
        <div className="yr-ai-workspace__brand"><span className="yr-ai-workspace__logo">A</span>Atlas
          <button className="yr-ai-workspace__menu" style={{ marginLeft: "auto" }} aria-label="Close menu" onClick={() => setNav(false)}><Svg d={I.x} /></button>
        </div>
        <button className="yr-ai-workspace__new" onClick={() => newChat()}><Svg d={I.plus} />New chat</button>
        <nav className="yr-ai-workspace__nav">
          <button className="yr-ai-workspace__link" aria-current={view.kind !== "chat" && !project ? "page" : undefined} onClick={() => go({ kind: "projects" })}><Svg d={I.folder} />All projects</button>
          <div className="yr-ai-workspace__group">Projects</div>
          {projects.map((p) => (
            <button key={p.id} className="yr-ai-workspace__link" aria-current={project?.id === p.id ? "page" : undefined} onClick={() => go({ kind: "project", id: p.id })}>
              <span className="yr-ai-workspace__dot" style={{ background: p.color }} />{p.name}
            </button>
          ))}
          <div className="yr-ai-workspace__group">Recent</div>
          {saved.map((c) => (
            <button key={c.id} className="yr-ai-workspace__link" aria-current={chat?.id === c.id ? "page" : undefined} onClick={() => go({ kind: "chat", id: c.id })}>
              <Svg d={I.chat} size={14} />{c.title}
            </button>
          ))}
        </nav>
        <div className="yr-ai-workspace__me"><span className="yr-ai-workspace__avatar">{user.split(" ").map((p) => p[0]).join("")}</span>{user}</div>
      </aside>

      <div className="yr-ai-workspace__main">
        <header className="yr-ai-workspace__top">
          <button className="yr-ai-workspace__menu" aria-label="Open menu" aria-expanded={nav} onClick={() => setNav(true)}><Svg d={I.menu} /></button>
          <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{heading}</span>
          {chat?.project && <span className="yr-ai-workspace__muted" style={{ fontWeight: 400 }}>in {projects.find((p) => p.id === chat.project)?.name}</span>}
        </header>

        <div className="yr-ai-workspace__scroll" ref={scroll}>
          <div className="yr-ai-workspace__col">
            {view.kind === "projects" && (
              <>
                <div className="yr-ai-workspace__muted">Group chats and files by the work they belong to.</div>
                <div className="yr-ai-workspace__grid">
                  {projects.map((p, i) => (
                    <button key={p.id} className="yr-ai-workspace__project" style={{ animationDelay: `${i * 60}ms` }} onClick={() => go({ kind: "project", id: p.id })}>
                      <span className="yr-ai-workspace__mark" style={{ background: p.color }}>{p.name[0]}</span>
                      <b style={{ fontSize: 14 }}>{p.name}</b>
                      <span className="yr-ai-workspace__muted">{p.about}</span>
                      <span className="yr-ai-workspace__muted" style={{ fontSize: 12 }}>{chats.filter((c) => c.project === p.id).length} chats</span>
                    </button>
                  ))}
                  {naming ? (
                    <input className="yr-ai-workspace__input" autoFocus placeholder="Project name, Enter to create" aria-label="Project name"
                      onKeyDown={(e) => { if (e.key === "Enter") addProject(e.currentTarget.value); if (e.key === "Escape") setNaming(false); }} onBlur={(e) => addProject(e.currentTarget.value)} />
                  ) : (
                    <button className="yr-ai-workspace__project" style={{ borderStyle: "dashed", placeItems: "center", color: "var(--ink-dim)" }} onClick={() => setNaming(true)}>
                      <Svg d={I.plus} size={20} />New project
                    </button>
                  )}
                </div>
              </>
            )}

            {project && (
              <>
                <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
                  <span className="yr-ai-workspace__mark" style={{ background: project.color }}>{project.name[0]}</span>
                  <div style={{ flex: 1 }}><div className="yr-ai-workspace__muted">{project.about}</div></div>
                  <button className="yr-ai-workspace__new" onClick={() => newChat(project.id)}><Svg d={I.plus} />New chat here</button>
                </div>
                <div style={{ display: "grid", gap: 8 }}>
                  {chats.filter((c) => c.project === project.id).map((c, i) => (
                    <button key={c.id} className="yr-ai-workspace__card" style={{ animationDelay: `${i * 50}ms` }} onClick={() => go({ kind: "chat", id: c.id })}>
                      <b>{c.title}</b><span>{c.messages.length ? c.messages[c.messages.length - 1].text.slice(0, 90) : "No messages yet"}</span>
                    </button>
                  ))}
                  {!chats.some((c) => c.project === project.id) && <div className="yr-ai-workspace__muted">No chats in this project yet.</div>}
                </div>
              </>
            )}

            {chat && !chat.messages.length && (
              <div className="yr-ai-workspace__welcome">
                <div className="yr-ai-workspace__orb" aria-hidden="true" />
                <h2 className="yr-ai-workspace__hello">{hello}</h2>
                <div className="yr-ai-workspace__muted">Ask a question, drop in a file, or start from one of these.</div>
                <div className="yr-ai-workspace__suggest">
                  {[["Plan a launch", "Turn a goal into steps with owners"], ["Compare two options", "Weigh cost, time and risk"], ["Shorten an email", "Keep the ask, lose the padding"], ["Summarise notes", "Pull out decisions and next steps"]].map(([t, s], i) => (
                    <button key={t} className="yr-ai-workspace__card" style={{ animationDelay: `${100 + i * 70}ms` }} onClick={() => send(`${t}: ${s.toLowerCase()}.`, [])}><b>{t}</b><span>{s}</span></button>
                  ))}
                </div>
              </div>
            )}

            {chat?.messages.map((m) => (
              <div key={m.id} className="yr-ai-workspace__msg" data-role={m.role}>
                {m.role === "assistant" && <span className="yr-ai-workspace__logo" aria-hidden="true">A</span>}
                <div className="yr-ai-workspace__bubble" aria-live={m.id === streamId ? "polite" : undefined}>
                  {!!m.files?.length && <div className="yr-ai-workspace__files">{m.files.map((f) => <span key={f} className="yr-ai-workspace__file"><Svg d={I.clip} size={12} />{f}</span>)}</div>}
                  {m.role === "assistant" && !m.text && m.id === streamId ? <span className="yr-ai-workspace__thinking" aria-label="Thinking"><i /><i /><i /></span> : m.text || (m.role === "assistant" ? "Reply stopped." : "")}
                  {m.id === streamId && !!m.text && <span className="yr-ai-workspace__caret" aria-hidden="true" />}
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="yr-ai-workspace__foot">
          <ChatComposer streaming={streamId !== null} onStop={stop} model={model} onModel={setModel}
            onSend={send}
            placeholder={project ? `Message Atlas in ${project.name}` : undefined} />
          <div className="yr-ai-workspace__hint">Atlas can make mistakes. Check important details.</div>
        </div>
      </div>
    </section>
  );
}

const PROJECTS: Project[] = [
  { id: "p1", name: "Spring launch", about: "Messaging, timeline and launch checklist", color: "#4f6bed" },
  { id: "p2", name: "Hiring", about: "Role briefs and interview guides", color: "#16a37f" },
  { id: "p3", name: "Board update", about: "Quarterly numbers and narrative", color: "#d9783b" },
];
const CHATS: Chat[] = [
  { id: "a", title: "Launch email draft", project: "p1", messages: [{ id: 1, role: "user", text: "Draft a short launch email for existing customers." }, { id: 2, role: "assistant", text: "Here is a first draft with a clear subject line and one call to action." }] },
  { id: "b", title: "Interview questions for designers", project: "p2", messages: [{ id: 3, role: "user", text: "Five questions for a senior product designer." }, { id: 4, role: "assistant", text: "Here are five questions that test judgement, craft and collaboration." }] },
  { id: "c", title: "Q3 revenue summary", project: "p3", messages: [{ id: 5, role: "user", text: "Summarise Q3 revenue in three bullets." }, { id: 6, role: "assistant", text: "Revenue grew 12 percent, led by renewals; new logos were flat." }] },
];

export function Demo() {
  return <AiWorkspace user="Maya Chen" projects={PROJECTS} chats={CHATS} autoplay="Help me plan the spring launch for our team." />;
}
