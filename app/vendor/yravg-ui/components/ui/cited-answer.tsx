// Cited answer: each sentence is wired to the source it came from. Pointing at a citation lights up the sentence
// and its source; clicking unfolds the quoted passage with the matching words marked.
import { useEffect, useState } from "react";
import { useCss, useReducedMotion } from "../_shared";

const CSS = `
.yr-cited-answer { width: min(640px, 100%); box-sizing: border-box; padding: 20px; border-radius: 18px; border: 1px solid var(--line); background: var(--surface);
  color: var(--ink); font: 14.5px/1.7 var(--font); display: grid; gap: 16px; }
.yr-cited-answer__q { font-size: 17px; font-weight: 600; margin: 0; }
.yr-cited-answer__text { margin: 0; color: var(--ink-dim); }
.yr-cited-answer__sent { border-radius: 4px; padding: 1px 0; transition: background 260ms cubic-bezier(.22,1,.36,1), color 260ms;
  background: linear-gradient(color-mix(in srgb, var(--accent) 18%, transparent), color-mix(in srgb, var(--accent) 18%, transparent)) no-repeat 0 0 / 0% 100%;
  -webkit-box-decoration-break: clone; box-decoration-break: clone; }
.yr-cited-answer__sent[data-lit] { color: var(--ink); background-size: 100% 100%; transition: background-size 420ms cubic-bezier(.22,1,.36,1), color 200ms; }
.yr-cited-answer__chip { font: 600 11px/1 var(--mono); min-width: 19px; height: 19px; padding: 0 5px; margin: 0 3px; border-radius: 99px; vertical-align: 2px; cursor: pointer;
  border: 1px solid var(--line-strong); background: var(--surface); color: var(--ink-dim);
  transition: background 160ms, color 160ms, border-color 160ms, transform 260ms cubic-bezier(.34,1.56,.64,1); }
.yr-cited-answer__chip[data-lit] { background: var(--accent); border-color: var(--accent); color: var(--on-accent, #fff); transform: scale(1.15); }
.yr-cited-answer__list { display: grid; gap: 8px; list-style: none; margin: 0; padding: 0; }
.yr-cited-answer__src { border: 1px solid var(--line); border-radius: 12px; transition: border-color 220ms, box-shadow 320ms cubic-bezier(.22,1,.36,1), transform 320ms cubic-bezier(.34,1.56,.64,1); }
.yr-cited-answer__src[data-lit] { border-color: var(--accent); box-shadow: 0 10px 24px -16px var(--accent); transform: translateX(4px); }
.yr-cited-answer__src-head { display: flex; width: 100%; align-items: center; gap: 10px; padding: 10px 12px; border: 0; background: none; color: inherit; font: inherit; text-align: left; cursor: pointer; border-radius: 12px; }
.yr-cited-answer__num { width: 22px; height: 22px; border-radius: 7px; display: grid; place-items: center; flex: none; font: 600 11px var(--mono);
  background: color-mix(in srgb, var(--ink) 7%, transparent); transition: background 200ms, color 200ms; }
.yr-cited-answer__src[data-lit] .yr-cited-answer__num { background: var(--accent); color: var(--on-accent, #fff); }
.yr-cited-answer__src-title { flex: 1; min-width: 0; font-size: 13.5px; line-height: 1.35; }
.yr-cited-answer__src-title small { display: block; font-size: 11.5px; color: var(--ink-faint); }
.yr-cited-answer__chev { width: 16px; height: 16px; flex: none; color: var(--ink-faint); transition: transform 320ms cubic-bezier(.22,1,.36,1); }
[aria-expanded="true"] > .yr-cited-answer__chev { transform: rotate(180deg); }
.yr-cited-answer__fold { display: grid; grid-template-rows: 0fr; transition: grid-template-rows 420ms cubic-bezier(.22,1,.36,1); }
.yr-cited-answer__fold[data-open] { grid-template-rows: 1fr; }
.yr-cited-answer__fold > div { overflow: hidden; }
.yr-cited-answer__quote { margin: 0 12px 12px 44px; padding: 2px 0 2px 12px; border-left: 2px solid var(--accent); font-size: 13px; line-height: 1.6; color: var(--ink-dim); }
.yr-cited-answer__quote mark { color: var(--ink); border-radius: 3px; background: linear-gradient(color-mix(in srgb, var(--warn) 35%, transparent), color-mix(in srgb, var(--warn) 35%, transparent)) no-repeat 0 0 / 0% 100%;
  -webkit-box-decoration-break: clone; box-decoration-break: clone; }
.yr-cited-answer__fold[data-open] mark { background-size: 100% 100%; transition: background-size 600ms cubic-bezier(.22,1,.36,1) 260ms; }
.yr-cited-answer :focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.yr-cited-answer[data-still] * { transition: none !important; }
`;

export type CitedSource = { title: string; site: string };
export type CitedSentence = { text: string; source: number; quote: string; match: string };

export type CitedAnswerProps = { question: string; sources: CitedSource[]; sentences: CitedSentence[] };

const Chev = () => <svg className="yr-cited-answer__chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>;

// The quote with its matching words wrapped in <mark>.
function Quote({ quote, match }: { quote: string; match: string }) {
  const at = quote.indexOf(match);
  if (at < 0) return <>{quote}</>;
  return <>{quote.slice(0, at)}<mark>{match}</mark>{quote.slice(at + match.length)}</>;
}

