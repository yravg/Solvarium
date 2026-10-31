// Writing assistant: a chat card wrapped in a slow gradient glow, with suggestion chips, replies that stream in
// and voice dictation that shows words as they are heard before they settle into the box.
import { useEffect, useRef, useState } from "react";
import { useCss, useReducedMotion } from "../_shared";

const CSS = `
.yr-writing-assistant { position: relative; width: min(520px, 100%); isolation: isolate; color: var(--ink); font: 14px/1.55 var(--font); }
.yr-writing-assistant__glow { position: absolute; inset: -2px; z-index: -1; border-radius: 24px; overflow: hidden; filter: blur(18px); opacity: .55; }
.yr-writing-assistant__glow::before { content: ""; position: absolute; inset: -50%;
  background: conic-gradient(from 0deg, var(--accent), #a46bff, #ff8fb1, #ffc56b, var(--accent)); animation: yr-writing-assistant-spin 9s linear infinite; }
.yr-writing-assistant[data-busy] .yr-writing-assistant__glow { opacity: .85; }
.yr-writing-assistant__card { border-radius: 22px; border: 1px solid var(--line); background: var(--surface); display: grid; grid-template-rows: auto 1fr auto; height: 460px; overflow: hidden; }
.yr-writing-assistant__head { display: flex; align-items: center; gap: 10px; padding: 14px 16px; border-bottom: 1px solid var(--line); }
.yr-writing-assistant__mark { width: 28px; height: 28px; border-radius: 9px; display: grid; place-items: center; color: white; font-weight: 700;
  background: linear-gradient(135deg, var(--accent), #a46bff); }
.yr-writing-assistant__head small { display: block; color: var(--ink-faint); font-size: 12px; }
.yr-writing-assistant__log { overflow-y: auto; padding: 16px; display: flex; flex-direction: column; gap: 10px; scroll-behavior: smooth; }
.yr-writing-assistant__msg { max-width: 86%; padding: 9px 13px; border-radius: 15px; white-space: pre-wrap; animation: yr-writing-assistant-in 420ms cubic-bezier(.22,1,.36,1) both; }
.yr-writing-assistant__msg--bot { align-self: flex-start; background: color-mix(in srgb, var(--ink) 5%, transparent); border-bottom-left-radius: 4px; }
.yr-writing-assistant__msg--me { align-self: flex-end; background: var(--accent); color: white; border-bottom-right-radius: 4px; }
.yr-writing-assistant__caret { display: inline-block; width: 2px; height: 1em; margin-left: 1px; vertical-align: -2px; background: var(--accent); animation: yr-writing-assistant-blink 900ms steps(2) infinite; }
.yr-writing-assistant__chips { display: flex; flex-wrap: wrap; gap: 6px; padding: 0 16px 10px; }
.yr-writing-assistant__chip { height: 30px; padding: 0 12px; border-radius: 99px; border: 1px solid var(--line); background: var(--surface); color: var(--ink-dim);
  font: 12.5px var(--font); cursor: pointer; animation: yr-writing-assistant-in 420ms cubic-bezier(.22,1,.36,1) both; animation-delay: calc(var(--i) * 70ms);
  transition: border-color 160ms, color 160ms, transform 240ms cubic-bezier(.34,1.56,.64,1); }
.yr-writing-assistant__chip:hover { border-color: var(--accent); color: var(--ink); transform: translateY(-2px); }
.yr-writing-assistant__chip:disabled { opacity: .45; cursor: default; transform: none; }
.yr-writing-assistant__bar { display: flex; align-items: flex-end; gap: 8px; padding: 10px 12px 12px; border-top: 1px solid var(--line); }
.yr-writing-assistant__field { flex: 1; min-height: 38px; display: flex; align-items: center; border-radius: 12px; padding: 0 12px;
  background: color-mix(in srgb, var(--ink) 4%, transparent); transition: box-shadow 200ms; position: relative; }
.yr-writing-assistant__field:focus-within { box-shadow: 0 0 0 2px var(--accent); }
.yr-writing-assistant__input { flex: 1; border: 0; outline: 0; background: none; color: var(--ink); font: inherit; min-width: 0; height: 38px; }
.yr-writing-assistant__input::placeholder { color: var(--ink-faint); }
.yr-writing-assistant__heard { position: absolute; left: 12px; right: 12px; top: 50%; transform: translateY(-50%); pointer-events: none; white-space: nowrap; overflow: hidden;
  text-overflow: ellipsis; color: var(--ink-faint); }
.yr-writing-assistant__heard span { animation: yr-writing-assistant-word 300ms ease both; }
.yr-writing-assistant__btn { width: 38px; height: 38px; flex: none; display: grid; place-items: center; border-radius: 12px; border: 0; cursor: pointer; position: relative;
  background: color-mix(in srgb, var(--ink) 6%, transparent); color: var(--ink-dim); transition: background 160ms, color 160ms, transform 220ms cubic-bezier(.34,1.56,.64,1); }
.yr-writing-assistant__btn:hover { color: var(--ink); }
.yr-writing-assistant__btn:active { transform: scale(.9); }
.yr-writing-assistant__btn svg { width: 18px; height: 18px; }
.yr-writing-assistant__btn--send { background: var(--accent); color: white; }
.yr-writing-assistant__btn--send:hover { color: white; }
.yr-writing-assistant__btn:disabled { opacity: .4; cursor: default; }
.yr-writing-assistant__btn[aria-pressed="true"] { background: var(--danger); color: white; }
.yr-writing-assistant__btn[aria-pressed="true"]::before { content: ""; position: absolute; inset: 0; border-radius: inherit; border: 2px solid var(--danger);
  animation: yr-writing-assistant-ping 1.2s cubic-bezier(.22,1,.36,1) infinite; }
.yr-writing-assistant :focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
@keyframes yr-writing-assistant-spin { to { transform: rotate(360deg); } }
@keyframes yr-writing-assistant-in { from { opacity: 0; transform: translateY(8px) scale(.98); } }
@keyframes yr-writing-assistant-word { from { opacity: 0; filter: blur(4px); } }
@keyframes yr-writing-assistant-blink { 50% { opacity: 0; } }
@keyframes yr-writing-assistant-ping { to { transform: scale(1.6); opacity: 0; } }
.yr-writing-assistant[data-still] *, .yr-writing-assistant[data-still] *::before { animation: none !important; transition: none !important; }
`;

