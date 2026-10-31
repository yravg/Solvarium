// Decision tree: an agent stuck on a choice lays out its options and their consequences, marks the risky ones and highlights its own pick;
// you choose a path, or write your own, which grows into the tree as a new branch.
import { useEffect, useRef, useState } from "react";
import { useCss, useReducedMotion } from "../_shared";

const CSS = `
.yr-decision-tree { width: 100%; max-width: 680px; box-sizing: border-box; padding: 16px; border-radius: 18px; border: 1px solid var(--line);
  background: var(--surface); color: var(--ink); font-family: var(--font); font-size: 12px; }
.yr-decision-tree__head { display: flex; align-items: center; gap: 8px; margin-bottom: 12px; font-size: 13px; color: var(--ink-dim); min-height: 20px; }
.yr-decision-tree__spin { width: 12px; height: 12px; border-radius: 50%; border: 2px solid var(--track); border-top-color: var(--accent); animation: yr-decision-tree-spin .8s linear infinite; }
.yr-decision-tree__scroll { overflow-x: auto; }
.yr-decision-tree__stage { position: relative; min-width: 560px; aspect-ratio: 600 / 320; }
.yr-decision-tree__svg { position: absolute; inset: 0; width: 100%; height: 100%; overflow: visible; }
.yr-decision-tree__edge { fill: none; stroke: var(--line-strong); stroke-width: 1.5; stroke-dasharray: 1; stroke-dashoffset: 1;
  animation: yr-decision-tree-draw 600ms cubic-bezier(.22,1,.36,1) var(--d) forwards; transition: stroke 300ms, stroke-width 300ms, opacity 300ms; }
.yr-decision-tree__edge[data-on] { stroke: var(--accent); stroke-width: 2.5; }
.yr-decision-tree__edge[data-off] { opacity: .35; }
.yr-decision-tree__node { position: absolute; transform: translateY(-50%); box-sizing: border-box; border-radius: 10px; border: 1px solid var(--line);
  background: var(--surface); padding: 6px 9px; line-height: 1.3; animation: yr-decision-tree-pop 500ms cubic-bezier(.34,1.56,.64,1) var(--d) both;
  transition: border-color 250ms, box-shadow 250ms, opacity 300ms, background 250ms, top 520ms cubic-bezier(.22,1,.36,1); }
.yr-decision-tree__root { font-weight: 600; font-size: 12.5px; background: color-mix(in srgb, var(--ink) 5%, var(--surface)); }
.yr-decision-tree__opt { font: inherit; color: var(--ink); text-align: left; cursor: pointer; display: grid; gap: 2px; }
.yr-decision-tree__opt b { font-weight: 600; font-size: 12.5px; }
.yr-decision-tree__opt span { color: var(--ink-dim); font-size: 11px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.yr-decision-tree__opt[data-own] { border-style: dashed; }
.yr-decision-tree__opt:hover { border-color: var(--line-strong); }
.yr-decision-tree__opt:focus-visible, .yr-decision-tree__btn:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.yr-decision-tree__opt[data-scan] { border-color: var(--accent); box-shadow: 0 0 0 4px color-mix(in srgb, var(--accent) 16%, transparent); }
.yr-decision-tree__opt[aria-checked="true"] { border-color: var(--accent); background: color-mix(in srgb, var(--accent) 12%, var(--surface));
  box-shadow: 0 8px 22px -12px color-mix(in srgb, var(--accent) 70%, transparent); }
.yr-decision-tree__node[data-off] { opacity: .45; }
.yr-decision-tree__opt .yr-decision-tree__badge { position: absolute; top: -9px; right: 8px; font: 600 9.5px var(--font); letter-spacing: .04em; text-transform: uppercase; padding: 2px 6px;
  border-radius: 99px; background: var(--accent); color: var(--on-accent, #fff); animation: yr-decision-tree-badge 400ms cubic-bezier(.34,1.56,.64,1); }
.yr-decision-tree__con { color: var(--ink-dim); font-size: 11px; display: flex; align-items: center; gap: 6px; }
.yr-decision-tree__con[data-risk] { border-color: color-mix(in srgb, var(--danger) 55%, var(--line)); color: var(--ink); background: color-mix(in srgb, var(--danger) 7%, var(--surface)); }
.yr-decision-tree__con svg { flex: none; color: var(--danger); }
.yr-decision-tree__foot { display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; margin-top: 12px; min-height: 32px; }
.yr-decision-tree__why { color: var(--ink-dim); font-size: 12px; line-height: 1.45; flex: 1 1 260px; animation: yr-decision-tree-fade 400ms ease; }
.yr-decision-tree__why strong { color: var(--ink); }
.yr-decision-tree__btn { border: 0; background: var(--accent); color: var(--on-accent, #fff); font: 600 12px var(--font); padding: 7px 12px; border-radius: 8px; cursor: pointer;
  transition: transform 160ms cubic-bezier(.34,1.56,.64,1), filter 160ms; }
.yr-decision-tree__btn:hover { filter: brightness(1.08); }
.yr-decision-tree__btn:active { transform: scale(.96); }
.yr-decision-tree__btn[data-ghost] { background: none; color: var(--ink); border: 1px solid var(--line); }
.yr-decision-tree__btn:disabled { opacity: .45; cursor: default; }
.yr-decision-tree__write { display: flex; gap: 6px; flex: 1 1 100%; animation: yr-decision-tree-fade 360ms cubic-bezier(.22,1,.36,1); }
.yr-decision-tree__input { flex: 1; min-width: 0; font: 12.5px var(--font); color: var(--ink); background: var(--surface); border: 1px solid var(--line-strong);
  border-radius: 8px; padding: 7px 10px; transition: border-color 200ms, box-shadow 200ms; }
.yr-decision-tree__input::placeholder { color: var(--ink-faint); }
.yr-decision-tree__input:focus-visible { outline: none; border-color: var(--accent); box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 20%, transparent); }
@keyframes yr-decision-tree-draw { to { stroke-dashoffset: 0; } }
@keyframes yr-decision-tree-pop { from { opacity: 0; transform: translateY(-50%) scale(.9); } }
@keyframes yr-decision-tree-badge { from { opacity: 0; transform: scale(.6); } }
@keyframes yr-decision-tree-fade { from { opacity: 0; transform: translateY(4px); } }
@keyframes yr-decision-tree-spin { to { transform: rotate(360deg); } }
.yr-decision-tree[data-reduced] * { animation: none !important; transition: none !important; stroke-dashoffset: 0; }
`;

