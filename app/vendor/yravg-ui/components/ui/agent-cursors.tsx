// Agent cursors: agents edit a shared document like teammates – live named pointers, suggestions typed letter by letter, images they place and resize, code they fix and comments beside the page.
import { useEffect, useRef, useState } from "react";
import { useCss, useReducedMotion, cx } from "../_shared";

const CSS = `
.yr-agent-cursors { width: 100%; max-width: 720px; font-family: var(--font); color: var(--ink); background: var(--surface); container-type: inline-size;
  border: 1px solid var(--line); border-radius: 18px; overflow: hidden; box-shadow: 0 24px 48px -32px rgba(0,0,0,.45); }
.yr-agent-cursors__bar { display: flex; align-items: center; gap: 10px; padding: 10px 14px; border-bottom: 1px solid var(--line); }
.yr-agent-cursors__file { font-size: 13px; font-weight: 600; flex: 1; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.yr-agent-cursors__who { display: flex; padding-left: 6px; }
.yr-agent-cursors__face { width: 26px; height: 26px; flex: none; border-radius: 50%; display: grid; place-items: center; font-size: 11px; font-weight: 700;
  color: var(--ink); background: color-mix(in srgb, var(--c) 22%, var(--surface)); border: 2px solid var(--surface); box-shadow: 0 0 0 1.5px var(--c);
  margin-left: -6px; position: relative; }
.yr-agent-cursors__face::after { content: ""; position: absolute; right: -2px; bottom: -2px; width: 8px; height: 8px; border-radius: 50%;
  background: var(--ok); border: 2px solid var(--surface); }
.yr-agent-cursors__face[data-idle]::after { background: var(--ink-faint); }
.yr-agent-cursors__btn { font: inherit; font-size: 12px; padding: 5px 10px; border-radius: 8px; border: 1px solid var(--line); background: transparent;
  color: var(--ink); cursor: pointer; transition: background 160ms, transform 160ms cubic-bezier(.34,1.56,.64,1); }
.yr-agent-cursors__btn:hover { background: color-mix(in srgb, var(--ink) 6%, transparent); }
.yr-agent-cursors__btn:active { transform: scale(.96); }
.yr-agent-cursors__btn:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.yr-agent-cursors__btn--go { background: var(--accent); border-color: var(--accent); color: var(--on-accent, #fff); }
.yr-agent-cursors__btn--go:hover { background: color-mix(in srgb, var(--accent) 85%, var(--ink)); }
.yr-agent-cursors__status { font-size: 12px; color: var(--ink-dim); padding: 8px 14px; border-bottom: 1px solid var(--line); min-height: 18px;
  background: color-mix(in srgb, var(--ink) 2%, transparent); }
.yr-agent-cursors__body { position: relative; display: grid; grid-template-columns: minmax(0, 1fr) 190px; }
.yr-agent-cursors__page { padding: 22px 22px 26px 26px; font-size: 14px; line-height: 1.65; color: var(--ink-dim); min-width: 0; }
.yr-agent-cursors__page h3 { margin: 0 0 10px; font-size: 20px; color: var(--ink); letter-spacing: -.01em; }
.yr-agent-cursors__page p { margin: 0 0 12px; }
.yr-agent-cursors__mark { border-radius: 3px; transition: background 400ms, box-shadow 400ms; }
.yr-agent-cursors__mark[data-on] { background: color-mix(in srgb, var(--warn) 24%, transparent); box-shadow: 0 0 0 2px color-mix(in srgb, var(--warn) 24%, transparent); }
.yr-agent-cursors__merged { color: var(--ink-dim); animation: yr-agent-cursors-merge 1.2s ease; }
@keyframes yr-agent-cursors-merge { from { background: color-mix(in srgb, var(--ok) 26%, transparent); } to { background: transparent; } }
.yr-agent-cursors__sugg { color: var(--accent); background: color-mix(in srgb, var(--accent) 10%, transparent);
  text-decoration: underline; text-decoration-color: color-mix(in srgb, var(--accent) 50%, transparent); text-underline-offset: 3px;
  transition: opacity 500ms, filter 500ms; }
.yr-agent-cursors__sugg[data-out] { opacity: 0; filter: blur(3px); }
.yr-agent-cursors__caret { display: inline-block; width: 2px; height: 1.1em; margin-left: 1px; vertical-align: -2px; background: var(--c, var(--accent));
  animation: yr-agent-cursors-blink 1s steps(1) infinite; }
@keyframes yr-agent-cursors-blink { 50% { opacity: 0; } }
.yr-agent-cursors__review { display: inline-flex; gap: 6px; margin-left: 8px; vertical-align: 1px; animation: yr-agent-cursors-pop 380ms cubic-bezier(.34,1.56,.64,1); }
@keyframes yr-agent-cursors-pop { from { opacity: 0; transform: scale(.85); } }
.yr-agent-cursors__fig { position: relative; width: 100%; height: 120px; margin: 4px 0 14px; border-radius: 12px; overflow: hidden;
  border: 1.5px dashed var(--line-strong); display: grid; place-items: center; font-size: 12px; color: var(--ink-faint);
  transition: width 900ms cubic-bezier(.22,1,.36,1), height 900ms cubic-bezier(.22,1,.36,1), box-shadow 300ms; }
.yr-agent-cursors__fig[data-size="small"] { width: 62%; height: 96px; }
.yr-agent-cursors__fig[data-resizing] { box-shadow: 0 0 0 2px var(--ok); }
.yr-agent-cursors__img { position: absolute; inset: 0; filter: blur(14px) saturate(.4); clip-path: inset(0 0 100% 0);
  transition: clip-path 1.4s cubic-bezier(.22,1,.36,1), filter 2.4s cubic-bezier(.22,1,.36,1) 300ms; }
.yr-agent-cursors__fig[data-phase="developing"] .yr-agent-cursors__img { clip-path: inset(0 0 0 0); }
.yr-agent-cursors__fig[data-phase="placed"] .yr-agent-cursors__img { clip-path: inset(0 0 0 0); filter: none; }
.yr-agent-cursors__fig[data-phase="placed"] { border-style: solid; border-color: transparent; }
.yr-agent-cursors__cap { position: absolute; left: 10px; bottom: 8px; font-size: 11px; padding: 2px 8px; border-radius: 99px;
  color: var(--ink); background: color-mix(in srgb, var(--surface) 80%, transparent); }
.yr-agent-cursors__handle { position: absolute; right: 4px; bottom: 4px; width: 10px; height: 10px; border-radius: 3px; background: var(--surface); border: 2px solid var(--ok);
  opacity: 0; transition: opacity 200ms; }
.yr-agent-cursors__fig[data-phase="placed"] .yr-agent-cursors__handle { opacity: 1; }
.yr-agent-cursors__size { position: absolute; right: 8px; top: 8px; font: 11px var(--mono); padding: 2px 6px; border-radius: 6px; color: var(--ink);
  background: color-mix(in srgb, var(--surface) 85%, transparent); animation: yr-agent-cursors-pop 260ms cubic-bezier(.34,1.56,.64,1); }
.yr-agent-cursors__code { margin: 4px 0 14px; padding: 10px 0; border-radius: 10px; border: 1px solid var(--line); background: var(--canvas);
  font: 12px/1.7 var(--mono); color: var(--ink-dim); overflow-x: auto; }
.yr-agent-cursors__line { display: block; padding: 0 12px; white-space: pre; transition: background 400ms; }
.yr-agent-cursors__line[data-state="flagged"] { background: color-mix(in srgb, var(--danger) 12%, transparent); }
.yr-agent-cursors__line[data-state="fixed"] { background: color-mix(in srgb, var(--ok) 12%, transparent); }
.yr-agent-cursors__bad { color: var(--danger); text-decoration: wavy underline var(--danger); text-underline-offset: 3px; }
.yr-agent-cursors__line[data-state="fixing"] .yr-agent-cursors__bad { text-decoration: line-through; opacity: .55; }
.yr-agent-cursors__good { color: var(--ok); }
.yr-agent-cursors__rail { position: relative; min-height: var(--rail-h, 0); border-left: 1px solid var(--line); padding: 12px 10px; background: color-mix(in srgb, var(--ink) 2%, transparent); }
.yr-agent-cursors__rail h4 { margin: 0 0 8px; font-size: 11px; font-weight: 600; letter-spacing: .06em; text-transform: uppercase; color: var(--ink-faint); }
.yr-agent-cursors__notes { list-style: none; margin: 0; padding: 0; }
.yr-agent-cursors__note { position: absolute; left: 10px; right: 10px; top: var(--y); padding: 8px 9px; border-radius: 10px; border: 1px solid var(--line);
  background: var(--surface); font-size: 12px; line-height: 1.45; color: var(--ink-dim); box-shadow: 0 8px 18px -14px rgba(0,0,0,.5);
  transition: top 600ms cubic-bezier(.22,1,.36,1); animation: yr-agent-cursors-slide 420ms cubic-bezier(.22,1,.36,1); }
.yr-agent-cursors__note b { display: flex; align-items: center; gap: 6px; font-size: 11px; color: var(--ink); margin-bottom: 3px; }
.yr-agent-cursors__note b i { width: 8px; height: 8px; border-radius: 50%; background: var(--c); }
.yr-agent-cursors__note .yr-agent-cursors__btn { margin-top: 6px; padding: 3px 8px; font-size: 11px; }
@keyframes yr-agent-cursors-slide { from { opacity: 0; transform: translateX(14px); } }
.yr-agent-cursors__empty { font-size: 12px; color: var(--ink-faint); }
.yr-agent-cursors__cursor { position: absolute; left: 0; top: 0; pointer-events: none; z-index: 2;
  transition: transform 700ms cubic-bezier(.22,1,.36,1); }
.yr-agent-cursors__tag { position: absolute; left: 14px; top: 16px; font-size: 11px; font-weight: 600; white-space: nowrap; padding: 2px 7px;
  border-radius: 6px 99px 99px 99px; color: var(--ink); background: color-mix(in srgb, var(--c) 22%, var(--surface)); border: 1px solid var(--c); }
@container (max-width: 540px) {
  .yr-agent-cursors__body { grid-template-columns: 1fr; }
  .yr-agent-cursors__rail { min-height: 0; border-left: 0; border-top: 1px solid var(--line); }
  .yr-agent-cursors__note { position: static; margin-bottom: 8px; }
  .yr-agent-cursors__page { padding: 18px 16px 20px; }
}
.yr-agent-cursors.is-reduced *, .yr-agent-cursors.is-reduced *::after { transition: none !important; animation: none !important; }
`;

