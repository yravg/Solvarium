// AI answer: streams in word by word after its sources land, with citation chips that preview their source,
// copy, regenerate, thumbs feedback and follow-up questions that start a new answer.
import { useEffect, useRef, useState } from "react";
import { useCss, useReducedMotion } from "../_shared";

const CSS = `
.yr-ai-answer { width: min(600px, 100%); box-sizing: border-box; padding: 20px; border-radius: 18px; border: 1px solid var(--line);
  background: var(--surface); color: var(--ink); font: 14px/1.6 var(--font); display: grid; gap: 14px; }
.yr-ai-answer__q { justify-self: end; max-width: 80%; padding: 8px 14px; border-radius: 14px 14px 4px 14px; font-weight: 500;
  background: color-mix(in srgb, var(--accent) 14%, transparent); animation: yr-ai-answer-in 420ms cubic-bezier(.22,1,.36,1) both; }
.yr-ai-answer__label { display: flex; align-items: center; gap: 8px; font-size: 12px; color: var(--ink-dim); }
.yr-ai-answer__mark { width: 22px; height: 22px; border-radius: 7px; display: grid; place-items: center; color: white; font-weight: 700; font-size: 12px;
  background: linear-gradient(135deg, var(--accent), color-mix(in srgb, var(--accent) 45%, #7a5cff)); }
.yr-ai-answer__sources { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; }
.yr-ai-answer__src { display: grid; gap: 4px; padding: 10px; border-radius: 12px; border: 1px solid var(--line); min-width: 0;
  background: color-mix(in srgb, var(--ink) 3%, transparent); transition: border-color 200ms, transform 300ms cubic-bezier(.34,1.56,.64,1), background 200ms;
  animation: yr-ai-answer-in 480ms cubic-bezier(.22,1,.36,1) both; animation-delay: calc(var(--i) * 90ms); }
.yr-ai-answer__src[data-lit] { border-color: var(--accent); background: color-mix(in srgb, var(--accent) 9%, transparent); transform: translateY(-2px); }
.yr-ai-answer__src-top { display: flex; align-items: center; gap: 6px; font-size: 11px; color: var(--ink-faint); }
.yr-ai-answer__fav { width: 16px; height: 16px; border-radius: 5px; display: grid; place-items: center; font-size: 10px; font-weight: 700; color: white; flex: none; }
.yr-ai-answer__src-title { font-size: 12.5px; font-weight: 500; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.yr-ai-answer__body { margin: 0; min-height: 96px; }
.yr-ai-answer__word { animation: yr-ai-answer-fade 380ms ease both; }
.yr-ai-answer__caret { display: inline-block; width: 7px; height: 15px; margin-left: 2px; vertical-align: -2px; border-radius: 2px; background: var(--accent);
  animation: yr-ai-answer-blink 1s steps(2) infinite; }
.yr-ai-answer__cite { position: relative; display: inline-block; }
.yr-ai-answer__chip { font: 600 11px/1 var(--mono); min-width: 18px; height: 18px; padding: 0 5px; margin: 0 2px; border-radius: 6px; border: 0; cursor: pointer;
  vertical-align: 1px; color: var(--accent); background: color-mix(in srgb, var(--accent) 14%, transparent);
  transition: background 160ms, color 160ms, transform 240ms cubic-bezier(.34,1.56,.64,1); animation: yr-ai-answer-pop 420ms cubic-bezier(.34,1.56,.64,1) both; }
.yr-ai-answer__chip:hover, .yr-ai-answer__chip[aria-expanded="true"] { background: var(--accent); color: white; transform: translateY(-1px); }
.yr-ai-answer__peek { position: absolute; z-index: 5; left: 50%; bottom: calc(100% + 8px); width: 240px; padding: 12px; border-radius: 12px; text-align: left;
  border: 1px solid var(--line-strong); background: var(--surface); box-shadow: 0 18px 40px -18px rgba(0,0,0,.5); font-size: 12.5px; line-height: 1.5;
  transform-origin: bottom center; animation: yr-ai-answer-peek 260ms cubic-bezier(.34,1.56,.64,1) both; }
.yr-ai-answer__peek p { margin: 6px 0 0; color: var(--ink-dim); }
.yr-ai-answer__bar { display: flex; flex-wrap: wrap; align-items: center; gap: 4px; animation: yr-ai-answer-in 400ms cubic-bezier(.22,1,.36,1) both; }
.yr-ai-answer__btn { display: inline-flex; align-items: center; gap: 6px; height: 30px; padding: 0 10px; border-radius: 9px; border: 1px solid transparent;
  background: none; color: var(--ink-dim); font: 500 12px var(--font); cursor: pointer; transition: background 160ms, color 160ms, transform 200ms cubic-bezier(.34,1.56,.64,1); }
.yr-ai-answer__btn:hover { background: color-mix(in srgb, var(--ink) 7%, transparent); color: var(--ink); }
.yr-ai-answer__btn:active { transform: scale(.94); }
.yr-ai-answer__btn[aria-pressed="true"] { color: var(--accent); background: color-mix(in srgb, var(--accent) 12%, transparent); }
.yr-ai-answer__btn svg { width: 15px; height: 15px; }
.yr-ai-answer__note { margin-left: auto; font-size: 12px; color: var(--ink-faint); animation: yr-ai-answer-fade 300ms ease both; }
.yr-ai-answer__follow { display: grid; gap: 6px; }
.yr-ai-answer__fq { display: flex; justify-content: space-between; align-items: center; gap: 10px; text-align: left; padding: 9px 12px; border-radius: 10px;
  border: 1px solid var(--line); background: none; color: var(--ink); font: 13px var(--font); cursor: pointer;
  transition: border-color 160ms, background 160ms, padding 260ms cubic-bezier(.22,1,.36,1);
  animation: yr-ai-answer-in 420ms cubic-bezier(.22,1,.36,1) both; animation-delay: calc(var(--i) * 70ms); }
.yr-ai-answer__fq:hover { border-color: var(--line-strong); background: color-mix(in srgb, var(--ink) 4%, transparent); padding-left: 16px; }
.yr-ai-answer__fq span { color: var(--ink-faint); }
.yr-ai-answer :focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
@keyframes yr-ai-answer-in { from { opacity: 0; transform: translateY(8px); } }
@keyframes yr-ai-answer-fade { from { opacity: 0; } }
@keyframes yr-ai-answer-pop { from { opacity: 0; transform: scale(.4); } }
@keyframes yr-ai-answer-peek { from { opacity: 0; transform: translateX(-50%) scale(.9) translateY(4px); } to { transform: translateX(-50%); } }
@keyframes yr-ai-answer-blink { 50% { opacity: 0; } }
@media (max-width: 520px) { .yr-ai-answer__sources { grid-template-columns: 1fr; } }
.yr-ai-answer[data-still] *, .yr-ai-answer[data-still] *::before { animation: none !important; transition: none !important; }
.yr-ai-answer[data-still] .yr-ai-answer__peek { transform: translateX(-50%); }
`;