export function CitedAnswer({ question, sources, sentences }: CitedAnswerProps) {
  useCss("cited-answer", CSS);
  const reduced = useReducedMotion();
  // What the pointer or focus is on: a sentence (its citation) or a whole source.
  const [hover, setHover] = useState<{ sent?: number; src?: number } | null>(null);
  const [open, setOpen] = useState<number | null>(null);
  const [auto, setAuto] = useState(0);
  const [idle, setIdle] = useState(true);

  // While nobody is pointing, walk through the citations so the wiring is visible.
  useEffect(() => {
    if (reduced || !idle) return;
    const id = setInterval(() => setAuto((a) => (a + 1) % sentences.length), 2200);
    return () => clearInterval(id);
  }, [reduced, idle, sentences.length]);

  // While idle the walk also unfolds each quote, so the marked words show without a click.
  const shown = open ?? (idle && !reduced ? auto : null);
  const cur = hover ?? (shown !== null ? { sent: shown } : null);
  const litSrc = cur?.src ?? (cur?.sent !== undefined ? sentences[cur.sent].source : null);
  const sentLit = (i: number) => cur?.sent === i || (cur?.src !== undefined && sentences[i].source === cur.src);
  const quoteFor = (s: number) => (shown !== null && sentences[shown].source === s ? shown : sentences.findIndex((x) => x.source === s));

  return (
    <article className="yr-cited-answer" data-still={reduced ? "" : undefined} onPointerEnter={() => setIdle(false)} onFocus={() => setIdle(false)}
      onKeyDown={(e) => e.key === "Escape" && setOpen(null)}>
      <h3 className="yr-cited-answer__q">{question}</h3>
      <p className="yr-cited-answer__text">
        {sentences.map((s, i) => (
          <span key={i}>
            <span className="yr-cited-answer__sent" data-lit={sentLit(i) ? "" : undefined}>{s.text}</span>
            <button className="yr-cited-answer__chip" data-lit={cur?.sent === i ? "" : undefined} aria-expanded={open === i}
              aria-label={`Source ${s.source + 1}, ${sources[s.source].title}. Show quote`}
              onPointerEnter={() => setHover({ sent: i })} onPointerLeave={() => setHover(null)} onFocus={() => setHover({ sent: i })} onBlur={() => setHover(null)}
              onClick={() => setOpen(open === i ? null : i)}>{s.source + 1}</button>{" "}
          </span>
        ))}
      </p>
      <ol className="yr-cited-answer__list" aria-label="Sources">
        {sources.map((src, k) => {
          const q = quoteFor(k);
          const expanded = shown !== null && sentences[shown].source === k;
          return (
            <li key={src.title} className="yr-cited-answer__src" data-lit={litSrc === k ? "" : undefined}
              onPointerEnter={() => setHover({ src: k })} onPointerLeave={() => setHover(null)}>
              <button className="yr-cited-answer__src-head" aria-expanded={expanded} onClick={() => setOpen(open !== null && sentences[open].source === k ? null : q)}
                onFocus={() => setHover({ src: k })} onBlur={() => setHover(null)}>
                <span className="yr-cited-answer__num">{k + 1}</span>
                <span className="yr-cited-answer__src-title">{src.title}<small>{src.site}</small></span>
                <Chev />
              </button>
              <div className="yr-cited-answer__fold" data-open={expanded ? "" : undefined}>
                <div>
                  {q >= 0 && <blockquote className="yr-cited-answer__quote" key={expanded ? shown! : -1}><Quote quote={sentences[q].quote} match={sentences[q].match} /></blockquote>}
                </div>
              </div>
            </li>
          );
        })}
      </ol>
    </article>
  );
}

const SOURCES: CitedSource[] = [
  { title: "Sleep and memory consolidation, a review", site: "contoso-journal.org" },
  { title: "How naps change afternoon focus", site: "northwind.health" },
  { title: "Caffeine timing field study", site: "litware.lab" },
];
const SENTENCES: CitedSentence[] = [
  { text: "During deep sleep the brain replays what it learned that day, which helps new facts stick.", source: 0,
    quote: "Recordings show that hippocampal activity during slow-wave sleep replays patterns from waking learning, and this replay predicts next-day recall.", match: "replays patterns from waking learning" },
  { text: "A short nap of about twenty minutes restores alertness without leaving you groggy.", source: 1,
    quote: "Participants who napped for 15 to 20 minutes reported higher alertness and showed no grogginess, unlike the 60-minute group.", match: "15 to 20 minutes reported higher alertness" },
  { text: "Coffee within six hours of bedtime can still cut total sleep.", source: 2,
    quote: "A 400 mg dose taken six hours before bed still reduced total sleep time by more than one hour.", match: "six hours before bed still reduced total sleep" },
  { text: "Losing even one night of sleep makes recall noticeably worse the next day.", source: 0,
    quote: "After a single night without sleep, recall of new word pairs fell by roughly 40 percent.", match: "recall of new word pairs fell by roughly 40 percent" },
];

export function Demo() {
  return <CitedAnswer question="Does sleep really help you remember things?" sources={SOURCES} sentences={SENTENCES} />;
}
