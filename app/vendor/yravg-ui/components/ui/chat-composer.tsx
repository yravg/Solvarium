// Chat composer: prompt box with a model menu, voice input that transcribes into the box, app connections,
// and an approval card when a sent prompt needs a connected app.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useCss, useReducedMotion } from "../_shared";

const CSS = `
.yr-chat-composer { width: min(620px, 100%); display: grid; gap: 12px; color: var(--ink); font: 14px/1.5 var(--font); }
.yr-chat-composer__msg { justify-self: end; max-width: 82%; padding: 9px 14px; border-radius: 16px 16px 4px 16px;
  background: color-mix(in srgb, var(--accent) 15%, transparent); animation: yr-chat-composer-in 420ms cubic-bezier(.22,1,.36,1) both; }
.yr-chat-composer__card { display: grid; gap: 10px; padding: 14px; border-radius: 14px; border: 1px solid var(--line-strong); background: var(--surface);
  box-shadow: 0 16px 34px -22px rgba(0,0,0,.5); animation: yr-chat-composer-in 460ms cubic-bezier(.34,1.56,.64,1) both; }
.yr-chat-composer__card-head { display: flex; gap: 10px; align-items: flex-start; }
.yr-chat-composer__card p { margin: 0; color: var(--ink-dim); font-size: 13px; }
.yr-chat-composer__actions { display: flex; flex-wrap: wrap; gap: 8px; }
.yr-chat-composer__status { font-size: 13px; color: var(--ink-dim); display: flex; gap: 8px; align-items: center; animation: yr-chat-composer-in 360ms ease both; }
.yr-chat-composer__status::before { content: ""; width: 7px; height: 7px; border-radius: 50%; background: var(--st, var(--ok)); }
.yr-chat-composer__box { position: relative; border-radius: 18px; border: 1px solid var(--line); background: var(--surface); padding: 12px 12px 10px;
  transition: border-color 200ms, box-shadow 300ms cubic-bezier(.22,1,.36,1); }
.yr-chat-composer__box:focus-within { border-color: var(--line-strong); box-shadow: 0 0 0 4px color-mix(in srgb, var(--accent) 14%, transparent); }
.yr-chat-composer__text { width: 100%; box-sizing: border-box; resize: none; border: 0; outline: 0; background: none; color: var(--ink); font: inherit;
  min-height: 46px; max-height: 160px; padding: 2px 4px; }
.yr-chat-composer__text::placeholder { color: var(--ink-faint); }
.yr-chat-composer__row { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.yr-chat-composer__btn { display: inline-flex; align-items: center; gap: 6px; height: 32px; padding: 0 10px; border-radius: 10px; border: 1px solid var(--line);
  background: none; color: var(--ink-dim); font: 500 12.5px var(--font); cursor: pointer; transition: background 160ms, color 160ms, border-color 160ms, transform 220ms cubic-bezier(.34,1.56,.64,1); }
.yr-chat-composer__btn:hover { background: color-mix(in srgb, var(--ink) 6%, transparent); color: var(--ink); }
.yr-chat-composer__btn:active { transform: scale(.94); }
.yr-chat-composer__btn svg { width: 16px; height: 16px; flex: none; }
.yr-chat-composer__btn--icon { width: 32px; padding: 0; justify-content: center; }
.yr-chat-composer__btn--primary { background: var(--accent); border-color: var(--accent); color: white; }
.yr-chat-composer__btn--primary:hover { background: color-mix(in srgb, var(--accent) 86%, black); color: white; }
.yr-chat-composer__btn:disabled { opacity: .4; cursor: default; transform: none; }
.yr-chat-composer__btn[data-rec] { border-color: var(--danger); color: var(--danger); background: color-mix(in srgb, var(--danger) 10%, transparent); }
.yr-chat-composer__spacer { flex: 1; }
.yr-chat-composer__chip { display: inline-flex; align-items: center; gap: 6px; height: 28px; padding: 0 4px 0 6px; border-radius: 99px; font-size: 12px;
  background: color-mix(in srgb, var(--ink) 6%, transparent); animation: yr-chat-composer-pop 380ms cubic-bezier(.34,1.56,.64,1) both; }
.yr-chat-composer__chip button { width: 20px; height: 20px; border-radius: 50%; border: 0; background: none; color: var(--ink-faint); cursor: pointer; }
.yr-chat-composer__chip button:hover { background: color-mix(in srgb, var(--ink) 10%, transparent); color: var(--ink); }
.yr-chat-composer__logo { width: 18px; height: 18px; border-radius: 5px; display: grid; place-items: center; color: white; font-size: 10px; font-weight: 700; flex: none; }
.yr-chat-composer__pop { position: absolute; z-index: 10; bottom: calc(100% - 4px); min-width: 250px; padding: 6px; border-radius: 14px; border: 1px solid var(--line-strong);
  background: var(--surface); box-shadow: 0 22px 44px -20px rgba(0,0,0,.55); transform-origin: bottom left; animation: yr-chat-composer-menu 240ms cubic-bezier(.34,1.56,.64,1) both; }
.yr-chat-composer__pop-title { padding: 6px 10px 4px; font-size: 11px; text-transform: uppercase; letter-spacing: .06em; color: var(--ink-faint); }
.yr-chat-composer__item { display: flex; width: 100%; align-items: center; gap: 10px; padding: 8px 10px; border-radius: 9px; border: 0; background: none; color: var(--ink);
  font: 13px var(--font); text-align: left; cursor: pointer; transition: background 140ms; }
.yr-chat-composer__item:hover, .yr-chat-composer__item:focus-visible { background: color-mix(in srgb, var(--ink) 7%, transparent); outline: none; }
.yr-chat-composer__item small { display: block; color: var(--ink-faint); font-size: 11.5px; }
.yr-chat-composer__item > span { flex: 1; }
.yr-chat-composer__tick { width: 16px; height: 16px; color: var(--accent); }
.yr-chat-composer__switch { width: 30px; height: 18px; border-radius: 99px; background: var(--track); position: relative; flex: none; transition: background 200ms; }
.yr-chat-composer__switch::after { content: ""; position: absolute; top: 2px; left: 2px; width: 14px; height: 14px; border-radius: 50%; background: white;
  box-shadow: 0 1px 2px rgba(0,0,0,.3); transition: transform 300ms cubic-bezier(.34,1.56,.64,1); }
[aria-checked="true"] > .yr-chat-composer__switch { background: var(--accent); }
[aria-checked="true"] > .yr-chat-composer__switch::after { transform: translateX(12px); }
.yr-chat-composer__wave { display: flex; align-items: center; gap: 3px; height: 32px; padding: 0 8px; flex: 1; min-width: 120px; }
.yr-chat-composer__wave i { flex: 1; max-width: 4px; height: 100%; border-radius: 2px; background: var(--danger); transform: scaleY(.15);
  animation: yr-chat-composer-wave 900ms ease-in-out infinite; animation-delay: calc(var(--i) * -73ms); }
.yr-chat-composer__time { font: 12px var(--mono); color: var(--danger); min-width: 38px; }
.yr-chat-composer :focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
@keyframes yr-chat-composer-in { from { opacity: 0; transform: translateY(10px); } }
@keyframes yr-chat-composer-pop { from { opacity: 0; transform: scale(.6); } }
@keyframes yr-chat-composer-menu { from { opacity: 0; transform: scale(.92) translateY(6px); } }
@keyframes yr-chat-composer-wave { 0%, 100% { transform: scaleY(.15); } 50% { transform: scaleY(var(--h)); } }
.yr-chat-composer[data-still] * { animation: none !important; transition: none !important; }
.yr-chat-composer[data-still] .yr-chat-composer__wave i { transform: scaleY(var(--h)); }
`;