export type CursorAgent = { id: "writer" | "artist" | "coder" | "reviewer"; name: string; color: string };
export type DocParagraph = { before: string; phrase: string; after: string };
export type DocCode = { lines: string[]; bug: { line: number; wrong: string; fix: string } };

export type AgentCursorsProps = {
  title: string;
  /** Writer, artist, coder and reviewer, in that order */
  agents: [CursorAgent, CursorAgent, CursorAgent, CursorAgent];
  paragraphs: DocParagraph[];
  /** One suggestion per paragraph, typed in turn by the writer agent */
  suggestions: string[];
  images: { caption: string; fill: string }[];
  /** A snippet with one wrong token the coder agent fixes */
  code: DocCode;
  /** One margin comment per paragraph, left by the reviewer agent */
  comments: string[];
};

type Phase = "typing" | "review" | "merged" | "dismissed";
type Pt = { x: number; y: number };

// coder clock, in 80 ms ticks: idle, flag the bug, type the fix, show it fixed
const C_FLAG = 22, C_FIX = 38, C_HOLD = 40;

export function AgentCursors({ title, agents, paragraphs, suggestions, images, code, comments }: AgentCursorsProps) {
  useCss("agent-cursors", CSS);
  const reduced = useReducedMotion();
  const [paused, setPaused] = useState(false);
  const [idx, setIdx] = useState(0);
  const [typed, setTyped] = useState(0);
  const [phase, setPhase] = useState<Phase>("typing");
  const [accepted, setAccepted] = useState<string[]>(() => paragraphs.map(() => ""));
  const [imgT, setImgT] = useState(0);
  const [img, setImg] = useState(0);
  const [codeT, setCodeT] = useState(0);
  const [mark, setMark] = useState(0);
  const [notes, setNotes] = useState<number[]>([]);
  const [pos, setPos] = useState<Record<string, Pt>>({});
  const [noteY, setNoteY] = useState<number[]>([]);
  const body = useRef<HTMLDivElement>(null);
  const caret = useRef<HTMLSpanElement>(null);
  const fig = useRef<HTMLDivElement>(null);
  const handle = useRef<HTMLSpanElement>(null);
  const token = useRef<HTMLSpanElement>(null);
  const marks = useRef<(HTMLSpanElement | null)[]>([]);
  const noteEls = useRef<(HTMLLIElement | null)[]>([]);
  const [railH, setRailH] = useState(0);
  const still = paused || reduced;

  const text = suggestions[idx];
  const para = idx % paragraphs.length;
  // reduced motion shows the settled state: image placed, code fixed
  const t = reduced ? 9 : imgT;
  const imgPhase = t < 2 ? "empty" : t < 5 ? "developing" : "placed";
  const resizing = t === 6 || t === 8;
  const small = t >= 6 && t < 8;
  const ct = reduced ? C_FIX + code.bug.fix.length : codeT;
  const codeState = ct < C_FLAG ? "idle" : ct < C_FIX ? "flagged" : ct < C_FIX + code.bug.fix.length ? "fixing" : "fixed";
  const [writer, artist, coder, reviewer] = agents;

  // Writer: type, wait for review (auto-accept so the demo keeps moving), then move on.
  useEffect(() => {
    if (paused) return;
    if (phase === "typing") {
      if (reduced) { setTyped(text.length); setPhase("review"); return; }
      const t = setInterval(() => setTyped((n) => {
        if (n + 1 >= text.length) { clearInterval(t); setPhase("review"); }
        return Math.min(n + 1, text.length);
      }), 42);
      return () => clearInterval(t);
    }
    if (phase === "review" && reduced) return;
    const t = setTimeout(() => {
      if (phase === "review") return accept();
      const next = (idx + 1) % suggestions.length;
      if (next === 0) { setAccepted(paragraphs.map(() => "")); setNotes([]); }
      setIdx(next); setTyped(0); setPhase("typing");
    }, phase === "review" ? 5000 : phase === "merged" ? 1300 : 700);
    return () => clearTimeout(t);
  }, [phase, paused, idx, reduced]);

  const accept = () => {
    setAccepted((a) => a.map((s, i) => (i === para ? s + text : s)));
    setPhase("merged");
  };

  // Artist, coder and reviewer run on their own clocks.
  useEffect(() => {
    if (still) return;
    const a = setInterval(() => setImgT((n) => {
      if (n >= 10) { setImg((i) => (i + 1) % images.length); return 0; }
      return n + 1;
    }), 1000);
    const c = setInterval(() => setCodeT((n) => (n >= C_FIX + code.bug.fix.length + C_HOLD ? 0 : n + 1)), 80);
    const m = setInterval(() => setMark((n) => (n + 1) % paragraphs.length), 3400);
    return () => { clearInterval(a); clearInterval(c); clearInterval(m); };
  }, [still]);

  // The reviewer leaves a margin comment on each phrase it checks.
  useEffect(() => { if (!paused) setNotes((n) => (n.includes(mark) ? n : [...n, mark])); }, [mark, paused]);

  // Point each cursor at what its agent is working on; line comments up with their phrase.
  useEffect(() => {
    const at = (el: Element | null | undefined, dx = 0, dy = 0): Pt | undefined => {
      if (!el || !body.current) return;
      const r = el.getBoundingClientRect(), p = body.current.getBoundingClientRect();
      return { x: r.right - p.left + dx, y: r.top - p.top + dy };
    };
    const place = () => {
      const w = body.current?.clientWidth ?? 400;
      setPos({
        writer: at(caret.current, 0, 6) ?? at(marks.current[para], 0, 6) ?? { x: w / 2, y: 60 },
        artist: imgPhase === "placed" ? at(handle.current, -4, -2) ?? { x: 60, y: 120 } : at(fig.current, -w / 3, 40) ?? { x: 60, y: 200 },
        coder: at(token.current, -6, 4) ?? { x: 80, y: 300 },
        reviewer: at(marks.current[mark], -10, 8) ?? { x: w - 80, y: 90 },
      });
      // stack comments at their phrase's height without overlapping
      let floor = 0;
      setNoteY(paragraphs.map((_, i) => {
        const y = Math.max(floor, (at(marks.current[i])?.y ?? 0) - 6);
        if (notes.includes(i)) floor = y + (noteEls.current[i]?.offsetHeight ?? 90) + 8;
        return y;
      }));
      setRailH(floor + 12);
    };
    place();
    const t = setInterval(place, 450);
    return () => clearInterval(t);
  }, [para, mark, imgPhase, phase, codeState, small, notes]);

  const busy: Record<string, string> = {
    writer: phase === "typing" ? "typing a suggestion" : phase === "review" ? "waiting for your review" : "moving to the next section",
    artist: imgPhase !== "placed" ? "adding an image" : resizing || small ? "resizing the image" : "fitting the image",
    coder: codeState === "fixed" ? "rerunning the snippet" : codeState === "idle" ? "reading the snippet" : "fixing a bug",
    reviewer: "checking facts and leaving comments",
  };

  const [l0, ...rest] = code.lines[code.bug.line].split(code.bug.wrong);
  const fixLen = Math.max(0, ct - C_FIX);

  return (
    <div className={cx("yr-agent-cursors", reduced && "is-reduced")}>
      <div className="yr-agent-cursors__bar">
        <span className="yr-agent-cursors__file">{title}</span>
        <div className="yr-agent-cursors__who" role="list" aria-label="Agents in this document">
          {agents.map((a) => (
            <span key={a.id} role="listitem" className="yr-agent-cursors__face" style={{ ["--c" as string]: a.color }} title={`${a.name}, ${busy[a.id]}`}
              aria-label={`${a.name}, ${paused ? "paused" : busy[a.id]}`} data-idle={paused || undefined}>{a.name[0]}</span>
          ))}
        </div>
        <button type="button" className="yr-agent-cursors__btn" aria-pressed={paused} onClick={() => setPaused((p) => !p)}>
          {paused ? "Resume agents" : "Pause agents"}
        </button>
      </div>
      <div className="yr-agent-cursors__status" aria-live="polite">
        {paused ? "Agents paused. Your edits are safe." : `${writer.name} is ${busy.writer}, ${artist.name} is ${busy.artist}, ${coder.name} is ${busy.coder}.`}
      </div>
      <div className="yr-agent-cursors__body" ref={body}>
        <div className="yr-agent-cursors__page">
          <h3>{title}</h3>
          {paragraphs.map((p, i) => (
            <div key={i}>
              <p>
                {p.before}
                <span ref={(el) => { marks.current[i] = el; }} className="yr-agent-cursors__mark" data-on={(!paused && mark === i) || undefined}>{p.phrase}</span>
                {p.after}
                {accepted[i] && <span key={accepted[i].length} className="yr-agent-cursors__merged">{accepted[i]}</span>}
                {i === para && phase !== "merged" && (
                  <>
                    <span className="yr-agent-cursors__sugg" data-out={phase === "dismissed" || undefined} aria-label={`Suggestion from ${writer.name}`}>
                      {text.slice(0, typed)}
                      <span ref={caret} className={phase === "typing" ? "yr-agent-cursors__caret" : undefined} aria-hidden="true" />
                    </span>
                    {phase === "review" && (
                      <span className="yr-agent-cursors__review">
                        <button type="button" className="yr-agent-cursors__btn yr-agent-cursors__btn--go" onClick={accept}>Accept</button>
                        <button type="button" className="yr-agent-cursors__btn" onClick={() => setPhase("dismissed")}>Dismiss</button>
                      </span>
                    )}
                  </>
                )}
              </p>
              {i === 0 && (
                <div ref={fig} className="yr-agent-cursors__fig" data-phase={imgPhase} data-size={small ? "small" : undefined} data-resizing={resizing || undefined}>
                  {imgPhase === "empty" && <span>{artist.name} is choosing an image</span>}
                  <div className="yr-agent-cursors__img" style={{ background: images[img].fill }} role="img" aria-label={images[img].caption} />
                  {imgPhase === "placed" && <span className="yr-agent-cursors__cap">{images[img].caption}</span>}
                  {resizing && <span className="yr-agent-cursors__size" aria-hidden="true">{small ? "62%" : "100%"}</span>}
                  <span ref={handle} className="yr-agent-cursors__handle" aria-hidden="true" />
                </div>
              )}
              {i === 1 && (
                <pre className="yr-agent-cursors__code" aria-label={`Code snippet, ${codeState === "fixed" ? `fixed by ${coder.name}` : codeState === "idle" ? "unchanged" : `${coder.name} is fixing line ${code.bug.line + 1}`}`}>
                  {code.lines.map((ln, n) => n !== code.bug.line
                    ? <code key={n} className="yr-agent-cursors__line">{ln}</code>
                    : <code key={n} className="yr-agent-cursors__line" data-state={codeState}>
                        {l0}
                        {codeState !== "fixed" && <span ref={codeState === "fixing" ? undefined : token} className={codeState === "idle" ? undefined : "yr-agent-cursors__bad"}>{code.bug.wrong}</span>}
                        {(codeState === "fixing" || codeState === "fixed") && (
                          <span ref={token} className="yr-agent-cursors__good">
                            {code.bug.fix.slice(0, fixLen)}
                            {codeState === "fixing" && <span className="yr-agent-cursors__caret" style={{ ["--c" as string]: coder.color }} aria-hidden="true" />}
                          </span>
                        )}
                        {rest.join(code.bug.wrong)}
                      </code>)}
                </pre>
              )}
            </div>
          ))}
        </div>
        <aside className="yr-agent-cursors__rail" aria-label="Comments" style={{ ["--rail-h" as string]: `${railH}px` }}>
          <h4>Comments</h4>
          {!notes.length && <p className="yr-agent-cursors__empty">{reviewer.name} has not commented yet.</p>}
          <ul className="yr-agent-cursors__notes">
            {notes.map((i) => (
              <li key={i} ref={(el) => { noteEls.current[i] = el; }} className="yr-agent-cursors__note" style={{ ["--y" as string]: `${noteY[i] ?? 0}px`, ["--c" as string]: reviewer.color }}>
                <b><i aria-hidden="true" />{reviewer.name} on “{paragraphs[i].phrase}”</b>
                {comments[i]}
                <div><button type="button" className="yr-agent-cursors__btn" onClick={() => setNotes((n) => n.filter((x) => x !== i))}>Resolve</button></div>
              </li>
            ))}
          </ul>
        </aside>
        {agents.map((a) => {
          const p = pos[a.id];
          return p ? (
            <div key={a.id} className="yr-agent-cursors__cursor" style={{ transform: `translate(${p.x}px, ${p.y}px)`, ["--c" as string]: a.color }} aria-hidden="true">
              <svg width="18" height="20" viewBox="0 0 18 20"><path d="M2 1.5 16 9l-6.2 1.6L6.6 17z" fill={a.color} stroke="var(--surface)" strokeWidth="1.5" strokeLinejoin="round" /></svg>
              <span className="yr-agent-cursors__tag">{a.name}</span>
            </div>
          ) : null;
        })}
      </div>
    </div>
  );
}

