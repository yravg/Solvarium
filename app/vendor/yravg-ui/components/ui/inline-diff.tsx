// Inline diff: suggested edits to prose shown in place as struck and added words. Accept or reject each one
// from its popover or with the keyboard, take all at once, and undo any decision.
import { useRef, useState } from "react";
import { useCss, useReducedMotion } from "../_shared";

const CSS = `
.yr-inline-diff { width: min(640px, 100%); box-sizing: border-box; border-radius: 18px; border: 1px solid var(--line); background: var(--surface); color: var(--ink); font: 14px/1.5 var(--font); }
.yr-inline-diff__bar { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; padding: 12px 16px; border-bottom: 1px solid var(--line); }
.yr-inline-diff__count { flex: 1; font-size: 13px; color: var(--ink-dim); font-variant-numeric: tabular-nums; }
.yr-inline-diff__count b { color: var(--ink); }
.yr-inline-diff__btn { display: inline-flex; align-items: center; gap: 6px; height: 30px; padding: 0 11px; border-radius: 9px; border: 1px solid var(--line); background: none; color: var(--ink-dim);
  font: 500 12.5px var(--font); cursor: pointer; transition: background 150ms, color 150ms, transform 220ms cubic-bezier(.34,1.56,.64,1); }
.yr-inline-diff__btn:hover:not(:disabled) { background: color-mix(in srgb, var(--ink) 6%, transparent); color: var(--ink); }
.yr-inline-diff__btn:active:not(:disabled) { transform: scale(.94); }
.yr-inline-diff__btn:disabled { opacity: .4; cursor: default; }
.yr-inline-diff__btn svg { width: 14px; height: 14px; }
.yr-inline-diff__text { margin: 0; padding: 20px 20px 24px; font-size: 16px; line-height: 2; outline: none; }
.yr-inline-diff__wrap { position: relative; }
.yr-inline-diff__change { font: inherit; color: inherit; background: none; border: 0; padding: 1px 2px; margin: 0 -2px; border-radius: 5px; cursor: pointer;
  transition: background 180ms, box-shadow 180ms; }
.yr-inline-diff__change:hover { background: color-mix(in srgb, var(--ink) 6%, transparent); }
.yr-inline-diff__change[data-active] { background: color-mix(in srgb, var(--accent) 12%, transparent); box-shadow: 0 0 0 2px color-mix(in srgb, var(--accent) 50%, transparent); }
.yr-inline-diff__change:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.yr-inline-diff del { color: var(--danger); text-decoration: line-through 1.5px; background: color-mix(in srgb, var(--danger) 10%, transparent); border-radius: 3px; padding: 0 2px; }
.yr-inline-diff ins { color: var(--ok); text-decoration: none; background: color-mix(in srgb, var(--ok) 13%, transparent); border-radius: 3px; padding: 0 2px; margin-left: 2px; }
.yr-inline-diff__done { border-radius: 4px; animation: yr-inline-diff-settle 900ms ease both; }
.yr-inline-diff__done[data-kind="rejected"] { animation-name: yr-inline-diff-revert; }
.yr-inline-diff__pop { position: absolute; z-index: 5; left: 50%; bottom: calc(100% + 6px); display: flex; gap: 4px; padding: 4px; border-radius: 11px; white-space: nowrap;
  border: 1px solid var(--line-strong); background: var(--surface); box-shadow: 0 14px 30px -14px rgba(0,0,0,.5); font-size: 12.5px; line-height: 1;
  transform: translateX(-50%); transform-origin: bottom center; animation: yr-inline-diff-pop 240ms cubic-bezier(.34,1.56,.64,1) both; }
.yr-inline-diff__pop button { display: inline-flex; align-items: center; gap: 6px; height: 28px; padding: 0 9px; border-radius: 8px; border: 0; background: none; color: var(--ink); font: 500 12.5px var(--font); cursor: pointer; }
.yr-inline-diff__pop button:hover { background: color-mix(in srgb, var(--ink) 7%, transparent); }
.yr-inline-diff__pop button:focus-visible { outline: 2px solid var(--accent); }
.yr-inline-diff kbd { font: 11px var(--mono); padding: 1px 5px; border-radius: 4px; border: 1px solid var(--line); color: var(--ink-faint); }
.yr-inline-diff__dot { width: 8px; height: 8px; border-radius: 50%; }
.yr-inline-diff__keys { padding: 0 20px 14px; font-size: 12px; color: var(--ink-faint); display: flex; flex-wrap: wrap; gap: 12px; }
.yr-inline-diff__bar :focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
@keyframes yr-inline-diff-settle { from { background: color-mix(in srgb, var(--ok) 35%, transparent); } }
@keyframes yr-inline-diff-revert { from { background: color-mix(in srgb, var(--ink) 18%, transparent); } }
@keyframes yr-inline-diff-pop { from { opacity: 0; transform: translateX(-50%) translateY(6px) scale(.9); } }
.yr-inline-diff[data-still] * { animation: none !important; transition: none !important; }
`;

export type Edit = { del: string; ins: string };
/** Prose as plain strings with suggested edits between them */
export type DiffPart = string | Edit;
type Decision = "accepted" | "rejected";

export type InlineDiffProps = {
  parts: DiffPart[];
  onChange?: (text: string, decisions: (Decision | undefined)[]) => void;
};

const Svg = ({ d }: { d: string }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>
);