export type Source = { title: string; site: string; letter: string; color: string; snippet: string };
export type Answer = { question: string; text: string; followUps: string[] };

export type AiAnswerProps = {
  sources: Source[];
  /** Answer text; "[n]" marks a citation of sources[n - 1] */
  answer: Answer;
  onRegenerate?: () => void;
  onFollowUp?: (question: string) => void;
  /** Words per second while streaming */
  speed?: number;
};

// A token is a word (with its trailing space) or a citation number.
const tokenize = (s: string): (string | number)[] =>
  s.split(/(\[\d+\])/).flatMap((p) => (/^\[\d+\]$/.test(p) ? [Number(p.slice(1, -1))] : p.split(/(?<=\s)/).filter(Boolean)));

const Icon = ({ d }: { d: string }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>
);

export function AiAnswer({ sources, answer, onRegenerate, onFollowUp, speed = 28 }: AiAnswerProps) {
  useCss("ai-answer", CSS);
  const reduced = useReducedMotion();
  const tokens = tokenize(answer.text);
  const [shown, setShown] = useState(0);
  const [run, setRun] = useState(0);
  const [peek, setPeek] = useState<number | null>(null);
  const [vote, setVote] = useState<"up" | "down" | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setVote(null);
    if (reduced) { setShown(tokens.length); return; }
    setShown(0);
    let n = 0;
    // Sources land first, then the words stream.
    const start = setTimeout(() => {
      const id = setInterval(() => { n++; setShown(n); if (n >= tokens.length) clearInterval(id); }, 1000 / speed);
      cleanup = () => clearInterval(id);
    }, 500);
    let cleanup = () => clearTimeout(start);
    return () => { clearTimeout(start); cleanup(); };
  }, [answer, run, reduced]);

  const done = shown >= tokens.length;
  const plain = answer.text.replace(/\s*\[\d+\]/g, "");
  const copy = () => {
    navigator.clipboard?.writeText(plain).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  };

  return (
    <article className="yr-ai-answer" data-still={reduced ? "" : undefined} aria-busy={!done} onKeyDown={(e) => e.key === "Escape" && setPeek(null)}>
      <div className="yr-ai-answer__q" key={answer.question}>{answer.question}</div>
      <div className="yr-ai-answer__label"><span className="yr-ai-answer__mark" aria-hidden="true">A</span>Atlas · read {sources.length} sources</div>
      <div className="yr-ai-answer__sources" key={`s${run}${answer.question}`}>
        {sources.map((s, i) => (
          <div key={s.title} className="yr-ai-answer__src" style={{ "--i": i } as React.CSSProperties} data-lit={peek === i + 1 ? "" : undefined}>
            <div className="yr-ai-answer__src-top"><span className="yr-ai-answer__fav" style={{ background: s.color }}>{s.letter}</span>{i + 1} · {s.site}</div>
            <div className="yr-ai-answer__src-title">{s.title}</div>
          </div>
        ))}
      </div>
      <p className="yr-ai-answer__body" aria-live="polite">
        {tokens.slice(0, shown).map((t, i) =>
          typeof t === "number" ? (
            <span key={i} className="yr-ai-answer__cite" onMouseEnter={() => setPeek(t)} onMouseLeave={() => setPeek(null)}>
              <button className="yr-ai-answer__chip" aria-expanded={peek === t} aria-label={`Source ${t}: ${sources[t - 1].title}`}
                onFocus={() => setPeek(t)} onBlur={() => setPeek(null)} onClick={() => setPeek(t)}>{t}</button>
              {peek === t && (
                <span className="yr-ai-answer__peek" role="tooltip">
                  <span className="yr-ai-answer__src-top"><span className="yr-ai-answer__fav" style={{ background: sources[t - 1].color }}>{sources[t - 1].letter}</span>{sources[t - 1].site}</span>
                  <strong style={{ display: "block", marginTop: 6 }}>{sources[t - 1].title}</strong>
                  <p>{sources[t - 1].snippet}</p>
                </span>
              )}
            </span>
          ) : <span key={i} className="yr-ai-answer__word">{t}</span>
        )}
        {!done && <span className="yr-ai-answer__caret" aria-hidden="true" />}
      </p>
      {done && (
        <>
          <div className="yr-ai-answer__bar">
            <button className="yr-ai-answer__btn" onClick={copy}>
              <Icon d={copied ? "M5 12l5 5 9-10" : "M9 9h10v10H9zM5 15V5h10"} />{copied ? "Copied" : "Copy"}
            </button>
            <button className="yr-ai-answer__btn" onClick={() => { setRun((r) => r + 1); onRegenerate?.(); }}>
              <Icon d="M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7" />Regenerate
            </button>
            <button className="yr-ai-answer__btn" aria-pressed={vote === "up"} aria-label="Good answer" onClick={() => setVote(vote === "up" ? null : "up")}>
              <Icon d="M7 11v9H4v-9zM7 11l4-8a2 2 0 0 1 3 2l-1 5h6a2 2 0 0 1 2 2.3l-1.4 6.5A2 2 0 0 1 17.6 20H7" />
            </button>
            <button className="yr-ai-answer__btn" aria-pressed={vote === "down"} aria-label="Poor answer" onClick={() => setVote(vote === "down" ? null : "down")}>
              <Icon d="M17 13V4h3v9zM17 13l-4 8a2 2 0 0 1-3-2l1-5H5a2 2 0 0 1-2-2.3L4.4 5.2A2 2 0 0 1 6.4 4H17" />
            </button>
            {vote && <span className="yr-ai-answer__note" role="status" key={vote}>{vote === "up" ? "Thanks, noted." : "Thanks. We will use this to improve."}</span>}
          </div>
          <div className="yr-ai-answer__follow" aria-label="Follow-up questions">
            {answer.followUps.map((f, i) => (
              <button key={f} className="yr-ai-answer__fq" style={{ "--i": i } as React.CSSProperties} onClick={() => onFollowUp?.(f)}>
                {f}<span aria-hidden="true">→</span>
              </button>
            ))}
          </div>
        </>
      )}
    </article>
  );
}

