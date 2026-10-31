// Glow keyboard: a chat input types itself over a glass keyboard, and every key press sends a wave of light up the gradient floor.
import { useEffect, useRef, useState } from "react";
import { useCss, useReducedMotion, cx } from "../_shared";

const CSS = `
.yr-glow-keyboard { position: relative; width: 100%; max-width: 480px; aspect-ratio: 4 / 3; overflow: hidden; border-radius: 22px;
  border: 1px solid var(--line); background: var(--canvas); font-family: var(--font); isolation: isolate; }
.yr-glow-keyboard__floor { position: absolute; left: -20%; right: -20%; bottom: 0; height: 78%; z-index: -1;
  transform: perspective(420px) rotateX(52deg); transform-origin: 50% 100%;
  background:
    repeating-linear-gradient(90deg, color-mix(in srgb, var(--ink) 9%, transparent) 0 1px, transparent 1px 34px),
    repeating-linear-gradient(0deg, color-mix(in srgb, var(--ink) 9%, transparent) 0 1px, transparent 1px 34px),
    linear-gradient(to top, color-mix(in srgb, var(--accent) 60%, transparent), color-mix(in srgb, #c084fc 34%, transparent) 38%, color-mix(in srgb, #f9a8d4 18%, transparent) 62%, transparent 92%); }
.yr-glow-keyboard__wave { position: absolute; bottom: -10%; width: 46%; height: 70px; translate: -50% 0; border-radius: 50%; pointer-events: none;
  background: radial-gradient(closest-side, color-mix(in srgb, white 70%, var(--accent)), color-mix(in srgb, var(--accent) 60%, transparent) 45%, transparent);
  filter: blur(3px); mix-blend-mode: plus-lighter; animation: yr-glow-keyboard-wave 1300ms cubic-bezier(.22,1,.36,1) forwards; }
@keyframes yr-glow-keyboard-wave { from { transform: translateY(0) scale(.35, .5); opacity: 1; } to { transform: translateY(-300px) scale(1.7, 1); opacity: 0; } }

.yr-glow-keyboard__bar { position: absolute; top: 26px; left: 7%; right: 7%; display: flex; align-items: center; gap: 10px; height: 50px; padding: 0 8px 0 14px;
  border-radius: 16px; border: 1px solid var(--line); background: color-mix(in srgb, var(--surface) 88%, transparent); backdrop-filter: blur(10px);
  box-shadow: 0 18px 40px -22px color-mix(in srgb, var(--accent) 70%, transparent), 0 1px 0 color-mix(in srgb, var(--ink) 5%, transparent); }
.yr-glow-keyboard__spark { flex: none; color: var(--accent); display: grid; }
.yr-glow-keyboard__field { position: relative; flex: 1; min-width: 0; display: grid; }
.yr-glow-keyboard__field > * { grid-area: 1 / 1; font: 14px/1.2 var(--font); white-space: pre; overflow: hidden; }
.yr-glow-keyboard__input { border: 0; outline: 0; background: none; color: var(--ink); padding: 0; min-width: 0; }
.yr-glow-keyboard__input::placeholder { color: var(--ink-faint); }
.yr-glow-keyboard__mirror { color: transparent; pointer-events: none; }
.yr-glow-keyboard__mirror::after { content: ""; display: inline-block; width: 2px; height: 1.1em; margin-left: 1px; vertical-align: -2px; border-radius: 1px;
  background: var(--accent); animation: yr-glow-keyboard-blink 1s steps(2) infinite; }
@keyframes yr-glow-keyboard-blink { 50% { opacity: 0; } }
.yr-glow-keyboard__bar:focus-within { outline: 2px solid var(--accent); outline-offset: 2px; }
.yr-glow-keyboard__send { position: relative; flex: none; width: 34px; height: 34px; border-radius: 11px; border: 0; cursor: pointer; display: grid; place-items: center;
  color: white; background: linear-gradient(135deg, var(--accent), color-mix(in srgb, var(--accent) 45%, #c084fc));
  transition: transform 200ms cubic-bezier(.34,1.56,.64,1), opacity 200ms; }
.yr-glow-keyboard__send:disabled { opacity: .45; cursor: default; }
.yr-glow-keyboard__send:not(:disabled):hover { transform: scale(1.06); }
.yr-glow-keyboard__send:active { transform: scale(.94); }
.yr-glow-keyboard__send:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.yr-glow-keyboard__flash { position: absolute; inset: 0; border-radius: inherit; pointer-events: none; animation: yr-glow-keyboard-flash 700ms ease-out; }
@keyframes yr-glow-keyboard-flash { from { box-shadow: 0 0 0 0 color-mix(in srgb, var(--accent) 60%, transparent); } to { box-shadow: 0 0 0 14px transparent; } }

.yr-glow-keyboard__keys { position: absolute; left: 6%; right: 6%; bottom: 22px; display: grid; gap: 7px;
  transform: perspective(700px) rotateX(26deg); transform-origin: 50% 100%; }
.yr-glow-keyboard__row { display: flex; gap: 1.55%; }
.yr-glow-keyboard__key { flex: none; width: 8.6%; height: 30px; border-radius: 8px; display: grid; place-items: center;
  font: 500 11px var(--mono); text-transform: uppercase; color: var(--ink-dim);
  background: color-mix(in srgb, var(--surface) 42%, transparent); backdrop-filter: blur(8px) saturate(140%);
  border: 1px solid color-mix(in srgb, var(--ink) 13%, transparent);
  box-shadow: inset 0 1px 0 color-mix(in srgb, white 35%, transparent), 0 8px 14px -10px rgba(0,0,0,.5);
  transition: transform 260ms cubic-bezier(.34,1.56,.64,1), background 260ms, color 260ms, box-shadow 260ms; }
.yr-glow-keyboard__key--space { width: 46%; margin: 0 auto; }
.yr-glow-keyboard__key[data-down] { transform: translateY(3px) scale(.96); color: var(--ink); transition-duration: 60ms;
  background: color-mix(in srgb, var(--accent) 34%, transparent);
  box-shadow: inset 0 1px 0 color-mix(in srgb, white 45%, transparent), 0 0 22px color-mix(in srgb, var(--accent) 70%, transparent); }
`;