export type Model = { id: string; name: string; note: string };
export type App = { id: string; name: string; letter: string; color: string; action: string };

export type ChatComposerProps = {
  models: Model[];
  apps: App[];
  /** Called once the prompt is sent and any app request is answered */
  onSend?: (text: string, model: Model, allowed: App | null) => void;
  /** Text the demo voice transcriber "hears" */
  transcript?: string;
};

const Svg = ({ d }: { d: string }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>
);
const Logo = ({ app }: { app: App }) => <span className="yr-chat-composer__logo" style={{ background: app.color }} aria-hidden="true">{app.letter}</span>;

// A popover menu: focuses its first item, arrow keys move, Escape or a click outside closes it.
function Menu({ label, onClose, children, align }: { label: string; onClose: () => void; children: ReactNode; align: "left" | "right" }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.querySelector<HTMLElement>("[role^=menuitem]")?.focus();
    const out = (e: PointerEvent) => !ref.current?.parentElement?.contains(e.target as Node) && onClose();
    document.addEventListener("pointerdown", out);
    return () => document.removeEventListener("pointerdown", out);
  }, []);
  const keys = (e: React.KeyboardEvent) => {
    const items = [...ref.current!.querySelectorAll<HTMLElement>("[role^=menuitem]")];
    const at = items.indexOf(document.activeElement as HTMLElement);
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      items[(at + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length]?.focus();
    } else if (e.key === "Escape") { e.stopPropagation(); onClose(); }
  };
  return (
    <div ref={ref} role="menu" aria-label={label} className="yr-chat-composer__pop" style={align === "right" ? { right: 0, transformOrigin: "bottom right" } : { left: 0 }} onKeyDown={keys}>
      <div className="yr-chat-composer__pop-title">{label}</div>
      {children}
    </div>
  );
}