const SOURCES: Source[] = [
  { title: "Heat pumps in cold climates", site: "northwind.energy", letter: "N", color: "#2f7de1", snippet: "Modern cold-climate units keep a coefficient of performance above 2 down to minus 15 °C." },
  { title: "Running cost survey 2026", site: "contoso.org", letter: "C", color: "#1f9d6b", snippet: "Households switching from oil saw yearly heating bills drop by 30 to 45 percent." },
  { title: "Installer field notes", site: "fabrikam.build", letter: "F", color: "#c2410c", snippet: "Most retrofit jobs need larger radiators in one or two rooms, not the whole house." },
];

const ANSWERS: Answer[] = [
  { question: "Is a heat pump worth it in a cold climate?",
    text: "Usually, yes. Current cold-climate models stay efficient well below freezing, moving two to three units of heat for each unit of power [1]. Compared with oil, owners report heating bills falling by roughly a third [2]. The main extra cost is upgrading a few radiators so they work at lower water temperatures [3].",
    followUps: ["How much does installation cost?", "Do I need to replace my radiators?"] },
  { question: "How much does installation cost?",
    text: "Expect the unit and fitting to be the largest share, with radiator upgrades adding a smaller amount [3]. Savings against oil usually repay the difference within eight to ten years [2], sooner in homes with good insulation [1].",
    followUps: ["Is a heat pump worth it in a cold climate?", "Do I need to replace my radiators?"] },
  { question: "Do I need to replace my radiators?",
    text: "Rarely all of them. Installers typically enlarge radiators in one or two cooler rooms [3], because a heat pump runs best with lower flow temperatures [1].",
    followUps: ["How much does installation cost?", "Is a heat pump worth it in a cold climate?"] },
];

export function Demo() {
  const [i, setI] = useState(0);
  const touched = useRef(false);
  // Until someone interacts, quietly move to the next question every so often so the preview stays alive.
  useEffect(() => {
    const id = setInterval(() => { if (!touched.current) setI((v) => (v + 1) % ANSWERS.length); }, 14000);
    return () => clearInterval(id);
  }, []);
  return (
    <div onPointerDown={() => (touched.current = true)} onKeyDown={() => (touched.current = true)} onMouseEnter={() => (touched.current = true)}>
      <AiAnswer sources={SOURCES} answer={ANSWERS[i]} onFollowUp={(q) => setI(ANSWERS.findIndex((a) => a.question === q))} />
    </div>
  );
}