const ROWS = ["qwertyuiop", "asdfghjkl", "zxcvbnm"];
const INDENT = [0, 0.5, 1.5]; // row stagger in key steps
const STEP = 10.15; // one key width plus gap, in percent of the keyboard

// Horizontal centre of a key as a fraction of the keyboard width, or null for keys not on it.
function keyX(ch: string) {
  if (ch === " ") return 0.5;
  for (let r = 0; r < ROWS.length; r++) {
    const i = ROWS[r].indexOf(ch);
    if (i >= 0) return ((INDENT[r] + i) * STEP + 4.3) / 100;
  }
  return null;
}

const PROMPTS = [
  "Summarise the Contoso renewal call",
  "Draft a friendly reply to Fabrikam",
  "Which deals slipped this quarter",
];

export type GlowKeyboardProps = {
  /** Lines the input types by itself until someone focuses it */
  prompts?: string[];
  placeholder?: string;
  onSend?: (text: string) => void;
  className?: string;
};

export function GlowKeyboard({ prompts = PROMPTS, placeholder = "Ask Atlas anything", onSend, className }: GlowKeyboardProps) {
  useCss("glow-keyboard", CSS);
  const reduced = useReducedMotion();
  const [text, setText] = useState("");
  const [down, setDown] = useState<string | null>(null);
  const [waves, setWaves] = useState<{ id: number; x: number }[]>([]);
  const [manual, setManual] = useState(false);
  const [sent, setSent] = useState(0);
  const seq = useRef(0);
  const upTimer = useRef(0);

  const press = (raw: string) => {
    const ch = raw.toLowerCase();
    const x = keyX(ch);
    if (x == null) return;
    setDown(ch);
    clearTimeout(upTimer.current);
    upTimer.current = window.setTimeout(() => setDown(null), 120);
    if (!reduced) setWaves((w) => [...w.slice(-6), { id: ++seq.current, x }]);
  };

  useEffect(() => () => clearTimeout(upTimer.current), []);

  // Self-typing loop: type a prompt, send it, clear, move to the next one.
  useEffect(() => {
    if (manual) return;
    if (reduced) { setText(prompts[0] ?? ""); return; }
    let p = 0, i = 0, timer = 0;
    const tick = () => {
      const full = prompts[p] ?? "";
      if (i < full.length) {
        press(full[i]);
        setText(full.slice(0, ++i));
        timer = window.setTimeout(tick, 60 + Math.random() * 90);
      } else {
        setSent((s) => s + 1);
        timer = window.setTimeout(() => { setText(""); p = (p + 1) % prompts.length; i = 0; tick(); }, 1700);
      }
    };
    setText("");
    timer = window.setTimeout(tick, 700);
    return () => clearTimeout(timer);
  }, [manual, reduced, prompts]);

  const send = () => {
    if (!text.trim()) return;
    onSend?.(text);
    setSent((s) => s + 1);
    setText("");
  };

  return (
    <div className={cx("yr-glow-keyboard", className)}>
      <div className="yr-glow-keyboard__floor" aria-hidden="true">
        {waves.map((w) => (
          <span key={w.id} className="yr-glow-keyboard__wave" style={{ left: `${(26 + w.x * 88) / 1.4}%` }}
            onAnimationEnd={() => setWaves((ws) => ws.filter((o) => o.id !== w.id))} />
        ))}
      </div>

      <form className="yr-glow-keyboard__bar" onSubmit={(e) => { e.preventDefault(); send(); }}>
        <span className="yr-glow-keyboard__spark" aria-hidden="true">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><path d="M12 2l1.9 5.6L19.5 9.5l-5.6 1.9L12 17l-1.9-5.6L4.5 9.5l5.6-1.9zM19 15l.9 2.1 2.1.9-2.1.9L19 21l-.9-2.1-2.1-.9 2.1-.9z" /></svg>
        </span>
        <span className="yr-glow-keyboard__field">
          <input className="yr-glow-keyboard__input" aria-label="Message" value={text} placeholder={manual ? placeholder : ""}
            onFocus={() => { if (!manual) { setManual(true); setText(""); } }}
            onChange={(e) => { const v = e.target.value; if (v.length > text.length) press(v[v.length - 1]); setText(v); }} />
          {!manual && !reduced && <span className="yr-glow-keyboard__mirror" aria-hidden="true">{text}</span>}
        </span>
        <button type="submit" className="yr-glow-keyboard__send" aria-label="Send message" disabled={manual && !text.trim()}>
          {sent > 0 && <span key={sent} className="yr-glow-keyboard__flash" aria-hidden="true" />}
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 19V5M5 12l7-7 7 7" /></svg>
        </button>
      </form>

      <div className="yr-glow-keyboard__keys" aria-hidden="true">
        {ROWS.map((row, r) => (
          <div key={row} className="yr-glow-keyboard__row" style={{ paddingLeft: `${INDENT[r] * STEP}%` }}>
            {[...row].map((k) => <span key={k} className="yr-glow-keyboard__key" data-down={down === k ? "" : undefined}>{k}</span>)}
          </div>
        ))}
        <span className="yr-glow-keyboard__key yr-glow-keyboard__key--space" data-down={down === " " ? "" : undefined}>space</span>
      </div>
    </div>
  );
}

export function Demo() {
  return <GlowKeyboard />;
}