export type Consequence = { text: string; risky?: boolean };
export type DecisionOption = { id: string; label: string; note: string; consequences: Consequence[] };
export type DecisionTreeProps = {
  question: string;
  options: DecisionOption[];
  /** The agent's own pick */
  pick: string;
  reason: string;
  /** id is "own" with the text when you wrote your own path */
  onConfirm?: (id: string, text?: string) => void;
};

const Risk = () => (
  <svg width="12" height="12" viewBox="0 0 16 16" aria-hidden="true"><path d="M8 2 15 14H1Z" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" /><path d="M8 7v3M8 12v.01" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg>
);

// Layout in a 600 x 320 box: root, options, consequences in three columns.
const X = { root: 0, rootW: 150, opt: 196, optW: 168, con: 412, conW: 188 };

export function DecisionTree({ question, options, pick, reason, onConfirm }: DecisionTreeProps) {
  useCss("decision-tree", CSS);
  const reduced = useReducedMotion();
  const [scan, setScan] = useState(reduced ? options.length : -1);
  const [chosen, setChosen] = useState(pick);
  const [confirmed, setConfirmed] = useState(false);
  const [own, setOwn] = useState<string | null>(null);
  const [writing, setWriting] = useState(false);
  const [draft, setDraft] = useState("");
  const group = useRef<HTMLDivElement>(null);
  const thinking = scan < options.length;
  // Your own path joins the tree as one more branch.
  const opts: DecisionOption[] = own ? [...options, { id: "own", label: "Your own path", note: own, consequences: [{ text: "The agent re-plans around it" }] }] : options;
  const submit = () => {
    const t = draft.trim();
    if (!t) return;
    setOwn(t); setChosen("own"); setConfirmed(false); setWriting(false);
  };

  // The agent looks at each option in turn before it settles on its pick.
  useEffect(() => {
    if (reduced || scan >= options.length) return;
    const t = setTimeout(() => setScan((s) => s + 1), scan < 0 ? 1100 : 700);
    return () => clearTimeout(t);
  }, [scan, reduced, options.length]);

  const rowH = 320 / opts.length;
  const oy = (i: number) => rowH * (i + 0.5);
  const cy = (i: number, j: number, n: number) => oy(i) + (j - (n - 1) / 2) * Math.min(48, rowH / n);
  const pct = (x: number, w = 600) => `${(x / w) * 100}%`;
  const curve = (x1: number, y1: number, x2: number, y2: number) => `M${x1} ${y1} C${(x1 + x2) / 2} ${y1} ${(x1 + x2) / 2} ${y2} ${x2} ${y2}`;
  const active = (id: string) => !thinking && chosen === id;

  const keys = (e: React.KeyboardEvent, i: number) => {
    const d = e.key === "ArrowDown" || e.key === "ArrowRight" ? 1 : e.key === "ArrowUp" || e.key === "ArrowLeft" ? -1 : 0;
    if (!d || thinking) return;
    e.preventDefault();
    const n = (i + d + opts.length) % opts.length;
    setChosen(opts[n].id);
    setConfirmed(false);
    group.current?.querySelectorAll<HTMLButtonElement>("[role=radio]")[n]?.focus();
  };

  const picked = opts.find((o) => o.id === chosen)!;
  return (
    <section className="yr-decision-tree" data-reduced={reduced ? "" : undefined} aria-label="Decision tree">
      <div className="yr-decision-tree__head" aria-live="polite">
        {thinking ? <><span className="yr-decision-tree__spin" aria-hidden="true" />Weighing {options.length} options</> : confirmed ? "Decision made, the agent carries on" : "The agent needs a decision to continue"}
      </div>
      <div className="yr-decision-tree__scroll">
        <div className="yr-decision-tree__stage" ref={group} role="radiogroup" aria-label={question}>
          <svg className="yr-decision-tree__svg" viewBox="0 0 600 320" preserveAspectRatio="none" aria-hidden="true">
            {opts.map((o, i) => (
              <g key={o.id}>
                <path className="yr-decision-tree__edge" pathLength={1} d={curve(X.rootW, 160, X.opt, oy(i))} style={{ ["--d" as string]: `${i * 120}ms` }}
                  data-on={active(o.id) ? "" : undefined} data-off={!thinking && chosen !== o.id ? "" : undefined} />
                {o.consequences.map((c, j) => (
                  <path key={j} className="yr-decision-tree__edge" pathLength={1} d={curve(X.opt + X.optW, oy(i), X.con, cy(i, j, o.consequences.length))}
                    style={{ ["--d" as string]: `${400 + i * 120 + j * 60}ms` }}
                    data-on={active(o.id) ? "" : undefined} data-off={!thinking && chosen !== o.id ? "" : undefined} />
                ))}
              </g>
            ))}
          </svg>
          <div className="yr-decision-tree__node yr-decision-tree__root" style={{ left: 0, top: "50%", width: pct(X.rootW), ["--d" as string]: "0ms" }}>{question}</div>
          {opts.map((o, i) => (
            <button key={o.id} role="radio" data-own={o.id === "own" ? "" : undefined} aria-checked={!thinking && chosen === o.id} tabIndex={(thinking ? i === 0 : chosen === o.id) ? 0 : -1}
              className="yr-decision-tree__node yr-decision-tree__opt" data-scan={scan === i ? "" : undefined} data-off={!thinking && chosen !== o.id ? "" : undefined}
              style={{ left: pct(X.opt), width: pct(X.optW), top: pct(oy(i), 320), ["--d" as string]: `${150 + i * 120}ms` }}
              onClick={() => { if (!thinking) { setChosen(o.id); setConfirmed(false); } }} onKeyDown={(e) => keys(e, i)}
              aria-label={`${o.label}. ${o.note}. ${o.consequences.map((c) => (c.risky ? `Risk: ${c.text}` : c.text)).join(". ")}${o.id === pick ? ". The agent's pick" : ""}`}>
              {!thinking && o.id === pick && <span className="yr-decision-tree__badge">Agent's pick</span>}
              <b>{o.label}</b><span>{o.note}</span>
            </button>
          ))}
          {opts.map((o, i) => o.consequences.map((c, j) => (
            <div key={`${o.id}${j}`} className="yr-decision-tree__node yr-decision-tree__con" data-risk={c.risky ? "" : undefined}
              data-off={!thinking && chosen !== o.id ? "" : undefined} aria-hidden="true"
              style={{ left: pct(X.con), width: pct(X.conW), top: pct(cy(i, j, o.consequences.length), 320), ["--d" as string]: `${550 + i * 120 + j * 60}ms` }}>
              {c.risky && <Risk />}{c.text}
            </div>
          )))}
        </div>
      </div>
      <div className="yr-decision-tree__foot">
        {!thinking && (
          <p className="yr-decision-tree__why" key={chosen + confirmed} style={{ margin: 0 }}>
            {chosen === "own" ? <>You wrote <strong>your own path</strong>. The agent will plan around it before acting.</>
              : chosen === pick ? <><strong>Why {picked.label.toLowerCase()}:</strong> {reason}</> : <>You picked <strong>{picked.label}</strong> over the agent's choice.{picked.consequences.some((c) => c.risky) ? " It carries a marked risk." : ""}</>}
          </p>
        )}
        {!thinking && !confirmed && !writing && (
          <span style={{ display: "flex", gap: 6 }}>
            <button className="yr-decision-tree__btn" data-ghost="" onClick={() => { setDraft(own ?? ""); setWriting(true); }}>{own ? "Edit my path" : "Write my own"}</button>
            <button className="yr-decision-tree__btn" onClick={() => { setConfirmed(true); onConfirm?.(chosen, chosen === "own" ? own! : undefined); }}>Go with {picked.label.toLowerCase()}</button>
          </span>
        )}
        {writing && (
          <form className="yr-decision-tree__write" onSubmit={(e) => { e.preventDefault(); submit(); }} onKeyDown={(e) => e.key === "Escape" && setWriting(false)}>
            <input className="yr-decision-tree__input" autoFocus value={draft} onChange={(e) => setDraft(e.target.value)} maxLength={80}
              aria-label="Your own path" placeholder="Describe what the agent should do instead" />
            <button type="submit" className="yr-decision-tree__btn" disabled={!draft.trim()}>Add path</button>
            <button type="button" className="yr-decision-tree__btn" data-ghost="" onClick={() => setWriting(false)}>Cancel</button>
          </form>
        )}
        {confirmed && <button className="yr-decision-tree__btn" data-ghost="" onClick={() => setConfirmed(false)}>Change</button>}
      </div>
    </section>
  );
}

const CASES: Omit<DecisionTreeProps, "onConfirm">[] = [
  {
    question: "The orders table migration locks writes for about 4 minutes",
    pick: "shadow",
    reason: "it keeps checkout writable and the cut-over is reversible until the old table is dropped.",
    options: [
      { id: "now", label: "Run it now", note: "Simplest path", consequences: [{ text: "Checkout down for 4 min", risky: true }, { text: "Done in one step" }] },
      { id: "shadow", label: "Shadow table", note: "Copy, then swap", consequences: [{ text: "No downtime" }, { text: "Takes about 40 min" }] },
      { id: "night", label: "Wait for 02:00", note: "Low traffic window", consequences: [{ text: "Blocks the release a day" }, { text: "Nobody on call", risky: true }] },
    ],
  },
  {
    question: "Two test suites fail after the dependency bump",
    pick: "fix",
    reason: "both failures come from one renamed option, so the fix is small and keeps the security patch.",
    options: [
      { id: "pin", label: "Pin old version", note: "Revert the bump", consequences: [{ text: "Keeps a known CVE", risky: true }, { text: "Green in minutes" }] },
      { id: "fix", label: "Fix the callers", note: "Rename one option", consequences: [{ text: "6 files to touch" }, { text: "Keeps the patch" }] },
      { id: "skip", label: "Skip the tests", note: "Ship and follow up", consequences: [{ text: "Hides a real break", risky: true }, { text: "Fastest merge" }] },
    ],
  },
];

export function Demo() {
  const reduced = useReducedMotion();
  const [n, setN] = useState(0);
  const [held, setHeld] = useState(false);
  useEffect(() => {
    if (reduced || held) return;
    const t = setTimeout(() => setN((x) => (x + 1) % CASES.length), 9000);
    return () => clearTimeout(t);
  }, [n, reduced, held]);
  return (
    <div style={{ width: 660, maxWidth: "100%", padding: 8 }} onPointerDown={() => setHeld(true)} onKeyDown={() => setHeld(true)}>
      <DecisionTree key={n} {...CASES[n]} />
    </div>
  );
}