const PLACEHOLDERS = ["Ask Atlas anything", "Summarise this week's board notes", "Draft a reply to the Contoso thread", "Find a free hour on Thursday"];

export function ChatComposer({ models, apps, onSend, transcript = "Summarise the Q3 board deck and suggest three questions for Thursday" }: ChatComposerProps) {
  useCss("chat-composer", CSS);
  const reduced = useReducedMotion();
  const [text, setText] = useState("");
  const [model, setModel] = useState(models[0]);
  const [linked, setLinked] = useState<string[]>([apps[0].id]);
  const [menu, setMenu] = useState<"apps" | "model" | null>(null);
  const [rec, setRec] = useState(false);
  const [secs, setSecs] = useState(0);
  const [sent, setSent] = useState<{ text: string; app: App | null; answer?: "once" | "always" | "deny" }[]>([]);
  const [trusted, setTrusted] = useState<string[]>([]);
  const [ph, setPh] = useState(0);
  const area = useRef<HTMLTextAreaElement>(null);
  const modelBtn = useRef<HTMLButtonElement>(null);
  const appsBtn = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (reduced || text) return;
    const id = setInterval(() => setPh((p) => (p + 1) % PLACEHOLDERS.length), 3200);
    return () => clearInterval(id);
  }, [reduced, text]);

  // Grow the box with its text.
  useEffect(() => {
    const el = area.current;
    if (el) { el.style.height = "auto"; el.style.height = `${el.scrollHeight}px`; }
  }, [text]);

  // While recording: run the timer and type the transcript in, a word at a time.
  useEffect(() => {
    if (!rec) return;
    const words = transcript.split(" ");
    const base = text ? text.trimEnd() + " " : "";
    let n = 0;
    setSecs(0);
    const t = setInterval(() => setSecs((s) => s + 1), 1000);
    const w = setInterval(() => {
      n++;
      setText(base + words.slice(0, n).join(" "));
      if (n >= words.length) clearInterval(w);
    }, reduced ? 0 : 260);
    return () => { clearInterval(t); clearInterval(w); };
  }, [rec]);

  const pending = sent.length > 0 && sent[sent.length - 1].app && !sent[sent.length - 1].answer;
  const send = () => {
    const body = text.trim();
    if (!body || pending) return;
    setRec(false);
    const app = apps.find((a) => linked.includes(a.id)) ?? null;
    const auto = app && trusted.includes(app.id);
    setSent((s) => [...s.slice(-1), { text: body, app, answer: auto ? "always" : undefined }]);
    if (!app || auto) onSend?.(body, model, app);
    setText("");
  };
  const answer = (a: "once" | "always" | "deny") => {
    const last = sent[sent.length - 1];
    if (a === "always" && last.app) setTrusted((t) => [...t, last.app!.id]);
    setSent((s) => s.map((m, i) => (i === s.length - 1 ? { ...m, answer: a } : m)));
    onSend?.(last.text, model, a === "deny" ? null : last.app);
    area.current?.focus();
  };
  const close = (btn: React.RefObject<HTMLButtonElement>) => { setMenu(null); btn.current?.focus(); };
  const last = sent[sent.length - 1];

  return (
    <div className="yr-chat-composer" data-still={reduced ? "" : undefined}>
      {sent.map((m, i) => <div key={i + m.text} className="yr-chat-composer__msg">{m.text}</div>)}
      {last?.app && !last.answer && (
        <div className="yr-chat-composer__card" role="alertdialog" aria-label="Permission request">
          <div className="yr-chat-composer__card-head">
            <Logo app={last.app} />
            <div>
              <strong>Atlas wants to use {last.app.name}</strong>
              <p>To answer this it will {last.app.action}. Nothing is changed or sent.</p>
            </div>
          </div>
          <div className="yr-chat-composer__actions">
            <button className="yr-chat-composer__btn yr-chat-composer__btn--primary" onClick={() => answer("once")}>Allow once</button>
            <button className="yr-chat-composer__btn" onClick={() => answer("always")}>Always allow</button>
            <button className="yr-chat-composer__btn" onClick={() => answer("deny")}>Deny</button>
          </div>
        </div>
      )}
      {last?.answer && (
        <div className="yr-chat-composer__status" role="status" style={{ "--st": last.answer === "deny" ? "var(--warn)" : "var(--ok)" } as React.CSSProperties}>
          {last.answer === "deny" ? `Answering with ${model.name} without ${last.app!.name}` : `${model.name} is reading ${last.app!.name}${last.answer === "always" ? " (always allowed)" : ""}`}
        </div>
      )}
      {last && !last.app && <div className="yr-chat-composer__status" role="status">{model.name} is writing a reply</div>}

      <div className="yr-chat-composer__box">
        <textarea ref={area} className="yr-chat-composer__text" rows={1} value={text} aria-label="Message"
          placeholder={rec ? "Listening" : PLACEHOLDERS[ph]} onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } }} />
        <div className="yr-chat-composer__row">
          <div style={{ position: "relative" }}>
            <button ref={appsBtn} className="yr-chat-composer__btn yr-chat-composer__btn--icon" aria-label="Connect apps" aria-haspopup="menu" aria-expanded={menu === "apps"}
              onClick={() => setMenu(menu === "apps" ? null : "apps")}><Svg d="M12 5v14M5 12h14" /></button>
            {menu === "apps" && (
              <Menu label="Apps" align="left" onClose={() => close(appsBtn)}>
                {apps.map((a) => (
                  <button key={a.id} role="menuitemcheckbox" aria-checked={linked.includes(a.id)} className="yr-chat-composer__item"
                    onClick={() => setLinked((l) => (l.includes(a.id) ? l.filter((x) => x !== a.id) : [...l, a.id]))}>
                    <Logo app={a} /><span>{a.name}</span><i className="yr-chat-composer__switch" aria-hidden="true" />
                  </button>
                ))}
              </Menu>
            )}
          </div>
          {rec ? (
            <>
              <div className="yr-chat-composer__wave" aria-hidden="true">
                {Array.from({ length: 28 }, (_, i) => <i key={i} style={{ "--i": i, "--h": 0.3 + Math.abs(Math.sin(i * 1.7)) * 0.7 } as React.CSSProperties} />)}
              </div>
              <span className="yr-chat-composer__time" aria-label="Recording time">{`0:${String(secs).padStart(2, "0")}`}</span>
            </>
          ) : (
            apps.filter((a) => linked.includes(a.id)).map((a) => (
              <span key={a.id} className="yr-chat-composer__chip"><Logo app={a} />{a.name}
                <button aria-label={`Disconnect ${a.name}`} onClick={() => setLinked((l) => l.filter((x) => x !== a.id))}>×</button>
              </span>
            ))
          )}
          <span className="yr-chat-composer__spacer" />
          <div style={{ position: "relative" }}>
            <button ref={modelBtn} className="yr-chat-composer__btn" aria-haspopup="menu" aria-expanded={menu === "model"} onClick={() => setMenu(menu === "model" ? null : "model")}>
              {model.name}<Svg d="M6 9l6 6 6-6" />
            </button>
            {menu === "model" && (
              <Menu label="Model" align="right" onClose={() => close(modelBtn)}>
                {models.map((m) => (
                  <button key={m.id} role="menuitemradio" aria-checked={m.id === model.id} className="yr-chat-composer__item"
                    onClick={() => { setModel(m); close(modelBtn); }}>
                    <span>{m.name}<small>{m.note}</small></span>
                    {m.id === model.id && <span className="yr-chat-composer__tick" style={{ flex: "none" }}><Svg d="M5 12l5 5 9-10" /></span>}
                  </button>
                ))}
              </Menu>
            )}
          </div>
          <button className="yr-chat-composer__btn yr-chat-composer__btn--icon" data-rec={rec ? "" : undefined} aria-pressed={rec}
            aria-label={rec ? "Stop dictation" : "Dictate"} onClick={() => { setRec(!rec); area.current?.focus(); }}>
            <Svg d={rec ? "M7 7h10v10H7z" : "M12 3a3 3 0 0 1 3 3v6a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3zM5 11a7 7 0 0 0 14 0M12 18v3"} />
          </button>
          <button className="yr-chat-composer__btn yr-chat-composer__btn--icon yr-chat-composer__btn--primary" aria-label="Send" disabled={!text.trim() || !!pending} onClick={send}>
            <Svg d="M12 19V5M5 12l7-7 7 7" />
          </button>
        </div>
      </div>
    </div>
  );
}

const MODELS: Model[] = [
  { id: "core", name: "Atlas Core", note: "Balanced for everyday work" },
  { id: "swift", name: "Atlas Swift", note: "Fastest replies" },
  { id: "deep", name: "Atlas Deep", note: "Careful reasoning for hard tasks" },
];
const APPS: App[] = [
  { id: "drive", name: "Northwind Drive", letter: "N", color: "#2f7de1", action: "search your files and read the three closest matches" },
  { id: "mail", name: "Contoso Mail", letter: "C", color: "#1f9d6b", action: "read the last ten messages in the matching thread" },
  { id: "cal", name: "Tailspin Calendar", letter: "T", color: "#c2410c", action: "look at free and busy times for this week" },
];

export function Demo() {
  return <ChatComposer models={MODELS} apps={APPS} />;
}