export function Demo() {
  return (
    <AgentCursors
      title="Northwind Notes, launch plan"
      agents={[
        { id: "writer", name: "Atlas", color: "var(--accent)" },
        { id: "artist", name: "Scout", color: "var(--ok)" },
        { id: "coder", name: "Patch", color: "var(--danger)" },
        { id: "reviewer", name: "Echo", color: "var(--warn)" },
      ]}
      paragraphs={[
        { before: "Notes reaches every team this quarter. ", phrase: "Rollout starts on 4 November", after: " and finishes within two weeks." },
        { before: "Support gets the ", phrase: "new help centre articles", after: " a week ahead. The banner shows from the rollout date:" },
        { before: "Current teams keep their plan, and ", phrase: "pricing stays the same", after: " until the March renewal." },
      ]}
      suggestions={[
        " Forty design partners get the beta first.",
        " Each article links to the matching in-app tip.",
        " Finance signs off the renewal letter by 20 January.",
      ]}
      images={[
        { caption: "Rollout map, by region", fill: "linear-gradient(135deg, color-mix(in srgb, var(--accent) 70%, #1b1f3a), color-mix(in srgb, var(--ok) 55%, #0d2a2a))" },
        { caption: "Team workspace, morning view", fill: "radial-gradient(circle at 30% 30%, #ffd28a, transparent 55%), linear-gradient(160deg, #f07a5c, #4b2a7a)" },
        { caption: "Help centre home", fill: "radial-gradient(circle at 70% 40%, #bfe8ff, transparent 50%), linear-gradient(120deg, #2a6f97, #13324a)" },
      ]}
      code={{
        lines: ["const start = new Date(\"2025-11-04\");", "const days = (now - start) / DAY;", "showBanner(days > 0);"],
        bug: { line: 2, wrong: "days > 0", fix: "days >= 0" },
      }}
      comments={[
        "Matches the release calendar.",
        "Two articles are still in draft, check with Support.",
        "Confirmed with Finance on Monday.",
      ]}
    />
  );
}