export function InlineDiff({ parts, onChange }: InlineDiffProps) {
  useCss("inline-diff", CSS);
  const reduced = useReducedMotion();
  const edits = parts.filter((p): p is Edit => typeof p !== "string");
  const [dec, setDec] = useState<(Decision | undefined)[]>(() => edits.map(() => undefined));
  const [history, setHistory] = useState<(Decision | undefined)[][]>([]);
  const [active, setActive] = useState<number | null>(0);
  const root = useRef<HTMLDivElement>(null);
  const left = dec.filter((d) => !d).length;

  const commit = (next: (Decision | undefined)[]) => {
    setHistory((h) => [...h, dec]);
    setDec(next);
    let k = 0;
    onChange?.(parts.map((p) => (typeof p === "string" ? p : next[k++] === "rejected" ? p.del : p.ins)).join(""), next);
  };
  const focusChange = (i: number | null) => {
    setActive(i);
    if (i !== null) requestAnimationFrame(() => root.current?.querySelector<HTMLElement>(`[data-edit="${i}"]`)?.focus());
  };
  // After a decision, move to the next open edit after this one (wrapping round).
  const nextOpen = (from: number, d: (Decision | undefined)[]) => {
    for (let s = 1; s <= d.length; s++) { const i = (from + s) % d.length; if (!d[i]) return i; }
    return null;
  };
  const decide = (i: number, d: Decision) => {
    const next = dec.map((x, k) => (k === i ? d : x));
    commit(next);
    focusChange(nextOpen(i, next));
  };
  const all = (d: Decision) => { commit(dec.map((x) => x ?? d)); setActive(null); };
  const undo = () => {
    if (!history.length) return;
    const prev = history[history.length - 1];
    const changed = prev.findIndex((x, k) => x !== dec[k]);
    setHistory((h) => h.slice(0, -1));
    setDec(prev);
    focusChange(changed >= 0 ? changed : active);
  };
  const move = (dir: 1 | -1) => {
    const open = dec.map((d, i) => (d ? -1 : i)).filter((i) => i >= 0);
    if (!open.length) return;
    const at = active === null ? -1 : open.indexOf(active);
    focusChange(open[(at + dir + open.length) % open.length] ?? open[0]);
  };

  const keys = (e: React.KeyboardEvent) => {
    const k = e.key.toLowerCase();
    if ((e.metaKey || e.ctrlKey) && k === "z") { e.preventDefault(); undo(); return; }
    if (e.metaKey || e.ctrlKey || e.altKey || (e.target as HTMLElement).closest(".yr-inline-diff__bar")) return;
    if (k === "arrowright" || k === "j") { e.preventDefault(); move(1); }
    else if (k === "arrowleft" || k === "k") { e.preventDefault(); move(-1); }
    else if (k === "escape") setActive(null);
    else if (active !== null && !dec[active] && (k === "a" || k === "enter")) { e.preventDefault(); decide(active, "accepted"); }
    else if (active !== null && !dec[active] && (k === "r" || k === "backspace")) { e.preventDefault(); decide(active, "rejected"); }
  };

  let n = -1;
  return (
    <div className="yr-inline-diff" ref={root} onKeyDown={keys} data-still={reduced ? "" : undefined}>
      <div className="yr-inline-diff__bar">
        <span className="yr-inline-diff__count" aria-live="polite">{left ? <><b>{left}</b> of {edits.length} edits to review</> : "All edits reviewed"}</span>
        <button className="yr-inline-diff__btn" onClick={undo} disabled={!history.length} aria-label="Undo last decision"><Svg d="M9 14L4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3" />Undo</button>
        <button className="yr-inline-diff__btn" onClick={() => all("rejected")} disabled={!left}>Reject all</button>
        <button className="yr-inline-diff__btn" onClick={() => all("accepted")} disabled={!left}><Svg d="M5 12l5 5 9-10" />Accept all</button>
      </div>
      <p className="yr-inline-diff__text">
        {parts.map((p, pi) => {
          if (typeof p === "string") return <span key={pi}>{p}</span>;
          const i = ++n;
          const d = dec[i];
          if (d) return <span key={`${pi}${d}`} className="yr-inline-diff__done" data-kind={d}>{d === "accepted" ? p.ins : p.del}</span>;
          return (
            <span key={pi} className="yr-inline-diff__wrap">
              <button className="yr-inline-diff__change" data-edit={i} data-active={active === i ? "" : undefined}
                aria-label={`Edit ${i + 1}: replace "${p.del}" with "${p.ins}"`} onClick={() => setActive(i)} onFocus={() => setActive(i)}>
                {p.del && <del>{p.del}</del>}{p.ins && <ins>{p.ins}</ins>}
              </button>
              {active === i && (
                <span className="yr-inline-diff__pop" role="group" aria-label={`Edit ${i + 1}`}>
                  <button onClick={() => decide(i, "accepted")}><span className="yr-inline-diff__dot" style={{ background: "var(--ok)" }} />Accept<kbd>A</kbd></button>
                  <button onClick={() => decide(i, "rejected")}><span className="yr-inline-diff__dot" style={{ background: "var(--danger)" }} />Reject<kbd>R</kbd></button>
                </span>
              )}
            </span>
          );
        })}
      </p>
      <div className="yr-inline-diff__keys" aria-hidden="true">
        <span><kbd>←</kbd> <kbd>→</kbd> move</span><span><kbd>A</kbd> accept</span><span><kbd>R</kbd> reject</span><span><kbd>Ctrl</kbd> <kbd>Z</kbd> undo</span>
      </div>
    </div>
  );
}

const PARTS: DiffPart[] = [
  "Our ",
  { del: "brand new", ins: "new" },
  " sync engine ",
  { del: "makes it possible for your notes to be updated", ins: "updates your notes" },
  " across every device in ",
  { del: "a very short amount of time", ins: "under a second" },
  ". It works offline too, and ",
  { del: "any changes you make", ins: "your edits" },
  " merge cleanly the moment you reconnect.",
  { del: " We think you will really love it.", ins: "" },
];

export function Demo() {
  return <InlineDiff parts={PARTS} />;
}