export type Suggestion = { label: string; reply: string };
type Msg = { me: boolean; text: string };

export type WritingAssistantProps = {
  greeting: string;
  suggestions: Suggestion[];
  /** Reply for anything typed that is not a suggestion */
  fallback: (prompt: string) => string;
  /** Words the demo dictation hears */
  dictation?: string;
};

const Svg = ({ d }: { d: string }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>
);

export function WritingAssistant({ greeting, suggestions, fallback, dictation = "make the second paragraph shorter and end on the launch date" }: WritingAssistantProps) {
  useCss("writing-assistant", CSS);
  const reduced = useReducedMotion();
  const [msgs, setMsgs] = useState<Msg[]>([{ me: false, text: greeting }]);
  const [shown, setShown] = useState(0);
  const [text, setText] = useState("");
  const [heard, setHeard] = useState<string[]>([]);
  const [listening, setListening] = useState(false);
  const log = useRef<HTMLDivElement>(null);
  const reply = msgs[msgs.length - 1];
  const streaming = !reply.me && shown < reply.text.length;

  // Stream the newest reply a few characters at a time.
  useEffect(() => {
    if (reply.me) return;
    if (reduced) { setShown(reply.text.length); return; }
    setShown(0);
    const id = setInterval(() => setShown((n) => { if (n >= reply.text.length) clearInterval(id); return n + 3; }), 28);
    return () => clearInterval(id);
  }, [msgs, reduced]);

  useEffect(() => { log.current?.scrollTo({ top: log.current.scrollHeight }); }, [shown, msgs]);

  // Dictation: words arrive faint, then settle into the box in short phrases.
  useEffect(() => {
    if (!listening) return;
    const words = dictation.split(" ");
    let n = 0, kept = 0;
    const id = setInterval(() => {
      n++;
      if (n % 4 === 0 || n >= words.length) {
        const phrase = words.slice(kept, n).join(" ");
        setText((t) => (t ? t.trimEnd() + " " : "") + phrase);
        setHeard([]);
        kept = n;
      } else setHeard(words.slice(kept, n));
      if (n >= words.length) { clearInterval(id); setListening(false); }
    }, reduced ? 60 : 340);
    return () => clearInterval(id);
  }, [listening]);

  const ask = (prompt: string, answer: string) => {
    if (streaming || !prompt.trim()) return;
    setListening(false);
    setHeard([]);
    setMsgs((m) => [...m, { me: true, text: prompt }]);
    setText("");
    setTimeout(() => setMsgs((m) => [...m, { me: false, text: answer }]), reduced ? 0 : 450);
  };
  const toggleMic = () => {
    // Stopping early keeps whatever was already heard.
    if (listening && heard.length) { setText((t) => (t ? t.trimEnd() + " " : "") + heard.join(" ")); setHeard([]); }
    setListening(!listening);
  };
  const busy = streaming || reply.me;

  return (
    <div className="yr-writing-assistant" data-busy={busy || listening ? "" : undefined} data-still={reduced ? "" : undefined}>
      <div className="yr-writing-assistant__glow" aria-hidden="true" />
      <div className="yr-writing-assistant__card">
        <div className="yr-writing-assistant__head">
          <span className="yr-writing-assistant__mark" aria-hidden="true">A</span>
          <div><strong>Atlas Writer</strong><small>{listening ? "Listening" : busy ? "Writing" : "Editing launch-note.md"}</small></div>
        </div>
        <div className="yr-writing-assistant__log" ref={log} role="log" aria-live="polite">
          {msgs.map((m, i) => {
            const last = i === msgs.length - 1 && !m.me;
            return (
              <div key={i} className={`yr-writing-assistant__msg yr-writing-assistant__msg--${m.me ? "me" : "bot"}`}>
                {last ? m.text.slice(0, shown) : m.text}
                {last && streaming && <span className="yr-writing-assistant__caret" aria-hidden="true" />}
              </div>
            );
          })}
        </div>
        <div className="yr-writing-assistant__chips">
          {suggestions.map((s, i) => (
            <button key={s.label} className="yr-writing-assistant__chip" style={{ "--i": i } as React.CSSProperties} disabled={busy} onClick={() => ask(s.label, s.reply)}>{s.label}</button>
          ))}
        </div>
        <form className="yr-writing-assistant__bar" onSubmit={(e) => { e.preventDefault(); ask(text, fallback(text)); }}>
          <div className="yr-writing-assistant__field">
            <input className="yr-writing-assistant__input" value={text} aria-label="Message" onChange={(e) => setText(e.target.value)}
              placeholder={listening || heard.length ? "" : "Ask for an edit or a draft"} />
            {heard.length > 0 && (
              <span className="yr-writing-assistant__heard" aria-live="polite">{text && <span style={{ visibility: "hidden" }}>{text} </span>}{heard.map((w, i) => <span key={w + i}>{w} </span>)}</span>
            )}
          </div>
          <button type="button" className="yr-writing-assistant__btn" aria-pressed={listening} aria-label={listening ? "Stop dictation" : "Dictate"} onClick={toggleMic}>
            <Svg d={listening ? "M8 8h8v8H8z" : "M12 3a3 3 0 0 1 3 3v6a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3zM5 11a7 7 0 0 0 14 0M12 18v3"} />
          </button>
          <button className="yr-writing-assistant__btn yr-writing-assistant__btn--send" aria-label="Send" disabled={!text.trim() || busy}>
            <Svg d="M12 19V5M5 12l7-7 7 7" />
          </button>
        </form>
      </div>
    </div>
  );
}

const SUGGESTIONS: Suggestion[] = [
  { label: "Tighten the intro", reply: "Here is a tighter opening:\n\n\"Fabrikam Notes now syncs in under a second, on every device, even offline.\"\n\nI cut the history paragraph and moved the speed claim up front." },
  { label: "Make it warmer", reply: "Try this:\n\n\"We heard you. Your notes should follow you everywhere, so now they do, instantly.\"\n\nIt speaks to the reader directly and drops the feature list from the first line." },
  { label: "Suggest a title", reply: "Three options:\n\n1. Your notes, everywhere at once\n2. Sync that keeps up with you\n3. Write here, read there" },
];

export function Demo() {
  return (
    <WritingAssistant
      greeting="Hi Maya. I have your launch note open. Pick a suggestion, type a request or dictate one."
      suggestions={SUGGESTIONS}
      fallback={(p) => `Done. I applied "${p.slice(0, 60)}" to the draft and kept your headings as they were.`}
    />
  );
}
